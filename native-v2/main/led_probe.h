#pragma once

#include "esp_err.h"
#include "panel_model.h"

esp_err_t led_probe_blackout(void);
esp_err_t led_probe_render(const panel_page *page, panel_rgb pulse,
                           const uint8_t flashing[PANEL_BUTTON_COUNT], const panel_rgb *rear_override);
