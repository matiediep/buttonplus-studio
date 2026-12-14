#include "wifi_portal.h"
#include "portal_dns.h"
#include "wifi_setup.h"

#include <inttypes.h>
#include <stdio.h>
#include <string.h>

#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_random.h"
#include "esp_wifi.h"
#include "esp_wifi_default.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "http_server_memory.h"
#include "lwip/sockets.h"
#include "mbedtls/platform_util.h"

#define PORTAL_HOST       "192.168.4.1"
#define PORTAL_URL        "http://" PORTAL_HOST "/"

static const char *TAG = "wifi-setup";
static const wifi_portal_backend *backend;
static esp_netif_t *ap_netif;
static httpd_handle_t server;
static char ap_code[WIFI_SETUP_CODE_SIZE];
static char ap_name[33];
static uint32_t ap_session;

extern const char page[] asm("_binary_wifi_portal_html_start");
static const char CONNECTING_MESSAGE[] =
    "Button+ is trying to join your Wi-Fi network. "
    "If it connects, the setup hotspot will close. Check the panel for its new IP address.";

// Sends the existing uncached text response and status.
static esp_err_t send_text(httpd_req_t *req, const char *status, const char *body) {
    httpd_resp_set_status(req, status);
    httpd_resp_set_type(req, "text/plain; charset=utf-8");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_sendstr(req, body);
}

// Redirects captive-network probes to the local setup page.
static esp_err_t portal_redirect(httpd_req_t *req) {
    httpd_resp_set_hdr(req, "Location", PORTAL_URL);
    httpd_resp_set_hdr(req, "Connection", "close");
    return send_text(req, "302 Found", "Open the Button+ setup page.");
}

// Serves the setup form on the captive portal host.
static esp_err_t setup_page(httpd_req_t *req) {
    char host[24];
    if (httpd_req_get_hdr_value_str(req, "Host", host, sizeof(host)) == ESP_OK &&
            strcmp(host, PORTAL_HOST) != 0 && strcmp(host, PORTAL_HOST ":80") != 0)
        return portal_redirect(req);
    httpd_resp_set_type(req, "text/html; charset=utf-8");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    httpd_resp_set_hdr(req, "X-Frame-Options", "DENY");
    return httpd_resp_sendstr(req, page);
}

// Returns the shared Wi-Fi scan results to the setup page.
static esp_err_t scan_networks(httpd_req_t *req) {
    if (!backend->accepting())
        return send_text(req, "409 Conflict", "Wait for the connection attempt to finish.");
    char *json = backend->scan_json();
    if (!json)
        return send_text(req, "503 Service Unavailable", "Scan unavailable. Enter the network name or try again.");
    httpd_resp_set_type(req, "application/json; charset=utf-8");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    const esp_err_t error = httpd_resp_sendstr(req, json);
    cJSON_free(json);
    return error;
}

// Maps the current connection result to the setup response.
static esp_err_t setup_result(httpd_req_t *req) {
    const wifi_form_feedback state = backend->feedback();
    if (state == FORM_CONNECTING)
        return send_text(req, "202 Accepted", CONNECTING_MESSAGE);
    if (state == FORM_DONE) {
        char ip[16], message[168];
        backend->ip(ip, sizeof(ip));
        snprintf(message, sizeof(message), "Connected. Panel IP: %s. For a new panel, open Button+ Studio to pair it.",
                 *ip ? ip : "see the display");
        httpd_resp_set_hdr(req, "X-ButtonPlus-Connected", "1");
        return send_text(req, "200 OK", message);
    }
    if (state == FORM_FAILED)
        return send_text(req, "200 OK", "Could not connect. Check the network name and password and try again.");
    if (state == FORM_STORAGE_FAILED)
        return send_text(req, "200 OK", "Connected to Wi-Fi, but the settings could not be saved. Please try again.");
    return send_text(req, "200 OK", "Ready to set up Wi-Fi.");
}

// Validates the local form and forwards the credentials to the connection supervisor.
static esp_err_t setup_submit(httpd_req_t *req) {
    char marker[4] = "";
    if (httpd_req_get_hdr_value_str(req, "X-ButtonPlus-Setup", marker, sizeof(marker)) != ESP_OK ||
            strcmp(marker, "1") != 0)
        return send_text(req, "403 Forbidden", "Open the setup page on this panel.");
    if (!backend->storage_ready())
        return send_text(req, "503 Service Unavailable", "Wi-Fi storage is unavailable.");
    char buf[513];
    if (req->content_len == 0 || req->content_len >= sizeof(buf))
        return send_text(req, "400 Bad Request", "Invalid request.");
    size_t got = 0;
    while (got < req->content_len) {
        int n = httpd_req_recv(req, buf + got, req->content_len - got);
        if (n <= 0) return ESP_FAIL;
        got += n;
    }
    buf[got] = 0;
    if (memchr(buf, 0, got)) {
        mbedtls_platform_zeroize(buf, sizeof(buf));
        return send_text(req, "400 Bad Request", "Invalid request.");
    }
    // cJSON represents strings as C strings. Reject a JSON NUL escape before
    // decoding so it cannot silently truncate credentials. Skip escaped backslashes.
    for (size_t i = 0; i + 1 < got; ++i) {
        if (buf[i] != '\\') continue;
        if (i + 6 <= got && memcmp(buf + i, "\\u0000", 6) == 0) {
            mbedtls_platform_zeroize(buf, sizeof(buf));
            return send_text(req, "400 Bad Request", "Wi-Fi settings cannot contain a NUL character.");
        }
        ++i;
    }
    cJSON *json = cJSON_ParseWithOpts(buf, NULL, true);
    mbedtls_platform_zeroize(buf, sizeof(buf));
    const cJSON *ssid = cJSON_GetObjectItemCaseSensitive(json, "ssid");
    const cJSON *pass = cJSON_GetObjectItemCaseSensitive(json, "password");
    const bool has_ssid = cJSON_IsString(ssid);
    const bool too_long = has_ssid && strlen(ssid->valuestring) > WIFI_SETUP_SSID_MAX_BYTES;
    const bool has_password = cJSON_IsString(pass);
    const esp_err_t submitted = has_ssid && has_password ? backend->submit(ssid->valuestring, pass->valuestring)
        : ESP_ERR_INVALID_ARG;
    if (has_password) mbedtls_platform_zeroize(pass->valuestring, strlen(pass->valuestring));
    cJSON_Delete(json);
    if (too_long)
        return send_text(req, "400 Bad Request", "The network name may be at most 32 bytes in UTF-8.");
    if (submitted == ESP_ERR_INVALID_ARG)
        return send_text(req, "400 Bad Request", "Enter a valid network name and Wi-Fi password.");
    if (submitted != ESP_OK)
        return send_text(req, "409 Conflict", "Button+ is already trying to connect.");
    return send_text(req, "202 Accepted", CONNECTING_MESSAGE);
}

// Accepts portal sockets only on the setup access point and subnet.
static esp_err_t ap_only(httpd_handle_t handle, int sockfd) {
    struct sockaddr_in local = {0}, peer = {0};
    socklen_t local_size = sizeof(local), peer_size = sizeof(peer);
    esp_netif_ip_info_t info;
    if (!ap_netif || esp_netif_get_ip_info(ap_netif, &info) != ESP_OK ||
            getsockname(sockfd, (struct sockaddr *)&local, &local_size) != 0 ||
            getpeername(sockfd, (struct sockaddr *)&peer, &peer_size) != 0 ||
            local.sin_family != AF_INET || peer.sin_family != AF_INET ||
            local.sin_addr.s_addr != info.ip.addr ||
            (peer.sin_addr.s_addr & info.netmask.addr) != (info.ip.addr & info.netmask.addr))
        return ESP_FAIL;
    return ESP_OK;
}

// Stops DNS, HTTP and the AP in the existing order.
void wifi_portal_stop(void) {
    portal_dns_stop();
    if (server) {
        esp_err_t error = httpd_stop(server);
        if (error != ESP_OK) {
            ESP_LOGW(TAG, "HTTP stop: %s", esp_err_to_name(error));
            return;
        }
        server = NULL;
    }
    if (ap_netif) {
        esp_err_t error = esp_wifi_set_mode(WIFI_MODE_STA);
        if (error != ESP_OK) {
            ESP_LOGW(TAG, "AP stop: %s", esp_err_to_name(error));
            return;
        }
        esp_netif_destroy_default_wifi(ap_netif);
        ap_netif = NULL;
    }
    memset(ap_code, 0, sizeof(ap_code));
    ESP_LOGI(TAG, "STA only; setup HTTP, DNS and AP stopped. Free internal heap: %u bytes",
             (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT));
}

// Generates a new SSID and WPA2 setup password for this session.
static void new_ap_credentials(void) {
    const uint32_t previous = ap_session;
    do { ap_session = esp_random() & UINT32_C(0x00ffffff); } while (ap_session == previous);
    snprintf(ap_name, sizeof(ap_name), "ButtonPlus-Setup-%06" PRIX32, ap_session);

    static const char alphabet[] = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    uint8_t random[WIFI_SETUP_CODE_SIZE - 1];
    esp_fill_random(random, sizeof(random));
    for (size_t i = 0; i < sizeof(random); ++i)
        ap_code[i] = alphabet[random[i] & 31u];
    ap_code[sizeof(random)] = '\0';
}

// Starts the setup access point, HTTP handlers and captive DNS.
esp_err_t wifi_portal_start(const wifi_portal_backend *services) {
    if (server) return ESP_OK;
    if (ap_netif) {
        wifi_portal_stop();
        if (ap_netif) return ESP_ERR_INVALID_STATE;
    }
    backend = services;
    ap_netif = esp_netif_create_default_wifi_ap();
    esp_netif_ip_info_t ip;
    esp_err_t dns_error = esp_netif_get_ip_info(ap_netif, &ip);
    if (dns_error == ESP_OK) {
        esp_netif_dns_info_t dns = {.ip = {.type = ESP_IPADDR_TYPE_V4, .u_addr.ip4 = ip.ip}};
        dns_error = esp_netif_set_dns_info(ap_netif, ESP_NETIF_DNS_MAIN, &dns);
    }
    if (dns_error == ESP_OK) {
        uint8_t option = 1;
        dns_error = esp_netif_dhcps_option(ap_netif, ESP_NETIF_OP_SET,
                                          ESP_NETIF_DOMAIN_NAME_SERVER, &option, sizeof(option));
    }
    new_ap_credentials();
    wifi_config_t config = {0};
    config.ap.ssid_len = strlen(ap_name);
    memcpy(config.ap.ssid, ap_name, config.ap.ssid_len);
    strcpy((char *)config.ap.password, ap_code);
    config.ap.authmode = WIFI_AUTH_WPA2_PSK;
    config.ap.max_connection = 2;
    config.ap.channel = 1;
    esp_err_t error = esp_wifi_set_mode(WIFI_MODE_APSTA);
    if (error == ESP_OK) error = esp_wifi_set_config(WIFI_IF_AP, &config);
    httpd_config_t http = http_server_config();
    http.open_fn = ap_only;
    http.recv_wait_timeout = 3;
    http.send_wait_timeout = 3;
    http.max_uri_handlers = 6;
    http.uri_match_fn = httpd_uri_match_wildcard;
    http.max_open_sockets = 3;
    http.lru_purge_enable = true;
    if (error == ESP_OK) error = httpd_start(&server, &http);
    const httpd_uri_t routes[] = {
        {.uri="/", .method=HTTP_GET, .handler=setup_page},
        {.uri="/setup", .method=HTTP_POST, .handler=setup_submit},
        {.uri="/networks", .method=HTTP_GET, .handler=scan_networks},
        {.uri="/result", .method=HTTP_GET, .handler=setup_result},
        {.uri="/*", .method=HTTP_GET, .handler=portal_redirect},
        {.uri="/*", .method=HTTP_HEAD, .handler=portal_redirect},
    };
    for (size_t i = 0; i < sizeof(routes) / sizeof(routes[0]) && error == ESP_OK; ++i)
        error = httpd_register_uri_handler(server, &routes[i]);
    if (error != ESP_OK) {
        wifi_portal_stop();
        return error;
    }
    if (dns_error == ESP_OK) {
        for (unsigned i = 0; i < 10 && !esp_netif_is_netif_up(ap_netif); ++i)
            vTaskDelay(pdMS_TO_TICKS(20));
        dns_error = portal_dns_start(ap_netif);
    }
    if (dns_error == ESP_OK) ESP_LOGI(TAG, "Captive portal DNS active on setup AP");
    else ESP_LOGW(TAG, "Captive portal DNS: %s; direct setup URL available", esp_err_to_name(dns_error));
    ESP_LOGI(TAG, "Setup AP %s at 192.168.4.1; code shown on display", ap_name);
    return ESP_OK;
}

// Polls the captive DNS service while setup HTTP is running.
void wifi_portal_poll(void) {
    if (server) portal_dns_poll();
}

// Reports whether the portal HTTP server exists.
bool wifi_portal_active(void) { return server != NULL; }

// Reports whether the setup interface still exists, including during teardown.
bool wifi_portal_has_ap(void) { return ap_netif != NULL; }

// Returns the password for the active setup screen.
const char *wifi_portal_code(void) { return server ? ap_code : ""; }

// Returns the SSID generated for the setup access point.
const char *wifi_portal_name(void) { return ap_name; }

// Returns the active portal address as the fallback when the station has no address.
esp_ip4_addr_t wifi_portal_ip(void) {
    esp_netif_ip_info_t info;
    if (server && ap_netif && esp_netif_get_ip_info(ap_netif, &info) == ESP_OK)
        return info.ip;
    return (esp_ip4_addr_t){0};
}
