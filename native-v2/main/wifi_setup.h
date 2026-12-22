#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

#define WIFI_SETUP_CODE_SIZE 9
#define WIFI_STATUS_SIZE 24

esp_err_t wifi_setup_init(void);
esp_err_t wifi_setup_submit_usb(const char *ssid, const char *password);
esp_err_t wifi_setup_submit_remote(const char *ssid, const char *password, uint32_t token);
bool wifi_setup_confirm_remote(uint32_t token);
char *wifi_setup_scan_json(void);
const char *wifi_setup_usb_status(void);
void wifi_setup_tick(bool requested);
bool wifi_setup_reset_pending(void);
esp_err_t wifi_setup_prepare_reset(void);
const char *wifi_setup_code(void);
const char *wifi_setup_ap_name(void);
void wifi_setup_status(char *label, size_t size);
bool wifi_setup_connected(void);
void wifi_setup_ip(char *label, size_t size);

esp_err_t wifi_setup_station_client(int fd);

// Return an allocated owner-only JSON snapshot without starting a radio scan.
char *wifi_setup_diagnostics_json(void);
