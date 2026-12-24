#pragma once

#include <stdbool.h>
#include <stddef.h>
#include "esp_err.h"

void panel_http_init(const char *partition, const char *id);
esp_err_t panel_http_configure(const char *json);
bool panel_http_selected(void);
bool panel_http_ready(void);
bool panel_http_has_action_channel(void);
bool panel_http_diagnostic_row(unsigned index, char *line, size_t size);
void panel_http_tick(bool wifi_online);
bool panel_http_send(const char *path, const void *data, size_t size);
size_t panel_http_receive(char path[49], void *data, size_t capacity);

// Opens a Hue design envelope for this pairing without exposing the link key.
bool panel_http_open_hue(const uint8_t *sealed,size_t size,uint8_t *plain);
