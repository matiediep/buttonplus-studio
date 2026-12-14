#include "led_probe.h"
#include "hardware.h"

#include "driver/rmt_tx.h"
#include <string.h>

enum {
    LED_COUNT = HARDWARE_SLOT_COUNT * 8,
    LED_BYTES = 3,
    LED_DMA_SYMBOLS = 1280,
};
_Static_assert(LED_DMA_SYMBOLS >= LED_COUNT * LED_BYTES * 8 + 2,
               "DMA must hold all LED bits, the latch interval and the RMT end marker");
static rmt_channel_handle_t channel;
static rmt_encoder_handle_t encoder;
static uint8_t pixels[LED_COUNT * LED_BYTES];

// RMT encodes the full frame into DMA memory before starting the transmission.
static size_t RMT_ENCODER_FUNC_ATTR encode_leds(const void *data, size_t length,
                                               size_t written, size_t space,
                                               rmt_symbol_word_t *symbols, bool *done, void *arg) {
    const uint8_t *bytes = data;
    size_t count = 0;
    const size_t bits = length * 8;
    while (count < space && written < bits) {
        const bool one = bytes[written / 8] & (0x80u >> (written % 8));
        symbols[count++] = (rmt_symbol_word_t){
            .level0 = 1, .duration0 = one ? 6 : 3,
            .level1 = 0, .duration1 = one ? 6 : 9,
        };
        ++written;
    }
    if (count < space && written == bits) {
        symbols[count++] = (rmt_symbol_word_t){.duration0 = 500, .duration1 = 500};
        *done = true;
    }
    return count;
}

static esp_err_t setup_output(void) {
    const rmt_tx_channel_config_t config = {
        .gpio_num = 4,
        .clk_src = RMT_CLK_SRC_DEFAULT,
        .resolution_hz = 10000000,
        .mem_block_symbols = LED_DMA_SYMBOLS,
        .trans_queue_depth = 1,
        .flags.with_dma = true,
    };
    esp_err_t error = rmt_new_tx_channel(&config, &channel);
    if (error != ESP_OK) return error;
    const rmt_simple_encoder_config_t simple = {.callback = encode_leds, .min_chunk_size = 1};
    error = rmt_new_simple_encoder(&simple, &encoder);
    if (error != ESP_OK) return error;
    return rmt_enable(channel);
}

static void set_pixel(unsigned index, panel_rgb color, unsigned percent, bool rgb_order) {
    uint8_t *pixel = pixels + index * LED_BYTES;
    pixel[rgb_order ? 0 : 1] = (color.red * percent + 50) / 100;
    pixel[rgb_order ? 1 : 0] = (color.green * percent + 50) / 100;
    pixel[2] = (color.blue * percent + 50) / 100;
}

static esp_err_t prepare_output(void) {
    static bool attempted;
    static esp_err_t setup_error;
    if (!attempted) {
        attempted = true;
        setup_error = setup_output();
    }
    if (setup_error != ESP_OK) return setup_error;
    return rmt_tx_wait_all_done(channel, 100);
}

static esp_err_t send_pixels(unsigned count) {
    const rmt_transmit_config_t tx_config = {0};
    const esp_err_t error = rmt_transmit(channel, encoder, pixels, count * LED_BYTES, &tx_config);
    return error == ESP_OK ? rmt_tx_wait_all_done(channel, 100) : error;
}

esp_err_t led_probe_blackout(void) {
    const esp_err_t error = prepare_output();
    if (error != ESP_OK) return error;
    memset(pixels, 0, sizeof(pixels));
    // Clear the full chain before module detection, including latched colours from before reset.
    return send_pixels(LED_COUNT);
}

esp_err_t led_probe_render(const panel_page *page, panel_rgb pulse,
                           const uint8_t flashing[PANEL_BUTTON_COUNT], const panel_rgb *rear_override) {
    const esp_err_t error = prepare_output();
    if (error != ESP_OK) return error;

    memset(pixels, 0, sizeof(pixels));
    unsigned offset = 0;
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        const bp_module_type type = hardware_module_type(slot);
        const unsigned pixel_count = bp_rgb_count(type);
        if (!pixel_count) continue;
        const bool rgb_order = hardware_module_uses_rgb_order(slot);
        for (unsigned side = 0; side < 2; ++side) {
            const unsigned button = 2 * slot + side;
            const panel_button_config *config = &page->buttons[button];
            const unsigned front = offset + 2 * side;
            const panel_rgb front_rgb = flashing[button] & PANEL_FLASH_FRONT ? pulse : config->front;
            const panel_rgb rear_rgb = rear_override ? *rear_override :
                flashing[button] & PANEL_FLASH_REAR ? pulse : config->rear;
            set_pixel(front, front_rgb, page->front_percent, rgb_order);
            set_pixel(front + 1, rear_rgb, page->rear_percent, rgb_order);
            if (type == BP_DISPLAY_V2) {
                set_pixel(offset + 4 + 2 * side, rear_rgb, page->rear_percent, rgb_order);
                set_pixel(offset + 5 + 2 * side, rear_rgb, page->rear_percent, rgb_order);
            }
        }
        offset += pixel_count;
    }

    return offset ? send_pixels(offset) : ESP_OK;
}
