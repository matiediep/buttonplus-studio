#include "display_render_internal.h"
#include "hardware.h"
#include "esp_heap_caps.h"
#include <stdlib.h>

// Composes diagnostics, setup or confirmation into a transient main frame.
static esp_err_t draw_info(int slot, const char rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES],
                           bool confirmation, uint16_t orange_rows) {
    uint16_t *frame = heap_caps_calloc(MAIN_WIDTH * MAIN_HEIGHT, sizeof(*frame), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!frame) return ESP_ERR_NO_MEM;
    const font_rect window = {0, 0, MAIN_WIDTH, MAIN_HEIGHT};
    esp_err_t error = ESP_OK;
    const bool show_clocks = !confirmation && rows[INFO_OVERLAY_ROWS][0];
    const unsigned row_count = show_clocks ? DIAGNOSTIC_ROWS : INFO_OVERLAY_ROWS;
    const unsigned pitch = show_clocks ? 21 : 25;
    for (unsigned i = 0; i < row_count && error == ESP_OK; ++i) {
        if (confirmation && i == INFO_OVERLAY_ROWS - 2) continue;
        const bool choices = confirmation && i == INFO_OVERLAY_ROWS - 1;
        const unsigned size = confirmation ? (i == 0 ? 22 : i == 5 || i == 6 ? 15 : 18) : show_clocks ? 16 : 18;
        const bool orange = (orange_rows & (1u << i)) != 0;
        const uint16_t color = orange ? 0xfd06 : i && !choices ? 0xffff : 0x7ebe;
        const unsigned y = 9 + i * pitch + (orange ? (i == 5 ? 16 : 9) : 0);
        const text_job job = {.size = size, .alignment = FONT_ALIGN_LEFT,
            .box = {12, y, MAIN_WIDTH - 24, pitch - 1, choices ? "Cancel" : rows[i], color, 0}};
        text_result result = display_render_text(&job);
        error = result.error;
        if (error == ESP_OK) display_compose_text(frame, window, &job.box, &result.mask, 0);
        font_mask_release(&result.mask);
        if (choices && error == ESP_OK) {
            text_job yes = job;
            yes.alignment = FONT_ALIGN_RIGHT;
            yes.box.text = "Yes";
            result = display_render_text(&yes);
            error = result.error;
            if (error == ESP_OK) display_compose_text(frame, window, &yes.box, &result.mask, 0);
            font_mask_release(&result.mask);
        }
    }
    if (error == ESP_OK) error = display_send_main_frame(slot, frame);
    free(frame);
    return error;
}

// Presents the standard layout used for diagnostics and setup.
esp_err_t hardware_draw_diagnostics(int slot, const char rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES]) {
    return draw_info(slot, rows, false, 0);
}

// Presents a confirmation with its existing two choices and emphasis.
esp_err_t hardware_draw_confirmation(int slot, const char rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES],
                                    uint16_t orange_rows) {
    return draw_info(slot, rows, true, orange_rows);
}
