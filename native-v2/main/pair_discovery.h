#pragma once

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// The eight opaque bytes correlate a reply with a search. No panel data is advertised.
enum { PAIR_DISCOVERY_SIZE = 16 };

// Accept one exact local query and replace only the request tag in the reply.
static inline bool pair_discovery_reply(uint8_t *packet, size_t size, uint32_t peer,
                                        uint32_t local, uint32_t mask) {
    if (size != PAIR_DISCOVERY_SIZE || memcmp(packet, "BP+FIND1", 8) ||
        !mask || peer == local || (peer & mask) != (local & mask) ||
        (peer & 0xf0000000U) >= 0xe0000000U || !(peer >> 24) || (peer >> 24) == 127 ||
        (~mask > 1U && ((peer & ~mask) == 0 || (peer & ~mask) == ~mask))) return false;
    memcpy(packet, "BP+HERE1", 8);
    return true;
}
