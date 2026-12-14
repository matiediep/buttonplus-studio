#pragma once

#include <stdint.h>

#include "font_fit.h"
#include "main_view_format.h"

enum { MAIN_STATIC_OBJECTS = 2 * MAIN_VIEW_MAX };

typedef struct {
    uint32_t bits[(MAIN_STATIC_OBJECTS + 31) / 32];
} main_static_mask;

typedef struct {
    main_static_mask baked;
    unsigned count, deferred_count;
    font_rect deferred[MAIN_STATIC_OBJECTS];
} main_static_plan;

// Only literal text, an explicit icon or a fixed image can move into the static layer.
static inline bool main_static_record(const uint8_t *record) {
    const unsigned kind = main_view_format_kind(record);
    return !(record[1] & SHARED_SCALE_FLAG) && (kind == 1 || kind == 2 || kind == 5);
}

// Includes the entire conservative draw bounds, including an extended underline.
static inline font_rect main_static_bounds(const main_object *object) {
    font_rect bounds = {object->x, object->y, object->x + object->width, object->y + object->height};
    if (object->underline)
        bounds = (font_rect){object->underline_x, object->y,
                            object->underline_x + object->underline_width, object->underline_y + 1};
    return bounds;
}

// Finds whether moving an object before a deferred draw would change the layer order.
static inline bool main_static_overlaps(font_rect a, font_rect b) {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Records a fixed object only when it can be drawn ahead of every deferred object.
static inline bool main_static_add(main_static_plan *plan, bool fixed, font_rect bounds) {
    if (plan->count >= MAIN_STATIC_OBJECTS) return false;
    const unsigned index = plan->count++;
    for (unsigned i = 0; fixed && i < plan->deferred_count; ++i)
        if (main_static_overlaps(bounds, plan->deferred[i])) fixed = false;
    if (fixed) plan->baked.bits[index / 32] |= UINT32_C(1) << (index % 32);
    else plan->deferred[plan->deferred_count++] = bounds;
    return fixed;
}

// Looks up the original placed object index, before runtime visibility filtering.
static inline bool main_static_contains(const main_static_mask *mask, unsigned index) {
    return index < MAIN_STATIC_OBJECTS && (mask->bits[index / 32] & (UINT32_C(1) << (index % 32)));
}
