#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

typedef struct {
    char uri[96];
    char username[33];
    char password[65];
} mqtt_broker_settings;

esp_err_t mqtt_probe_init(void);
void mqtt_probe_tick(bool wifi_connected);
void mqtt_probe_pairing_tick(bool online, bool local_requested, bool remote_allowed);
bool mqtt_probe_switch_sync_pending(void);
void mqtt_probe_light(uint32_t now_ms);
void mqtt_probe_button(uint8_t page, uint8_t button, uint8_t kind, uint8_t context);
void mqtt_probe_device_button(uint8_t page, uint8_t button, uint8_t kind, uint16_t index);

void mqtt_probe_sleep_state(void);

bool mqtt_probe_accepts_http_path(const char *path);
