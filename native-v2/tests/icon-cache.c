#include <assert.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "esp_heap_caps.h"
#include "freertos/semphr.h"
#include "texture_cache.h"
#include "panel_design.h"

static int64_t time_us;
static unsigned allocations;
static int allocation_budget = -1;
static bool locked;

static bool allocation_allowed(unsigned capabilities) {
    assert(capabilities == (MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    ++allocations;
    if (allocation_budget < 0) return true;
    return allocation_budget-- > 0;
}

void *heap_caps_malloc(size_t size, unsigned capabilities) {
    return allocation_allowed(capabilities) ? malloc(size) : NULL;
}

void *heap_caps_realloc(void *block, size_t size, unsigned capabilities) {
    return allocation_allowed(capabilities) ? realloc(block, size) : NULL;
}

int64_t esp_timer_get_time(void) { return time_us; }
SemaphoreHandle_t xSemaphoreCreateMutex(void) { return &locked; }
int xSemaphoreTake(SemaphoreHandle_t semaphore, TickType_t timeout) {
    (void)timeout;
    assert(semaphore == &locked && !locked);
    locked = true;
    return true;
}
void xSemaphoreGive(SemaphoreHandle_t semaphore) {
    assert(semaphore == &locked && locked);
    locked = false;
}

static const char *custom_svg;
bool panel_design_custom_icon_valid(unsigned icon) { return icon == CUSTOM_ICON_BASE && custom_svg; }
const char *panel_design_custom_svg(unsigned icon) { return panel_design_custom_icon_valid(icon) ? custom_svg : NULL; }

static bool draw(unsigned icon, unsigned size, uint16_t tint, uint16_t *pixels) {
    ++time_us;
    memset(pixels, 0, size * size * sizeof(*pixels));
    return texture_draw_icon(icon, size, tint, pixels, size, 0, 0, size, size);
}

static bool has_ink(const uint16_t *pixels, unsigned size) {
    for (unsigned i = 0; i < size * size; ++i)
        if (pixels[i]) return true;
    return false;
}

static void verify_shutter_icons(void) {
    const unsigned open = texture_find_icon("shutter-fully-open");
    const unsigned half_open = texture_find_icon("shutter-open");
    const unsigned closed = texture_find_icon("shutter-closed");
    uint16_t pixels[24 * 24];
    assert(open == 247);
    assert(draw(open, 24, 0xffff, pixels));
    assert(pixels[5 * 24 + 12] && !pixels[8 * 24 + 12] && !pixels[17 * 24 + 12]);
    assert(draw(half_open, 24, 0xffff, pixels));
    assert(pixels[8 * 24 + 12] && !pixels[17 * 24 + 12]);
    assert(draw(closed, 24, 0xffff, pixels));
    assert(pixels[17 * 24 + 12]);
}

static void expire(void) {
    time_us += 140 * INT64_C(1000000);
    texture_cache_tick();
}

int main(void) {
    assert(texture_cache_init());
    verify_shutter_icons();
    const unsigned lamp = texture_find_icon("lamp-floor");
    const unsigned weather = texture_find_icon("weather-thunderstorm");
    assert(lamp < texture_icon_count() && weather < texture_icon_count());
    uint16_t *large = malloc(320 * 320 * sizeof(*large));
    assert(large);

    // Every built-in vector renders at a size that was never part of the bitmap table.
    for (unsigned i = 0; i < texture_icon_count(); ++i) {
        if (!texture_icon_valid(i)) continue;
        assert(draw(i, 37, 0xffff, large));
        assert(has_ink(large, 37));
    }
    assert(texture_find_icon("window-covering-closed") >= CUSTOM_ICON_BASE + CUSTOM_ICON_COUNT);
    assert(texture_icon_valid(texture_find_icon("window-covering-closed")));
    // Multicolour icons use their alpha mask during a temporary single-colour highlight.
    memset(large, 0, 37 * 37 * sizeof(*large));
    assert(texture_draw_icon_highlight(weather,37,0xf800,large,37,0,0,37,37));
    assert(has_ink(large,37));
    for(unsigned i=0;i<37*37;++i) assert((large[i] & 0x07ff) == 0);
    expire();

    uint16_t lamp_small[24 * 24], lamp_big[53 * 53], lamp_copy[24 * 24];
    assert(draw(lamp, 24, 0xffff, lamp_small));
    const unsigned after_first = allocations;
    assert(draw(lamp, 53, 0xffff, lamp_big));
    assert(allocations > after_first && has_ink(lamp_big, 53));
    const unsigned after_second = allocations;
    assert(draw(lamp, 24, 0xffff, lamp_copy));
    assert(allocations == after_second && !memcmp(lamp_small, lamp_copy, sizeof(lamp_small)));
    assert(draw(lamp, 24, 0xf800, lamp_copy));
    assert(allocations == after_second && memcmp(lamp_small, lamp_copy, sizeof(lamp_small)));

    expire();
    assert(draw(lamp, 24, 0xffff, lamp_copy));
    assert(allocations > after_second && !memcmp(lamp_small, lamp_copy, sizeof(lamp_small)));

    // A colored icon keeps its own palette and shares the exact-size raster across tints.
    uint16_t weather_a[37 * 37], weather_b[37 * 37];
    assert(draw(weather, 37, 0xf800, weather_a));
    const unsigned weather_reads = allocations;
    assert(draw(weather, 37, 0x07e0, weather_b));
    assert(allocations == weather_reads && !memcmp(weather_a, weather_b, sizeof(weather_a)));

    // Sample the centres of the six opaque dots and the transparent background.
    const unsigned saturation = texture_find_icon("color-saturation");
    uint16_t saturation_pixels[48 * 48];
    assert(draw(saturation, 48, 0x0000, saturation_pixels));
    assert(saturation_pixels[0] == 0);
    assert(saturation_pixels[38 * 48 + 12] == 0xfe9d); // FFD0E8
    assert(saturation_pixels[28 * 48 + 7] == 0xfd3a);  // FFA6D5
    assert(saturation_pixels[16 * 48 + 10] == 0xfc18); // FF80C4
    assert(saturation_pixels[8 * 48 + 22] == 0xfad6);  // FF59B2
    assert(saturation_pixels[14 * 48 + 36] == 0xf1b3); // F6359E
    assert(saturation_pixels[34 * 48 + 37] == 0xd8cf); // DC187D

    // Two large colored renders exceed the byte limit and force an eviction.
    expire();
    assert(draw(weather, 320, 0xffff, large));
    assert(draw(weather, 319, 0xffff, large));
    const unsigned before_eviction = allocations;
    assert(draw(weather, 320, 0xffff, large));
    assert(allocations > before_eviction);

    // An allocation failure during parsing or rasterization frees scratch work and allows a retry.
    expire();
    const unsigned before_probe = allocations;
    assert(draw(weather, 37, 0xffff, weather_b));
    const int raster_allocations = allocations - before_probe;
    assert(raster_allocations > 10);
    for (int failure = 0; failure < raster_allocations; ++failure) {
        expire();
        allocation_budget = failure;
        assert(!draw(weather, 37, 0xffff, weather_b));
        allocation_budget = -1;
        assert(draw(weather, 37, 0xffff, weather_b));
        assert(!memcmp(weather_a, weather_b, sizeof(weather_a)));
    }
    expire();
    custom_svg = "<svg viewBox='0 0 24 24' width='96' height='96'><circle cx='12' cy='12' r='8' fill='#fff'/></svg>";
    uint16_t square[53 * 53];
    assert(draw(CUSTOM_ICON_BASE, 53, 0x07e0, square));
    assert(square[26 * 53 + 26] == 0x07e0 && square[0] == 0);
    const unsigned custom_reads = allocations;
    assert(draw(CUSTOM_ICON_BASE, 53, 0xf800, square) && allocations == custom_reads);
    assert(square[26 * 53 + 26] == 0xf800);
    custom_svg = "<svg viewBox='0 0 24 24' width='96' height='96'><rect x='2' y='2' width='4' height='4' fill='#fff'/></svg>";
    texture_clear_custom();
    assert(draw(CUSTOM_ICON_BASE, 53, 0xffff, square) && allocations > custom_reads);
    assert(square[26 * 53 + 26] == 0 && has_ink(square, 53));
    // Uploaded fixed-colour vectors keep white details and ignore ordinary palette tint.
    texture_clear_custom();
    custom_svg = "<svg data-studio-color=\"1\" viewBox='0 0 96 96' width='96' height='96'><rect width='48' height='96' fill='#ff0000'/><rect x='48' width='48' height='96' fill='#0000ff'/><rect x='40' y='40' width='16' height='16' fill='#ffffff'/></svg>";
    assert(draw(CUSTOM_ICON_BASE, 53, 0x07e0, square));
    assert(square[26 * 53 + 10] == 0xf800);
    assert(square[26 * 53 + 42] == 0x001f);
    assert(square[26 * 53 + 26] == 0xffff);
    const unsigned color_reads = allocations;
    uint16_t colored_copy[53 * 53];
    assert(draw(CUSTOM_ICON_BASE, 53, 0xf800, colored_copy));
    assert(allocations == color_reads && !memcmp(square, colored_copy, sizeof(square)));
    memset(colored_copy, 0, sizeof(colored_copy));
    assert(texture_draw_icon_highlight(CUSTOM_ICON_BASE,53,0x07e0,colored_copy,53,0,0,53,53));
    assert(colored_copy[26 * 53 + 10] == 0x07e0 && colored_copy[26 * 53 + 42] == 0x07e0);
    texture_clear_custom();
    custom_svg = "<svg data-studio-color=\"1\" viewBox='0 0 96 96' width='96' height='96'><defs><linearGradient id='g'><stop offset='0' stop-color='#ff0000'/><stop offset='1' stop-color='#0000ff'/></linearGradient></defs><rect width='96' height='96' fill='url(#g)'/></svg>";
    assert(draw(CUSTOM_ICON_BASE, 53, 0xffff, square));
    assert((square[26 * 53 + 5] >> 11) > (square[26 * 53 + 47] >> 11));
    assert((square[26 * 53 + 5] & 31) < (square[26 * 53 + 47] & 31));
    texture_clear_custom();
    custom_svg = "<svg data-studio-color=\"1\" viewBox='0 0 96 96' width='96' height='96'><defs><radialGradient id='g'><stop offset='0' stop-color='#ffffff'/><stop offset='1' stop-color='#0000ff'/></radialGradient></defs><rect width='96' height='96' fill='url(#g)'/></svg>";
    assert(draw(CUSTOM_ICON_BASE, 53, 0xffff, square));
    assert((square[26 * 53 + 26] >> 11) > (square[26 * 53 + 3] >> 11));
    custom_svg = NULL;
    texture_clear_custom();
    assert(!draw(CUSTOM_ICON_BASE, 53, 0xffff, square));
    free(large);
    return 0;
}
