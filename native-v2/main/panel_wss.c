#include "panel_wss.h"

#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_transport_ssl.h"
#include "esp_transport_ws.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "lwip/inet.h"
#include "lwip/sockets.h"
#include "lwip/tcp.h"
#include "nvs.h"

enum { PATH_MAX_BYTES = 48, WIRE_MAX = 8192 + PATH_MAX_BYTES + 1, QUEUE_SIZE = 16 };
typedef struct {
    uint32_t port;
    char host[16];
    char certificate[1024];
} link_settings;
typedef struct {
    link_settings settings;
    char token[65];
} link_record;
typedef struct {
    size_t size;
    uint8_t data[];
} packet;

static const char *const TAG = "panel-wss";
static const char *partition_label;
static char panel_id[7];
static link_record active, candidate;
// A fresh configuration is mutable only before the worker starts.
static bool pending;
static unsigned attempts;
static QueueHandle_t tx, rx;
static atomic_bool selected, online, wifi, stop_requested, worker_running;
static atomic_int last_failure, pair_result;

static esp_err_t save(const link_record *value) {
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(partition_label, "probe", NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_blob(handle, "wss2", value, sizeof(*value));
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    return error;
}

static bool valid(const link_settings *value) {
    struct in_addr parsed;
    return value->port && value->port <= 65535 &&
        memchr(value->host, 0, sizeof(value->host)) && inet_aton(value->host,&parsed)==1 &&
        memchr(value->certificate, 0, sizeof(value->certificate)) &&
        strncmp(value->certificate, "-----BEGIN CERTIFICATE-----", 27) == 0;
}

static bool valid_token(const char value[65]) {
    return value[64] == 0 && strspn(value, "0123456789abcdef") == 64;
}

void panel_wss_init(const char *partition, const char *id) {
    partition_label = partition;
    snprintf(panel_id, sizeof(panel_id), "%s", id);
    nvs_handle_t handle;
    if (nvs_open_from_partition(partition_label, "probe", NVS_READONLY, &handle) != ESP_OK) return;
    size_t length = sizeof(active);
    bool ready = nvs_get_blob(handle, "wss2", &active, &length) == ESP_OK && length == sizeof(active) &&
        valid(&active.settings) && valid_token(active.token);
    atomic_store(&selected, ready);
    nvs_close(handle);
}

esp_err_t panel_wss_configure(const char *json) {
    if (pending && atomic_load(&pair_result) == PANEL_WSS_PAIRING) return ESP_ERR_INVALID_STATE;
    cJSON *document = cJSON_ParseWithOpts(json, NULL, true);
    const cJSON *host = cJSON_GetObjectItemCaseSensitive(document, "host");
    const cJSON *cert = cJSON_GetObjectItemCaseSensitive(document, "cert");
    const cJSON *port = cJSON_GetObjectItemCaseSensitive(document, "port");
    const cJSON *token = cJSON_GetObjectItemCaseSensitive(document, "token");
    bool ok = cJSON_IsString(host) && cJSON_IsString(cert) && cJSON_IsNumber(port) && cJSON_IsString(token) &&
        port->valuedouble == port->valueint && port->valueint >= 1 && port->valueint <= 65535 &&
        strlen(host->valuestring) < sizeof(candidate.settings.host) &&
        strlen(cert->valuestring) < sizeof(candidate.settings.certificate) &&
        strlen(token->valuestring) == 64 && valid_token(token->valuestring);
    if (ok) {
        candidate = (link_record){.settings.port = port->valueint};
        strcpy(candidate.settings.host, host->valuestring);
        strcpy(candidate.settings.certificate, cert->valuestring);
        strcpy(candidate.token, token->valuestring);
        ok = valid(&candidate.settings);
    }
    cJSON_Delete(document);
    if (!ok) return ESP_ERR_INVALID_ARG;
    attempts = 0;
    pending = true;
    atomic_store(&pair_result, PANEL_WSS_PAIRING);
    atomic_store(&stop_requested, true);
    return ESP_OK;
}

bool panel_wss_selected(void) { return atomic_load(&selected); }
bool panel_wss_connected(void) { return atomic_load(&online) && panel_wss_selected(); }
int panel_wss_last_failure(void) { return atomic_load(&last_failure); }
panel_wss_pair_result panel_wss_pair_status(void) { return atomic_load(&pair_result); }

static packet *allocate(size_t size) {
    packet *message = heap_caps_malloc(sizeof(*message) + size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (message) message->size = size;
    return message;
}

static void drain(QueueHandle_t queue) {
    packet *message;
    while (xQueueReceive(queue, &message, 0) == pdPASS) free(message);
}

bool panel_wss_send(const char *path, const void *data, size_t size) {
    const size_t length = strlen(path);
    if (!panel_wss_connected() || !length || length > PATH_MAX_BYTES || !size || size > 8192) return false;
    packet *message = allocate(1 + length + size);
    if (!message) return false;
    message->data[0] = length;
    memcpy(message->data + 1, path, length);
    memcpy(message->data + 1 + length, data, size);
    if (xQueueSend(tx, &message, 0) == pdPASS) return true;
    free(message);
    return false;
}

size_t panel_wss_receive(char path[49], void *data, size_t capacity) {
    packet *message;
    if (!panel_wss_connected() || xQueueReceive(rx, &message, 0) != pdPASS) return 0;
    const size_t length = message->data[0];
    size_t size = 0;
    if (length && length <= PATH_MAX_BYTES && length + 1 < message->size && message->size - length - 1 <= capacity) {
        memcpy(path, message->data + 1, length);
        path[length] = 0;
        size = message->size - length - 1;
        memcpy(data, message->data + 1 + length, size);
    }
    free(message);
    return size;
}

static int receive_frame(esp_transport_handle_t ws, char *buffer) {
    int ready = esp_transport_poll_read(ws, 20);
    if (ready <= 0) return ready;
    int size = esp_transport_read(ws, buffer, WIRE_MAX, 2500);
    if (size <= 0) return size; // The transport handles control frames.
    const int frame_size = esp_transport_ws_get_read_payload_len(ws);
    if (frame_size < size || frame_size > WIRE_MAX || !esp_transport_ws_get_fin_flag(ws) ||
        esp_transport_ws_get_read_opcode(ws) != WS_TRANSPORT_OPCODES_BINARY) return -100;
    while (size < frame_size) {
        const int part = esp_transport_read(ws, buffer + size, frame_size - size, 2500);
        if (part <= 0) return -101;
        size += part;
    }
    packet *message = allocate(size);
    if (!message) return -102;
    memcpy(message->data, buffer, size);
    if (xQueueSend(rx, &message, pdMS_TO_TICKS(100)) != pdPASS) {
        ESP_LOGW(TAG, "Input queue full");
        free(message);
    }
    return 0;
}

static bool connected(void) {
    return atomic_load(&wifi) && !atomic_load(&stop_requested);
}

static void worker(void *arg) {
    const link_record *link = arg;
    const bool pairing = link == &candidate;
    const link_settings *settings = &link->settings;
    char *buffer = heap_caps_malloc(WIRE_MAX, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    esp_transport_handle_t tls = esp_transport_ssl_init();
    esp_transport_handle_t ws = tls ? esp_transport_ws_init(tls) : NULL;
    if (buffer && ws) {
        char path[32], headers[96];
        snprintf(path, sizeof(path), "/buttonplus/v1/%s", panel_id);
        snprintf(headers, sizeof(headers), "Authorization: Bearer %s\r\n", link->token);
        esp_transport_ssl_set_cert_data(tls, settings->certificate, strlen(settings->certificate) + 1);
        esp_transport_ssl_set_common_name(tls, "buttonplus-studio.local");
        const esp_transport_ws_config_t config = {.ws_path=path,.headers=headers};
        if (esp_transport_ws_set_config(ws, &config) == ESP_OK &&
            esp_transport_connect(ws, settings->host, settings->port, 4000) >= 0 && connected() &&
            (!pairing || save(link) == ESP_OK)) {
            const int fd = esp_transport_get_socket(ws);
            const int enabled = 1;
            if (fd >= 0 && setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &enabled, sizeof(enabled)) != 0)
                ESP_LOGW(TAG, "Unable to set TCP_NODELAY");
            if (pairing) {
                active = *link;
                atomic_store(&pair_result, PANEL_WSS_PAIRED);
            }
            atomic_store(&selected, true);
            atomic_store(&online, true);
            ESP_LOGI(TAG, "Secure connection established");
            int failure = 1;
            while (connected()) {
                packet *message;
                if (xQueueReceive(tx, &message, 0) == pdPASS) {
                    const int result = esp_transport_ws_send_raw(ws, WS_TRANSPORT_OPCODES_BINARY | WS_TRANSPORT_OPCODES_FIN,
                        (char *)message->data, message->size, 2500);
                    const bool sent = result == message->size;
                    free(message);
                    if (!sent) {
                        failure = -200;
                        break;
                    }
                }
                const int received = receive_frame(ws, buffer);
                if (received < 0) {
                    failure = received;
                    break;
                }
            }
            atomic_store(&last_failure, failure);
            ESP_LOGW(TAG, "Secure connection ended (%d)", failure);
        }
    }
    atomic_store(&online, false);
    if (ws) { esp_transport_close(ws); esp_transport_destroy(ws); }
    if (tls) esp_transport_destroy(tls);
    free(buffer);
    drain(tx);
    drain(rx);
    atomic_store(&worker_running, false);
    vTaskDelete(NULL);
}

void panel_wss_tick(bool wifi_online) {
    atomic_store(&wifi, wifi_online);
    if (atomic_load(&worker_running)) return;
    if (pending && (atomic_load(&pair_result) == PANEL_WSS_PAIRED || attempts >= 6)) {
        if (atomic_load(&pair_result) != PANEL_WSS_PAIRED)
            atomic_store(&pair_result, PANEL_WSS_PAIR_FAILED);
        pending = false;
        memset(&candidate, 0, sizeof(candidate));
    }
    if (!wifi_online || (!panel_wss_selected() && !pending)) return;
    static TickType_t next;
    const TickType_t now = xTaskGetTickCount();
    if ((int32_t)(now - next) < 0) return;
    next = now + pdMS_TO_TICKS(5000);
    if (!tx) tx = xQueueCreate(QUEUE_SIZE, sizeof(packet *));
    if (!rx) rx = xQueueCreate(QUEUE_SIZE, sizeof(packet *));
    if (!tx || !rx) return;
    if (pending) ++attempts;
    atomic_store(&stop_requested, false);
    atomic_store(&worker_running, true);
    if (xTaskCreate(worker, "panel-wss", 6144, pending ? &candidate : &active, 4, NULL) != pdPASS) atomic_store(&worker_running, false);
}
