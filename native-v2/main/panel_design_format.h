#pragma once

#include "panel_design.h"

// Private format helpers for the placement component.
// A record borrows its bytes from the design blob.
typedef struct { const uint8_t *data; size_t size; } record;
// Allocate provider records and task handles only for a local service design.
struct local_services {
    record hue,weather;
    struct panel_hue *bridge;
    struct panel_weather *forecast;
};
// Indexes records without copying their payloads.
typedef struct {
    record main_sheets, page_brightness, wifi_auto_reconnect, media_art, local_sensors, page_parts, main_images, favorite_art, core, settings, start_page, home_return, lamp_hold, standby, clock, source, status_lights[PANEL_MAX_PAGES], highlights[PANEL_MAX_PAGES], main[PANEL_MAX_PAGES+1], buttons[PANEL_MAX_PAGES], images[PANEL_MAX_PAGES+1][32], icons[CUSTOM_ICON_COUNT];
    record alternate[DESIGN_ALTERNATE_MAX], context_buttons[DESIGN_ALTERNATE_MAX], screen_actions[PANEL_MAX_PAGES], incidents[PANEL_MAX_PAGES], pin_routes[PANEL_MAX_PAGES], device_lists[PANEL_MAX_PAGES], device_links[PANEL_MAX_PAGES];
    struct local_services *services;
} design_index;

// Reads an unaligned little-endian design integer.
static inline uint32_t design_read_u32(const uint8_t *p) {
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

// Writes an unaligned little-endian design integer.
static inline void design_write_u32(uint8_t *p, uint32_t value) {
    for (unsigned i = 0; i < 4; ++i) p[i] = value >> (8 * i);
}

// Finds a record by its wire identifiers. The result belongs to the design index.
record *panel_design_index_record(design_index *design, uint8_t kind, uint8_t page, uint8_t id);

// Resolves an artwork record in the supplied active index.
const uint8_t *panel_design_index_favorite_art(const design_index *design, unsigned index, unsigned *edge);

// Resolves image and icon references against the candidate while validating, otherwise the active index.
const uint8_t *panel_design_index_main_image(const design_index *design, uint16_t id, size_t *size);
bool panel_design_index_has_icon(const design_index *design, unsigned icon);

// Validates the full wire format and builds an index borrowing from wire.
bool panel_design_validate(const uint8_t *wire, size_t size, design_index *next);

// Expands a staged delta using the active index. Full designs reuse the staged buffer.
esp_err_t panel_design_expand(uint8_t *staged, uint32_t staged_size, design_index *current,
    uint32_t current_token, uint8_t **blob, uint32_t *size);
