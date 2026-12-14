#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

static inline uint16_t range_chart_color(uint16_t cool, uint16_t warm, unsigned x, unsigned width) {
    const unsigned r = ((cool >> 11) * (width - x) + (warm >> 11) * x + width / 2) / width;
    const unsigned g = (((cool >> 5 & 63) * (width - x)) + ((warm >> 5 & 63) * x) + width / 2) / width;
    const unsigned b = (((cool & 31) * (width - x)) + ((warm & 31) * x) + width / 2) / width;
    return (r << 11) | (g << 5) | b;
}

// The endpoints are integer thousandths on the same scale as the other rows.
static inline bool range_chart_endpoints(const char *series, unsigned *low, unsigned *high) {
    if (!series || strlen(series) != 9 || *series != 'r') return false;
    *low = *high = 0;
    for (unsigned i = 1; i < 9; ++i) {
        if (series[i] < '0' || series[i] > '9') return false;
        unsigned *endpoint = i <= 4 ? low : high;
        *endpoint = *endpoint * 10 + series[i] - '0';
    }
    return *low <= *high && *high <= 1000;
}

static inline void range_chart_draw(uint16_t *frame, unsigned stride, unsigned left, unsigned top,
        unsigned width, unsigned height, const char *series, uint16_t cool, uint16_t warm, uint16_t track) {
    if (width < 24 || height < 8) return;
    unsigned low, high;
    const bool valid = range_chart_endpoints(series, &low, &high);
    const unsigned start = valid ? (low * (width - 1) + 500) / 1000 : width;
    const unsigned end = valid ? (high * (width - 1) + 500) / 1000 : width;
    for (unsigned y = 1; y + 1 < height; ++y) {
        const bool edge = y == 1 || y + 2 == height;
        for (unsigned x = edge; x < width - edge; ++x) {
            const bool fill = x >= start && x <= end && (!edge || start == end || (x != start && x != end));
            frame[(top + y) * stride + left + x] = fill ? range_chart_color(cool, warm, x, width - 1) : track;
        }
    }
}
