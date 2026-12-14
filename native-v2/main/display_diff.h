#pragma once
#include <stddef.h>
#include <stdint.h>
#include "font_fit.h"

enum { DIFF_TILE_WIDTH=16, DIFF_TILE_HEIGHT=8, DIFF_MAX_WIDTH=320, DIFF_MAX_HEIGHT=240 };
typedef struct {
    unsigned width, height;
    // Followed by one validity bit per pixel. Allocated in PSRAM by the caller.
    uint16_t pixels[];
} display_diff;
// Counts compared and transferred pixels, with phase timings on test firmware.
typedef struct {
    unsigned compared, changed, windows, bytes;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    int64_t compare_us, cache_us, merge_us;
    unsigned base_windows, base_bytes;
#endif
} display_diff_stats;
typedef uint16_t (*display_diff_source)(void *context, unsigned x, unsigned y);
typedef int (*display_diff_write)(void *context, font_rect window);
size_t display_diff_size(unsigned width, unsigned height);
void display_diff_init(display_diff *cache, unsigned width, unsigned height);
void display_diff_invalidate(display_diff *cache);
// Coordinates in logical screen orientation. Source/write run under the display lock.
// Cache advances only after a successful transfer; a failed window becomes unknown.
int display_diff_apply(display_diff *cache, font_rect area, display_diff_source source,
                       display_diff_write write, void *context, display_diff_stats *stats);
// Applies a borrowed RGB565 region whose first pixel is at area's top-left.
int display_diff_apply_pixels(display_diff *cache, font_rect area, const uint16_t *pixels, unsigned stride,
                              display_diff_write write, void *context, display_diff_stats *stats);
// Allows a window to absorb a neighbour only below the extra-pixel budget.
int display_diff_apply_pixels_merged(display_diff *cache, font_rect area, const uint16_t *pixels,
                                     unsigned stride, unsigned merge_budget,
                                     display_diff_write write, void *context, display_diff_stats *stats);
// Replaces the entire frame with one window and records it as the baseline for subsequent small updates.
int display_diff_replace(display_diff *cache, const uint16_t *frame,
                         display_diff_write write, void *context, display_diff_stats *stats);
