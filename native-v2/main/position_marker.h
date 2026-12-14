#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

static inline bool position_marker_read(const char *text, unsigned *position) {
    if (!text || !*text) return false;
    unsigned value = 0;
    while (*text) {
        if (*text < '0' || *text > '9') return false;
        value = value * 10 + (unsigned)(*text++ - '0');
        if (value > 1000) return false;
    }
    *position = value;
    return true;
}

static inline void day_marker_draw(uint16_t *frame, unsigned stride, unsigned left, unsigned top,
        unsigned width, unsigned height, const char *text, uint16_t color) {
    unsigned position;
    if (!width || !height || !position_marker_read(text, &position)) return;
    const unsigned x = left + ((width - 1) * position + 500) / 1000;
    for (unsigned y = top; y < top + height; ++y)
        frame[y * stride + x] = color;
}

static inline void position_marker_draw(uint16_t *frame, unsigned stride, unsigned left, unsigned top,
        unsigned width, unsigned height, const char *text, uint16_t color) {
    unsigned position;
    if (!width || !height || !position_marker_read(text, &position)) return;
    const unsigned edge = width - 1, margin = (edge + 20) / 40;
    const unsigned center = margin + ((edge - 2 * margin) * position + 500) / 1000;
    const unsigned depth = (height * 7 + 5) / 10;
    const unsigned half = depth < margin ? depth : margin;
    for (unsigned y = 0; y < height; ++y) {
        const unsigned radius = (half * (2 * y + 1)) / (2 * height);
        uint16_t *row = frame + (top + y) * stride + left;
        for (unsigned x = center - radius; x <= center + radius; ++x) row[x] = color;
    }
}
