#pragma once

#include "panel_core.h"
#include "nvs.h"

// Private collaboration within panel_core. Uses the existing startup and supervisor paths.
#define PANEL_NAMESPACE "panel"

const char *panel_runtime_partition(void);
panel_page *panel_runtime_active_page(void);
const panel_button_config *panel_runtime_visible_button(uint8_t page, uint8_t button);
esp_err_t panel_runtime_save_levels(bool auto_dim);

// Full pages, partial module pages and alternate screen routing.
void panel_navigation_reset(uint8_t page);
void panel_navigation_return(uint8_t fallback);
uint8_t panel_navigation_step_page(uint8_t page, uint8_t action);
uint8_t panel_navigation_button_context(uint8_t button);
bool panel_navigation_has_device_link(uint8_t page, uint8_t button);
bool panel_navigation_has_part_routes(uint8_t button);
uint8_t panel_navigation_screen_route(uint8_t page, uint8_t button, unsigned gesture);
int panel_navigation_gesture_index(uint8_t kind);
uint8_t panel_navigation_route_override(uint8_t page, uint8_t button, int gesture);
// Consume a local side-key click without forwarding the displaced action.
bool panel_navigation_main_sheet(uint8_t page, uint8_t button);
bool panel_navigation_route(uint8_t page, uint8_t button, uint8_t kind);

// Input state and the order in which timeout events are processed.
void panel_buttons_reset_clicks(void);
void panel_buttons_release(uint8_t button, uint8_t context);
void panel_buttons_emit_context(uint8_t page, uint8_t button, uint8_t kind, uint8_t context);
void panel_buttons_prepare_tick(uint32_t now, panel_input_emit emit);
void panel_buttons_tick(uint32_t now, panel_input_emit emit);

// Incident page gesture routing.
bool panel_incidents_is_back_button(unsigned page,unsigned button);

// Device overview and detail state.
void panel_device_refresh_overview(void);
bool panel_device_active(void);
bool panel_device_allows_home(uint8_t button);
bool panel_device_at_home(void);
void panel_device_open_link(uint8_t origin, uint8_t button, unsigned detail);
void panel_device_cancel_holds(void);
void panel_device_gesture(uint8_t page, uint8_t button, uint8_t kind, uint32_t now);
void panel_device_apply_leds(panel_page *effective);

// Lighting overrides, button feedback and hardware output.
void panel_lights_load(nvs_handle_t handle);
void panel_lights_mark_dirty(void);
void panel_lights_clear_override(void);
void panel_lights_invalidate_highlights(void);
void panel_lights_clear_pulses(void);
void panel_lights_clear_part_pulse(unsigned button_index);
void panel_lights_button_down(uint8_t button, uint8_t origin, uint8_t flags, uint32_t now);
void panel_lights_expire_pulse(unsigned button_index, uint32_t now);
bool panel_lights_render_sleep(void);
void panel_lights_render(uint32_t now);
