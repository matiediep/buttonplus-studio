#pragma once
#include <stdbool.h>
#include "font_fit.h"

// A free canvas also overwrites pixels outside the demo's cached ink bounds.
// Keep invalidation until a complete replacement succeeds.
typedef struct {
    bool free_canvas_painted;
    unsigned footer_generation;
} main_refresh_state;
static inline void main_refresh_free_canvas(main_refresh_state *state) {
    state->free_canvas_painted = true;
    ++state->footer_generation;
}
static inline font_rect main_refresh_scene_window(const main_refresh_state *state,
                                                  font_rect previous, font_rect next,
                                                  unsigned width, unsigned height) {
    return state->free_canvas_painted ? (font_rect){0,0,width,height} : font_rect_union(previous,next);
}
