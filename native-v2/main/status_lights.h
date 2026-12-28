#pragma once
#include "shared_values.h"
#include <string.h>

// The page index points into the validated, immutable design blob.
static inline unsigned status_light_offset(const uint8_t *table, unsigned button) {
    return table[2*button] | ((unsigned)table[2*button+1] << 8);
}

// Accept only contiguous rules in button order, without aliases or trailing bytes.
static inline bool status_lights_valid(const uint8_t *table, size_t size) {
    size_t pos = 2*PANEL_BUTTON_COUNT;
    if (size <= pos) return false;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        const unsigned offset = status_light_offset(table, b);
        if (!offset) continue;
        if (offset != pos || size-pos < 2 || !table[pos++]) return false;
        const unsigned count = table[pos++];
        if (!count || count > SHARED_MEDIA_MAX) return false;
        for (unsigned i = 0; i < count; ++i) {
            if (pos == size) return false;
            const unsigned length = table[pos++];
            if (!length || length > SHARED_VALUE_BYTES || size-pos < length+3) return false;
            pos += length+3;
        }
    }
    return pos == size;
}

// A missing or unmatched raw value always clears the front light.
static inline panel_rgb status_light_color(const uint8_t *rule, const char *value) {
    if (!value || !*value) return (panel_rgb){0};
    const size_t length = strlen(value);
    const uint8_t *p = rule+2;
    for (unsigned i = 0; i < rule[1]; ++i) {
        const unsigned n = *p++;
        if (n == length && !memcmp(p,value,n)) return (panel_rgb){p[n],p[n+1],p[n+2]};
        p += n+3;
    }
    return (panel_rgb){0};
}
