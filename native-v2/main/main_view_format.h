#pragma once

#include "main_views.h"

enum { MAIN_VIEW_HEADER_SIZE = 6 };

// Supplies view-specific live behavior while decoding an object. Validation uses no resolver.
typedef struct {
    void (*text)(main_object *object);
    void (*group_badge)(main_object *object);
    const char *(*media_text)(uint16_t value_id);
    void (*context)(main_object *object);
} main_view_value_resolver;

// Reads a two-byte format field in little-endian order.
static inline unsigned main_view_format_u16(const uint8_t *p) { return p[0] | (p[1] << 8); }

// Reads the address of a validated layout, including zero for the shared layer.
static inline uint8_t main_view_format_page(const uint8_t *wire) { return wire[1]; }

// Reads the number of records in a validated layout.
static inline unsigned main_view_format_count(const uint8_t *wire) { return wire[5]; }

// Reads the RGB background from a validated layout header.
static inline panel_rgb main_view_format_background(const uint8_t *wire) {
    return (panel_rgb){wire[2], wire[3], wire[4]};
}

// Points to the first record in a validated layout.
static inline const uint8_t *main_view_format_objects(const uint8_t *wire) {
    return wire + MAIN_VIEW_HEADER_SIZE;
}

// Shared layout v2 carries one visibility bit per page, least significant byte first.
static inline unsigned main_mask_bytes(const uint8_t *wire) { return wire[0] == 2 ? 8 : 2; }

// Read the mask only after the caller validates the remaining record length.
static inline uint64_t main_view_format_read_mask(const uint8_t *wire, const uint8_t **cursor) {
    uint64_t mask = 0;
    for (unsigned i = 0; i < main_mask_bytes(wire); ++i)
        mask |= (uint64_t)*(*cursor)++ << (8 * i);
    return mask;
}

// Returns the encoded object kind without its style flags.
static inline unsigned main_view_format_kind(const uint8_t *record) {
    return record[1] & ~(SHARED_SCALE_FLAG | SHARED_TEXT_ALIGN_MASK |
                        MAIN_TEXT_UNDERLINE_FLAG | SHARED_TEXT_ICON_FLAG);
}

// Identifies the selected placed base view, or zero for a contextual or alternate view.
uint8_t main_views_base_page(void);

bool main_view_format_read_object(const uint8_t **cursor, const uint8_t *end, main_object *out,
    const main_view_value_resolver *values, uint32_t *references);
bool main_view_format_valid_translated(const uint8_t *wire,size_t size,uint8_t pages,uint32_t *references,
    unsigned dx,unsigned dy);
bool main_view_format_valid(const uint8_t *wire, size_t size, uint8_t pages, uint32_t *references);
bool main_view_format_update(const uint8_t *wire, size_t size, uint8_t pages, main_object *object,
    uint8_t *page, const uint8_t **record);
