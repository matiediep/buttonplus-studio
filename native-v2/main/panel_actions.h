#pragma once

#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

void panel_actions_init(const char *host, uint16_t port, const char *id, const uint8_t secret[32]);
bool panel_actions_connected(void);
void panel_actions_tick(bool wifi_online);
bool panel_actions_send(const uint8_t *input,size_t size);
