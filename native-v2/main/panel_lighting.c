#include "status_lights.h"
#include "panel_runtime.h"
#include "panel_pin.h"
#include "ambient_light.h"
#include "button_views.h"
#include "led_probe.h"
#include "main_views.h"
#include "panel_design.h"
#include "shared_values.h"
#include "startup_lights.h"
#include "esp_log.h"

#include <string.h>

#define AUTO_DIM_KEY "auto_dim"
#define REAR_LIGHTING_KEY "rear_light"

static const char *const TAG = "panel";
static uint32_t pulse_started[PANEL_BUTTON_COUNT];
static uint8_t flashing[PANEL_BUTTON_COUNT], pulse_page[PANEL_BUTTON_COUNT];
static bool screen_flashing[PANEL_BUTTON_COUNT];
static panel_rgb pulse_colors[PANEL_BUTTON_COUNT];

static bool sleeping, wifi_setup;
static uint8_t main_level = UINT8_MAX, mini_level = UINT8_MAX;
static bool rear_overridden, lights_dirty = true;
static bool auto_dim;
static panel_rgb rear_color;
static panel_rear_lighting rear_lighting = {.color = {255, 222, 171}, .percent = 25};
static uint8_t rear_level;
static bool first_page_visible;
static uint16_t startup_buttons;
static uint32_t startup_lights_at;

// Collect installed RGB pairs in physical top-to-bottom order.
static uint16_t connected_buttons(void) {
    uint16_t buttons = 0;
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        const bp_module_type type = hardware_module_type(slot);
        if (bp_rgb_count(type))
            buttons |= 3u << (2 * slot);
    }
    return buttons;
}

// Initialises the start animation for modules with RGB lighting.
void panel_core_startup_lights(uint32_t end) {
    startup_lights_at = end - STARTUP_LIGHTS_MS;
    startup_buttons = connected_buttons();
}

// Cancels the start animation and blacks out its LEDs.
void panel_core_cancel_startup_lights(void) {
    if (!startup_buttons) return;
    startup_buttons = 0;
    const esp_err_t error = led_probe_blackout();
    if (error != ESP_OK) ESP_LOGW(TAG, "Startup lights blackout: %s", esp_err_to_name(error));
}

// Allows full lighting after the first page was drawn.
void panel_core_finish_startup(void) {
    first_page_visible = true;
    lights_dirty = true;
}

// Applies the loaded design’s automatic dimming flag.
void panel_core_apply_design_dim(bool enabled) { auto_dim = enabled; }

// Validates and persists the rear lighting mode.
esp_err_t panel_core_set_rear_lighting(const panel_rear_lighting *next) {
    if (!panel_rear_lighting_valid(next)) return ESP_ERR_INVALID_ARG;
    if (!memcmp(next, &rear_lighting, sizeof(*next))) return ESP_OK;
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(panel_runtime_partition(), PANEL_NAMESPACE, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_blob(handle, REAR_LIGHTING_KEY, next, sizeof(*next));
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK) {
        rear_lighting = *next;
        rear_overridden = false;
        lights_dirty = true;
    }
    return error;
}

// Encodes rear lighting preferences and current output level.
void panel_core_rear_lighting_state(uint8_t state[6]) {
    memcpy(state, &rear_lighting, sizeof(rear_lighting));
    state[5] = rear_level;
}

// Overrides the rear colour temporarily.
void panel_core_rear(panel_rgb color) {
    rear_color = color;
    rear_overridden = true;
    lights_dirty = true;
}

// Returns the configured front LED intensity for the active page.
unsigned panel_core_front(void) {
    return panel_runtime_active_page()->front_percent;
}

// Persists the selected display brightness and rolls back a failed save.
esp_err_t panel_core_set_brightness(bool main_screen, uint8_t percent) {
    if (percent > 100) return ESP_ERR_INVALID_ARG;
    panel_page *page = panel_runtime_active_page();
    uint8_t *value = main_screen ? &page->main_percent : &page->mini_percent;
    const uint8_t previous = *value;
    if (previous == percent) return ESP_OK;

    *value = percent;
    const esp_err_t error = panel_runtime_save_levels(auto_dim);
    if (error != ESP_OK) *value = previous;
    return error;
}

// Persists front and rear LED intensity for the current page.
esp_err_t panel_core_set_led_brightness(uint8_t percent) {
    if (percent > 100) return ESP_ERR_INVALID_ARG;
    panel_page *page = panel_runtime_active_page();
    const uint8_t front = page->front_percent, rear = page->rear_percent;
    if (front == percent && rear == percent) return ESP_OK;
    page->front_percent = page->rear_percent = percent;
    const esp_err_t error = panel_runtime_save_levels(auto_dim);
    if (error == ESP_OK) {
        lights_dirty = true;
    } else {
        page->front_percent = front;
        page->rear_percent = rear;
    }
    return error;
}

// Persists the automatic dimming flag through the active storage route.
esp_err_t panel_core_set_auto_dim(bool enabled) {
    if (auto_dim == enabled) return ESP_OK;
    if (panel_design_active()) {
        const esp_err_t error = panel_design_save_levels(panel_core_config(), enabled);
        if (error == ESP_OK) auto_dim = enabled;
        return error;
    }
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(panel_runtime_partition(), PANEL_NAMESPACE, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_u8(handle, AUTO_DIM_KEY, enabled);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK) auto_dim = enabled;
    return error;
}

// Encodes the dimming flag and applied backlight levels.
void panel_core_dim_state(uint8_t state[3]) {
    state[0] = auto_dim;
    state[1] = main_level <= 100 ? main_level : 0;
    state[2] = mini_level <= 100 ? mini_level : 0;
}

// Scales configured brightness while keeping a nonzero level visible.
static uint8_t scaled_backlight(unsigned configured, unsigned scale) {
    const unsigned level = (configured * scale + 50) / 100;
    return configured && !level ? 1 : level;
}

// Sets front intensity for a panel without custom configuration.
esp_err_t panel_core_legacy_front(unsigned percent) {
    if (panel_core_has_config()) return ESP_ERR_INVALID_STATE;
    panel_runtime_active_page()->front_percent = percent;
    lights_dirty = true;
    return ESP_OK;
}

// Looks up the configured colour and display pulse for one button.
static bool button_highlight(unsigned button, panel_rgb *color, bool *screen) {
    if (button < 3 || button > PANEL_BUTTON_COUNT) return false;
    size_t size;
    const uint8_t *data = panel_design_record(DESIGN_HIGHLIGHTS, panel_core_button_page(panel_core_page(),button), 0, &size);
    const unsigned offset = (button - 3) * 4;
    if (!data || size < offset + 4 || !(data[offset] & 1)) return false;
    *color = (panel_rgb){data[offset+1], data[offset+2], data[offset+3]};
    *screen = (data[offset] & 2) != 0;
    return true;
}

// Returns the colour of the current screen pulse, if any.
bool panel_core_screen_highlight(unsigned button, panel_rgb *color) {
    if (!button || button > PANEL_BUTTON_COUNT) return false;
    const unsigned b = button - 1;
    if (!flashing[b] || !screen_flashing[b] || pulse_page[b] != panel_core_page() || sleeping) return false;
    *color = pulse_colors[b];
    return true;
}

// Controls the temporary Wi-Fi setup lighting override.
void panel_core_set_wifi_setup(bool enabled) {
    if (wifi_setup == enabled) return;
    wifi_setup = enabled;
    lights_dirty = true;
}

// Applies the sleep lighting state and cancels pending input.
void panel_core_set_sleep(bool enabled) {
    if (sleeping == enabled) return;
    sleeping = enabled;
    lights_dirty = true;
    panel_core_cancel_clicks();
}

// Restores the existing lighting keys from the panel configuration namespace.
void panel_lights_load(nvs_handle_t handle) {
    uint8_t enabled;
    if (nvs_get_u8(handle, AUTO_DIM_KEY, &enabled) == ESP_OK) auto_dim = enabled == 1;
    panel_rear_lighting saved;
    size_t size = sizeof(saved);
    if (nvs_get_blob(handle, REAR_LIGHTING_KEY, &saved, &size) == ESP_OK &&
            size == sizeof(saved) && panel_rear_lighting_valid(&saved))
        rear_lighting = saved;
}

// Requests a fresh render on the next supervisor tick.
void panel_lights_mark_dirty(void) { lights_dirty = true; }

// Removes transient rear colour so the page's configured colour can resume.
void panel_lights_clear_override(void) { rear_overridden = false; }

// Marks the button views dirty if a cancelled pulse affected a screen.
void panel_lights_invalidate_highlights(void) {
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b)
        if (flashing[b] && screen_flashing[b]) { button_views_highlight_changed(); break; }
}

// Clears all active pulses without modifying button state.
void panel_lights_clear_pulses(void) { memset(flashing, 0, sizeof(flashing)); }

// Cancels a pulse and refreshes the screen when a module switches partial pages.
void panel_lights_clear_part_pulse(unsigned b) {
    if (screen_flashing[b]) button_views_highlight_changed();
    flashing[b] = 0;
}


// Applies the configured local pulse after interpreting a physical button-down edge.
void panel_lights_button_down(uint8_t button, uint8_t origin, uint8_t flags, uint32_t now) {
    const unsigned b = button - 1;
    bool on;
    const bool toggle = !(flags & 3) && button_views_state(panel_core_button_page(origin,button), button, &on) == ESP_OK;
    panel_rgb pulse = panel_core_config()->pulse;
    bool screen = false;
    const bool configured = button_highlight(button, &pulse, &screen);
    if (toggle && !configured) {
        // Keep the current state visible until single/double/triple is known.
        flashing[b] = 0;
    } else if (flags & (PANEL_FLASH_FRONT | PANEL_FLASH_REAR)) {
        flashing[b] = flags;
        pulse_started[b] = now;
        pulse_page[b] = panel_core_page();
        pulse_colors[b] = pulse;
        screen_flashing[b] = screen;
        if (screen) button_views_highlight_changed();
        lights_dirty = true;
    }
}

// Renders the sleeping backlight and LEDs before the supervisor proceeds to awake work.
bool panel_lights_render_sleep(void) {
    if (!sleeping) return false;
    if (main_level != 12 && hardware_set_backlight(true, 12) == ESP_OK) main_level = 12;
    if (mini_level != 0 && hardware_set_backlight(false, 0) == ESP_OK) mini_level = 0;
    if (lights_dirty && led_probe_blackout() == ESP_OK) lights_dirty = false;
    return true;
}

// Ends an elapsed pulse after processing the corresponding button's gesture.
void panel_lights_expire_pulse(unsigned b, uint32_t now) {
    if (flashing[b] && (int32_t)(now - pulse_started[b]) >= PANEL_PULSE_MS) {
        if (screen_flashing[b]) button_views_highlight_changed();
        flashing[b] = 0;
        lights_dirty = true;
    }
}

static uint16_t attention_buttons;

// Light one connected pair at a time, then leave a dark step before repeating.
static void render_attention(panel_page *frame, uint32_t now) {
    static uint32_t started;
    static unsigned previous;
    if (!attention_buttons) {
        attention_buttons = connected_buttons();
        started = now;
        previous = PANEL_SLOT_COUNT + 1;
    }
    const unsigned step = (now - started) / 180u % (__builtin_popcount(attention_buttons) / 2 + 1);
    if (step == previous) return;
    unsigned row = 0;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; b += 2) {
        const bool on = (attention_buttons & (1u << b)) && row++ == step;
        const panel_rgb color = {on ? 255 : 0, 0, 0};
        for (unsigned side = b; side < b + 2; ++side)
            frame->buttons[side].front = frame->buttons[side].rear = color;
    }
    frame->front_percent = frame->rear_percent = 100;
    const uint8_t no_flash[PANEL_BUTTON_COUNT] = {0};
    if (led_probe_render(frame, panel_core_config()->pulse, no_flash, NULL) == ESP_OK)
        previous = step;
}

// Compose live page and backlight settings before applying temporary LED effects.
void panel_lights_render(uint32_t now) {
    const uint8_t page_number = panel_core_page();
    static unsigned views_generation;
    const unsigned current_generation = button_views_select(page_number);
    if (views_generation != current_generation) {
        views_generation = current_generation;
        lights_dirty = true;
    }
    panel_page effective = *panel_runtime_active_page();
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b)
        effective.buttons[b] = *panel_runtime_visible_button(page_number,b+1);
    if (rear_overridden)
        for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) effective.buttons[b].rear = rear_color;
    button_views_apply_leds(page_number, &effective);
    panel_device_apply_leds(&effective);
    // Resolve the visible sheet before temporary press and system overrides.
    static panel_rgb previous[PANEL_BUTTON_COUNT];
    const uint8_t *table = NULL;
    uint8_t owner = 0;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        const uint8_t source = panel_core_button_page(page_number, b+1);
        if (owner != source) {
            size_t size;
            owner = source;
            table = panel_design_record(DESIGN_STATUS_LIGHTS, owner, 0, &size);
        }
        if (!table) continue;
        const unsigned offset = status_light_offset(table, b);
        if (!offset) continue;
        const uint8_t *rule = table + offset;
        const panel_rgb color = status_light_color(rule, shared_value_get(rule[0]));
        if (memcmp(&previous[b], &color, sizeof color)) lights_dirty = true;
        previous[b] = effective.buttons[b].front = color;
    }
    uint8_t led_flashing[PANEL_BUTTON_COUNT];
    memcpy(led_flashing, flashing, sizeof(led_flashing));
    for (unsigned b = 2; b < PANEL_BUTTON_COUNT; ++b) {
        panel_rgb ignored; bool screen;
        if (!flashing[b] || !button_highlight(b + 1, &ignored, &screen)) continue;
        if (flashing[b] & PANEL_FLASH_FRONT) effective.buttons[b].front = pulse_colors[b];
        if (flashing[b] & PANEL_FLASH_REAR) effective.buttons[b].rear = pulse_colors[b];
        led_flashing[b] = 0;
    }
    size_t action_size;
    const uint8_t *actions = panel_design_record(DESIGN_SCREEN_ACTIONS, page_number, 0, &action_size);
    const unsigned action_buttons = design_screen_button_count(action_size);
    const unsigned route_bytes = action_buttons * DESIGN_SCREEN_GESTURES;
    const unsigned mask_bytes = action_buttons > PANEL_LEGACY_BUTTONS ? 2 : 1;
    if (actions && action_size > route_bytes) {
        const uint8_t alternate = main_views_alternate();
        const uint8_t selected = alternate ? alternate : DESIGN_ROUTE_BASE;
        const unsigned mask = design_button_mask(actions + route_bytes, mask_bytes);
        for (unsigned b = 0; b < action_buttons; ++b) {
            if (!(mask & (1u << b))) continue;
            const uint8_t *routes = actions + b * DESIGN_SCREEN_GESTURES;
            effective.buttons[b].front = memchr(routes, selected, DESIGN_SCREEN_GESTURES) ?
                panel_runtime_active_page()->buttons[b].front : (panel_rgb){0};
            led_flashing[b] &= ~PANEL_FLASH_FRONT;
        }
    }
    static uint16_t previous_value_leds;
    uint16_t value_leds = 0;
    if (actions && action_size > route_bytes + mask_bytes) {
        for (unsigned b = 0; b < action_buttons; ++b) {
            const uint8_t *rule = actions + route_bytes + mask_bytes + b * DESIGN_VALUE_LED_BYTES;
            const uint16_t id = rule[0] | ((uint16_t)rule[1] << 8);
            if (!id) continue;
            const char *value = shared_value_get(id);
            const bool on = value && strcmp(value, "true") == 0;
            effective.buttons[b].front = on ? (panel_rgb){rule[2], rule[3], rule[4]} : (panel_rgb){0};
            if (on) value_leds |= 1u << b;
            led_flashing[b] &= ~PANEL_FLASH_FRONT;
        }
    }
    if (value_leds != previous_value_leds) {
        previous_value_leds = value_leds;
        lights_dirty = true;
    }
    if (wifi_setup && panel_core_has_config()) {
        effective.front_percent = 35;
        effective.rear_percent = 25;
        for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
            effective.buttons[b].front = PANEL_WIFI_SETUP_BLUE;
            effective.buttons[b].rear = PANEL_WIFI_SETUP_BLUE;
        }
        memset(led_flashing, 0, sizeof(led_flashing));
    }
    const bool fixed_rear = !wifi_setup && rear_lighting.mode != PANEL_REAR_PER_BUTTON;
    const uint8_t level = fixed_rear ? panel_rear_lighting_level(&rear_lighting, ambient_light_scale()) :
        effective.rear_percent;
    if (rear_level != level) {
        rear_level = level;
        lights_dirty = true;
    }
    effective.rear_percent = level;
    const panel_page *page = &effective;
    // Override only the rendered backlights. Stored levels and LED control stay independent.
    size_t count;
    const uint8_t *levels = panel_design_record(DESIGN_PAGE_BRIGHTNESS, 0, 0, &count);
    const uint8_t fixed = levels && page_number && page_number <= count ? levels[page_number - 1] : 0;
    if (fixed) effective.main_percent = effective.mini_percent = fixed - 1;
    const unsigned scale = !fixed && auto_dim ? ambient_light_scale() : 100;
    const uint8_t main = scaled_backlight(page->main_percent, scale);
    uint8_t mini = first_page_visible ? scaled_backlight(page->mini_percent, scale) : 0;
    if (first_page_visible && wifi_setup) mini = panel_core_has_config() ? 100 : 0;
    if (main_level != main && hardware_set_backlight(true, main) == ESP_OK)
        main_level = main;
    if (mini_level != mini && hardware_set_backlight(false, mini) == ESP_OK)
        mini_level = mini;
    const bool starting = startup_buttons != 0;
    if (starting) {
        const int32_t elapsed = now - startup_lights_at;
        if (elapsed < 0) return;
        panel_page frame;
        if (fixed_rear)
            for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b)
                effective.buttons[b].rear = rear_lighting.color;
        if (startup_lights_frame(page, startup_buttons, elapsed, &frame)) {
            const uint8_t no_flash[PANEL_BUTTON_COUNT] = {0};
            const esp_err_t error = led_probe_render(&frame, panel_core_config()->pulse, no_flash, NULL);
            if (error == ESP_OK) return;
            ESP_LOGW(TAG, "Startup lights: %s", esp_err_to_name(error));
            panel_core_cancel_startup_lights();
            return;
        }
        // Hand off the final colours at the logo deadline, including an exact
        // black frame for a new panel, even if its first page takes longer to draw.
        startup_buttons = 0;
        lights_dirty = true;
    }
    if (panel_pin_attention()) {
        render_attention(&effective, now);
        return;
    }
    if (attention_buttons) {
        attention_buttons = 0;
        lights_dirty = true;
    }
    if ((!first_page_visible && !starting) || !lights_dirty) return;
    const esp_err_t error = led_probe_render(page, panel_core_config()->pulse, led_flashing, fixed_rear ? &rear_lighting.color : NULL);
    if (error != ESP_OK) ESP_LOGW(TAG, "LED output: %s", esp_err_to_name(error));
    lights_dirty = error != ESP_OK;
}
