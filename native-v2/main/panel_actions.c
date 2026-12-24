#include "panel_actions.h"

#include <stdatomic.h>
#include <stdio.h>
#include <string.h>

#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_transport_tcp.h"
#include "esp_transport_ws.h"
#include "freertos/idf_additions.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "http_server_memory.h"
#include "device_list.h"
#include "panel_model.h"
#include "lwip/sockets.h"
#include "lwip/tcp.h"
#include "mbedtls/constant_time.h"
#include "mbedtls/gcm.h"
#include "mbedtls/md.h"
#include "mbedtls/platform_util.h"

enum {
    CHALLENGE = 1, HELLO = 2, READY = 3, INPUT = 4, ACK = 5,
    CHALLENGE_BYTES = 16, ACTION_TAG_BYTES = 16, ACTION_IV_BYTES = 12, INPUT_BYTES = 26, HASH_BYTES = 32,
    FRAME_BYTES = 1 + ACTION_IV_BYTES + INPUT_BYTES + ACTION_TAG_BYTES,
    ACK_TIMEOUT_MS = 350, IO_TIMEOUT_MS = 500, CONNECT_TIMEOUT_MS = 1500,
    POLL_MS = 20, IDLE_LIMIT_MS = 40000, RETRY_LIMIT = 3, QUEUE_SIZE = 64
};
typedef struct { uint8_t bytes[INPUT_BYTES]; size_t size; uint32_t queued_at; } action_input;
typedef struct {
    esp_transport_handle_t ws;
    uint8_t key[HASH_BYTES], encryption_key[HASH_BYTES];
    int64_t last_read;
} connection;

static const char *const TAG = "panel-actions";
static char target[16], panel_id[7];
static uint16_t target_port;
static uint8_t secret[HASH_BYTES];
static QueueHandle_t queue;
static atomic_bool wifi;

void panel_actions_init(const char *host, uint16_t port, const char *id, const uint8_t key[32]) {
    if (!port) return;
    snprintf(target, sizeof(target), "%s", host);
    snprintf(panel_id, sizeof(panel_id), "%s", id);
    memcpy(secret, key, sizeof(secret));
    target_port = port;
    queue = xQueueCreateWithCaps(QUEUE_SIZE, sizeof(action_input), http_server_memory_caps());
}

static int64_t now_ms(void) {
    return esp_timer_get_time() / 1000;
}

bool panel_actions_send(const uint8_t *input,size_t size) {
    if ((size < 11 || size > 14) && size!=25 && size!=INPUT_BYTES) return false;
    if (size>=25 && (!atomic_load(&wifi) || !queue)) return false;
    if (input[2] == DEVICE_LIST_MEDIA_VOLUME_REPEAT &&
            (!atomic_load(&wifi) || !queue || uxQueueMessagesWaiting(queue))) return false;
    action_input action={.size=size,.queued_at=(uint32_t)now_ms()};
    memcpy(action.bytes,input,size);
    if (queue && xQueueSend(queue, &action, 0) == pdPASS) return true;
    ESP_LOGW(TAG, "No room for a new button input");
    return false;
}

static bool hmac(const uint8_t key[HASH_BYTES], const uint8_t *data, size_t size, uint8_t digest[HASH_BYTES]) {
    return mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), key, HASH_BYTES,
        data, size, digest) == 0;
}

static bool signed_frame(const connection *link, uint8_t type, const uint8_t *data, size_t size,
        uint8_t frame[1 + HASH_BYTES]) {
    uint8_t message[1 + FRAME_BYTES] = {type};
    if (size) memcpy(message + 1, data, size);
    frame[0] = type;
    return hmac(link->key, message, 1 + size, frame + 1);
}

static bool send_frame(const connection *link, uint8_t *frame, int size) {
    return esp_transport_ws_send_raw(link->ws, WS_TRANSPORT_OPCODES_BINARY | WS_TRANSPORT_OPCODES_FIN,
        (const char *)frame, size, IO_TIMEOUT_MS) == size;
}

static int read_frame(connection *link, uint8_t *frame, int capacity, int timeout_ms) {
    const int ready = esp_transport_poll_read(link->ws, timeout_ms);
    if (ready <= 0) return ready;
    int size = esp_transport_read(link->ws, (char *)frame, capacity, IO_TIMEOUT_MS);
    if (size < 0) return -1;
    link->last_read = now_ms();
    const int opcode = esp_transport_ws_get_read_opcode(link->ws);
    if (opcode == WS_TRANSPORT_OPCODES_CLOSE) return -1;
    if (!size) return 0; // ESP-IDF handles ping and pong.
    const int length = esp_transport_ws_get_read_payload_len(link->ws);
    if (length < size || length > capacity || !esp_transport_ws_get_fin_flag(link->ws) ||
            opcode != WS_TRANSPORT_OPCODES_BINARY) return -1;
    while (size < length) {
        const int part = esp_transport_read(link->ws, (char *)frame + size, length - size, IO_TIMEOUT_MS);
        if (part <= 0) return -1;
        size += part;
    }
    return size;
}

static int wait_frame(connection *link, uint8_t *frame, int size, int timeout_ms) {
    const int64_t deadline = now_ms() + timeout_ms;
    while (atomic_load(&wifi)) {
        const int remaining = deadline - now_ms();
        if (remaining <= 0) return 0;
        const int received = read_frame(link, frame, size, remaining);
        if (received) return received;
    }
    return -1;
}

static atomic_bool authenticated;

// Report whether the current action session completed the handshake.
bool panel_actions_connected(void) { return atomic_load(&authenticated); }

static bool authenticate(connection *link) {
    uint8_t challenge[1 + CHALLENGE_BYTES];
    if (wait_frame(link, challenge, sizeof(challenge), IO_TIMEOUT_MS) != sizeof(challenge) ||
            challenge[0] != CHALLENGE) return false;
    uint8_t context[13 + 6 + CHALLENGE_BYTES] = "BP-ACTIONS/1 ";
    memcpy(context + 13, panel_id, 6);
    memcpy(context + 19, challenge + 1, CHALLENGE_BYTES);
    const uint8_t input_type = INPUT;
    uint8_t proof[1 + HASH_BYTES], expected[1 + HASH_BYTES], reply[1 + HASH_BYTES];
    return hmac(secret, context, sizeof(context), link->key) &&
        hmac(link->key, &input_type, 1, link->encryption_key) &&
        signed_frame(link, HELLO, NULL, 0, proof) && send_frame(link, proof, sizeof(proof)) &&
        signed_frame(link, READY, NULL, 0, expected) &&
        wait_frame(link, reply, sizeof(reply), IO_TIMEOUT_MS) == sizeof(reply) &&
        mbedtls_ct_memcmp(expected, reply, sizeof(reply)) == 0;
}

static bool send_action(connection *link, const action_input *input) {
    uint8_t frame[FRAME_BYTES] = {INPUT};
    const size_t size=1+ACTION_IV_BYTES+input->size+ACTION_TAG_BYTES;
    esp_fill_random(frame + 1, ACTION_IV_BYTES);
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    const bool encrypted = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, link->encryption_key, 256) == 0 &&
        mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, input->size, frame + 1, ACTION_IV_BYTES,
            frame, 1, input->bytes, frame + 1 + ACTION_IV_BYTES, ACTION_TAG_BYTES, frame + size - ACTION_TAG_BYTES) == 0;
    mbedtls_gcm_free(&gcm);
    uint8_t expected[1 + HASH_BYTES], received[1 + HASH_BYTES];
    if (!encrypted || !signed_frame(link, ACK, frame, size, expected)) return false;
    for (unsigned attempt = 0; attempt < RETRY_LIMIT; ++attempt) {
        // Never replay scene choices after an outage.
        if (input->size>=25 && (uint32_t)now_ms()-input->queued_at>1500) return true;
        // A delayed hold signal is obsolete by the time the next step is due.
        if (input->bytes[2] == DEVICE_LIST_MEDIA_VOLUME_REPEAT &&
                (uint32_t)now_ms() - input->queued_at >= PANEL_REPEAT_MS) return true;
        if (!send_frame(link, frame, size)) return false;
        const int64_t deadline = now_ms() + ACK_TIMEOUT_MS;
        int remaining;
        while ((remaining = deadline - now_ms()) > 0) {
            const int result = wait_frame(link, received, sizeof(received), remaining);
            if (result < 0 || (result > 0 && result != sizeof(received))) return false;
            if (result == sizeof(received) && mbedtls_ct_memcmp(expected, received, sizeof(expected)) == 0)
                return true;
        }
    }
    return false;
}

static void exchange(connection *link) {
    if (!authenticate(link)) return;
    atomic_store(&authenticated, true);
    action_input input;
    uint8_t unsolicited[1 + HASH_BYTES];
    while (atomic_load(&wifi)) {
        if (xQueuePeek(queue, &input, 0) == pdPASS) {
            if (!send_action(link, &input)) return;
            xQueueReceive(queue, &input, 0);
        } else {
            const int result = read_frame(link, unsolicited, sizeof(unsolicited), POLL_MS);
            if (result < 0 || now_ms() - link->last_read > IDLE_LIMIT_MS) return;
        }
    }
}

static void action_worker(void *arg) {
    (void)arg;
    char path[40];
    snprintf(path, sizeof(path), "/buttonplus/actions/v1/%s", panel_id);
    const esp_transport_ws_config_t config = {.ws_path = path};
    while (true) {
        if (atomic_load(&wifi)) {
            esp_transport_handle_t tcp = esp_transport_tcp_init();
            connection link = {.ws = tcp ? esp_transport_ws_init(tcp) : NULL};
            if (link.ws && esp_transport_ws_set_config(link.ws, &config) == ESP_OK &&
                    esp_transport_connect(link.ws, target, target_port, CONNECT_TIMEOUT_MS) >= 0) {
                const int enabled = 1;
                const int fd = esp_transport_get_socket(link.ws);
                if (fd >= 0) setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &enabled, sizeof(enabled));
                exchange(&link);
                atomic_store(&authenticated, false);
            }
            if (link.ws) esp_transport_destroy(link.ws);
            if (tcp) esp_transport_destroy(tcp);
            mbedtls_platform_zeroize(link.key, sizeof(link.key));
            mbedtls_platform_zeroize(link.encryption_key, sizeof(link.encryption_key));
        }
        vTaskDelay(pdMS_TO_TICKS(500));
    }
}

void panel_actions_tick(bool wifi_online) {
    static bool running;
    atomic_store(&wifi, wifi_online);
    if (!running && queue && wifi_online)
        running = xTaskCreateWithCaps(action_worker, "panel-actions", 6144, NULL, 4, NULL,
            http_server_memory_caps()) == pdPASS;
}
