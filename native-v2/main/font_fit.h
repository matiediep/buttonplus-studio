#pragma once

#include <stdbool.h>

#include <stdint.h>
#include <stddef.h>

// Coordinates are relative to a text box. The right and bottom are exclusive.
typedef struct {
    uint16_t left, top, right, bottom;
} font_rect;

typedef enum {
    FONT_ALIGN_DEFAULT = 0, FONT_ALIGN_LEFT, FONT_ALIGN_CENTER, FONT_ALIGN_RIGHT,
    FONT_HORIZONTAL_MASK = 3, FONT_ALIGN_TOP = 4, FONT_ALIGN_BOTTOM = 8
} font_alignment;

font_rect font_rect_union(font_rect a, font_rect b);

typedef struct {
    unsigned width, height, pixel_height;
    uint8_t *alpha;
    size_t peak_bytes;
    font_rect ink;
} font_mask;

// Set once, before the display workers start. The caller retains both buffers.
void font_fit_use_hints(const unsigned char *ttf, const uint8_t *data, size_t bytes);
// Fits an extended Studio text field into its original rectangle.
int font_fit_layout(font_mask *mask,const unsigned char *ttf,const char *text,unsigned width,
                    unsigned height,unsigned size,font_alignment alignment,uint16_t fit);
int font_fit_render(font_mask *mask, const unsigned char *ttf, const char *text,
                    unsigned width, unsigned height);
int font_fit_render_left(font_mask *mask, const unsigned char *ttf, const char *text,
                         unsigned width, unsigned height, unsigned max_size);
int font_fit_render_size(font_mask *mask, const unsigned char *ttf, const char *text,
                         unsigned width, unsigned height, unsigned size);
int font_fit_render_size_left(font_mask *mask, const unsigned char *ttf, const char *text,
                              unsigned width, unsigned height, unsigned size);
int font_fit_render_size_aligned(font_mask *mask, const unsigned char *ttf, const char *text,
                                 unsigned width, unsigned height, unsigned size, font_alignment alignment);
int font_fit_render_clock(font_mask *mask, const unsigned char *ttf, const char *text,
                          unsigned width, unsigned height, unsigned size, font_alignment alignment,
                          uint16_t hidden_glyphs);
int font_fit_render_scroll(font_mask *mask, const unsigned char *ttf, const char *text,
                           unsigned width, unsigned height, unsigned size, font_alignment alignment);
int font_fit_render_two_lines(font_mask *mask,const unsigned char *ttf,const char *text,
                              unsigned width,unsigned height,unsigned size,font_alignment alignment);
int font_fit_render_button_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                 unsigned width,unsigned height,unsigned size,unsigned single_line_height,bool truncate);
void font_mask_release(font_mask *mask);

// Renders the two lines of an overview label with left alignment and truncation.
int font_fit_render_overview_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                   unsigned width,unsigned height,unsigned size);

// Renders incident text with fixed baselines and an ellipsis where it exceeds two rows.
int font_fit_render_incident_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                   unsigned width,unsigned height,unsigned size,font_alignment alignment);
