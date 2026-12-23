#include "panel_runtime.h"
#include "ambient_light.h"
#include "button_views.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_memory_utils.h"
#include "panel_design.h"
#include "panel_temperature.h"

#include <string.h>

#define PANEL_KEY "pages"

static const char *const TAG = "panel";
static const char *partition;
static panel_config *config;

static bool custom;

// Returns the mutable settings of the current whole-panel page.
panel_page *panel_runtime_active_page(void) {
    return &config->pages[panel_core_page() - 1];
}

// Loads existing panel configuration and lighting defaults on startup.
esp_err_t panel_core_init(const char *store, unsigned legacy_front) {
    config = heap_caps_calloc_prefer(1, sizeof(*config), 2,
                                    MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
    if (!config) return ESP_ERR_NO_MEM;
    ESP_LOGI(TAG, "Page config: %u bytes in %s", (unsigned)sizeof(*config),
             esp_ptr_external_ram(config) ? "PSRAM" : "internal RAM");
    partition = store;
    nvs_handle_t handle;
    if (nvs_open_from_partition(partition, PANEL_NAMESPACE, NVS_READONLY, &handle) == ESP_OK) {
        panel_lights_load(handle);
        size_t size = sizeof(*config);
        const esp_err_t error = nvs_get_blob(handle, PANEL_KEY, config, &size);
        nvs_close(handle);
        custom = error == ESP_OK && panel_config_decode(config, config, size);
        if (custom) return ESP_OK;
    }
    config->version = PANEL_SCHEMA;
    config->count = 1;
    config->pulse = (panel_rgb){255, 255, 255};
    *panel_runtime_active_page() = (panel_page){
        .front_percent = legacy_front, .rear_percent = 25, .main_percent = 90, .mini_percent = 50,
    };
    return ESP_OK;
}

// Returns the active panel settings as a read-only view.
const panel_config *panel_core_config(void) {
    return config;
}

// Reports whether custom panel settings are active.
bool panel_core_has_config(void) {
    return custom;
}

// Stores legacy page settings through the current NVS namespace.
static esp_err_t save_panel_config(const panel_config *next, size_t size) {
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(partition, PANEL_NAMESPACE, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_blob(handle, PANEL_KEY, next, size);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    return error;
}

// Applies placed design settings and resets page and input state.
void panel_core_apply_design(const panel_config *next, size_t size) {
    if (!panel_config_decode(config, next, size)) return;
    custom = true;
    panel_navigation_reset(panel_page_number(panel_core_page(), config->count));
    panel_lights_clear_override();
    panel_lights_clear_pulses();
    panel_buttons_reset_clicks();
    panel_lights_mark_dirty();
}

// Validates and saves legacy panel settings before replacing active state.
esp_err_t panel_core_save(const panel_config *next, size_t size) {
    if (panel_design_active()) return ESP_ERR_INVALID_STATE;
    if (!panel_config_valid(next, size)) return ESP_ERR_INVALID_ARG;
    bool same = custom && next->count == config->count &&
        !memcmp(&config->pulse, &next->pulse, sizeof(config->pulse));
    for (unsigned page = 1; page <= next->count; ++page) {
        panel_page decoded;
        panel_config_read_page(&decoded, next, page - 1);
        same = same && !memcmp(&config->pages[page - 1], &decoded, sizeof(decoded));
        uint16_t mask = 0, states = 0;
        button_views_states(page, &mask, &states);
        for (unsigned i = 0; i < VIEW_COUNT; ++i)
            if ((mask & (1u << i)) && (decoded.buttons[i + VIEW_FIRST_BUTTON - 1].flags & 3))
                return ESP_ERR_INVALID_ARG;
    }
    if (same) return ESP_OK;
    const esp_err_t error = save_panel_config(next, size);
    if (error != ESP_OK) return error;

    panel_config_decode(config, next, size);
    custom = true;
    panel_navigation_reset(1);
    panel_lights_clear_override();
    panel_lights_clear_pulses();
    panel_lights_mark_dirty();
    return ESP_OK;
}

// Returns the effective button settings after applying the module’s page.
const panel_button_config *panel_runtime_visible_button(uint8_t page, uint8_t button) {
    return &config->pages[panel_core_button_page(page,button) - 1].buttons[button - 1];
}

// Returns the established NVS partition for panel settings.
const char *panel_runtime_partition(void) { return partition; }

// Persists brightness with the active design or legacy configuration.
esp_err_t panel_runtime_save_levels(bool auto_dim) {
    const esp_err_t error = panel_design_active() ? panel_design_save_levels(config, auto_dim) :
        save_panel_config(config, panel_config_size(config));
    if (error == ESP_OK) custom = true;
    return error;
}

// Keeps sensor, input, and lighting updates in their existing supervisor order.
void panel_core_tick(uint32_t now, panel_input_emit emit) {
    ambient_light_tick(now);
    panel_temperature_tick(now);
    panel_device_refresh_overview();
    panel_buttons_prepare_tick(now, emit);
    if (panel_lights_render_sleep()) return;
    panel_buttons_tick(now, emit);
    panel_lights_render(now);
}
