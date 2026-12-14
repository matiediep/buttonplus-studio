#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_netif.h"

// Values used by the owner command and stored as one NVS byte.
typedef enum {
    PANEL_ETH_AUTO, PANEL_ETH_100_FULL, PANEL_ETH_100_HALF,
    PANEL_ETH_10_FULL, PANEL_ETH_10_HALF, PANEL_ETH_MODE_COUNT
} panel_eth_mode;

typedef struct {
    bool present, link, full_duplex, testing;
    unsigned speed;
    panel_eth_mode mode;
} panel_eth_status;

// Probes the V2 connector and starts DHCP on a detected W5500.
esp_err_t panel_ethernet_init(void);
// Advances negotiation, owner trials and restoration from the supervisor.
void panel_ethernet_tick(void);
// Returns the Ethernet address after physical link and DHCP are both ready.
uint32_t panel_ethernet_ip(void);
// Returns the Ethernet interface for the existing local listener check.
esp_netif_t *panel_ethernet_netif(void);
// Reads a snapshot for local and owner diagnostics.
panel_eth_status panel_ethernet_status(void);
// Queues an authenticated mode trial. Confirmation must arrive over Ethernet.
bool panel_ethernet_request(uint8_t mode, uint32_t token);
bool panel_ethernet_confirm(uint32_t token);
uint32_t panel_ethernet_trial(void);
