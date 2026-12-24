#include "display_render_internal.h"

#include "display_diff.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "hardware.h"
#include "rgb565.h"

static display_diff *display_cache[HARDWARE_SLOT_COUNT][2];

// Reads a pixel from the renderer's borrowed RGB565 region or text mask.
static uint16_t diff_pixel(void *context, unsigned x, unsigned y) {
    const diff_patch *p=context;
    const unsigned i=(y-p->box->y)*p->mask->width+x-p->box->x;
    return p->texture ? p->texture[i] : blend_rgb565(font_color(p->mask,i,p->box->foreground),p->box->background,
                                                   p->mask->alpha ? p->mask->alpha[i] : 0);
}

// Converts saved addressing time into a conservative RGB565 pixel budget.
static unsigned merge_pixel_budget(bool main) {
    enum { MAIN_SETUP_NS = 400000, MINI_SETUP_NS = 140000, PACK_AND_CACHE_NS = 600 };
    const unsigned spi_khz = hardware_display_spi_khz();
    if (!spi_khz) return 0;
    const unsigned pixel_ns = PACK_AND_CACHE_NS + (16000000u + spi_khz - 1) / spi_khz;
    return (main ? MAIN_SETUP_NS : MINI_SETUP_NS) / pixel_ns;
}

// Computes changed windows and updates the panel baseline after successful writes.
esp_err_t display_region_update(int slot, int side, const text_box *box, const font_mask *mask,
                                 font_rect area, const uint16_t *texture, bool full_frame, bool trace) {
    const bool main=side<0;
    const unsigned width=main ? MAIN_WIDTH : VIEW_SCREEN_WIDTH, height=main ? MAIN_HEIGHT : VIEW_SCREEN_HEIGHT;
    display_diff **cache=&display_cache[slot][main ? 0 : side];
    if (!*cache) {
        *cache=heap_caps_malloc(display_diff_size(width,height),MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (!*cache) return ESP_ERR_NO_MEM;
        display_diff_init(*cache,width,height);
    }
    diff_patch patch={slot,side,box,mask,texture};
    const font_rect absolute={box->x+area.left,box->y+area.top,box->x+area.right,box->y+area.bottom};
    display_diff_stats stats;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    const display_transfer_timing before = display_wire_timing();
#endif
    esp_err_t error;
    if (texture && !full_frame && area.left < area.right && area.top < area.bottom) {
        const uint16_t *first = texture + area.top * mask->width + area.left;
        error = display_diff_apply_pixels_merged(*cache, absolute, first, mask->width, merge_pixel_budget(main),
                                                 display_write_window, &patch, &stats);
    } else
    error=full_frame ? display_diff_replace(*cache,texture,display_write_window,&patch,&stats) :
        display_diff_apply(*cache,absolute,diff_pixel,display_write_window,&patch,&stats);
    if (trace) {
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const display_transfer_timing after = display_wire_timing();
        ESP_LOGI("diff", "J%d side=%d compared=%u changed=%u pixel_bytes=%u windows=%u result=%s "
                 "compare_us=%lld fill_us=%lld spi_us=%lld window_us=%lld cache_us=%lld main_cs_writes=%u base_windows=%u base_bytes=%u merge_us=%lld",
                 slot, side, stats.compared, stats.changed, stats.bytes, stats.windows, esp_err_to_name(error),
                 (long long)stats.compare_us, (long long)(after.fill_us - before.fill_us),
                 (long long)(after.spi_us - before.spi_us), (long long)(after.window_us - before.window_us),
                 (long long)stats.cache_us, after.main_cs_writes - before.main_cs_writes,
                 stats.base_windows, stats.base_bytes, (long long)stats.merge_us);
#else
        ESP_LOGI("diff", "J%d side=%d compared=%u changed=%u pixel_bytes=%u windows=%u result=%s",
                 slot, side, stats.compared, stats.changed, stats.bytes, stats.windows, esp_err_to_name(error));
#endif
    }
    return error;
}
