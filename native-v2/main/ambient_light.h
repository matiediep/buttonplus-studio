#pragma once

#include <stdint.h>
#include "driver/i2c_master.h"

esp_err_t ambient_light_init(i2c_master_bus_handle_t bus);
void ambient_light_tick(uint32_t now_ms);
int ambient_light_lux(void);
unsigned ambient_light_scale(void);
