#pragma once
#include "esp_err.h"
#include "module_identity.h"
#include "panel_model.h"
#include <stdbool.h>

esp_err_t hardware_init(void);
enum { HARDWARE_SLOT_COUNT = PANEL_SLOT_COUNT, HARDWARE_INFO_BYTES = 2 + HARDWARE_SLOT_COUNT };
typedef struct {
    uint32_t ms;
    uint8_t number;
    bool down;
} hardware_button_edge;

void hardware_inventory(uint8_t info[HARDWARE_INFO_BYTES]);
unsigned hardware_display_spi_khz(void);
typedef struct {
    unsigned cpu_mhz, psram_mhz, display_spi_khz, module_i2c_khz;
} hardware_clock_rates;
// Returns zero for timings unavailable on the active hardware.
hardware_clock_rates hardware_read_clocks(void);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
bool hardware_step_display_spi(bool faster);
#endif
uint8_t hardware_v1_bar_mask(void);
bp_module_type hardware_module_type(unsigned slot);
bool hardware_module_uses_rgb_order(unsigned slot);
esp_err_t hardware_set_backlight(bool main, unsigned percent);
esp_err_t hardware_display_init(int slot, bool main_display);
int hardware_main_display_slot(void);
void hardware_shared_value_changed(uint16_t id);
bool hardware_shared_values_dirty(void);
void hardware_tick_main_clock(int slot, bool show_sync);
esp_err_t hardware_draw_main_screen(bool show_sync, bool full_frame);
esp_err_t hardware_draw_wifi_setup(bool show_icon);
esp_err_t hardware_draw_page(unsigned page, bool draw_main, bool show_sync, bool main_transition);
esp_err_t hardware_draw_sync_icon(int slot, bool visible);
esp_err_t hardware_draw_button_value(unsigned page, unsigned button, const char *text);
bool hardware_receive_button(hardware_button_edge *edge);
enum { INFO_OVERLAY_ROWS = 9, DIAGNOSTIC_ROWS = 11, DIAGNOSTIC_ROW_BYTES = 48 };
esp_err_t hardware_draw_sleep_clock(int slot, unsigned minute, unsigned position,
                                    bool hide_separator, bool clear_screen);
esp_err_t hardware_draw_diagnostics(int slot, const char rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES]);
esp_err_t hardware_draw_confirmation(int slot, const char rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES],
                                    uint16_t orange_rows);
