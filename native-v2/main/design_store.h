#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

esp_err_t design_store_init(void);
esp_err_t design_store_load(uint8_t **blob, size_t *size);
esp_err_t design_store_save(const uint8_t *blob, size_t size);
esp_err_t design_store_clear(void);
bool design_store_ready(void);
