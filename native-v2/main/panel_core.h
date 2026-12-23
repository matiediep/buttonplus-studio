#pragma once

#include "hardware.h"
#include "panel_model.h"

esp_err_t panel_core_init(const char *store, unsigned legacy_front);
esp_err_t panel_core_save(const panel_config *next, size_t size);
const panel_config *panel_core_config(void);
bool panel_core_has_config(void);
uint8_t panel_core_page(void);
uint8_t panel_core_button_page(uint8_t page, uint8_t button);
void panel_core_select(uint8_t page);
bool panel_core_page_selectable(uint8_t page);
bool panel_core_at_home(void);
void panel_core_go_home(void);
void panel_core_refresh_device_list(void);
// Receive one authenticated scene fragment or stamp a controller-bound lamp gesture.
bool panel_core_scene_fragment(const uint8_t *wire, size_t size);
bool panel_core_scene_stamp(uint8_t kind, uint8_t stamp[12]);
void panel_core_set_device_input(void (*receive)(uint8_t page,uint8_t button,uint8_t kind,uint16_t index));
void panel_core_rear(panel_rgb color);
esp_err_t panel_core_set_rear_lighting(const panel_rear_lighting *next);
void panel_core_rear_lighting_state(uint8_t state[6]);
unsigned panel_core_front(void);
esp_err_t panel_core_set_brightness(bool main_screen, uint8_t percent);
esp_err_t panel_core_set_auto_dim(bool enabled);
void panel_core_dim_state(uint8_t state[3]);
esp_err_t panel_core_legacy_front(unsigned percent);
// Keep the full page separate from alternate and device context until transmission.
typedef void (*panel_input_emit)(uint8_t page, uint8_t button, uint8_t kind, uint8_t context);
void panel_core_edge(const hardware_button_edge *edge, panel_input_emit emit);
void panel_core_set_sleep(bool enabled);
void panel_core_set_wifi_setup(bool enabled);
void panel_core_tick(uint32_t now, panel_input_emit emit);

void panel_core_startup_lights(uint32_t end);
void panel_core_cancel_startup_lights(void);
void panel_core_finish_startup(void);
void panel_core_switch_sync(bool pending);
void panel_core_cancel_clicks(void);
// End only the two gestures covered by a new notification popup.
void panel_core_release_screen_buttons(unsigned slot);

void panel_core_apply_design(const panel_config *next, size_t size);

void panel_core_apply_design_dim(bool enabled);
esp_err_t panel_core_set_led_brightness(uint8_t percent);

bool panel_core_screen_highlight(unsigned button, panel_rgb *color);
