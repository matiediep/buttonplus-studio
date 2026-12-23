#include "panel_notifications.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "font_fit.h"
#include "nvs.h"

enum { RED = PANEL_NOTIFICATION_COLOR_red, EXTERNAL_SLOTS = 12, MAX_ID = 40,
       MAX_TEXT = PANEL_NOTIFICATION_TEXT_BYTES,
       INTERVAL_MS = 3000, MAX_BLOCK_SECONDS = 30 * 24 * 60 * 60, CLOCK_TOLERANCE_SECONDS = 300 };
enum { UPSERT = 1, REMOVE, BLOCK, UNBLOCK, UPSERT_EXPIRING, UPSERT_POPUP };

static const uint32_t palette[] = {
#define NOTIFICATION_COLOR(id, rgb) rgb,
#include "notification_palette.def"
#undef NOTIFICATION_COLOR
};

enum { COLOR_COUNT = sizeof(palette) / sizeof(*palette),
       TOTAL_SLOTS = 2 * EXTERNAL_SLOTS + PANEL_NOTIFICATION_LOCAL_SLOTS,
       PLAUSIBLE_UTC = 1700000000 };

typedef struct {
    uint32_t order;
    uint8_t color;
    char id[MAX_ID + 1], text[MAX_TEXT + 1];
    uint32_t expires;
    uint8_t popup;
} notification;

static notification external[2][EXTERNAL_SLOTS];
static notification local[PANEL_NOTIFICATION_LOCAL_SLOTS];
static uint8_t local_source[PANEL_NOTIFICATION_LOCAL_SLOTS];
static const notification *visible[TOTAL_SLOTS];
static uint32_t blocked_until[COLOR_COUNT], sequence, current_order, shown_at;
static unsigned count_visible, current, generation;
static bool initialized, dirty, showing, clock_checked;
static uint32_t next_expiry, checked_at;

static bool pairing_reset, rotation_changed;
static const notification *popup;
static const char reset_key[] = "pair_reset";

/* Missing slots are already clean, including those erased before an interrupted reboot. */
static bool erase_slot(nvs_handle_t handle, const char *key) {
    const esp_err_t error = nvs_erase_key(handle, key);
    return error == ESP_OK || error == ESP_ERR_NVS_NOT_FOUND;
}

/* Keep the durable marker until both controller namespaces and every color policy are gone. */
static bool finish_pairing_reset(nvs_handle_t handle) {
    char key[10];
    for (unsigned source = 0; source < 2; ++source) {
        for (unsigned slot = 0; slot < EXTERNAL_SLOTS; ++slot) {
            snprintf(key, sizeof(key), "n%u_%u", source, slot);
            if (!erase_slot(handle, key)) return false;
        }
    }
    for (unsigned color = 1; color < COLOR_COUNT; ++color) {
        snprintf(key, sizeof(key), "c%u", color);
        if (!erase_slot(handle, key)) return false;
    }
    return nvs_commit(handle) == ESP_OK && erase_slot(handle, reset_key) && nvs_commit(handle) == ESP_OK;
}

/* Prevent the old connection from repopulating the banner during the final pairing response. */
bool panel_notifications_reset_for_pairing(void) {
    nvs_handle_t handle;
    if (nvs_open_from_partition("bp_main", "notifications", NVS_READWRITE, &handle) != ESP_OK) return false;
    const bool saved = nvs_set_u32(handle, reset_key, 1) == ESP_OK && nvs_commit(handle) == ESP_OK;
    if (saved) {
        initialized = pairing_reset = dirty = true;
        popup = NULL;
        memset(external, 0, sizeof(external));
        memset(local, 0, sizeof(local));
        memset(local_source, 0, sizeof(local_source));
        memset(blocked_until, 0, sizeof(blocked_until));
        count_visible = sequence = current_order = next_expiry = 0;
        if (showing) ++generation;
        showing = false;
        /* The imminent restart retries any interrupted cleanup before loading rows. */
        (void)finish_pairing_reset(handle);
    }
    nvs_close(handle);
    return saved;
}

/* Loads external rows and block deadlines once. Each mutation changes one NVS key. */
static void load(void) {
    if (initialized) return;
    initialized = true;
    nvs_handle_t handle;
    if (nvs_open_from_partition("bp_main", "notifications", NVS_READONLY, &handle) != ESP_OK) return;
    uint32_t marker;
    const esp_err_t pending = nvs_get_u32(handle, reset_key, &marker);
    if (pending != ESP_ERR_NVS_NOT_FOUND) {
        nvs_close(handle);
        pairing_reset = true;
        if (pending == ESP_OK && marker == 1 &&
            nvs_open_from_partition("bp_main", "notifications", NVS_READWRITE, &handle) == ESP_OK) {
            pairing_reset = !finish_pairing_reset(handle);
            nvs_close(handle);
        }
        return;
    }
    for (unsigned source = 0; source < 2; ++source) {
        for (unsigned slot = 0; slot < EXTERNAL_SLOTS; ++slot) {
            char key[10];
            snprintf(key, sizeof(key), "n%u_%u", source, slot);
            notification row = {0};
            size_t size = sizeof(row);
            if (nvs_get_blob(handle, key, &row, &size) != ESP_OK ||
                (size != sizeof(row) && size != offsetof(notification, popup) && size != offsetof(notification, expires)) ||
                row.popup > 1 ||
                !row.order || row.color >= COLOR_COUNT || !row.id[0] || !row.text[0] ||
                row.id[MAX_ID] || row.text[MAX_TEXT]) continue;
            external[source][slot] = row;
            if (row.order > sequence) sequence = row.order;
        }
    }
    for (unsigned color = 1; color < COLOR_COUNT; ++color) {
        char key[8];
        snprintf(key, sizeof(key), "c%u", color);
        nvs_get_u32(handle, key, &blocked_until[color]);
    }
    nvs_close(handle);
    dirty = true;
}

/* Commits a single row or color policy before acknowledging the command. */
static bool save(const char *key, const notification *row, const uint32_t *deadline) {
    nvs_handle_t handle;
    if (nvs_open_from_partition("bp_main", "notifications", NVS_READWRITE, &handle) != ESP_OK) return false;
    esp_err_t error = row ? nvs_set_blob(handle, key, row, row->popup ? sizeof(*row) : offsetof(notification, popup)) :
        deadline ? nvs_set_u32(handle, key, *deadline) : nvs_erase_key(handle, key);
    if (error == ESP_ERR_NVS_NOT_FOUND) error = ESP_OK;
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    return error == ESP_OK;
}

/* Checks the exact wire ID alphabet and length. */
static bool valid_id(const uint8_t *bytes, size_t size) {
    if (!size || size > MAX_ID) return false;
    for (size_t i = 0; i < size; ++i) {
        const uint8_t c = bytes[i];
        if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) continue;
        if (!i || (c != '-' && c != '_' && c != '.' && c != ':')) return false;
    }
    return true;
}

/* Accepts printable UTF-8 and rejects truncated, overlong and surrogate sequences. */
static bool valid_text(const uint8_t *bytes, size_t size) {
    if (!size || size > MAX_TEXT) return false;
    bool content = false;
    for (size_t i = 0; i < size;) {
        const uint8_t first = bytes[i++];
        if (first < 0x20 || first == 0x7f) return false;
        content |= first != ' ';
        if (first < 0x80) continue;
        unsigned rest = first >= 0xc2 && first <= 0xdf ? 1 :
            first >= 0xe0 && first <= 0xef ? 2 : first >= 0xf0 && first <= 0xf4 ? 3 : 0;
        if (!rest || i + rest > size) return false;
        if ((first == 0xe0 && bytes[i] < 0xa0) || (first == 0xed && bytes[i] >= 0xa0) ||
            (first == 0xf0 && bytes[i] < 0x90) || (first == 0xf4 && bytes[i] >= 0x90)) return false;
        while (rest--) if ((bytes[i++] & 0xc0) != 0x80) return false;
    }
    return content;
}

/* Applies an external row within the authenticated owner or shared-control namespace. */
static uint8_t mutate_row(unsigned source, const uint8_t *data, size_t size) {
    if (size < 3) return NOTIFICATION_INVALID;
    const unsigned id_size = data[1];
    if (size < 2 + id_size || !valid_id(data + 2, id_size)) return NOTIFICATION_INVALID;
    const bool fullscreen = data[0] == UPSERT_POPUP;
    const bool expiring = fullscreen || data[0] == UPSERT_EXPIRING;
    const bool upsert = data[0] == UPSERT || expiring;
    const size_t offset = 2 + id_size, text_offset = offset + (expiring ? 5 : 1);
    if (upsert ? (size <= text_offset || data[offset] >= COLOR_COUNT ||
                  !valid_text(data + text_offset, size - text_offset)) : size != offset)
        return NOTIFICATION_INVALID;
    uint32_t expires = 0;
    if (expiring) {
        for (unsigned i = 0; i < 4; ++i) expires |= (uint32_t)data[offset + 1 + i] << (8 * i);
        const time_t utc = time(NULL);
        if ((!fullscreen || expires) && (expires < PLAUSIBLE_UTC || (utc >= PLAUSIBLE_UTC &&
            (expires <= utc || expires - utc > 2 * 24 * 60 * 60)))) return NOTIFICATION_INVALID;
    }
    char id[MAX_ID + 1] = {0};
    memcpy(id, data + 2, id_size);
    unsigned slot = EXTERNAL_SLOTS, free_slot = EXTERNAL_SLOTS;
    const time_t utc = time(NULL);
    for (unsigned i = 0; i < EXTERNAL_SLOTS; ++i) {
        const notification *row = &external[source][i];
        if ((!row->order || (row->expires && utc >= row->expires)) && free_slot == EXTERNAL_SLOTS) free_slot = i;
        if (row->order && !strcmp(row->id, id)) {
            slot = i;
            break;
        }
    }
    if (slot == EXTERNAL_SLOTS && !upsert) return NOTIFICATION_OK;
    if (slot == EXTERNAL_SLOTS) slot = free_slot;
    if (slot == EXTERNAL_SLOTS) return NOTIFICATION_FULL;
    notification *old = &external[source][slot];
    notification next = {0};
    if (upsert) {
        const bool same_id = old->order && !strcmp(old->id, id);
        next.popup = fullscreen;
        next.color = data[offset];
        memcpy(next.id, id, sizeof(id));
        memcpy(next.text, data + text_offset, size - text_offset);
        next.expires = expires;
        if (same_id && old->popup == next.popup && old->color == next.color && old->expires == next.expires &&
            !strcmp(old->text, next.text)) return NOTIFICATION_OK;
        // A newly changed popup takes priority. A stale key press cannot dismiss its replacement.
        next.order = same_id && !fullscreen && !old->popup ? old->order : sequence + 1;
    }
    char key[10];
    snprintf(key, sizeof(key), "n%u_%u", source, slot);
    if (!save(key, upsert ? &next : NULL, NULL)) return NOTIFICATION_STORAGE;
    *old = next;
    if (next.order > sequence) sequence = next.order;
    dirty = true;
    return NOTIFICATION_OK;
}

/* Applies a panel-wide color policy. Red remains visible for faults. */
static uint8_t mutate_block(const uint8_t *data, size_t size) {
    const bool block = data[0] == BLOCK;
    if (size != (block ? 6 : 2) || data[1] == RED || data[1] >= COLOR_COUNT) return NOTIFICATION_INVALID;
    const unsigned color = data[1];
    uint32_t deadline = 0;
    if (block) {
        for (unsigned i = 0; i < 4; ++i) deadline |= (uint32_t)data[2 + i] << (8 * i);
        const time_t utc = time(NULL);
        if (deadline != UINT32_MAX && (deadline < PLAUSIBLE_UTC ||
            (utc >= PLAUSIBLE_UTC && (deadline <= utc || deadline - utc > MAX_BLOCK_SECONDS + CLOCK_TOLERANCE_SECONDS))))
            return NOTIFICATION_INVALID;
    }
    if (deadline == blocked_until[color]) return NOTIFICATION_OK;
    char key[8];
    snprintf(key, sizeof(key), "c%u", color);
    if (!save(key, NULL, deadline ? &deadline : NULL)) return NOTIFICATION_STORAGE;
    blocked_until[color] = deadline;
    dirty = true;
    return NOTIFICATION_OK;
}

/* Decodes the notification operation after the transport has checked the grant. */
uint8_t panel_notifications_command(bool shared, const uint8_t *data, size_t size) {
    if (!size) return NOTIFICATION_INVALID;
    load();
    if (pairing_reset) return NOTIFICATION_STORAGE;
    switch (data[0]) {
        case UPSERT:
        case UPSERT_POPUP:
        case UPSERT_EXPIRING:
        case REMOVE:
            return mutate_row(shared, data, size);
        case BLOCK:
        case UNBLOCK:
            return mutate_block(data, size);
        default:
            return NOTIFICATION_INVALID;
    }
}

/* Removes obsolete IDs for a single firmware source before it submits the current set. */
void panel_notifications_retain_local(uint8_t source, const uint8_t *const *ids, unsigned count) {
    for (unsigned slot = 0; slot < PANEL_NOTIFICATION_LOCAL_SLOTS; ++slot) {
        notification *row = &local[slot];
        if (!row->order || local_source[slot] != source) continue;
        unsigned index = 0;
        while (index < count && memcmp(row->id, ids[index], PANEL_NOTIFICATION_LOCAL_ID_BYTES)) ++index;
        if (index == count) {
            row->order = 0;
            dirty = true;
        }
    }
}

/* Adds or updates a firmware notification by source, ID, text and palette color. */
bool panel_notifications_set_local(uint8_t source, const uint8_t id[PANEL_NOTIFICATION_LOCAL_ID_BYTES],
                                   const char *text, notification_color color) {
    const size_t size = strlen(text);
    if ((unsigned)color >= COLOR_COUNT || size > MAX_TEXT || !size) return false;
    load();
    if (pairing_reset) return false;
    unsigned free_slot = PANEL_NOTIFICATION_LOCAL_SLOTS, slot;
    for (slot = 0; slot < PANEL_NOTIFICATION_LOCAL_SLOTS; ++slot) {
        if (!local[slot].order && free_slot == PANEL_NOTIFICATION_LOCAL_SLOTS) free_slot = slot;
        if (local[slot].order && local_source[slot] == source &&
            !memcmp(local[slot].id, id, PANEL_NOTIFICATION_LOCAL_ID_BYTES)) break;
    }
    if (slot == PANEL_NOTIFICATION_LOCAL_SLOTS) slot = free_slot;
    if (slot == PANEL_NOTIFICATION_LOCAL_SLOTS) return false;
    notification *row = &local[slot];
    if (row->order && row->color == color && !strcmp(row->text, text)) return true;
    if (!row->order) row->order = ++sequence;
    local_source[slot] = source;
    row->color = color;
    memcpy(row->id, id, PANEL_NOTIFICATION_LOCAL_ID_BYTES);
    memcpy(row->text, text, size + 1);
    dirty = true;
    return true;
}

/* Orders visible rows by insertion sequence, regardless of source. */
static int compare_rows(const void *left, const void *right) {
    const notification *a = *(const notification *const *)left;
    const notification *b = *(const notification *const *)right;
    return (a->order > b->order) - (a->order < b->order);
}

/* Rebuilds the rotation of eligible notifications in insertion order. */
static void rebuild(uint32_t utc) {
    bool hidden[COLOR_COUNT] = {0};
    next_expiry = 0;
    for (unsigned color = 1; color < COLOR_COUNT; ++color) {
        const uint32_t deadline = blocked_until[color];
        hidden[color] = deadline > utc;
        if (hidden[color] && deadline < UINT32_MAX && (!next_expiry || deadline < next_expiry))
            next_expiry = deadline;
    }
    count_visible = 0;
    popup = NULL;
    for (unsigned source = 0; source < 2; ++source)
        for (unsigned slot = 0; slot < EXTERNAL_SLOTS; ++slot) {
            const notification *row = &external[source][slot];
            if (!row->order || hidden[row->color]) continue;
            if (row->expires) {
                if (!utc || utc >= row->expires) continue;
                if (!next_expiry || row->expires < next_expiry) next_expiry = row->expires;
            }
            if (row->popup) {
                if (!popup || row->order > popup->order) popup = row;
            } else visible[count_visible++] = row;
        }
    for (unsigned slot = 0; slot < PANEL_NOTIFICATION_LOCAL_SLOTS; ++slot) {
        const notification *row = &local[slot];
        if (row->order && !hidden[row->color]) visible[count_visible++] = row;
    }
    if (popup) {
        visible[0] = popup;
        count_visible = 1;
    } else qsort(visible, count_visible, sizeof(*visible), compare_rows);
    dirty = false;
}

/* Refresh before sleep decisions, keeping the display invalidation for the next frame. */
bool panel_notifications_popup_pending(uint32_t now) {
    load();
    uint32_t utc = clock_checked ? checked_at : 0;
    static uint32_t checked_ms;
    if (dirty || !clock_checked || now - checked_ms >= 1000) {
        const time_t clock = time(NULL);
        utc = clock >= PLAUSIBLE_UTC ? (uint32_t)clock : 0;
        if ((!checked_at && utc) || (checked_at && !utc) || (next_expiry && utc >= next_expiry)) dirty = true;
        checked_at = utc;
        checked_ms = now;
        clock_checked = true;
    }
    if (dirty) {
        rebuild(utc);
        rotation_changed = true;
    }
    return popup != NULL;
}

/* Return the identity of the displayed popup, never a hidden or replaced row. */
uint32_t panel_notifications_popup_order(void) {
    return showing && popup && popup->popup && popup->order == current_order ? current_order : 0;
}

/* Remove only the row last presented, in its original owner or delegate namespace. */
static bool dismiss_popup(uint32_t order) {
    if (!order || order != panel_notifications_popup_order()) return false;
    for (unsigned source = 0; source < 2; ++source) {
        for (unsigned slot = 0; slot < EXTERNAL_SLOTS; ++slot) {
            if (popup != &external[source][slot]) continue;
            uint8_t command[2 + MAX_ID] = {REMOVE, (uint8_t)strlen(popup->id)};
            memcpy(command + 2, popup->id, command[1]);
            return mutate_row(source, command, 2 + command[1]) == NOTIFICATION_OK;
        }
    }
    return false;
}

/* Consume the press even on a storage failure. The row stays available for a retry. */
bool panel_notifications_popup_press(uint32_t drawn, int screen, unsigned button) {
    if (!drawn || screen < 0 || !button || (button - 1) / 2 != (unsigned)screen) return false;
    (void)dismiss_popup(drawn);
    return true;
}

/* Advance banners at home and give the newest popup exclusive priority on any normal page. */
unsigned panel_notifications_generation(notification_view view, uint32_t now) {
    const bool fullscreen = panel_notifications_popup_pending(now);
    const bool changed = rotation_changed;
    rotation_changed = false;
    if (view == NOTIFY_HIDDEN || (view != NOTIFY_HOME && !fullscreen) || !count_visible) {
        if (showing) ++generation;
        showing = false;
        current_order = 0;
        return generation;
    }
    if (!showing || changed) {
        unsigned position = 0;
        while (position < count_visible && visible[position]->order < current_order) ++position;
        current = position < count_visible ? position : 0;
        if (!showing || current_order != visible[current]->order) shown_at = now;
        showing = true;
        current_order = visible[current]->order;
        ++generation;
    } else if (count_visible > 1 && now - shown_at >= INTERVAL_MS) {
        current = (current + 1) % count_visible;
        current_order = visible[current]->order;
        shown_at = now;
        ++generation;
    }
    return generation;
}

/* Reports whether the main display has an active notification overlay. */
bool panel_notifications_visible(void) {
    return showing;
}

/* Converts an sRGB byte to linear luminance for foreground contrast. */
static unsigned linear(unsigned byte) {
    /* At most three evaluations per render; use integer approximations to sRGB. */
    return byte <= 10 ? byte * 1000 / 3294 : (byte * byte * (byte + 255)) / 33163;
}

/* Compose a contrast-safe banner or one fitted, centred block on a full-screen background. */
unsigned panel_notifications_objects(main_object out[PANEL_NOTIFICATION_OBJECTS]) {
    if (!showing) return 0;
    const notification *row = visible[current];
    const uint32_t rgb = palette[row->color];
    const panel_rgb background = {rgb >> 16, rgb >> 8, rgb};
    const unsigned luminance = (2126 * linear(background.red) + 7152 * linear(background.green) +
        722 * linear(background.blue)) / 10000;
    const panel_rgb foreground = luminance > 175 ? (panel_rgb){0, 0, 0} : (panel_rgb){255, 255, 255};
    if (row->popup) {
        out[0] = (main_object){.type=MAIN_OVERLAY_RECT, .width=320, .height=240, .color=background};
        // Wrap and shrink from 64 px down to 12 px with as many rows as the box fits.
        out[1] = (main_object){.type=1, .x=12, .y=12, .width=296, .height=216, .size=64,
            .text_fit=(12 << 5) | 2, .text_alignment=FONT_ALIGN_CENTER, .color=foreground};
        snprintf(out[1].text, sizeof(out[1].text), "%s", row->text);
        return 2;
    }
    out[0] = (main_object){.type=MAIN_OVERLAY_RECT, .width=320, .height=25, .color=background};
    out[1] = (main_object){.type=1, .x=6, .width=256, .height=25, .size=17, .color=foreground};
    out[2] = (main_object){.type=1, .x=264, .width=52, .height=25, .size=15,
        .color=foreground, .text_alignment=FONT_ALIGN_RIGHT};
    snprintf(out[1].text, sizeof(out[1].text), "%s", row->text);
    if (count_visible == 1) snprintf(out[2].text, sizeof(out[2].text), "1");
    else snprintf(out[2].text, sizeof(out[2].text), "%u/%u", current + 1, count_visible);
    return PANEL_NOTIFICATION_OBJECTS;
}
