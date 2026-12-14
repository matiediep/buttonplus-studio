#pragma once

#include "esp_err.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

void mqtt_sources_init(const char *partition);
esp_err_t mqtt_sources_set(const uint8_t *json, size_t size);
void mqtt_sources_tick(bool wifi_connected, int64_t now);
size_t mqtt_sources_status(char *json, size_t size);
