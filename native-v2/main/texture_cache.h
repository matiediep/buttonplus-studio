#pragma once

#include <stdbool.h>
#include <stdint.h>

enum { BUTTON_ICON_SIZE = 24, MAIN_ICON_SIZE = 40 };

bool texture_cache_init(void);
void texture_cache_tick(void);
unsigned texture_icon_count(void);
bool texture_icon_valid(unsigned icon);
void texture_clear_custom(void);
unsigned texture_find_icon(const char *id);

// The destination points at the clipped rectangle. Offsets are local to the icon.
bool texture_draw_icon(unsigned icon, unsigned size, uint16_t foreground,
                       uint16_t *destination, unsigned stride,
                       unsigned x, unsigned y, unsigned width, unsigned height);

// Use the icon alpha mask with one temporary foreground colour, including multicolour icons.
bool texture_draw_icon_highlight(unsigned icon, unsigned size, uint16_t foreground,
                       uint16_t *destination, unsigned stride,
                       unsigned x, unsigned y, unsigned width, unsigned height);
