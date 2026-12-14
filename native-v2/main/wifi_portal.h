#pragma once

#include <stdbool.h>
#include "esp_err.h"
#include "esp_netif_ip_addr.h"

enum { WIFI_SETUP_SSID_MAX_BYTES = 32 };

typedef enum { FORM_READY, FORM_CONNECTING, FORM_FAILED, FORM_STORAGE_FAILED, FORM_DONE } wifi_form_feedback;

// Supplies the connection supervisor's existing operations to the local HTTP handlers.
typedef struct {
    bool (*accepting)(void);
    bool (*storage_ready)(void);
    wifi_form_feedback (*feedback)(void);
    char *(*scan_json)(void);
    esp_err_t (*submit)(const char *ssid, const char *password);
    void (*ip)(char *label, size_t size);
} wifi_portal_backend;

esp_err_t wifi_portal_start(const wifi_portal_backend *services);
void wifi_portal_stop(void);
void wifi_portal_poll(void);
bool wifi_portal_active(void);
bool wifi_portal_has_ap(void);
const char *wifi_portal_code(void);
const char *wifi_portal_name(void);
esp_ip4_addr_t wifi_portal_ip(void);
