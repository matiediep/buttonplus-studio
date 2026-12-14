#pragma once

#include <stdbool.h>
#include <stddef.h>
#include "esp_err.h"

void panel_wss_init(const char *partition, const char *id);
typedef enum { PANEL_WSS_IDLE, PANEL_WSS_PAIRING, PANEL_WSS_PAIRED, PANEL_WSS_PAIR_FAILED } panel_wss_pair_result;
esp_err_t panel_wss_configure(const char *json);
panel_wss_pair_result panel_wss_pair_status(void);
void panel_wss_tick(bool wifi_online);
bool panel_wss_selected(void);
bool panel_wss_connected(void);
int panel_wss_last_failure(void);
bool panel_wss_send(const char *path, const void *data, size_t size);
size_t panel_wss_receive(char path[49], void *data, size_t capacity);
