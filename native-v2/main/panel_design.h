#pragma once

#include "esp_err.h"
#include "panel_model.h"
#include <stddef.h>
#include <stdint.h>
#include <stdbool.h>

enum { DESIGN_CORE = 1, DESIGN_MAIN, DESIGN_BUTTONS, DESIGN_IMAGE, DESIGN_SETTINGS, DESIGN_CUSTOM_ICON, DESIGN_STANDBY, DESIGN_SOURCE, DESIGN_HIGHLIGHTS, /* 10 retired */ DESIGN_CLOCK = 11, DESIGN_ALTERNATE_MAIN, DESIGN_SCREEN_ACTIONS, DESIGN_CONTEXT_BUTTONS, DESIGN_DEVICE_LIST, DESIGN_DEVICE_LINKS, DESIGN_START_PAGE, DESIGN_LAMP_HOLD, DESIGN_HOME_RETURN, DESIGN_FAVORITE_ART, DESIGN_MAIN_IMAGES, DESIGN_PAGE_PARTS, DESIGN_INCIDENTS, DESIGN_LOCAL_SENSORS, DESIGN_PIN_ROUTES, DESIGN_HUE, DESIGN_WEATHER, DESIGN_MEDIA_ART, DESIGN_WIFI_AUTO_RECONNECT, DESIGN_STATUS_LIGHTS, DESIGN_PAGE_BRIGHTNESS, DESIGN_MAIN_SHEETS };
void panel_design_services_tick(bool online);
bool panel_design_hue_input(uint8_t page,uint16_t index,uint8_t code);
enum { FAVORITE_ART_EDGE = 56, FAVORITE_LARGE_ART_EDGE = 80, FAVORITE_ART_BYTES = FAVORITE_ART_EDGE * FAVORITE_ART_EDGE * 2, FAVORITE_ART_MAX = 64 };
enum { DESIGN_ALTERNATE_MAX = 100, DESIGN_SCREEN_GESTURES = 4, DESIGN_ROUTE_PAGE = 0x80 };
enum { DESIGN_SCREEN_ROUTE_BYTES = 32, DESIGN_SCREEN_LED_BYTES = 33,
       DESIGN_VALUE_LED_BYTES = 5, DESIGN_SCREEN_VALUE_LED_BYTES = 33 + 8 * DESIGN_VALUE_LED_BYTES };
static inline unsigned design_screen_button_count(size_t size) {
    if (size == DESIGN_SCREEN_ROUTE_BYTES || size == DESIGN_SCREEN_LED_BYTES || size == DESIGN_SCREEN_VALUE_LED_BYTES)
        return PANEL_LEGACY_BUTTONS;
    const unsigned routes = PANEL_BUTTON_COUNT * DESIGN_SCREEN_GESTURES;
    return size == routes || size == routes + 2 || size == routes + 2 + PANEL_BUTTON_COUNT * DESIGN_VALUE_LED_BYTES ?
        PANEL_BUTTON_COUNT : 0;
}
static inline unsigned design_link_stride(size_t size) {
    if (size == PANEL_LEGACY_BUTTONS * 2) return 2;
    // Both the legacy wide and extended formats use 3-byte links.
    return size == PANEL_LEGACY_BUTTONS * 3 || size == PANEL_BUTTON_COUNT * 3 ? 3 : 0;
}
static inline unsigned design_button_mask(const uint8_t *data, size_t size) {
    return data && size ? data[0] | (size > 1 ? (unsigned)data[1] << 8 : 0) : 0;
}
enum { DESIGN_PARTS_UNAVAILABLE = 0x80, DESIGN_PARTS_MASK = (1u << PANEL_SLOT_COUNT) - 1,
       DESIGN_ROUTE_PARTS = 0xc0, DESIGN_ROUTE_PREVIOUS = 0xfa, DESIGN_ROUTE_NEXT = 0xfb };
enum { DESIGN_ROUTE_BACK = DESIGN_ROUTE_PAGE, DESIGN_ROUTE_HOME = 0xfe, DESIGN_ROUTE_BASE = 0xff };
// Preserve routes 193..249 and use the gap after alternate 100 for parts 58..64.
static inline uint8_t design_parts_target(uint8_t route) {
    if (route > DESIGN_ROUTE_PARTS && route < DESIGN_ROUTE_PREVIOUS) return route - DESIGN_ROUTE_PARTS;
    return route >= 101 && route <= 107 ? route - 43 : 0;
}
enum { DESIGN_MAIN_IMAGE_FIRST = 256 };
enum { DESIGN_MAX_BYTES = 1536 * 1024, DESIGN_LEGACY_MAX_BYTES = 508000 - 4 };
enum { CUSTOM_ICON_BASE = 224, CUSTOM_ICON_COUNT = 16, CUSTOM_ICON_SVG_BYTES = 16 * 1024,
       CUSTOM_ICON_NAME_BYTES = 80, CUSTOM_ICON_HEADER = 33 };

esp_err_t panel_design_init(void);
bool panel_design_active(void);
uint32_t panel_design_token(void);
uint8_t panel_design_start_page(void);
uint8_t panel_design_page_parts(uint8_t page);
esp_err_t panel_design_copy_source(uint8_t **data, size_t *size);
const uint8_t *panel_design_main_image(uint16_t id, size_t *size);
const uint8_t *panel_design_favorite_art(unsigned index, unsigned *edge);
const uint8_t *panel_design_record(uint8_t kind, uint8_t page, uint8_t id, size_t *size);
/* Returns a stable upload error code, or NULL after taking ownership. */
const char *panel_design_stage_bulk(uint8_t **body, size_t size);
esp_err_t panel_design_chunk(const uint8_t *data, size_t size, uint32_t *received);
/* Takes ownership of the token-prefixed blob on success. */
esp_err_t panel_design_commit(const uint8_t *data, size_t size);
void panel_design_status(uint8_t status[8]);

void panel_design_tick(bool connected);
esp_err_t panel_design_save_levels(const panel_config *config, bool auto_dim);

bool panel_design_custom_icon_valid(unsigned icon);
const char *panel_design_custom_svg(unsigned icon);
esp_err_t panel_design_copy_icons(uint8_t **data, size_t *size);

/* A versioned editor archive travels atomically with the executable design. */

