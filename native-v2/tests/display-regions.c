#include <assert.h>
#include <stdio.h>
#include <stdlib.h>

#include "display_render_internal.h"
#include "esp_heap_caps.h"

static unsigned allocations, writes;
static bool fail_next;
static int expected_slot, expected_side = -1;
static font_rect written;

unsigned hardware_display_spi_khz(void) { return 40000; }

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
#include "esp_timer.h"

// Supplies timestamps and bus counters for the test profile's diagnostics.
int64_t esp_timer_get_time(void) {
    static int64_t time;
    return ++time;
}

display_transfer_timing display_wire_timing(void) {
    return (display_transfer_timing){0};
}
#endif

// Mimics the driver's panel-cache allocation and records reuse of that cache.
void *heap_caps_malloc(size_t size, unsigned capabilities) {
    assert(capabilities == (MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    ++allocations;
    return malloc(size);
}

// Supplies the SDK name used by the transfer diagnostics.
const char *esp_err_to_name(esp_err_t error) {
    return error == ESP_OK ? "ESP_OK" : "ESP_FAIL";
}

// Captures logical windows offered to the driver, including a failed transfer.
int display_write_window(void *context, font_rect window) {
    const diff_patch *patch = context;
    assert(patch->slot == expected_slot && patch->side == expected_side);
    assert(window.left >= patch->box->x && window.top >= patch->box->y);
    assert(window.right <= patch->box->x + patch->mask->width);
    assert(window.bottom <= patch->box->y + patch->mask->height);
    written = window;
    ++writes;
    if (!fail_next) return ESP_OK;
    fail_next = false;
    return ESP_FAIL;
}

// Verifies that both mini displays keep their own cache and limit partial text writes.
static void check_minis(void) {
    static uint16_t frame[MINI_WIDTH * MINI_HEIGHT];
    const text_box screen = {.width = MINI_WIDTH, .height = MINI_HEIGHT};
    const font_mask scale = {.width = MINI_WIDTH, .height = MINI_HEIGHT};
    const text_box label = {.x = 17, .y = 23, .width = 2, .height = 2, .foreground = 0xffff};
    uint8_t alpha[] = {255, 0, 0, 0};
    const font_mask label_mask = {.width = 2, .height = 2, .alpha = alpha};
    const unsigned before = writes;
    const unsigned caches = allocations;
    expected_slot = 1;

    for (int side = 0; side < 2; ++side) {
        expected_side = side;
        assert(display_region_update(1, side, &screen, &scale, full_box(&screen), frame, true, true) == ESP_OK);
        assert(written.left == 0 && written.top == 0 && written.right == MINI_WIDTH && written.bottom == MINI_HEIGHT);
    }
    assert(writes == before + 2 && allocations == caches + 2);

    for (int side = 0; side < 2; ++side) {
        expected_side = side;
        const unsigned prior = writes;
        assert(display_region_update(1, side, &label, &label_mask, full_box(&label), NULL, false, false) == ESP_OK);
        assert(writes == prior + 1);
        assert(written.left == 17 && written.top == 23 && written.right <= 19 && written.bottom <= 25);
        assert(display_region_update(1, side, &label, &label_mask, full_box(&label), NULL, false, false) == ESP_OK);
        assert(writes == prior + 1 && allocations == caches + 2);
    }
}

// Verifies an unknown main screen, sparse page changes, and a repeated frame.
static void check_main_page_switch(void) {
    static uint16_t frame[MAIN_WIDTH * MAIN_HEIGHT];
    const text_box screen = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    const font_mask scale = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    const unsigned before = writes;
    expected_slot = 2;
    expected_side = -1;
    frame[23 * MAIN_WIDTH + 17] = 0xffff;
    assert(display_region_update(2, -1, &screen, &scale, full_box(&screen), frame, false, false) == ESP_OK);
    assert(writes == before + 1);
    assert(written.left == 0 && written.top == 0 && written.right == MAIN_WIDTH && written.bottom == MAIN_HEIGHT);

    frame[23 * MAIN_WIDTH + 17] = 0;
    frame[90 * MAIN_WIDTH + 130] = 0xffff;
    assert(display_region_update(2, -1, &screen, &scale, full_box(&screen), frame, false, false) == ESP_OK);
    assert(writes == before + 3);
    assert(written.left == 128 && written.top == 88 && written.right == 144 && written.bottom == 96);
    assert(display_region_update(2, -1, &screen, &scale, full_box(&screen), frame, false, false) == ESP_OK);
    assert(writes == before + 3);
}

// Verifies the source position for a clipped region inside an RGB565 texture.
static void check_clipped_texture(void) {
    const text_box box = {.x = 11, .y = 12, .width = 6, .height = 4};
    const font_mask size = {.width = 6, .height = 4};
    const font_rect clipped = {.left = 2, .top = 1, .right = 5, .bottom = 3};
    uint16_t texture[24] = {0};
    const unsigned before = writes;
    expected_slot = 0;
    expected_side = -1;
    texture[1 * 6 + 2] = 0xffff;
    assert(display_region_update(0, -1, &box, &size, clipped, texture, false, false) == ESP_OK);
    assert(writes == before + 1);
    assert(written.left == 13 && written.top == 13 && written.right == 16 && written.bottom == 15);
    texture[0] = 0xbeef;
    assert(display_region_update(0, -1, &box, &size, clipped, texture, false, false) == ESP_OK);
    assert(writes == before + 1);
    texture[2 * 6 + 4] = 0x1234;
    assert(display_region_update(0, -1, &box, &size, clipped, texture, false, false) == ESP_OK);
    assert(writes == before + 2);
}

// Exercises full frames, sparse page transitions, and direct value updates.
int main(void) {
    static uint16_t frame[MAIN_WIDTH * MAIN_HEIGHT];
    const text_box screen = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    const font_mask scale = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    const text_box label = {.x = 17, .y = 23, .width = 2, .height = 2};
    const font_mask label_size = {.width = 2, .height = 2};
    const uint16_t pixels[] = {0xffff, 0, 0, 0};

    assert(display_region_update(0, -1, &screen, &scale, full_box(&screen), frame, true, true) == ESP_OK);
    assert(allocations == 1 && writes == 1);
    assert(written.left == 0 && written.top == 0 && written.right == MAIN_WIDTH && written.bottom == MAIN_HEIGHT);
    assert(display_region_update(0, -1, &screen, &scale, full_box(&screen), frame, false, false) == ESP_OK);
    assert(writes == 1);

    fail_next = true;
    assert(display_region_update(0, -1, &label, &label_size, full_box(&label), pixels, false, false) == ESP_FAIL);
    assert(writes == 2);
    assert(display_region_update(0, -1, &label, &label_size, full_box(&label), pixels, false, false) == ESP_OK);
    assert(writes == 3 && allocations == 1);
    assert(written.left == 17 && written.top == 23 && written.right <= 19 && written.bottom <= 25);
    assert(display_region_update(0, -1, &label, &label_size, full_box(&label), pixels, false, false) == ESP_OK);
    assert(writes == 3);
    check_minis();
    check_main_page_switch();
    check_clipped_texture();
    puts("Display regions: full frames, sparse page changes, partial updates, retry and independent mini caches passed.");
    return 0;
}
