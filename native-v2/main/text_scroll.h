#pragma once

#include "font_fit.h"

enum { TEXT_SCROLL_GAP = 28, TEXT_SCROLL_MS_PER_PIXEL = 40, TEXT_SCROLL_PAUSE_MS = 900 };

static inline unsigned text_scroll_offset(unsigned width, unsigned viewport, int64_t elapsed_us) {
    if (width <= viewport) return 0;
    const unsigned cycle = width + TEXT_SCROLL_GAP;
    const unsigned ms = (elapsed_us / 1000) % (TEXT_SCROLL_PAUSE_MS + cycle * TEXT_SCROLL_MS_PER_PIXEL);
    return ms < TEXT_SCROLL_PAUSE_MS ? 0 : (ms - TEXT_SCROLL_PAUSE_MS) / TEXT_SCROLL_MS_PER_PIXEL;
}

// Scroll both color and coverage over the same gap.
static inline uint16_t scroll_color(const font_mask *mask,unsigned x,unsigned y,unsigned offset,uint16_t fg) {
    const unsigned column=(x+offset)%(mask->width+TEXT_SCROLL_GAP);
    return column<mask->width ? font_color(mask,y*mask->width+column,fg) : fg;
}

static inline uint8_t text_scroll_alpha(const font_mask *mask, unsigned x, unsigned y, unsigned offset) {
    const unsigned column = (x + offset) % (mask->width + TEXT_SCROLL_GAP);
    return column < mask->width ? mask->alpha[y * mask->width + column] : 0;
}
