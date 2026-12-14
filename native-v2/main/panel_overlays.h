#pragma once

#include "hardware.h"
#include "panel_core.h"

typedef char diagnostic_rows[DIAGNOSTIC_ROWS][DIAGNOSTIC_ROW_BYTES];

// Builds and draws each overlay in the caller's zeroed row buffer.
// The supervisor selects the overlay and handles any draw error.
esp_err_t panel_overlay_draw_diagnostics(int slot, diagnostic_rows rows);
esp_err_t panel_overlay_draw_setup(int slot, const char *setup_code, diagnostic_rows rows);
esp_err_t panel_overlay_draw_confirmation(int slot, panel_config_action action, diagnostic_rows rows);
