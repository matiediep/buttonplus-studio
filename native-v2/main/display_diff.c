#include "display_diff.h"
#include <stdbool.h>
#include <string.h>

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
#include "esp_timer.h"
#endif

static uint8_t *known(display_diff *c) { return (uint8_t *)(c->pixels+c->width*c->height); }
size_t display_diff_size(unsigned width,unsigned height) {
    return sizeof(display_diff)+width*height*2+(width*height+7)/8;
}
void display_diff_invalidate(display_diff *c) { memset(known(c),0,(c->width*c->height+7)/8); }
void display_diff_init(display_diff *c,unsigned width,unsigned height) {
    c->width=width;c->height=height;display_diff_invalidate(c);
}
// Returns a mask for the pixels touched in one validity byte.
static uint8_t validity_mask(unsigned offset, unsigned count) {
    return (uint8_t)(((1u << count) - 1) << offset);
}

// Checks one tile row, including any validity bytes shared with its neighbours.
static bool span_known(const uint8_t *valid, unsigned index, unsigned length) {
    while (length) {
        const unsigned offset = index % 8;
        const unsigned count = length < 8 - offset ? length : 8 - offset;
        const uint8_t mask = validity_mask(offset, count);
        if ((valid[index / 8] & mask) != mask) return false;
        index += count;
        length -= count;
    }
    return true;
}

// Sets a window row's validity while preserving bits outside the row span.
static void set_span_known(uint8_t *valid, unsigned index, unsigned length, bool value) {
    const unsigned offset = index % 8;
    if (offset) {
        const unsigned count = length < 8 - offset ? length : 8 - offset;
        const uint8_t mask = validity_mask(offset, count);
        if (value) valid[index / 8] |= mask;
        else valid[index / 8] &= (uint8_t)~mask;
        index += count;
        length -= count;
    }
    if (!length) return;
    memset(valid + index / 8, value ? 0xff : 0, length / 8);
    if (length % 8) {
        const uint8_t mask = validity_mask(0, length % 8);
        if (value) valid[(index + length) / 8] |= mask;
        else valid[(index + length) / 8] &= (uint8_t)~mask;
    }
}

// Compares runs inside each tile, keeping exact changed-pixel counts for diagnostics.
static void compare_pixels(display_diff *c, font_rect area, const uint16_t *pixels, unsigned stride,
                           uint32_t *dirty, display_diff_stats *stats) {
    const uint8_t *valid = known(c);
    stats->compared = (area.right - area.left) * (area.bottom - area.top);
    for (unsigned y = area.top; y < area.bottom; ++y) {
        const uint16_t *row = pixels + (y - area.top) * stride;
        for (unsigned x = area.left; x < area.right;) {
            const unsigned tile = x / DIFF_TILE_WIDTH;
            const unsigned edge = (tile + 1) * DIFF_TILE_WIDTH;
            const unsigned end = edge < area.right ? edge : area.right;
            const unsigned length = end - x;
            const unsigned index = y * c->width + x;
            const uint16_t *next = row + (x - area.left);
            const uint16_t *old = c->pixels + index;
            if (!span_known(valid, index, length) || memcmp(old, next, length * sizeof(*next))) {
                unsigned changed = 0;
                for (unsigned i = 0; i < length; ++i) {
                    const unsigned bit = index + i;
                    if (!(valid[bit / 8] & (1u << (bit % 8))) || old[i] != next[i]) ++changed;
                }
                dirty[y / DIFF_TILE_HEIGHT] |= UINT32_C(1) << tile;
                stats->changed += changed;
            }
            x = end;
        }
    }
}

// Consumes the next rectangle using the existing tile-run grouping and clipping.
static bool take_window(uint32_t *dirty, font_rect area, unsigned *row, font_rect *window) {
    const unsigned rows = (area.bottom + DIFF_TILE_HEIGHT - 1) / DIFF_TILE_HEIGHT;
    const unsigned columns = (area.right + DIFF_TILE_WIDTH - 1) / DIFF_TILE_WIDTH;
    while (*row < rows && !dirty[*row]) ++*row;
    if (*row == rows) return false;

    const unsigned col = (unsigned)__builtin_ctz(dirty[*row]);
    unsigned end = col + 1;
    while (end < columns && (dirty[*row] & (UINT32_C(1) << end))) ++end;
    const uint32_t bits = ((UINT32_C(1) << (end - col)) - 1) << col;
    unsigned bottom = *row + 1;
    while (bottom < rows && (dirty[bottom] & bits) == bits) ++bottom;

    *window = (font_rect){col * DIFF_TILE_WIDTH, *row * DIFF_TILE_HEIGHT,
                         end * DIFF_TILE_WIDTH, bottom * DIFF_TILE_HEIGHT};
    if (window->left < area.left) window->left = area.left;
    if (window->top < area.top) window->top = area.top;
    if (window->right > area.right) window->right = area.right;
    if (window->bottom > area.bottom) window->bottom = area.bottom;
    for (unsigned r = *row; r < bottom; ++r) dirty[r] &= ~bits;
    return true;
}

// Counts the RGB565 pixels covered by one clipped window.
static int window_pixels(font_rect window) {
    return (window.right - window.left) * (window.bottom - window.top);
}

enum { DIFF_WINDOW_BATCH = 48 };

// Finds the smallest rectangle covering both source windows.
static font_rect enclose_windows(font_rect a, font_rect b) {
    return (font_rect){a.left < b.left ? a.left : b.left, a.top < b.top ? a.top : b.top,
                       a.right > b.right ? a.right : b.right, a.bottom > b.bottom ? a.bottom : b.bottom};
}

// Keeps the position of the earliest window and greedily saves commands within a bounded batch.
static void merge_windows(font_rect *windows, unsigned count, unsigned budget) {
    for (unsigned first = 0; first + 1 < count; ++first) {
        if (!window_pixels(windows[first])) continue;
        for (;;) {
            unsigned best = count;
            int extra_limit = (int)budget;
            font_rect merged = {0};
            const int first_pixels = window_pixels(windows[first]);
            for (unsigned next = first + 1; next < count; ++next) {
                const int next_pixels = window_pixels(windows[next]);
                if (!next_pixels) continue;
                const font_rect joined = enclose_windows(windows[first], windows[next]);
                const int extra = window_pixels(joined) - first_pixels - next_pixels;
                if (extra < extra_limit) {
                    best = next;
                    extra_limit = extra;
                    merged = joined;
                }
            }
            if (best == count) break;
            windows[first] = merged;
            windows[best] = (font_rect){0};
        }
    }
}

// Compares a region, sends dirty windows, and records the last successfully sent pixels.
static int apply_region(display_diff *c, font_rect area, display_diff_source source,
                        const uint16_t *pixels, unsigned stride, unsigned merge_budget,
                        display_diff_write write, void *ctx, display_diff_stats *stats) {
    *stats=(display_diff_stats){0};
    if (!c->width || c->width>DIFF_MAX_WIDTH || !c->height || c->height>DIFF_MAX_HEIGHT ||
        area.left>area.right || area.top>area.bottom || area.right>c->width || area.bottom>c->height) return -1;
    if (area.left==area.right || area.top==area.bottom) return 0;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    const int64_t compare_start = esp_timer_get_time();
#endif
    uint32_t dirty[(DIFF_MAX_HEIGHT+DIFF_TILE_HEIGHT-1)/DIFF_TILE_HEIGHT]={0};
    uint8_t *valid=known(c);
    if (pixels) compare_pixels(c, area, pixels, stride, dirty, stats);
    else {
        for(unsigned y=area.top;y<area.bottom;++y) for(unsigned x=area.left;x<area.right;++x) {
            const unsigned i=y*c->width+x;
            ++stats->compared;
            if (!(valid[i/8] & (1u<<(i%8))) || c->pixels[i]!=source(ctx,x,y)) {
                dirty[y/DIFF_TILE_HEIGHT] |= UINT32_C(1)<<(x/DIFF_TILE_WIDTH);
                ++stats->changed;
            }
        }
    }
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    stats->compare_us = esp_timer_get_time() - compare_start;
#endif
    unsigned row = area.top / DIFF_TILE_HEIGHT;
    const unsigned batch = merge_budget ? DIFF_WINDOW_BATCH : 1;
    font_rect windows[DIFF_WINDOW_BATCH];
    for (;;) {
        unsigned count = 0;
        while (count < batch && take_window(dirty, area, &row, &windows[count])) ++count;
        if (!count) break;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        stats->base_windows += count;
        for (unsigned i = 0; i < count; ++i) stats->base_bytes += window_pixels(windows[i]) * 2;
#endif
        if (count > 1) {
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
            const int64_t merge_start = esp_timer_get_time();
#endif
            merge_windows(windows, count, merge_budget);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
            stats->merge_us += esp_timer_get_time() - merge_start;
#endif
        }
        for (unsigned i = 0; i < count; ++i) {
            const font_rect w = windows[i];
            if (!window_pixels(w)) continue;
            const int error=write(ctx,w);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
            const int64_t cache_start = esp_timer_get_time();
#endif
            if (pixels) {
                const unsigned length = w.right - w.left;
                for (unsigned y = w.top; y < w.bottom; ++y) {
                    const unsigned index = y * c->width + w.left;
                    if (!error) {
                        const uint16_t *row = pixels + (y - area.top) * stride;
                        memcpy(c->pixels + index, row + (w.left - area.left), length * sizeof(*row));
                    }
                    set_span_known(valid, index, length, !error);
                }
            } else {
                for(unsigned y=w.top;y<w.bottom;++y) for(unsigned x=w.left;x<w.right;++x) {
                    const unsigned i=y*c->width+x;
                    if(error) valid[i/8] &= ~(1u<<(i%8));
                    else {c->pixels[i]=source(ctx,x,y);valid[i/8] |= 1u<<(i%8);}
                }
            }
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
            stats->cache_us += esp_timer_get_time() - cache_start;
#endif
            if(error)return error;
            ++stats->windows;
            stats->bytes += 2 * window_pixels(w);
        }
    }
    return 0;
}


// Applies a region whose pixels still need to be evaluated individually.
int display_diff_apply(display_diff *c, font_rect area, display_diff_source source,
                       display_diff_write write, void *ctx, display_diff_stats *stats) {
    return apply_region(c, area, source, NULL, 0, 0, write, ctx, stats);
}

// Validates the borrowed RGB565 rows before processing the region.
static int apply_pixels(display_diff *c, font_rect area, const uint16_t *pixels, unsigned stride,
                        unsigned merge_budget, display_diff_write write, void *ctx, display_diff_stats *stats) {
    if (!pixels || area.left > area.right || stride < area.right - area.left) {
        *stats = (display_diff_stats){0};
        return -1;
    }
    return apply_region(c, area, NULL, pixels, stride, merge_budget, write, ctx, stats);
}

// Applies a region backed by RGB565 rows that the renderer already composed.
int display_diff_apply_pixels(display_diff *c, font_rect area, const uint16_t *pixels, unsigned stride,
                              display_diff_write write, void *ctx, display_diff_stats *stats) {
    return apply_pixels(c, area, pixels, stride, 0, write, ctx, stats);
}

// Applies an RGB565 region with a clock-dependent budget for combining windows.
int display_diff_apply_pixels_merged(display_diff *c, font_rect area, const uint16_t *pixels,
                                     unsigned stride, unsigned merge_budget,
                                     display_diff_write write, void *ctx, display_diff_stats *stats) {
    return apply_pixels(c, area, pixels, stride, merge_budget, write, ctx, stats);
}

// Replaces the entire region and updates or invalidates its comparison baseline.
int display_diff_replace(display_diff *c, const uint16_t *frame,
                         display_diff_write write, void *context, display_diff_stats *stats) {
    *stats=(display_diff_stats){0};
    if (!c->width || c->width>DIFF_MAX_WIDTH || !c->height || c->height>DIFF_MAX_HEIGHT) return -1;
    const int error=write(context,(font_rect){0,0,c->width,c->height});
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    const int64_t cache_start = esp_timer_get_time();
#endif
    if(error) {
        display_diff_invalidate(c);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        stats->cache_us = esp_timer_get_time() - cache_start;
#endif
        return error;
    }
    const unsigned count=c->width*c->height;
    memcpy(c->pixels,frame,count*sizeof(*frame));
    memset(known(c),0xff,(count+7)/8);
    stats->windows=1;
    stats->bytes=count*sizeof(*frame);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    stats->cache_us = esp_timer_get_time() - cache_start;
    stats->base_windows = 1;
    stats->base_bytes = stats->bytes;
#endif
    return 0;
}
