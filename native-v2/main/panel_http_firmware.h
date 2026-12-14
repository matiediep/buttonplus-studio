#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "nvs.h"

// Internal to the secured HTTP connection. Receives only authenticated commands.
typedef enum { PANEL_FW_COMMAND_OK, PANEL_FW_COMMAND_DENIED, PANEL_FW_COMMAND_UNAVAILABLE } panel_fw_command_result;

void panel_http_firmware_init(const char *partition);
esp_err_t panel_http_firmware_clear_resume(nvs_handle_t handle);
bool panel_http_firmware_install(const uint8_t *bytes, size_t size, const uint8_t owner_key[32], bool *installed);
bool panel_http_firmware_active(void);
const uint8_t *panel_http_firmware_key(void);
bool panel_http_firmware_can_upload(void);
bool panel_http_firmware_matches_upload(const uint8_t *bytes, size_t size);
void panel_http_firmware_staged(void);
panel_fw_command_result panel_http_firmware_command(const uint8_t *bytes, size_t size,
    void (*accepted)(void), uint8_t result[24]);
void panel_http_firmware_process(void);
