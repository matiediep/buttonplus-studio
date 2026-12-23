#include "panel_model.h"
#include <string.h>

bool panel_rear_lighting_valid(const panel_rear_lighting *lighting) {
    return lighting->mode <= PANEL_REAR_AUTO && lighting->percent <= 100;
}

uint8_t panel_rear_lighting_level(const panel_rear_lighting *lighting, unsigned scale) {
    if (lighting->mode != PANEL_REAR_AUTO) return lighting->percent;
    return (lighting->percent * scale + 50) / 100;
}

size_t panel_config_size(const panel_config *config) {
    return offsetof(panel_config, pages) + config->count * sizeof(panel_page);
}

static size_t wire_page_size(unsigned version) {
    if (version == 1) return offsetof(panel_page, buttons) + PANEL_LEGACY_BUTTONS * sizeof(panel_button_config);
    return version == PANEL_SCHEMA ? sizeof(panel_page) : 0;
}

bool panel_config_valid(const panel_config *config, size_t size) {
    if (!config || size < offsetof(panel_config, pages) || !config->count ||
            config->count > PANEL_MAX_PAGES) return false;
    const size_t page_size = wire_page_size(config->version);
    if (!page_size || size != offsetof(panel_config, pages) + config->count * page_size) return false;
    const unsigned buttons = config->version == 1 ? PANEL_LEGACY_BUTTONS : PANEL_BUTTON_COUNT;
    const uint8_t *wire = (const uint8_t *)config + offsetof(panel_config, pages);
    for (unsigned p = 0; p < config->count; ++p) {
        const panel_page *page = (const panel_page *)(wire + p * page_size);
        if (page->front_percent > 100 || page->rear_percent > 100 ||
                page->main_percent > 100 || page->mini_percent > 100) return false;
        for (unsigned b = 0; b < buttons; ++b) {
            const uint8_t flags = page->buttons[b].flags;
            if (flags > 15 || (flags & 3) == 3) return false;
        }
    }
    return true;
}

// Decode backwards-compatible pages into a caller-owned slot, including in-place expansion.
void panel_config_read_page(panel_page *out, const panel_config *wire, unsigned index) {
    const size_t stride = wire_page_size(wire->version);
    const uint8_t *base = (const uint8_t *)wire + offsetof(panel_config, pages);
    memmove(out, base + index * stride, stride);
    memset((uint8_t *)out + stride, 0, sizeof(*out) - stride);
}

bool panel_config_decode(panel_config *out, const panel_config *wire, size_t size) {
    if (!panel_config_valid(wire, size)) return false;
    // Expand from the back so an existing configuration can be decoded in place.
    for (unsigned i = wire->count; i-- > 0;) {
        panel_config_read_page(&out->pages[i], wire, i);
    }
    memmove(out, wire, offsetof(panel_config, pages));
    out->version = PANEL_SCHEMA;
    return true;
}

uint8_t panel_page_number(uint8_t requested, uint8_t count) {
    return requested && requested <= count ? requested : 1;
}

uint8_t panel_page_step(uint8_t page, uint8_t count, uint8_t action) {
    if (action == PANEL_NEXT) return page == count ? 1 : page + 1;
    if (action == PANEL_PREVIOUS) return page == 1 ? count : page - 1;
    return page;
}

panel_config_action panel_config_button_update(panel_config_button *button, bool down, int64_t now) {
    const int64_t min_press = 50000, double_click = 500000, wifi_hold = 5000000, reset_hold = 10000000;
    const int64_t diagnostics_duration = 60000000;
    if (down && !button->pressed_at) button->pressed_at = now;
    const int64_t held = button->pressed_at ? now - button->pressed_at : 0;
    const panel_config_action action = held >= reset_hold ? CONFIG_BUTTON_FACTORY_RESET :
        held >= wifi_hold ? CONFIG_BUTTON_WIFI : CONFIG_BUTTON_IDLE;
    if (action != CONFIG_BUTTON_IDLE) {
        const panel_config_action changed = action != button->hold_action ? action : CONFIG_BUTTON_IDLE;
        if (down) {
            button->hold_action = action;
            button->tap_at = 0;
            button->diagnostics_until = 0;
        } else {
            *button = (panel_config_button){0};
        }
        return changed;
    }
    if (down) return CONFIG_BUTTON_IDLE;
    if (held >= min_press) {
        if (button->tap_at && now - button->tap_at <= double_click) {
            *button = (panel_config_button){0};
            return CONFIG_BUTTON_PAIR;
        }
        button->tap_at = now;
    }
    button->pressed_at = 0;
    if (button->tap_at && now - button->tap_at > double_click) {
        button->tap_at = 0;
        button->diagnostics_until = button->diagnostics_until > now ? 0 : now + diagnostics_duration;
    }
    return CONFIG_BUTTON_IDLE;
}

void panel_confirmation_open(panel_confirmation *prompt, panel_config_action action, int64_t now) {
    *prompt = (panel_confirmation){.action=action, .deadline=now + PANEL_CONFIRMATION_TIMEOUT_US};
}

bool panel_confirmation_expire(panel_confirmation *prompt, int64_t now) {
    if (prompt->action == CONFIG_BUTTON_IDLE || now < prompt->deadline) return false;
    *prompt = (panel_confirmation){0};
    return true;
}

panel_config_action panel_confirmation_choose(panel_confirmation *prompt, bool yes, bool config_down, int64_t now) {
    if (config_down || panel_confirmation_expire(prompt, now) || !prompt->displayed) return CONFIG_BUTTON_IDLE;
    const panel_config_action action = yes ? prompt->action : CONFIG_BUTTON_IDLE;
    *prompt = (panel_confirmation){0};
    return action;
}

void panel_click_expire(panel_click *click, uint8_t button, uint32_t now, panel_emit emit) {
    if (click->held) {
        if (click->count && !click->long_sent && (int32_t)(now - click->last_down) >= PANEL_LONG_MS) {
            click->long_sent = true;
            click->count = 0;
            click->repeat_at = now + PANEL_REPEAT_MS;
            emit(click->page, button, PANEL_LONG);
        } else if (click->long_sent && (int32_t)(now - click->repeat_at) >= 0) {
            click->repeat_at = now + PANEL_REPEAT_MS;
            emit(click->page, button, PANEL_REPEAT);
        }
        return;
    }
    if (click->count && (int32_t)(now - click->last_down) > PANEL_CLICK_MS) {
        emit(click->page, button, click->count == 1 ? PANEL_SINGLE : PANEL_DOUBLE);
        click->count = 0;
    }
}

bool panel_click_edge(panel_click *click, uint8_t button, uint8_t page,
                      uint32_t now, bool down, panel_emit emit) {
    if (down || !click->long_sent) panel_click_expire(click, button, now, emit);
    if (down == click->held) return false;
    click->held = down;
    if (!down) {
        click->long_sent = false;
        emit(click->page, button, PANEL_UP);
        panel_click_expire(click, button, now, emit);
        return false;
    }

    const bool first = click->count == 0;
    if (first) click->page = page;
    click->last_down = now;
    ++click->count;
    emit(click->page, button, PANEL_DOWN);
    // A down action may change views and cancel the click while handling the edge.
    if (click->count == 3) {
        emit(click->page, button, PANEL_TRIPLE);
        click->count = 0;
    }
    return first;
}
