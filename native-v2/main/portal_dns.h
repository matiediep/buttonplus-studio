#pragma once

#include "esp_netif.h"

esp_err_t portal_dns_start(esp_netif_t *ap);
void portal_dns_poll(void);
void portal_dns_stop(void);
