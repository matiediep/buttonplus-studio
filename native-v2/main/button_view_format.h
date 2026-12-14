#pragma once

#include "button_views.h"

enum { VIEW_TEXT_BYTES = 48 };

typedef struct {
    uint16_t value_id;
    char value[VIEW_TEXT_BYTES + 1];
    panel_rgb color;
} live_front_rule;

typedef struct {
    uint16_t mask, on;
    panel_rgb front[VIEW_COUNT], rear[VIEW_COUNT];
    live_front_rule live_front[VIEW_COUNT];
} button_view_toggle_meta;

// Reads the page address from a layout header of at least two bytes.
static inline uint8_t button_view_format_page(const uint8_t *wire) { return wire[1]; }

// Supplies the active button view's media value and binding ID.
typedef struct {
    const char *(*media_value)(uint16_t id);
    uint16_t (*media_id)(uint16_t id);
} button_view_value_resolver;

bool button_view_format_live_text(const uint8_t *wire, size_t size, char out[VIEW_TEXT_BYTES + 1]);
bool button_view_format_read_object(const uint8_t **cursor, const uint8_t *end, view_object *object,
    const button_view_value_resolver *values, uint32_t *references);
bool button_view_format_decode(const uint8_t *wire, size_t size, button_view *views, uint16_t *text_mask,
    bool *has_objects, uint32_t *references, button_view_toggle_meta *meta,
    uint16_t initialized, const uint16_t *states);
size_t button_view_format_empty(uint8_t page, uint8_t wire[VIEW_WIRE_MAX]);
