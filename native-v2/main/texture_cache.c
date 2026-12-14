#include "texture_cache.h"
#include "panel_design.h"

#include <math.h>
#include <setjmp.h>
#include <stddef.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "rgb565.h"

// NanoSVG receives bundled vectors and validated Studio icon records.
// Keep its temporary geometry and raster work buffers out of internal RAM.
// Upstream: memononen/nanosvg at 239e102ec2c691f2902e20ace2ed36ee4a35cfe6.
#define VECTOR_HEAP (MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT)
typedef union raster_allocation raster_allocation;
union raster_allocation {
    max_align_t alignment;
    struct { raster_allocation *previous, *next; } links;
};
static raster_allocation *raster_allocations;
static jmp_buf raster_allocation_failed;

// Abort and free the whole raster job on OOM. NanoSVG's internal realloc calls
// can otherwise lose the old pointer while the parser continues.
static void *raster_malloc(size_t bytes) {
    raster_allocation *block = heap_caps_malloc(sizeof(*block) + bytes, VECTOR_HEAP);
    if (!block) longjmp(raster_allocation_failed, 1);
    block->links.previous = NULL;
    block->links.next = raster_allocations;
    if (raster_allocations) raster_allocations->links.previous = block;
    raster_allocations = block;
    return block + 1;
}

static void *raster_realloc(void *pointer, size_t bytes) {
    if (!pointer) return raster_malloc(bytes);
    raster_allocation *block = (raster_allocation *)pointer - 1;
    raster_allocation *previous = block->links.previous, *next = block->links.next;
    block = heap_caps_realloc(block, sizeof(*block) + bytes, VECTOR_HEAP);
    if (!block) longjmp(raster_allocation_failed, 1);
    if (previous) previous->links.next = block;
    else raster_allocations = block;
    if (next) next->links.previous = block;
    return block + 1;
}

static void raster_free(void *pointer) {
    if (!pointer) return;
    raster_allocation *block = (raster_allocation *)pointer - 1;
    raster_allocation *previous = block->links.previous, *next = block->links.next;
    if (previous) previous->links.next = next;
    else raster_allocations = next;
    if (next) next->links.previous = previous;
    free(block);
}

static void release_raster_allocations(void) {
    while (raster_allocations) raster_free(raster_allocations + 1);
}

#define malloc(bytes) raster_malloc(bytes)
#define realloc(pointer, bytes) raster_realloc(pointer, bytes)
#define free(pointer) raster_free(pointer)
#define NANOSVG_IMPLEMENTATION
#include "third_party/nanosvg.h"
#define NANOSVGRAST_IMPLEMENTATION
#include "third_party/nanosvgrast.h"
#undef malloc
#undef realloc
#undef free

enum {
    ICON_LIMIT = 320,
    CACHE_SLOTS = 16,
    CACHE_BYTES = 384 * 1024,
    IDLE_US = 120 * 1000 * 1000,
    PRUNE_INTERVAL_US = 15 * 1000 * 1000,
};

static const struct {
    const char *id;
    bool colored;
    const char *svg;
} icons[] = {
#include "studio_icon_vectors.inc"
};
_Static_assert(sizeof(icons) / sizeof(icons[0]) <= UINT8_MAX, "Icon 255 is reserved");

typedef struct {
    uint8_t *pixels;
    unsigned icon;
    unsigned size;
    size_t bytes;
    int64_t last_used;
} icon_texture;

static icon_texture cache[CACHE_SLOTS];
static size_t cache_bytes;
static SemaphoreHandle_t cache_lock;

bool texture_cache_init(void) {
    cache_lock = xSemaphoreCreateMutex();
    return cache_lock != NULL;
}

unsigned texture_icon_count(void) {
    return sizeof(icons) / sizeof(icons[0]);
}

static bool is_builtin(unsigned icon) {
    return icon < texture_icon_count() && icons[icon].id;
}

bool texture_icon_valid(unsigned icon) {
    return is_builtin(icon) || panel_design_custom_icon_valid(icon);
}

static bool is_colored(unsigned icon) {
    if (is_builtin(icon)) return icons[icon].colored;
    const char *svg = panel_design_custom_svg(icon);
    const char *marker = svg ? strstr(svg, " data-studio-color=\"1\"") : NULL;
    const char *end = svg ? strchr(svg, '>') : NULL;
    return marker && end && marker < end;
}

unsigned texture_find_icon(const char *id) {
    unsigned icon = 0;
    while (icon < texture_icon_count() && (!icons[icon].id || strcmp(icons[icon].id, id) != 0)) ++icon;
    return icon < texture_icon_count() ? icon : 256;
}

static void release_texture(icon_texture *texture) {
    cache_bytes -= texture->bytes;
    free(texture->pixels);
    *texture = (icon_texture){0};
}

void texture_clear_custom(void) {
    if (!cache_lock || !xSemaphoreTake(cache_lock, portMAX_DELAY)) return;
    for (unsigned i = 0; i < CACHE_SLOTS; ++i)
        if (cache[i].pixels && !is_builtin(cache[i].icon)) release_texture(&cache[i]);
    xSemaphoreGive(cache_lock);
}

void texture_cache_tick(void) {
    static int64_t next_prune;
    const int64_t now = esp_timer_get_time();
    if (now < next_prune || !cache_lock || !xSemaphoreTake(cache_lock, 0)) return;
    next_prune = now + PRUNE_INTERVAL_US;
    for (unsigned i = 0; i < CACHE_SLOTS; ++i) {
        icon_texture *entry = &cache[i];
        if (entry->pixels && now - entry->last_used >= IDLE_US) release_texture(entry);
    }
    xSemaphoreGive(cache_lock);
}

static icon_texture *oldest_texture(void) {
    icon_texture *oldest = NULL;
    for (unsigned i = 0; i < CACHE_SLOTS; ++i) {
        icon_texture *entry = &cache[i];
        if (entry->pixels && (!oldest || entry->last_used < oldest->last_used)) oldest = entry;
    }
    return oldest;
}

static bool raster_icon(unsigned icon, unsigned size, uint8_t *pixels) {
    if (setjmp(raster_allocation_failed)) {
        release_raster_allocations();
        return false;
    }
    const char *svg = is_builtin(icon) ? icons[icon].svg : panel_design_custom_svg(icon);
    if (!svg) return false;
    const size_t svg_bytes = strlen(svg) + 1;
    char *source = raster_malloc(svg_bytes);
    memcpy(source, svg, svg_bytes);
    NSVGimage *image = nsvgParse(source, "px", 96);
    if (!image || !image->shapes || image->width <= 0) {
        release_raster_allocations();
        return false;
    }

    NSVGrasterizer *raster = nsvgCreateRasterizer();
    const size_t count = (size_t)size * size;
    uint8_t *rgba = raster_malloc(4 * count);
    nsvgRasterize(raster, image, 0, 0, size / image->width, rgba, size, size, 4 * size);
    const bool colored = is_colored(icon);
    for (size_t i = 0; i < count; ++i) {
        const uint8_t *pixel = rgba + 4 * i;
        if (colored) {
            const uint16_t color = (pixel[0] & 0xf8) << 8 | (pixel[1] & 0xfc) << 3 | pixel[2] >> 3;
            pixels[3 * i] = color & 255;
            pixels[3 * i + 1] = color >> 8;
            pixels[3 * i + 2] = pixel[3];
        } else {
            pixels[i] = pixel[3];
        }
    }
    release_raster_allocations();
    return true;
}

static const uint8_t *get_texture(unsigned icon, unsigned size) {
    icon_texture *empty = NULL;
    const int64_t now = esp_timer_get_time();
    for (unsigned i = 0; i < CACHE_SLOTS; ++i) {
        icon_texture *entry = &cache[i];
        if (entry->pixels && entry->icon == icon && entry->size == size) {
            entry->last_used = now;
            return entry->pixels;
        }
        if (!entry->pixels && !empty) empty = entry;
    }

    const size_t bytes = (size_t)size * size * (is_colored(icon) ? 3 : 1);
    while (!empty || bytes > CACHE_BYTES - cache_bytes) {
        icon_texture *victim = oldest_texture();
        if (!victim) return NULL;
        release_texture(victim);
        empty = victim;
    }
    uint8_t *pixels = heap_caps_malloc(bytes, VECTOR_HEAP);
    if (!pixels) return NULL;
    if (!raster_icon(icon, size, pixels)) {
        free(pixels);
        return NULL;
    }
    *empty = (icon_texture){pixels, icon, size, bytes, now};
    cache_bytes += bytes;
    return pixels;
}

static bool draw_icon(bool tint, unsigned icon, unsigned size, uint16_t foreground,
                       uint16_t *destination, unsigned stride,
                       unsigned x, unsigned y, unsigned width, unsigned height) {
    if (!texture_icon_valid(icon) || !size || size > ICON_LIMIT ||
        x >= size || y >= size || width > size - x || height > size - y ||
        !cache_lock || !xSemaphoreTake(cache_lock, pdMS_TO_TICKS(100))) return false;

    const uint8_t *pixels = get_texture(icon, size);
    if (pixels) {
        const bool colored = is_colored(icon);
        for (unsigned row = 0; row < height; ++row) {
            uint16_t *out = destination + row * stride;
            size_t offset = (y + row) * size + x;
            for (unsigned col = 0; col < width; ++col, ++offset) {
                const uint8_t *pixel = pixels + offset * (colored ? 3 : 1);
                const uint16_t color = colored && !tint ? pixel[0] | pixel[1] << 8 : foreground;
                out[col] = blend_rgb565(color, out[col], pixel[colored ? 2 : 0]);
            }
        }
    }
    xSemaphoreGive(cache_lock);
    return pixels != NULL;
}

bool texture_draw_icon(unsigned icon, unsigned size, uint16_t foreground,
                       uint16_t *destination, unsigned stride,
                       unsigned x, unsigned y, unsigned width, unsigned height) {
    return draw_icon(false, icon, size, foreground, destination, stride, x, y, width, height);
}
bool texture_draw_icon_highlight(unsigned icon, unsigned size, uint16_t foreground,
                       uint16_t *destination, unsigned stride,
                       unsigned x, unsigned y, unsigned width, unsigned height) {
    return draw_icon(true, icon, size, foreground, destination, stride, x, y, width, height);
}
