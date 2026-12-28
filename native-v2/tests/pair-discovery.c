#include <assert.h>
#include "../main/pair_discovery.h"

// Exercise the same wire format and subnet rules as the firmware socket.
int main(void) {
    uint8_t packet[] = "BP+FIND1\x00\x01\x02\x03\x04\x05\x06\xff";
    const uint32_t panel = 0xc0a80145, host = 0xc0a80269, mask = 0xfffffc00;
    assert(!pair_discovery_reply(packet, 15, host, panel, mask));
    assert(!pair_discovery_reply(packet, 17, host, panel, mask));
    assert(!pair_discovery_reply(packet, 16, host, panel, 0xffffff00));
    assert(!pair_discovery_reply(packet, 16, panel, panel, mask));
    assert(!pair_discovery_reply(packet, 16, 0xc0a803ff, panel, mask));
    assert(!pair_discovery_reply(packet, 16, 0xc0a80000, panel, mask));
    assert(pair_discovery_reply(packet, 16, host, panel, mask));
    assert(!memcmp(packet, "BP+HERE1\x00\x01\x02\x03\x04\x05\x06\xff", 16));
    assert(!pair_discovery_reply(packet, 16, host, panel, mask));
    memcpy(packet, "BP+FIND1", 8);
    assert(pair_discovery_reply(packet, 16, 0x0affffff - 1, 0x0a000001, 0xff000000));
    return 0;
}
