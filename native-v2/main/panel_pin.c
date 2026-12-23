#include "panel_pin.h"

#include <stdio.h>
#include <string.h>
#include "mbedtls/sha256.h"

#include "hardware.h"
#include "font_fit.h"
#include "panel_core.h"
#include "panel_design.h"
#include "panel_http.h"
#include "shared_values.h"
#include "texture_cache.h"

enum { PIN_HEADER = 12, PIN_MAX_ID = 48, PIN_MAX_TITLE = 80, PIN_MAX_ICON = 32,
       PIN_MAX_CODES = 8, PIN_MAX_DIGITS = 8, PIN_NAME = 48, PIN_V2_HEADER = 14, PIN_V3_HEADER = 16,
       PIN_CANCELLED = 1, PIN_LEGACY_PASSED, PIN_EXPIRED, PIN_ACCEPTED, PIN_DOUBLE_MS = 300, PIN_SALT = 16, PIN_HASH = 32 };

typedef struct {
    uint8_t seconds, language, count, version, attempts, lockout_minutes;
    bool allow_cancel, verified, attention;
    panel_rgb background, text;
    char title[PIN_MAX_TITLE + 1], icon[PIN_MAX_ICON + 1], label[PIN_MAX_TITLE + 1];
    char names[PIN_MAX_CODES][PIN_NAME + 1];
    char codes[PIN_MAX_CODES][PIN_MAX_DIGITS + 1];
    uint8_t lengths[PIN_MAX_CODES], verifier[PIN_MAX_CODES][PIN_SALT + PIN_HASH];
} pin_prompt;

static struct {
    pin_prompt prompt;
    uint32_t deadline, design, now, digit_due, match_due, retry_at;
    uint8_t page, destination, key_count, bank, pending, length, matched, locked_slots;
    unsigned lockout_seconds;
    uint8_t keys[6];
    char entered[PIN_MAX_DIGITS + 1];
    char id[PIN_MAX_ID + 1];
} session;
static unsigned generation;
static uint32_t block_started, block_duration;
static unsigned consecutive_failures;

// Checks the ASCII subset used for correlation IDs and built-in icon names.
static bool identifier(const uint8_t *data, unsigned size, bool icon) {
    for (unsigned i = 0; i < size; ++i) {
        const unsigned c = data[i];
        if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-') continue;
        if (icon || !((c >= 'A' && c <= 'Z') || c == '_' || c == '.')) return false;
    }
    return true;
}

// Checks display text for control characters within a bounded UTF-8 field.
static bool display_text(const uint8_t *text, unsigned length) {
    for (unsigned i = 0; i < length; ++i)
        if (text[i] < 32 || text[i] == 127) return false;
    return true;
}

// Validates the complete legacy or named prompt before activating it.
static bool decode(const uint8_t *wire, size_t size, pin_prompt *output) {
    if (size < PIN_HEADER || wire[0] < 1 || wire[0] > 3) return false;
    const bool named = wire[0] >= 2, configurable = wire[0] == 3;
    const unsigned header = configurable ? PIN_V3_HEADER : named ? PIN_V2_HEADER : PIN_HEADER;
    if (size < header || !wire[1] || wire[1] > 180 || !wire[2] || wire[2] > PIN_MAX_CODES ||
        !wire[3] || wire[3] > PIN_MAX_TITLE || wire[4] > PIN_MAX_ICON || wire[5] > 2) return false;
    const unsigned label_size = named ? wire[12] : 0;
    if (label_size > PIN_MAX_TITLE || (named && (wire[13] & ~(configurable ? 7 : 3))) ||
        (configurable && (!wire[14] || !wire[15])) ||
        header + wire[3] + wire[4] + label_size > size) return false;
    const uint8_t *title = wire + header;
    const uint8_t *icon = title + wire[3];
    const uint8_t *label = icon + wire[4];
    if (!display_text(title, wire[3]) || !identifier(icon, wire[4], true) ||
        !display_text(label, label_size)) return false;
    pin_prompt prompt = {
        .seconds = wire[1], .count = wire[2], .language = wire[5], .version = wire[0],
        .attention = configurable && (wire[13] & 4),
        .allow_cancel = !named || (wire[13] & 1), .verified = named && (wire[13] & 2),
        .attempts = configurable ? wire[14] : 5, .lockout_minutes = configurable ? wire[15] : 1,
        .background = {wire[6], wire[7], wire[8]}, .text = {wire[9], wire[10], wire[11]},
    };
    if (prompt.attention) prompt.allow_cancel = false;
    memcpy(prompt.title, title, wire[3]);
    memcpy(prompt.icon, icon, wire[4]);
    memcpy(prompt.label, label, label_size);
    size_t cursor = header + wire[3] + wire[4] + label_size;
    for (unsigned i = 0; i < prompt.count; ++i) {
        if (cursor >= size) return false;
        const unsigned digits = wire[cursor++];
        const unsigned bytes = prompt.verified ? PIN_SALT + PIN_HASH : digits;
        if (digits < (named ? 3u : 4u) || digits > (named ? 6u : PIN_MAX_DIGITS) ||
            cursor + bytes > size) return false;
        prompt.lengths[i] = digits;
        if (prompt.verified) memcpy(prompt.verifier[i], wire + cursor, bytes);
        else {
            for (unsigned j = 0; j < digits; ++j)
                if (wire[cursor+j] < '0' || wire[cursor+j] > '9') return false;
            memcpy(prompt.codes[i], wire + cursor, digits);
            for (unsigned j = 0; j < i; ++j) if (!strcmp(prompt.codes[j], prompt.codes[i])) return false;
        }
        cursor += bytes;
        if (named) {
            if (cursor >= size) return false;
            const unsigned length = wire[cursor++];
            if (length > PIN_NAME || cursor + length > size || !display_text(wire + cursor, length)) return false;
            memcpy(prompt.names[i], wire + cursor, length);
            cursor += length;
        }
    }
    if (cursor != size) return false;
    if (output) *output = prompt;
    return true;
}

// Reads a legacy or extended route entry without changing its storage.
static unsigned route_header(const uint8_t *data, size_t size, unsigned *length) {
    if (size < 4) return 0;
    if (data[0]) { *length = data[0]; return 4; }
    if (size < 6) return 0;
    *length = data[4] | ((unsigned)data[5] << 8);
    return 6;
}

// Rejects duplicate source buttons, invalid prompts and out-of-range destinations.
bool panel_pin_valid_routes(const uint8_t *data, size_t size, unsigned page, unsigned count) {
    uint16_t buttons = 0;
    while (size) {
        unsigned length;
        const unsigned header = route_header(data, size, &length);
        if (!header || length + header > size) return false;
        const unsigned button = data[1], gesture = data[2], destination = data[3];
        if (!button || button > PANEL_BUTTON_COUNT || gesture >= DESIGN_SCREEN_GESTURES ||
                !destination || destination > count || destination == page ||
                (buttons & (1u << (button-1))) || !decode(data+header, length, NULL)) return false;
        buttons |= 1u << (button-1);
        data += length + header;
        size -= length + header;
    }
    return buttons != 0;
}

// Reveals whether a prompt owns the physical input.
bool panel_pin_active(void) { return session.page != 0; }

// Only the active prompt can override the normal panel lights.
bool panel_pin_attention(void) { return session.prompt.attention; }

// Lets the renderer detect opening and closing without polling the screen.
unsigned panel_pin_generation(void) { return generation; }

// Returns the countdown separately so its updates redraw only the main display.
unsigned panel_pin_lockout_seconds(void) { return session.locked_slots ? session.lockout_seconds : 0; }

// Identifies the owner-only command routed through the secured HTTP FIFO.
bool panel_pin_command(const char *route) { return !strcmp(route, "core/pin/open"); }

// Starts a prompt on the currently visible page, holding only the active request.
static bool start(const uint8_t *data, size_t size, const uint8_t *id, unsigned id_size,
                  uint8_t destination, uint32_t now) {
    const int main_slot = hardware_main_display_slot();
    if (panel_pin_active() || main_slot < 0 || !panel_core_page()) return false;
    if (block_duration && now - block_started < block_duration) return false;
    for (unsigned slot = (unsigned)main_slot + 1; slot < HARDWARE_SLOT_COUNT && session.key_count < 6; ++slot) {
        if (hardware_module_type(slot) != BP_BAR) continue;
        session.keys[session.key_count++] = 2 * slot + 1;
        session.keys[session.key_count++] = 2 * slot + 2;
    }
    if (!session.key_count || !decode(data, size, &session.prompt)) {
        memset(&session, 0, sizeof(session));
        return false;
    }
    session.now = now;
    if (id_size) memcpy(session.id, id, id_size);
    session.deadline = now + 1000u * session.prompt.seconds;
    session.design = panel_design_token();
    session.page = panel_core_page();
    session.destination = destination;
    ++generation;
    panel_core_cancel_clicks();
    return true;
}

// Acknowledges a well-formed ID once the prompt has been accepted or refused.
bool panel_pin_receive(const char *route, const uint8_t *data, size_t size, uint32_t now) {
    if (!panel_pin_command(route)) return false;
    if (size <= 1 || !data[0] || data[0] > PIN_MAX_ID || size <= 1u + data[0] ||
            !identifier(data+1, data[0], false)) return true;
    const unsigned id_size = data[0];
    const uint8_t *id = data + 1;
    uint8_t response[1+PIN_MAX_ID];
    response[0] = start(id+id_size, size-1-id_size, id, id_size, 0, now) ? 0 : 1;
    memcpy(response+1, id, id_size);
    if (!panel_http_send("core/pin/ack", response, id_size+1) && response[0] == 0) {
        memset(&session, 0, sizeof(session));
        ++generation;
    }
    return true;
}

// Intercepts the exact placed button gesture before regular panel actions.
bool panel_pin_route(uint8_t page, uint8_t button, int gesture, uint32_t now) {
    if (page != panel_core_page() || gesture < 0) return false;
    size_t size = 0;
    const uint8_t *entry = panel_design_record(DESIGN_PIN_ROUTES, page, 0, &size);
    while (entry && size) {
        unsigned length;
        const unsigned header = route_header(entry, size, &length);
        if (!header || length + header > size) break;
        if (entry[1] == button && entry[2] == gesture) {
            start(entry+header, length, NULL, 0, entry[3], now);
            return true;
        }
        size -= length + header;
        entry += length + header;
    }
    return false;
}

// Clears entry state before emitting an outcome or navigating to a protected page.
static void finish(uint8_t outcome) {
    const size_t id_size = strlen(session.id);
    const uint8_t destination = session.destination;
    const bool accepted = outcome == PIN_ACCEPTED;
    if (accepted) consecutive_failures = 0;
    uint8_t result[5 + PIN_MAX_ID + PIN_NAME + PIN_MAX_TITLE];
    size_t size = 0;
    if (session.prompt.version >= 2 && (id_size || accepted)) {
        const char *name = accepted ? session.prompt.names[session.matched - 1] : "";
        const size_t name_size = strlen(name), label_size = strlen(session.prompt.label);
        result[0] = 255;
        result[1] = outcome;
        result[2] = id_size;
        result[3] = name_size;
        result[4] = label_size;
        memcpy(result+5, session.id, id_size);
        memcpy(result+5+id_size, name, name_size);
        memcpy(result+5+id_size+name_size, session.prompt.label, label_size);
        size = 5 + id_size + name_size + label_size;
    } else if (id_size) {
        result[0] = accepted ? PIN_LEGACY_PASSED : outcome;
        memcpy(result+1, session.id, id_size);
        size = 1 + id_size;
    }
    memset(&session, 0, sizeof(session));
    ++generation;
    if (size) panel_http_send("core/pin/result", result, size);
    if (accepted && destination) panel_core_select(destination);
}

// Returns the longest configured PIN and the next visible entry length.
static unsigned visible_slots(void) {
    unsigned next = PIN_MAX_DIGITS + 1, longest = 0;
    for (unsigned i = 0; i < session.prompt.count; ++i) {
        const unsigned length = session.prompt.lengths[i];
        if (length > longest) longest = length;
        if (length > session.length && length < next) next = length;
    }
    return next <= PIN_MAX_DIGITS ? next : longest;
}

// Compares the entered PIN against the salted SHA-256 verifier for one enrolled row.
static bool verify(unsigned row) {
    const uint8_t *verifier = session.prompt.verifier[row];
    uint8_t input[PIN_SALT + PIN_MAX_DIGITS], output[PIN_HASH], difference = 0;
    memcpy(input, verifier, PIN_SALT);
    memcpy(input + PIN_SALT, session.entered, session.length);
    if (mbedtls_sha256(input, PIN_SALT + session.length, output, 0)) return false;
    for (unsigned i = 0; i < PIN_HASH; ++i) difference |= output[i] ^ verifier[PIN_SALT + i];
    return difference == 0;
}

// Commits a single digit and checks every configured PIN locally.
static void commit(char digit) {
    session.pending = 0;
    session.match_due = 0;
    session.matched = 0;
    session.entered[session.length++] = digit;
    session.entered[session.length] = 0;
    bool longer = false;
    for (unsigned i = 0; i < session.prompt.count; ++i) {
        const unsigned length = session.prompt.lengths[i];
        if (length < session.length) continue;
        if (session.prompt.verified) {
            if (length > session.length) longer = true;
            else if (verify(i)) session.matched = i + 1;
        } else if (!strncmp(session.prompt.codes[i], session.entered, session.length)) {
            if (length > session.length) longer = true;
            else session.matched = i + 1;
        }
    }
    if (session.matched && !longer) { finish(PIN_ACCEPTED); return; }
    if (session.matched) session.match_due = session.now + 900;
    if (!session.matched && session.length == visible_slots()) {
        const unsigned slots = session.length;
        memset(session.entered, 0, sizeof(session.entered));
        session.length = 0;
        session.bank = 0;
        if (++consecutive_failures >= session.prompt.attempts) {
            block_started = session.now;
            block_duration = 60000u * session.prompt.lockout_minutes;
            session.deadline += block_duration;
            session.locked_slots = slots;
            session.lockout_seconds = block_duration / 1000u;
            consecutive_failures = 0;
        } else {
            session.retry_at = session.now + 900;
        }
    }
    ++generation;
}

// Maps the available physical keys to successive groups of digit pairs and the erase action.
static char key_action(unsigned index) {
    static const char *const layouts[3][3] = {
        {"13", "57", "9E"}, {"135E", "79 E"}, {"13579E"},
    };
    return layouts[session.key_count / 2 - 1][session.bank][index];
}

// Flushes a pending single click or expires a bounded active request.
void panel_pin_tick(uint32_t now) {
    if (block_duration && now - block_started >= block_duration) block_duration = 0;
    if (!panel_pin_active()) return;
    session.now = now;
    if (session.design != panel_design_token() ||
        (!session.prompt.attention && session.page != panel_core_page())) {
        finish(PIN_CANCELLED);
        return;
    }
    if (session.locked_slots) {
        if (block_duration) {
            const unsigned seconds = (block_duration - (now - block_started) + 999u) / 1000u;
            session.lockout_seconds = seconds;
            return;
        }
        session.locked_slots = 0;
        ++generation;
    }
    if (!session.prompt.attention && (int32_t)(now - session.deadline) >= 0) { finish(PIN_EXPIRED); return; }
    if (session.retry_at && (int32_t)(now - session.retry_at) >= 0) { session.retry_at = 0; ++generation; }
    if (session.pending && (int32_t)(now - session.digit_due) >= 0) commit(key_action(session.pending - 1));
    if (panel_pin_active() && !session.pending && session.match_due && (int32_t)(now - session.match_due) >= 0)
        finish(PIN_ACCEPTED);
}

// Consumes physical key presses while the PIN prompt owns the panel.
void panel_pin_press(uint8_t button) {
    if (!panel_pin_active() || session.locked_slots) return;
    const int slot = hardware_main_display_slot();
    if (slot < 0) return;
    if (button == 2*slot+1) {
        if (session.prompt.allow_cancel) finish(PIN_CANCELLED);
        return;
    }
    if (session.retry_at) return;
    const unsigned banks = session.key_count == 2 ? 3 : session.key_count == 4 ? 2 : 1;
    if (button == 2*slot+2) {
        if (banks == 1) return;
        if (session.pending) commit(key_action(session.pending - 1));
        if (panel_pin_active() && !session.retry_at && !session.locked_slots) { session.bank = (session.bank + 1) % banks; ++generation; }
        return;
    }
    unsigned index = 0;
    while (index < session.key_count && session.keys[index] != button) ++index;
    if (index == session.key_count) return;
    const char key = key_action(index);
    if (key == ' ') return;
    if (key == 'E') {
        if (session.pending) session.pending = 0;
        else if (session.length) session.entered[--session.length] = 0;
        session.matched = 0;
        session.match_due = 0;
        ++generation;
        return;
    }
    if (session.pending == index + 1) { commit(key == '9' ? '0' : key + 1); return; }
    if (session.pending) commit(key_action(session.pending - 1));
    if (!panel_pin_active() || session.retry_at || session.locked_slots) return;
    session.pending = index + 1;
    session.digit_due = session.now + PIN_DOUBLE_MS;
}

// Supplies the mini-screen text for the active physical PIN key.
bool panel_pin_button(unsigned button, char text[24], bool *erase) {
    *erase = false;
    if (!panel_pin_active() || session.locked_slots) return false;
    for (unsigned i = 0; i < session.key_count; ++i) {
        if (session.keys[i] != button) continue;
        const char key = key_action(i);
        if (key == ' ') return false;
        if (key == 'E') {
            static const char *const labels[] = {"Wissen", "Delete", "Effacer"};
            strcpy(text, labels[session.prompt.language]);
            *erase = true;
        } else {
            text[0] = key;
            text[1] = key == '9' ? '0' : key+1;
            text[2] = 0;
        }
        return true;
    }
    return false;
}

// Creates the heading, masked slots and bottom actions on the main display.
unsigned panel_pin_objects(main_object out[PANEL_PIN_OBJECTS], panel_rgb *background) {
    if (!panel_pin_active()) return 0;
    const pin_prompt *prompt = &session.prompt;
    *background = prompt->background;
    const panel_rgb accent = PANEL_PIN_ACCENT;
    const panel_rgb muted = {150,147,141}, red = {235,70,75};
    const bool locked = session.locked_slots != 0;
    const unsigned lang = prompt->language;
    static const char *const titles[] = {"Voer je pincode in", "Enter your PIN", "Saisissez votre code PIN"};
    static const char *const cancel[] = {"‹ Annuleren", "‹ Cancel", "‹ Annuler"};
    static const char *const wrong[] = {"Onjuiste pincode", "Incorrect PIN", "Code PIN incorrect"};
    static const char *const blocked[] = {"Probeer opnieuw over", "Try again in", "Réessayez dans"};
    out[0] = (main_object){.type=1,.x=14,.y=48,.width=292,.height=58,.size=26,
        .color=prompt->text,.text_alignment=FONT_ALIGN_CENTER};
    strcpy(out[0].text, prompt->version >= 2 ? prompt->title : titles[lang]);
    out[1] = (main_object){.type=1,.x=16,.y=18,.width=288,.height=24,.size=17,
        .color=accent,.text_alignment=FONT_ALIGN_CENTER};
    strcpy(out[1].text, prompt->version >= 2 ? prompt->label : prompt->title);
    if (out[1].text[0]) {
        const unsigned icon = texture_find_icon(prompt->icon[0] ? prompt->icon : "lock");
        if (icon < 256) out[1].text_icon = (shared_text_icon){.position=1,.asset=icon,.color=accent};
    }
    unsigned count = 2;
    const unsigned total = locked ? session.locked_slots : visible_slots(), width = total > 6 ? 28 : 39, gap = 9;
    const unsigned start = (320 - (total * width + (total - 1) * gap)) / 2;
    for (unsigned i = 0; i < total; ++i) {
        const bool filled = i < session.length;
        out[count++] = (main_object){.type=PANEL_PIN_SLOT,.x=start+i*(width+gap),.y=115,
            .width=width,.height=44,.size=locked?3:filled?2:i==session.length?1:0,
            .color=locked?red:filled||i==session.length?accent:muted};
    }
    if (locked || session.retry_at) {
        out[count] = (main_object){.type=1,.x=12,.y=170,.width=296,.height=32,.size=17,
            .color=locked?red:prompt->text,.text_alignment=FONT_ALIGN_CENTER};
        if (locked) snprintf(out[count].text, sizeof(out[count].text), "%s %u:%02u",
            blocked[lang],session.lockout_seconds / 60u,session.lockout_seconds % 60u);
        else strcpy(out[count].text, wrong[lang]);
        ++count;
    }
    if (locked) return count;
    if (prompt->allow_cancel) {
        out[count] = (main_object){.type=1,.x=10,.y=206,.width=147,.height=25,.size=16,
            .color=prompt->text,.text_alignment=FONT_ALIGN_LEFT};
        strcpy(out[count++].text, cancel[lang]);
    }
    if (session.key_count < 6) {
        static const char *const next[2][3] = {{"5–8 ›", "9 · 0 ›", "1–4 ›"}, {"7 · 8 · 9 · 0 ›", "1–6 ›"}};
        out[count] = (main_object){.type=1,.x=163,.y=206,.width=147,.height=25,.size=16,
            .color=accent,.text_alignment=FONT_ALIGN_RIGHT};
        strcpy(out[count++].text, next[session.key_count/2-1][session.bank]);
    }
    return count;
}
