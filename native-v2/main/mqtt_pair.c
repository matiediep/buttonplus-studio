#include "mqtt_pair.h"
#include "pair_discovery.h"
#include "esp_netif.h"
#include "lwip/sockets.h"
#include <unistd.h>
#include "panel_http.h"
#include "panel_notifications.h"
#include "pairing_spake.h"
#include "wifi_setup.h"

#include <stdatomic.h>
#include <stdio.h>
#include <string.h>

#include "esp_app_desc.h"
#include "http_server_memory.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "mbedtls/gcm.h"
#include "mbedtls/platform_util.h"

enum { PAIR_PORT = 8081, PAIR_WINDOW_US = 120000000, PAIR_TAIL_US = 2500000,
       CODE_BYTES = 5, CHALLENGE_BYTES = 16, PAIR_IV_BYTES = 12, PAIR_TAG_BYTES = 16,
       PAIR_PREFIX_BYTES = SPAKE_POINT_BYTES + SPAKE_MAC_BYTES, MAX_BODY = 1700 };
enum { PAIR_READY, PAIR_CHECKING, PAIR_FAILED, PAIR_SAVED };

static httpd_handle_t server;
static QueueHandle_t inbox;
static atomic_int result;
static atomic_bool accept_request;
static int64_t close_at, expires_at, next_open_attempt;
static bool failure_seen, restart_for_http;
static char identity[64], share[2 * SPAKE_POINT_BYTES + 1];
static char code[CODE_BYTES + 1], challenge[CHALLENGE_BYTES * 2 + 1], panel_id[7], mac_string[18];

static void hex_encode(char *output, const uint8_t *bytes, size_t size) {
    for (size_t i = 0; i < size; ++i) snprintf(output + 2 * i, 3, "%02x", bytes[i]);
}

static esp_err_t reply(httpd_req_t *req, const char *status, const char *body) {
    httpd_resp_set_status(req, status);
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_sendstr(req, body);
}

static esp_err_t pairing_status(httpd_req_t *req) {
    static const char *const states[] = {"ready", "checking", "failed", "saved"};
    char body[340];
    snprintf(body, sizeof(body),
        "{\"state\":\"%s\",\"id\":\"%s\",\"mac\":\"%s\",\"firmware\":\"%.25s\",\"challenge\":\"%s\",\"spake2\":\"%s\"}",
        states[atomic_load(&result)], panel_id, mac_string, esp_app_get_description()->version, challenge, share);
    return reply(req, "200 OK", body);
}

static bool decrypt(const uint8_t *body, size_t size, char *plain, uint8_t confirmation[SPAKE_MAC_BYTES]) {
    uint8_t key[SPAKE_KEY_BYTES];
    const uint8_t *iv = body + PAIR_PREFIX_BYTES;
    const size_t data_size = size - PAIR_PREFIX_BYTES - PAIR_IV_BYTES - PAIR_TAG_BYTES;
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    const bool valid = pairing_spake_finish(identity, body, body + SPAKE_POINT_BYTES, key, confirmation) == 0 &&
        mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, key, sizeof(key) * 8) == 0 &&
        mbedtls_gcm_auth_decrypt(&gcm, data_size, iv, PAIR_IV_BYTES,
            (const uint8_t *)identity, strlen(identity), body + size - PAIR_TAG_BYTES, PAIR_TAG_BYTES,
            iv + PAIR_IV_BYTES, (uint8_t *)plain) == 0;
    mbedtls_gcm_free(&gcm);
    mbedtls_platform_zeroize(key, sizeof(key));
    if (valid) plain[data_size] = '\0';
    return valid;
}

static esp_err_t pairing_post(httpd_req_t *req) {
    char type[32];
    if (httpd_req_get_hdr_value_str(req, "Content-Type", type, sizeof(type)) != ESP_OK ||
        strcmp(type, "application/octet-stream") != 0)
        return reply(req, "415 Unsupported Media Type", "{\"error\":\"expected_encrypted_body\"}");
    if (!atomic_load(&accept_request)) return reply(req, "409 Conflict", "{\"error\":\"pairing_busy\"}");
    if (req->content_len <= PAIR_PREFIX_BYTES + PAIR_IV_BYTES + PAIR_TAG_BYTES || req->content_len > MAX_BODY)
        return reply(req, "400 Bad Request", "{\"error\":\"invalid_length\"}");

    uint8_t body[MAX_BODY];
    size_t total = 0;
    while (total < req->content_len) {
        const int count = httpd_req_recv(req, (char *)body + total, req->content_len - total);
        if (count <= 0) return ESP_FAIL;
        total += count;
    }
    if (!atomic_exchange(&accept_request, false) || esp_timer_get_time() >= expires_at)
        return reply(req, "409 Conflict", "{\"error\":\"pairing_busy\"}");
    char plain[MAX_BODY] = {0};
    uint8_t confirmation[SPAKE_MAC_BYTES];
    const bool valid = decrypt(body, total, plain, confirmation);
    pairing_spake_reset();
    if (!valid) {
        atomic_store(&result, PAIR_FAILED);
        mbedtls_platform_zeroize(plain, sizeof(plain));
        return reply(req, "403 Forbidden", "{\"error\":\"invalid_pairing_code\"}");
    }
    atomic_store(&result, PAIR_CHECKING);
    xQueueOverwrite(inbox, plain);
    mbedtls_platform_zeroize(plain, sizeof(plain));
    char mac[2 * SPAKE_MAC_BYTES + 1], response[110];
    hex_encode(mac, confirmation, sizeof(confirmation));
    snprintf(response, sizeof(response), "{\"state\":\"checking\",\"confirmation\":\"%s\"}", mac);
    return reply(req, "202 Accepted", response);
}

static esp_err_t station_only(httpd_handle_t handle, int fd) {
    (void)handle;
    return wifi_setup_station_client(fd);
}

static int discovery_fd = -1;
static int64_t next_discovery;
static esp_netif_t *discovery_netif;

// Release the temporary LAN socket on dismissal, disconnect or interface change.
static void stop_discovery(void) {
    if (discovery_fd >= 0) close(discovery_fd);
    discovery_fd = -1;
    discovery_netif = NULL;
    next_discovery = 0;
}

// Bind only to the active station or Ethernet interface, never the setup hotspot.
static bool start_discovery(esp_netif_t *netif) {
    struct ifreq iface = {0};
    if (!netif || !esp_netif_is_netif_up(netif) ||
        esp_netif_get_netif_impl_name(netif, iface.ifr_name) != ESP_OK) return false;
    const int fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (fd < 0) return false;
    const struct sockaddr_in local = {.sin_family = AF_INET, .sin_port = htons(PAIR_PORT)};
    if (setsockopt(fd, SOL_SOCKET, SO_BINDTODEVICE, &iface, sizeof(iface)) ||
        bind(fd, (const struct sockaddr *)&local, sizeof(local))) {
        close(fd);
        return false;
    }
    discovery_netif = netif;
    discovery_fd = fd;
    return true;
}

// Poll without blocking buttons. A missing socket never prevents ordinary HTTP pairing.
static void poll_discovery(int64_t now) {
    if (!atomic_load(&accept_request) || now >= expires_at) {
        stop_discovery();
        return;
    }
    if (now < next_discovery) return;
    esp_netif_t *netif = esp_netif_get_default_netif();
    if (netif != discovery_netif) stop_discovery();
    if (discovery_fd < 0 && !start_discovery(netif)) {
        next_discovery = now + 500000;
        return;
    }
    next_discovery = now + 20000;
    uint8_t packet[PAIR_DISCOVERY_SIZE + 1];
    struct sockaddr_in peer;
    socklen_t size = sizeof(peer);
    int length = recvfrom(discovery_fd, packet, sizeof(packet), MSG_DONTWAIT,
                          (struct sockaddr *)&peer, &size);
    if (length != PAIR_DISCOVERY_SIZE || ntohs(peer.sin_port) < 1024) return;
    esp_netif_ip_info_t ip;
    if (esp_netif_get_ip_info(netif, &ip) != ESP_OK || !ip.ip.addr ||
        !pair_discovery_reply(packet, length, ntohl(peer.sin_addr.s_addr),
                              ntohl(ip.ip.addr), ntohl(ip.netmask.addr))) return;
    sendto(discovery_fd, packet, length, MSG_DONTWAIT, (const struct sockaddr *)&peer, size);
    next_discovery = now + 100000;
}

static void close_pairing(void) {
    stop_discovery();
    atomic_store(&accept_request, false);
    if (server && httpd_stop(server) != ESP_OK) return;
    server = NULL;
    if (inbox) {
        char pending[MAX_BODY];
        if (xQueueReceive(inbox, pending, 0) == pdPASS) mbedtls_platform_zeroize(pending, sizeof(pending));
        vQueueDeleteWithCaps(inbox);
        inbox = NULL;
    }
    pairing_spake_reset();
    mbedtls_platform_zeroize(code, sizeof(code));
}

static void open_pairing(void) {
    uint8_t mac[6], random[CHALLENGE_BYTES], public[SPAKE_POINT_BYTES];
    if (esp_read_mac(mac, ESP_MAC_WIFI_STA) != ESP_OK) return;
    snprintf(panel_id, sizeof(panel_id), "%02x%02x%02x", mac[3], mac[4], mac[5]);
    snprintf(mac_string, sizeof(mac_string), MACSTR, MAC2STR(mac));
    esp_fill_random(random, CODE_BYTES);
    for (size_t i=0; i<CODE_BYTES; ++i) code[i] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[random[i] & 31];
    esp_fill_random(random, CHALLENGE_BYTES);
    hex_encode(challenge, random, CHALLENGE_BYTES);
    mbedtls_platform_zeroize(random, sizeof(random));

    snprintf(identity, sizeof(identity), "buttonplus-pair/v2/%s/%s", panel_id, challenge);
    if (pairing_spake_offer(identity, code, public) != 0) {
        close_pairing();
        return;
    }
    hex_encode(share, public, sizeof(public));
    inbox = xQueueCreateWithCaps(1, MAX_BODY, http_server_memory_caps());
    if (!inbox) {
        close_pairing();
        return;
    }
    httpd_config_t config = http_server_config();
    config.server_port = PAIR_PORT;
    config.ctrl_port = 32769;
    config.stack_size = 10240;
    config.max_open_sockets = 2;
    config.max_uri_handlers = 2;
    config.recv_wait_timeout = 2;
    config.send_wait_timeout = 2;
    config.lru_purge_enable = true;
    config.open_fn = station_only;
    const httpd_uri_t routes[] = {
        {.uri="/studio/pair", .method=HTTP_GET, .handler=pairing_status},
        {.uri="/studio/pair", .method=HTTP_POST, .handler=pairing_post},
    };
    esp_err_t error = httpd_start(&server, &config);
    for (size_t i = 0; i < sizeof(routes) / sizeof(routes[0]) && error == ESP_OK; ++i)
        error = httpd_register_uri_handler(server, &routes[i]);
    if (error != ESP_OK) {
        ESP_LOGW("studio-pair", "Pairing server: %s", esp_err_to_name(error));
        close_pairing();
        return;
    }
    expires_at = esp_timer_get_time() + PAIR_WINDOW_US;
    close_at = expires_at;
    failure_seen = false;
    atomic_store(&result, PAIR_READY);
    atomic_store(&accept_request, true);
}

void mqtt_pair_tick(bool wifi_connected, bool requested) {
    if (!wifi_connected) {
        if (server) close_pairing();
        if (restart_for_http && !server) esp_restart();
        next_open_attempt = 0;
        return;
    }
    const int64_t now = esp_timer_get_time();
    if (requested && server && atomic_load(&result) == PAIR_FAILED) close_pairing();
    if (!server && (requested || (!panel_http_selected() && now >= next_open_attempt))) {
        open_pairing();
        next_open_attempt = now + PAIR_WINDOW_US + 5000000;
    }
    if (!server) return;
    poll_discovery(now);

    char plain[MAX_BODY];
    if (xQueueReceive(inbox, plain, 0) == pdPASS) {
        if (panel_http_configure(plain) == ESP_OK && panel_notifications_reset_for_pairing()) {
            atomic_store(&result, PAIR_SAVED);
            restart_for_http = true;
        } else {
            atomic_store(&result, PAIR_FAILED);
        }
        close_at = now + PAIR_TAIL_US;
        mbedtls_platform_zeroize(plain, sizeof(plain));
    }
    if (!failure_seen && atomic_load(&result) == PAIR_FAILED) {
        failure_seen = true;
        close_at = now + PAIR_TAIL_US;
        next_open_attempt = INT64_MAX;
    }
    if (now >= close_at && atomic_load(&result) != PAIR_CHECKING) {
        close_pairing();
        if (restart_for_http && !server) esp_restart();
    }
}

bool mqtt_pair_active(void) { return server != NULL; }
void mqtt_pair_dismiss(void) {
    const int state = atomic_load(&result);
    if (!server || (state != PAIR_READY && state != PAIR_FAILED)) return;
    next_open_attempt = INT64_MAX;
    close_pairing();
}

const char *mqtt_pair_code(void) { return code; }

const char *mqtt_pair_ready_code(void) {
    return server && atomic_load(&result) == PAIR_READY ? code : "";
}

const char *mqtt_pair_status_text(void) {
    switch (atomic_load(&result)) {
        case PAIR_CHECKING: return "Checking secure connection";
        case PAIR_FAILED: return "Pairing failed. Try again.";
        case PAIR_SAVED: return "Saved. Restarting...";
        default: return "Enter code / press a button to exit";
    }
}
