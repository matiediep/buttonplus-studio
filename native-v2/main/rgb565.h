#pragma once

#include <stdint.h>

static inline uint16_t blend_rgb565(uint16_t fg, uint16_t bg, unsigned alpha) {
    if (alpha == 0) return bg;
    if (alpha == 255) return fg;
    const unsigned other = 255 - alpha;
    const unsigned r = ((fg >> 11) * alpha + (bg >> 11) * other + 127) / 255;
    const unsigned g = (((fg >> 5) & 63) * alpha + ((bg >> 5) & 63) * other + 127) / 255;
    const unsigned b = ((fg & 31) * alpha + (bg & 31) * other + 127) / 255;
    return (r << 11) | (g << 5) | b;
}
