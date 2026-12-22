#pragma once

// Font codes 1 and 2 from older designs follow the screen default.
enum { PANEL_FONT_INTER_TIGHT = 3 };

#include <stdbool.h>
#include "button_views.h"
#include "esp_err.h"
#include "font_fit.h"

// Private data exchanged by the renderers, shared drawing routines and display driver.
enum { MAIN_WIDTH = 320, MAIN_HEIGHT = 240 };
enum { MINI_WIDTH = VIEW_SCREEN_WIDTH, MINI_HEIGHT = VIEW_SCREEN_HEIGHT };
enum { SYNC_ICON_X = 8, SYNC_ICON_Y = 8 };

// A logical region and the colors used to compose a text mask.
typedef struct {
    unsigned x, y, width, height;
    const char *text;
    uint16_t foreground, background;
} text_box;

// Font worker input and resulting owned mask.
typedef struct {
    text_box box;
    int slot, side;
    const button_view *view;
    unsigned size;
    uint16_t text_fit;
    uint8_t font_family;
    font_alignment alignment;
    uint16_t hidden_glyphs;
    bool highlighted, scroll, wrap, incident_label;
} text_job;

typedef struct {
    font_mask mask;
    esp_err_t error;
} text_result;

// Image bytes in the original on-panel RGB565 layout.
typedef struct {
    const uint8_t *pixels;
    uint16_t width, height;
} button_image;

// A borrowed region presented synchronously under the shared display lock.
typedef struct {
    int slot, side;
    const text_box *box;
    const font_mask *mask;
    const uint16_t *texture;
} diff_patch;

// Converts a box to its full local pixel extent.
static inline font_rect full_box(const text_box *box) {
    return (font_rect){0, 0, box->width, box->height};
}

// Translates a text mask's ink bounds into logical display coordinates.
static inline font_rect absolute_rect(const text_box *box, font_rect bounds) {
    if (bounds.left == bounds.right || bounds.top == bounds.bottom) return (font_rect){0};
    return (font_rect){box->x + bounds.left, box->y + bounds.top,
                       box->x + bounds.right, box->y + bounds.bottom};
}

// Includes the full box when its background must be cleared.
static inline font_rect text_bounds(const text_box *box, font_rect ink, uint16_t background) {
    return absolute_rect(box, box->background == background ? ink : full_box(box));
}

// Returns a laid-out object's extent in display coordinates.
static inline font_rect object_box(const view_object *object) {
    return (font_rect){object->x, object->y, object->x + object->width, object->y + object->height};
}

// Converts an RGB palette color to the panel's RGB565 value.
static inline uint16_t view_color(panel_rgb rgb) {
    return ((rgb.red & 0xf8) << 8) | ((rgb.green & 0xfc) << 3) | (rgb.blue >> 3);
}

// Runs the current font worker or the existing synchronous fallback.
text_result display_render_text(const text_job *job);

// Preserves the existing single-job pipeline when preparing successive button displays.
bool display_font_worker_available(void);
void display_font_submit(const text_job *job);
text_result display_font_collect(void);

// Composes shared graphics into a logical RGB565 region.
void display_compose_text(uint16_t *pixels, font_rect window, const text_box *box,
    const font_mask *mask, uint16_t background);
uint16_t display_image_pixel(const button_image *image, unsigned x, unsigned y, panel_rgb tint);
esp_err_t display_compose_media(uint16_t *pixels, font_rect window, const view_object *object, uint8_t page);
esp_err_t display_compose_text_with_icon(uint16_t *pixels, font_rect window, text_job job, shared_text_icon icon);
bool display_compose_sync_icon(uint16_t *pixels, unsigned stride);

// Supplies the existing clock separator mask to both main-display routes.
uint16_t display_clock_separator_mask(const char *text);

// Acquires and releases the existing bus and graphics-cache lock.
bool display_bus_acquire(void);
void display_bus_release(void);

// Compares or replaces a region and sends successful windows through the driver.
esp_err_t display_region_update(int slot, int side, const text_box *box, const font_mask *mask,
    font_rect area, const uint16_t *texture, bool full_frame, bool trace);
int display_write_window(void *context, font_rect window);

// Presents a borrowed main frame synchronously through the current region cache.
esp_err_t display_send_main_frame(int slot, const uint16_t *frame);

esp_err_t display_send_text_mask(int slot, int side, const text_box *box, const font_mask *mask,
    font_rect area);

// Queries initialized button bars and controls display selection under the existing lock.
bool display_mini_ready(unsigned slot);
esp_err_t display_select_mini(int slot, int side);
esp_err_t display_deselect_mini(int slot);

// Owns one prepared button region until its pixels have been presented or discarded.
typedef struct {
    int slot, side;
    font_rect window, next, ink;
    uint16_t *pixels;
    unsigned object_count;
} button_display_frame;

// Provides and accepts a buffer for each prepared button region.
typedef struct {
    void *context;
    uint16_t *(*acquire)(void *context);
    void (*submit)(void *context, const button_display_frame *frame);
    void (*discard)(void *context);
} button_display_sink;

esp_err_t button_display_present(const button_display_frame *frame);
esp_err_t button_display_prepare_page(unsigned page, const button_display_sink *sink);

// Draws the normal button layout and tracks which page may receive a direct text update.
esp_err_t button_display_render_page(unsigned page);
void button_display_set_painted_page(unsigned page);

// Presents a borrowed main frame before the caller can release its pixels.
typedef esp_err_t (*main_display_sink)(int slot, const uint16_t *pixels, bool full_frame);
esp_err_t main_display_present(int slot, const uint16_t *frame, bool full_frame);
esp_err_t main_display_render_to(int slot, bool show_sync, bool full_frame, main_display_sink present);

// Draws the active main screen or drops its scrolling state when leaving it.
esp_err_t main_display_render(int slot, bool show_sync, bool full_frame);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Cumulative time in the bus owner's DMA filling, pixel transfer and window commands.
typedef struct {
    int64_t fill_us, spi_us, window_us;
    unsigned main_cs_writes;
} display_transfer_timing;

display_transfer_timing display_wire_timing(void);
#endif
unsigned display_wire_pixel_bytes(void);
// Prepares one unit of static page composition without writing to a display.
void main_display_prepare_static_tick(void);
uint32_t display_main_write_revision(void);
esp_err_t display_parallel_transition(int main_slot, unsigned page, bool show_sync);
void main_display_clear_audio_titles(void);
