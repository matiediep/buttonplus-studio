#pragma once

#include <stdint.h>

enum { SPAKE_POINT_BYTES = 65, SPAKE_KEY_BYTES = 16, SPAKE_MAC_BYTES = 32 };

int pairing_spake_offer(const char *identity, const char *code, uint8_t panel[SPAKE_POINT_BYTES]);
int pairing_spake_finish(const char *identity, const uint8_t client[SPAKE_POINT_BYTES],
    const uint8_t client_mac[SPAKE_MAC_BYTES], uint8_t encryption[SPAKE_KEY_BYTES],
    uint8_t panel_mac[SPAKE_MAC_BYTES]);
void pairing_spake_reset(void);
