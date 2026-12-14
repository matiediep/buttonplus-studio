#pragma once

#include <stdint.h>
#include "driver/i2c_master.h"

#define PANEL_TEMPERATURE_UNAVAILABLE INT32_MIN

esp_err_t panel_temperature_init(i2c_master_bus_handle_t bus);
void panel_temperature_tick(uint32_t now_ms);
int32_t panel_temperature_centidegrees(void);
