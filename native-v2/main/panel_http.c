#include "emoji_cache.h"
#include "media_art.h"
#include "favorite_cache.h"
#include "panel_notifications.h"
#include "panel_http.h"
#include "panel_core.h"
#include "panel_http_firmware.h"
#include "panel_http_incidents.h"
#include "panel_pin.h"
#include "panel_actions.h"
#include "panel_control.h"

#include <stdatomic.h>
#include <errno.h>
#include <fcntl.h>
#include "esp_system.h"
#include "esp_attr.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_tls_errors.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/semphr.h"
#include "firmware_update.h"
#include "studio_layout.h"
#include "hardware.h"
#include "button_views.h"
#include "main_views.h"
#include "panel_design.h"
#include "freertos/idf_additions.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "http_server_memory.h"
#include "lwip/inet.h"
#include "lwip/sockets.h"
#include "mbedtls/constant_time.h"
#include "mbedtls/md.h"
#include "mbedtls/gcm.h"
#include "mbedtls/sha256.h"
#include "mqtt_probe.h"
#include "mbedtls/platform_util.h"
#include "nvs.h"
#include "shared_values.h"
#include "wifi_setup.h"
#include "wifi_maintenance.h"
#include "panel_ethernet.h"

#define COMMAND_BASE "/buttonplus/v1"
enum { MAX_PAYLOAD = 8192, HTTP_IV_BYTES = 12, HTTP_TAG_BYTES = 16,
       MAX_MESSAGE = 2 * (MAX_PAYLOAD + HTTP_IV_BYTES + HTTP_TAG_BYTES) + 160,
       HTTP_ROUTE_BYTES = 48, SERVER_PORT = 8082 };
// Accounts for nonce, route, three separators, encrypted hex payload and HMAC.
enum { CONTROL_MESSAGE_BYTES = 32 + HTTP_ROUTE_BYTES + 3 + 64 +
           2 * (PANEL_CONTROL_REQUEST_MAX + HTTP_IV_BYTES + HTTP_TAG_BYTES) };
typedef struct { char host[16]; uint16_t port; uint8_t key[32]; uint16_t action_port; } link_record;
typedef struct { char path[49]; size_t size; uint32_t design_token, live_generation; uint8_t bytes[]; } packet;
typedef struct { char text[80]; size_t size; } response_body;

enum { LIVE_GRANT_FIELDS = 128, LIVE_GRANT_HEADER = 36 };
typedef struct {
    uint32_t design_token;
    uint8_t key[32];
    uint16_t fields[LIVE_GRANT_FIELDS];
    size_t count;
} live_grant;

static const char *partition_label;
// Only the next software reboot may run the one-off pairing check. No credentials in RTC.
static RTC_NOINIT_ATTR uint32_t pairing_marker;
static uint16_t web_port;
static atomic_bool callback_ok;
static atomic_uint link_report;
static bool check_after_boot;
static char panel_id[7], challenge[33];
static char live_challenge[33];
static char firmware_challenge[33], firmware_context;
enum { CONTROL_GRANTS = 8, CONTROL_GRANT_SECONDS = 900 };
typedef struct { uint8_t key[32]; int64_t expires; } control_grant;
static control_grant control_grants[CONTROL_GRANTS];
static char control_challenge[33];
static link_record active;
static live_grant live_writer;
static atomic_uint live_generation;
static uint8_t encryption_key[32];
static QueueHandle_t incoming, outgoing;
static httpd_handle_t server;
static atomic_bool selected, ready, heartbeat_reset;
static const char digits[] = "0123456789abcdef";

static void hex_encode(char *out, const uint8_t *bytes, size_t size) {
    for (size_t i = 0; i < size; ++i) {
        out[2*i] = digits[bytes[i] >> 4];
        out[2*i+1] = digits[bytes[i] & 15];
    }
    out[2*size] = 0;
}

static bool hex_decode(uint8_t *out, const char *text, size_t size) {
    for (size_t i = 0; i < size; ++i) {
        const char *high = strchr(digits, text[2*i]);
        const char *low = strchr(digits, text[2*i+1]);
        if (!high || !low || !*high || !*low) return false;
        out[i] = ((high - digits) << 4) | (low - digits);
    }
    return true;
}

static void renew_nonce(char next[33]) {
    uint8_t random[16];
    esp_fill_random(random, sizeof(random));
    hex_encode(next, random, sizeof(random));
}

static void renew_challenge(void) { renew_nonce(challenge); }

// Rotates the nonce shared by the delegated command and upload routes.
static void renew_firmware_challenge(void) { renew_nonce(firmware_challenge); }

static bool derive_key(const uint8_t secret[32], uint8_t key[32]) {
    static const unsigned char domain[] = "BP-HTTP/2 encryption";
    return mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), secret, 32,
        domain, sizeof(domain) - 1, key) == 0;
}

static bool read_grant(const uint8_t *wire, size_t size, live_grant *grant) {
    if (size < LIVE_GRANT_HEADER + 2 || size > LIVE_GRANT_HEADER + LIVE_GRANT_FIELDS * 2 ||
        (size - LIVE_GRANT_HEADER) % 2) return false;
    grant->design_token = wire[0] | (uint32_t)wire[1] << 8 | (uint32_t)wire[2] << 16 | (uint32_t)wire[3] << 24;
    if (!grant->design_token || !mbedtls_ct_memcmp(wire + 4, active.key, 32)) return false;
    uint8_t any = 0;
    for (size_t i = 0; i < 32; i++) any |= wire[4 + i];
    if (!any) return false;
    memcpy(grant->key, wire + 4, 32);
    grant->count = (size - LIVE_GRANT_HEADER) / 2;
    for (size_t i = 0; i < grant->count; i++) {
        const uint8_t *field = wire + LIVE_GRANT_HEADER + i * 2;
        const uint16_t id = field[0] | (uint16_t)field[1] << 8;
        if (!id || (i && id <= grant->fields[i - 1])) return false;
        grant->fields[i] = id;
    }
    return true;
}

static bool guest_field(const live_grant *grant, const uint8_t *wire, size_t size) {
    const uint8_t *cursor = wire;
    uint16_t id;
    if (!size || !shared_value_read_id(&cursor, wire + size, &id)) return false;
    for (size_t i = 0; i < grant->count; i++) if (grant->fields[i] == id) return true;
    return false;
}

static bool valid(const link_record *link) {
    struct in_addr parsed;
    return memchr(link->host, 0, sizeof(link->host)) && inet_aton(link->host, &parsed) && link->port;
}

void panel_http_init(const char *partition, const char *id) {
    check_after_boot = esp_reset_reason() == ESP_RST_SW && (pairing_marker >> 16) == 0xb9c1;
    web_port = check_after_boot ? (uint16_t)pairing_marker : 0;
    pairing_marker = 0;
    partition_label = partition;
    snprintf(panel_id, sizeof(panel_id), "%s", id);
    nvs_handle_t handle;
    if (nvs_open_from_partition(partition_label, "probe", NVS_READONLY, &handle) != ESP_OK) return;
    size_t size = sizeof(active);
    atomic_store(&selected, nvs_get_blob(handle, "http1", &active, &size) == ESP_OK &&
        (size == sizeof(active) || size == offsetof(link_record, action_port)) && valid(&active));
    if (panel_http_selected()) {
        uint8_t wire[LIVE_GRANT_HEADER + LIVE_GRANT_FIELDS * 2];
        size = sizeof(wire);
        if (nvs_get_blob(handle, "live-writer", wire, &size) == ESP_OK && !read_grant(wire, size, &live_writer))
            mbedtls_platform_zeroize(&live_writer, sizeof(live_writer));
        mbedtls_platform_zeroize(wire, sizeof(wire));
        if (!derive_key(active.key, encryption_key))
            atomic_store(&selected, false);
        else panel_actions_init(active.host, active.action_port, panel_id, active.key);
    }
    nvs_close(handle);
    if (panel_http_selected()) panel_http_firmware_init(partition_label);
}

esp_err_t panel_http_configure(const char *json) {
    cJSON *doc = cJSON_ParseWithOpts(json, NULL, true);
    const cJSON *host = cJSON_GetObjectItemCaseSensitive(doc, "host");
    const cJSON *port = cJSON_GetObjectItemCaseSensitive(doc, "port");
    const cJSON *token = cJSON_GetObjectItemCaseSensitive(doc, "token");
    const cJSON *action_port = cJSON_GetObjectItemCaseSensitive(doc, "actionPort");
    const cJSON *web = cJSON_GetObjectItemCaseSensitive(doc, "webPort");
    const int reference = cJSON_IsNumber(web) && web->valuedouble == web->valueint &&
        web->valueint > 0 && web->valueint <= 65535 ? web->valueint : 0;
    link_record next = {0};
    bool ok = cJSON_IsString(host) && strlen(host->valuestring) < sizeof(next.host) &&
        cJSON_IsNumber(port) && port->valuedouble == port->valueint &&
        port->valueint >= 1 && port->valueint <= 65535 &&
        cJSON_IsString(token) && strlen(token->valuestring) == 64 &&
        hex_decode(next.key, token->valuestring, sizeof(next.key)) &&
        (!action_port || (cJSON_IsNumber(action_port) && action_port->valuedouble == action_port->valueint &&
            action_port->valueint >= 1 && action_port->valueint <= 65535));
    if (ok) {
        strcpy(next.host, host->valuestring);
        next.port = port->valueint;
        if (action_port) next.action_port = action_port->valueint;
        ok = valid(&next);
    }
    if (cJSON_IsString(token)) mbedtls_platform_zeroize(token->valuestring, strlen(token->valuestring));
    cJSON_Delete(doc);
    esp_err_t error = ESP_ERR_INVALID_ARG;
    if (ok) {
        nvs_handle_t handle;
        error = nvs_open_from_partition(partition_label, "probe", NVS_READWRITE, &handle);
        if (error == ESP_OK) {
            const size_t size = next.action_port ? sizeof(next) : offsetof(link_record, action_port);
            error = nvs_set_blob(handle, "http1", &next, size);
            if (error == ESP_OK) {
                const esp_err_t erased = nvs_erase_key(handle, "live-writer");
                if (erased != ESP_OK && erased != ESP_ERR_NVS_NOT_FOUND) error = erased;
            }
            if (error == ESP_OK) {
                error = panel_http_firmware_clear_resume(handle);
            }
            if (error == ESP_OK) error = nvs_commit(handle);
            nvs_close(handle);
        }
    }
    if (error == ESP_OK) pairing_marker = 0xb9c10000u | reference;
    mbedtls_platform_zeroize(&next, sizeof(next));
    return error;
}

bool panel_http_selected(void) { return atomic_load(&selected); }
bool panel_http_ready(void) { return atomic_load(&ready); }
bool panel_http_has_action_channel(void) { return panel_http_selected() && active.action_port; }

static bool mac_with(const uint8_t key[32], const char *direction, const char *message, size_t length, uint8_t out[32]) {
    mbedtls_md_context_t context;
    mbedtls_md_init(&context);
    const bool valid_mac = !mbedtls_md_setup(&context, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 1) &&
        !mbedtls_md_hmac_starts(&context, key, 32) &&
        !mbedtls_md_hmac_update(&context, (const uint8_t *)direction, strlen(direction)) &&
        !mbedtls_md_hmac_update(&context, (const uint8_t *)panel_id, strlen(panel_id)) &&
        !mbedtls_md_hmac_update(&context, (const uint8_t *)message, length) &&
        !mbedtls_md_hmac_finish(&context, out);
    mbedtls_md_free(&context);
    return valid_mac;
}

static bool mac(const char *direction, const char *message, size_t size, uint8_t out[32]) {
    return mac_with(active.key, direction, message, size, out);
}

static esp_err_t reply(httpd_req_t *req, const char *status, const char *body) {
    httpd_resp_set_status(req, status);
    httpd_resp_set_type(req, "text/plain");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    return httpd_resp_sendstr(req, body);
}

enum { BULK_BUFFER_BYTES = 8192, BULK_IDLE_US = 10000000, BULK_TOTAL_US = 70000000, BULK_FIRMWARE_MAX = STUDIO_SLOT_BYTES + 5 + FW_MANIFEST_BYTES + FW_MAX_SIGNATURE };

typedef struct {
    uint8_t *body;
    size_t size;
    bool firmware, artwork, live;
    unsigned generation;
    const char *error;
    SemaphoreHandle_t done;
} bulk_job;

static _Atomic(bulk_job *) pending_bulk;
static atomic_uint transfer_until;

// Reserve time for the bounded upload, its acknowledgement and commit.
static void protect_transfer(void) {
    atomic_store(&transfer_until, (unsigned)(esp_timer_get_time() / 1000000) + BULK_TOTAL_US / 1000000 + 30);
}

// Keep optional station maintenance out of authenticated transfers.
bool wifi_transfer_recent(void) {
    return esp_timer_get_time() / 1000000 < atomic_load(&transfer_until);
}
typedef struct {
    uint8_t bytes[LIVE_GRANT_HEADER + LIVE_GRANT_FIELDS * 2];
    size_t size;
    SemaphoreHandle_t done;
    esp_err_t error;
} live_grant_job;
static _Atomic(live_grant_job *) pending_live_grant;

enum { VALUE_BATCH_HEADER = 13, VALUE_BATCH_LIMIT = 4096 };
typedef struct {
    const uint8_t *bytes;
    size_t size;
    bool live, artwork;
    unsigned generation;
    const char *status;
    SemaphoreHandle_t done;
    uint8_t **art_body;
} value_batch_job;
static _Atomic(value_batch_job *) pending_value_batch;
static struct {
    unsigned generation;
    uint32_t token;
    uint8_t id[8], digest[32];
} batch_receipts[2];

static bool batch_allow(uint16_t id, const void *context) {
    const value_batch_job *job = context;
    bool delegated = false;
    if (live_writer.design_token == panel_design_token()) {
        for (size_t i = 0; i < live_writer.count; ++i) {
            if (live_writer.fields[i] == id) { delegated = true; break; }
        }
    }
    return delegated == job->live;
}

static void batch_value_applied(uint16_t id, bool changed) {
    main_views_confirm_adjustment(id);
    button_views_confirm_playback(id);
    if (changed) hardware_shared_value_changed(id);
}

static const char *apply_value_batch(value_batch_job *job) {
    const uint8_t *wire = job->bytes;
    const uint32_t token = wire[0] | (uint32_t)wire[1] << 8 | (uint32_t)wire[2] << 16 | (uint32_t)wire[3] << 24;
    if (!token || token != panel_design_token() || job->generation != atomic_load(&live_generation))
        return "409 Conflict";
    if (job->artwork) {
        if(job->size>=ART_HEADER && !wire[12]) {
            if(job->live || !job->art_body)return "403 Forbidden";
            return favorite_cache_install(job->art_body,job->size,esp_timer_get_time());
        }
        if(job->size<ART_HEADER || !batch_allow(wire[13],job)) return "403 Forbidden";
        if(job->art_body)return media_art_install(job->art_body,job->size,esp_timer_get_time());
        return media_art_receive(wire,job->size,esp_timer_get_time());
    }
    if (wire[12]==255) {
        if (job->live) return "403 Forbidden";
        return panel_core_scene_fragment(wire,job->size)?NULL:"422 Unprocessable Content";
    }
    const unsigned writer = job->live ? 1 : 0;
    uint8_t digest[32];
    if (mbedtls_sha256(wire, job->size, digest, 0) != 0) return "503 Service Unavailable";
    if (batch_receipts[writer].token == token && batch_receipts[writer].generation == job->generation &&
        !memcmp(batch_receipts[writer].id, wire + 4, 8))
        return memcmp(batch_receipts[writer].digest, digest, sizeof(digest)) ? "400 Bad Request" : NULL;
    esp_err_t error = shared_value_set_batch(wire + VALUE_BATCH_HEADER, job->size - VALUE_BATCH_HEADER,
        wire[12], batch_allow, job, batch_value_applied);
    if (error == ESP_ERR_NOT_ALLOWED) return "403 Forbidden";
    if (error == ESP_ERR_INVALID_ARG) return "422 Unprocessable Content";
    if (error != ESP_OK) return "503 Service Unavailable";
    batch_receipts[writer].token = token;
    batch_receipts[writer].generation = job->generation;
    memcpy(batch_receipts[writer].id, wire + 4, 8);
    memcpy(batch_receipts[writer].digest, digest, sizeof(digest));
    return NULL;
}

static void process_value_batch(void) {
    value_batch_job *job = atomic_exchange(&pending_value_batch, NULL);
    if (!job) return;
    job->status = panel_http_ready() ? apply_value_batch(job) : "503 Service Unavailable";
    xSemaphoreGive(job->done);
}

static esp_err_t receive_value_batch(httpd_req_t *req, packet *item, bool live, bool artwork, char next[33]) {
    const char *failure = "400 Bad Request";
    if (item->size > VALUE_BATCH_LIMIT) failure = "413 Content Too Large";
    else if (artwork ? item->size>=ART_HEADER : (item->size > VALUE_BATCH_HEADER && item->bytes[12] && (item->bytes[12] <= SHARED_VALUE_BATCH_MAX || item->bytes[12]==255))) {
        value_batch_job job = {.artwork=artwork,.bytes = item->bytes, .size = item->size, .live = live,
            .generation = item->live_generation, .done = xSemaphoreCreateBinary()};
        value_batch_job *empty = NULL;
        failure = "503 Service Unavailable";
        if (job.done && atomic_compare_exchange_strong(&pending_value_batch, &empty, &job)) {
            if (xSemaphoreTake(job.done, pdMS_TO_TICKS(700)) != pdTRUE) {
                value_batch_job *queued = &job;
                if (!atomic_compare_exchange_strong(&pending_value_batch, &queued, NULL))
                    xSemaphoreTake(job.done, portMAX_DELAY);
                else job.status = failure;
            }
            failure = job.status;
        }
        if (job.done) vSemaphoreDelete(job.done);
    }
    char receipt[50];
    if (!failure) {
        renew_nonce(next);
        memcpy(receipt, next, 32);
        receipt[32] = '.';
        hex_encode(receipt + 33, item->bytes + 4, 8);
    }
    mbedtls_platform_zeroize(item->bytes, item->size);
    free(item);
    return failure ? reply(req, failure, "") : reply(req, "200 OK", receipt);
}

static void persist_live_grant(void) {
    live_grant_job *job = atomic_exchange(&pending_live_grant, NULL);
    if (!job) return;
    const size_t size = job->size;
    uint8_t wire[sizeof(job->bytes)];
    memcpy(wire, job->bytes, size);
    const bool clear = size == 1;
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(partition_label, "probe", NVS_READWRITE, &handle);
    if (error == ESP_OK) {
        error = clear ? nvs_erase_key(handle, "live-writer") : nvs_set_blob(handle, "live-writer", wire, size);
        if (error == ESP_OK || (clear && error == ESP_ERR_NVS_NOT_FOUND)) error = nvs_commit(handle);
        nvs_close(handle);
    }
    mbedtls_platform_zeroize(wire, sizeof(wire));
    job->error = error;
    xSemaphoreGive(job->done);
}

static void process_bulk(void) {
    bulk_job *job = atomic_exchange(&pending_bulk, NULL);
    if (!job) return;
    if (!panel_http_ready()) job->error = "panel_offline";
    else if (firmware_update_trial()) job->error = "firmware_trial";
    else if(job->artwork) {
        // Recheck the grant and design on the supervisor after receiving the body.
        value_batch_job frame = {.bytes=job->body,.size=job->size,.generation=job->generation,
            .artwork=true,.live=job->live,.art_body=&job->body};
        if(apply_value_batch(&frame))job->error="invalid_artwork";
    }
    else job->error = job->firmware ? firmware_update_stage_bulk(&job->body, job->size) :
        panel_design_stage_bulk(&job->body, job->size);
    xSemaphoreGive(job->done);
}

static const char *receive_exact(httpd_req_t *req, uint8_t *bytes, size_t size, int64_t deadline) {
    int64_t last_received = esp_timer_get_time();
    while (size) {
        const int64_t now = esp_timer_get_time();
        if (now >= deadline) return "upload_deadline";
        if (now - last_received >= BULK_IDLE_US) return "upload_idle_timeout";
        const int n = httpd_req_recv(req, (char *)bytes, size);
        if (n == HTTPD_SOCK_ERR_TIMEOUT) continue;
        if (n <= 0) return "upload_interrupted";
        last_received = esp_timer_get_time();
        bytes += n;
        size -= n;
    }
    return NULL;
}

static const char *decrypt_bulk(httpd_req_t *req, uint8_t *body, size_t size, const uint8_t iv[HTTP_IV_BYTES],
                                const uint8_t key[32], bool artwork) {
    uint8_t *input = heap_caps_malloc(BULK_BUFFER_BYTES, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!input) return "upload_memory";
    const int64_t deadline = esp_timer_get_time() + (artwork ? BULK_IDLE_US : BULK_TOTAL_US);
    uint8_t expected[HTTP_TAG_BYTES], supplied[HTTP_TAG_BYTES];
    size_t offset = 0, produced = 0;
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    const char *error = NULL;
    if (mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, key, 256) != 0 ||
        mbedtls_gcm_starts(&gcm, MBEDTLS_GCM_DECRYPT, iv, HTTP_IV_BYTES) != 0) error = "upload_crypto";
    while (!error && offset < size) {
        const size_t remaining = size - offset;
        const size_t length = remaining < BULK_BUFFER_BYTES ? remaining : BULK_BUFFER_BYTES;
        size_t written = 0;
        error = receive_exact(req, input, length, deadline);
        if (error) break;
        if (mbedtls_gcm_update(&gcm, input, length, body + produced, size + 15 - produced, &written) != 0) {
            error = "upload_crypto";
            break;
        }
        produced += written;
        offset += length;
    }
    size_t tail = 0;
    if (!error) error = receive_exact(req, supplied, sizeof(supplied), deadline);
    if (!error && (mbedtls_gcm_finish(&gcm, body + produced, size + 15 - produced, &tail, expected, sizeof(expected)) != 0 ||
        produced + tail != size || mbedtls_ct_memcmp(expected, supplied, sizeof(expected)))) error = "upload_integrity";
    mbedtls_gcm_free(&gcm);
    free(input);
    return error;
}

static esp_err_t bulk_error(httpd_req_t *req, const char *error) {
    const char *status = "422 Unprocessable Content";
    if (!strcmp(error, "upload_idle_timeout") || !strcmp(error, "upload_deadline")) status = "408 Request Timeout";
    else if (!strcmp(error, "design_pending") || !strcmp(error, "firmware_busy") ||
        !strcmp(error, "firmware_trial")) status = "409 Conflict";
    else if (!strcmp(error, "upload_memory") || !strcmp(error, "upload_crypto") ||
        !strcmp(error, "panel_offline") || !strcmp(error, "design_store_unavailable") ||
        !strcmp(error, "firmware_not_ready")) status = "503 Service Unavailable";
    else if (!strcmp(error, "upload_interrupted")) status = "400 Bad Request";
    return reply(req, status, error);
}

static esp_err_t receive_bulk(httpd_req_t *req) {
    const bool delegated = req->user_ctx == &firmware_context;
    char kind[9], nonce[33], iv_hex[HTTP_IV_BYTES * 2 + 1], auth[65], type[25], bound[96];
    uint8_t iv[HTTP_IV_BYTES], signature[32], expected[32];
    if (httpd_req_get_hdr_value_str(req, "Content-Type", type, sizeof(type)) != ESP_OK ||
        strcmp(type, "application/octet-stream") ||
        httpd_req_get_hdr_value_str(req, "X-BP-Kind", kind, sizeof(kind)) != ESP_OK ||
        httpd_req_get_hdr_value_str(req, "X-BP-Challenge", nonce, sizeof(nonce)) != ESP_OK ||
        httpd_req_get_hdr_value_str(req, "X-BP-IV", iv_hex, sizeof(iv_hex)) != ESP_OK ||
        httpd_req_get_hdr_value_str(req, "X-BP-Authorization", auth, sizeof(auth)) != ESP_OK)
        return reply(req, "400 Bad Request", "invalid_upload_headers");
    const bool firmware = !strcmp(kind, "firmware");
    const bool live = !strcmp(kind, "live-art");
    const bool artwork = live || !strcmp(kind, "artwork");
    const unsigned generation = atomic_load(&live_generation);
    if(live && (!live_writer.design_token || live_writer.design_token!=panel_design_token()))
        return reply(req,"403 Forbidden","upload_unauthorized");
    if (delegated && (!firmware || !panel_http_firmware_can_upload()))
        return reply(req, "403 Forbidden", "upload_unauthorized");
    char *next = delegated ? firmware_challenge : live ? live_challenge : challenge;
    const size_t max = artwork ? ART_HEADER+3*76800 : firmware ? BULK_FIRMWARE_MAX : DESIGN_MAX_BYTES + 4;
    if ((!artwork && !firmware && strcmp(kind, "design")) || req->content_len <= (artwork?ART_HEADER:4) + HTTP_TAG_BYTES ||
        req->content_len > max + HTTP_TAG_BYTES)
        return reply(req, "400 Bad Request", "invalid_size");
    if (strcmp(nonce, next)) return reply(req, "409 Conflict", "stale_challenge");
    const size_t size = req->content_len - HTTP_TAG_BYTES;
    const int length = snprintf(bound, sizeof(bound), "%s.%s.%s.%u", nonce, kind, iv_hex, (unsigned)size);
    if (strlen(iv_hex) != HTTP_IV_BYTES * 2 || strlen(auth) != 64 ||
        !hex_decode(iv, iv_hex, sizeof(iv)) || !hex_decode(signature, auth, sizeof(signature)) ||
        !mac_with(delegated ? panel_http_firmware_key() : live ? live_writer.key : active.key, delegated ? "BP-FW/1 bulk " : "BP-BULK/1 ",
            bound, length, expected) || mbedtls_ct_memcmp(signature, expected, sizeof(signature)))
        return reply(req, "403 Forbidden", "upload_unauthorized");
    renew_nonce(next);
    if(!artwork)protect_transfer();
    bulk_job job = {.size=size,.firmware=firmware,.live=live,.artwork=artwork,.generation=generation};
    job.body = heap_caps_malloc(size + 15, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!job.body) return bulk_error(req, "upload_memory");
    wifi_ps_type_t power_save;
    const bool restore = esp_wifi_get_ps(&power_save) == ESP_OK && power_save != WIFI_PS_NONE &&
        esp_wifi_set_ps(WIFI_PS_NONE) == ESP_OK;
    const int64_t started = esp_timer_get_time();
    uint8_t delegated_key[32];
    const bool limited = delegated || live;
    const bool key_ok = !limited || derive_key(live ? live_writer.key : panel_http_firmware_key(), delegated_key);
    const char *error = key_ok ? decrypt_bulk(req, job.body, size, iv, limited ? delegated_key : encryption_key, artwork) :
        "upload_crypto";
    if (limited) mbedtls_platform_zeroize(delegated_key, sizeof(delegated_key));
    if (restore) esp_wifi_set_ps(power_save);
    if (!error && delegated && !panel_http_firmware_matches_upload(job.body, size)) error = "upload_integrity";
    esp_err_t result;
    if (error) {
        result = bulk_error(req, error);
    } else if (!(job.done = xSemaphoreCreateBinary())) {
        result = bulk_error(req, "upload_memory");
    } else {
        const unsigned elapsed = (esp_timer_get_time() - started) / 1000;
        atomic_store(&pending_bulk, &job);
        xSemaphoreTake(job.done, portMAX_DELAY);
        vSemaphoreDelete(job.done);
#ifdef BUTTONPLUS_H264
        // Measure supervisor wait, decode and conversion separately from ingress.
        char receipt[144];
        snprintf(receipt, sizeof(receipt), "{\"bytes\":%u,\"receiveMs\":%u,\"applyMs\":%u,\"challenge\":\"%s\"}",
            (unsigned)size, elapsed, (unsigned)((esp_timer_get_time()-started)/1000)-elapsed, next);
#else
        char receipt[100];
        snprintf(receipt, sizeof(receipt), "{\"bytes\":%u,\"receiveMs\":%u,\"challenge\":\"%s\"}",
            (unsigned)size, elapsed, next);
#endif
        if (delegated && !job.error) panel_http_firmware_staged();
        result = job.error ? bulk_error(req, job.error) : reply(req, "202 Accepted", receipt);
    }
    if (job.body) {
        mbedtls_platform_zeroize(job.body, size + 15);
        free(job.body);
    }
    return result;
}

static esp_err_t get_challenge(httpd_req_t *req) { return reply(req, "200 OK", challenge); }

static esp_err_t get_firmware_challenge(httpd_req_t *req) {
    return panel_http_firmware_active() ? reply(req, "200 OK", firmware_challenge) : reply(req, "403 Forbidden", "");
}

// Signs the existing delegated command reply after supervisor processing.
static esp_err_t delegated_firmware_command(httpd_req_t *req, const uint8_t *bytes, size_t size, const char *request_nonce) {
    char prior[33];
    memcpy(prior, request_nonce, 32);
    prior[32] = 0;
    uint8_t result[24];
    const panel_fw_command_result command = panel_http_firmware_command(bytes, size, renew_firmware_challenge, result);
    if (command == PANEL_FW_COMMAND_DENIED) return reply(req, "403 Forbidden", "");
    if (command != PANEL_FW_COMMAND_OK) return reply(req, "503 Service Unavailable", "");
    char response[180];
    snprintf(response, sizeof(response), "%s.%s.", prior, firmware_challenge);
    hex_encode(response + 66, result, sizeof(result));
    uint8_t signature[32];
    if (!mac_with(panel_http_firmware_key(), "BP-HTTP/2 firmware-reply ", response, 114, signature))
        return reply(req, "503 Service Unavailable", "");
    response[114] = '.';
    hex_encode(response + 115, signature, sizeof(signature));
    return reply(req, "200 OK", response);
}

/* Control grants are renewable from Homey and have no installation authority.
   Expiration also bounds the lifetime of a grant if its owner is offline when revoked. */
static bool install_control_grant(const uint8_t *key, size_t size) {
    const uint8_t zero[32] = {0};
    if (size != 32 || !mbedtls_ct_memcmp(key, zero, 32) || !mbedtls_ct_memcmp(key, active.key, 32))
        return false;
    const int64_t now = esp_timer_get_time();
    control_grant *slot = NULL;
    for (size_t i = 0; i < CONTROL_GRANTS; ++i) {
        control_grant *candidate = &control_grants[i];
        if (!mbedtls_ct_memcmp(key, candidate->key, 32)) {
            slot = candidate;
            break;
        }
        if (!slot && candidate->expires <= now) slot = candidate;
    }
    if (!slot) return false;
    memcpy(slot->key, key, 32);
    slot->expires = now + (int64_t)CONTROL_GRANT_SECONDS * 1000000;
    return true;
}

static const uint8_t *control_key(const char *message, size_t length, const uint8_t supplied[32]) {
    const int64_t now = esp_timer_get_time();
    for (size_t i = 0; i < CONTROL_GRANTS; ++i) {
        uint8_t expected[32];
        const control_grant *grant = &control_grants[i];
        if (grant->expires > now &&
            mac_with(grant->key, "BP-HTTP/2 control ", message, length, expected) &&
            !mbedtls_ct_memcmp(supplied, expected, sizeof(expected))) return grant->key;
    }
    return NULL;
}

typedef struct {
    char route[49];
    uint8_t request[PANEL_CONTROL_REQUEST_MAX], result[PANEL_CONTROL_RESULT_MAX];
    size_t size, result_size;
    SemaphoreHandle_t done;
} control_command_job;
static _Atomic(control_command_job *) pending_control_command;

static void process_control_command(void) {
    control_command_job *job = atomic_exchange(&pending_control_command, NULL);
    if (!job) return;
    if (!firmware_update_trial())
        job->result_size = panel_control_apply(job->route, job->request, job->size, job->result);
    xSemaphoreGive(job->done);
}

static esp_err_t control_reply(httpd_req_t *req, const control_command_job *job,
        const char *request_nonce, const uint8_t key[32], const uint8_t encryption[32]) {
    const size_t sealed_size = HTTP_IV_BYTES + job->result_size + HTTP_TAG_BYTES;
    const size_t signed_size = 66 + 2 * sealed_size;
    char *response = heap_caps_malloc(signed_size + 66, http_server_memory_caps());
    uint8_t *sealed = heap_caps_malloc(sealed_size, http_server_memory_caps());
    esp_err_t status;
    if (!response || !sealed) {
        status = reply(req, "503 Service Unavailable", "");
    } else {
        esp_fill_random(sealed, HTTP_IV_BYTES);
        mbedtls_gcm_context gcm;
        mbedtls_gcm_init(&gcm);
        const bool encrypted = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, encryption, 256) == 0 &&
            mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, job->result_size, sealed, HTTP_IV_BYTES,
                NULL, 0, job->result, sealed + HTTP_IV_BYTES, HTTP_TAG_BYTES,
                sealed + sealed_size - HTTP_TAG_BYTES) == 0;
        mbedtls_gcm_free(&gcm);
        snprintf(response, 67, "%.32s.%s.", request_nonce, control_challenge);
        if (encrypted) hex_encode(response + 66, sealed, sealed_size);
        uint8_t signature[32];
        if (!encrypted || !mac_with(key, "BP-HTTP/2 control-reply ", response, signed_size, signature)) {
            status = reply(req, "503 Service Unavailable", "");
        } else {
            response[signed_size] = '.';
            hex_encode(response + signed_size + 1, signature, sizeof(signature));
            status = reply(req, "200 OK", response);
        }
    }
    free(sealed);
    free(response);
    return status;
}

static esp_err_t delegated_control_command(httpd_req_t *req, const packet *item, const char *nonce,
        const uint8_t key[32], const uint8_t encryption[32]) {
    if (!item->size || item->size > (!strcmp(item->path, PANEL_NOTIFICATION_COMMAND) ?
        PANEL_NOTIFICATION_REQUEST_MAX : PANEL_CONTROL_LEGACY_REQUEST_MAX) || !panel_control_allowed(item->path))
        return reply(req, "404 Not Found", "");
    control_command_job job = {.size = item->size, .done = xSemaphoreCreateBinary()};
    if (!job.done) return reply(req, "503 Service Unavailable", "");
    strcpy(job.route, item->path);
    memcpy(job.request, item->bytes, item->size);
    renew_nonce(control_challenge);
    atomic_store(&pending_control_command, &job);
    xSemaphoreTake(job.done, portMAX_DELAY);
    vSemaphoreDelete(job.done);
    return job.result_size ? control_reply(req, &job, nonce, key, encryption) :
        reply(req, "422 Unprocessable Content", "");
}

static esp_err_t get_control_challenge(httpd_req_t *req) {
    return reply(req, "200 OK", control_challenge);
}

static esp_err_t get_live_challenge(httpd_req_t *req) {
    httpd_resp_set_hdr(req, "X-ButtonPlus-Artwork", "1");
    httpd_resp_set_hdr(req, "X-ButtonPlus-Value-Batch", "1");
    return reply(req, "200 OK", live_challenge);
}

static bool update_live_grant(const uint8_t *wire, size_t size) {
    live_grant next = {0};
    const bool clear = size == 1 && wire[0] == 0;
    if (!clear && (!read_grant(wire, size, &next) || next.design_token != panel_design_token())) {
        mbedtls_platform_zeroize(&next, sizeof(next));
        return false;
    }
    live_grant_job job = {.size = size, .done = xSemaphoreCreateBinary()};
    if (!job.done) {
        mbedtls_platform_zeroize(&next, sizeof(next));
        return false;
    }
    memcpy(job.bytes, wire, size);
    atomic_store(&pending_live_grant, &job);
    xSemaphoreTake(job.done, portMAX_DELAY);
    vSemaphoreDelete(job.done);
    mbedtls_platform_zeroize(job.bytes, sizeof(job.bytes));
    if (job.error == ESP_OK) {
        live_writer = next;
        atomic_fetch_add(&live_generation, 1);
        renew_nonce(live_challenge);
    }
    mbedtls_platform_zeroize(&next, sizeof(next));
    return job.error == ESP_OK;
}

// Handle authenticated owner commands, including read-only diagnostics.
static const char *wifi_command(const char *route, const uint8_t *bytes, size_t size) {
    uint32_t token;
    if (size < sizeof(token)) return "422 Unprocessable Content";
    memcpy(&token, bytes, sizeof(token));
    if (!token || firmware_update_trial()) return "422 Unprocessable Content";
    if (!strcmp(route, "core/wifi/confirm"))
        return size == sizeof(token) && wifi_setup_confirm_remote(token) ? "202 Accepted" : "422 Unprocessable Content";
    if (!strcmp(route, "core/wifi/scan")) {
        const bool diagnostics = size == sizeof(token)+1 && bytes[4] == 1;
        if (!diagnostics && size != sizeof(token)) return "422 Unprocessable Content";
        char *networks = diagnostics ? NULL : wifi_setup_scan_json();
        cJSON *result = networks ? cJSON_CreateObject() : NULL;
        wifi_ap_record_t ap;
        if (result && esp_wifi_sta_get_ap_info(&ap) == ESP_OK)
            cJSON_AddStringToObject(result, "current", (const char *)ap.ssid);
        cJSON *list = networks ? cJSON_Parse(networks) : NULL;
        char *json = diagnostics ? wifi_setup_diagnostics_json() : NULL;
        if (result && list && cJSON_AddItemToObject(result, "networks", list))
            json = cJSON_PrintUnformatted(result);
        else cJSON_Delete(list);
        cJSON_Delete(result);
        cJSON_free(networks);
        uint8_t *message = json ? malloc(sizeof(token) + strlen(json)) : NULL;
        bool sent = false;
        if (message) {
            memcpy(message, bytes, sizeof(token));
            memcpy(message + sizeof(token), json, strlen(json));
            sent = panel_http_send("core/wifi/networks", message, sizeof(token) + strlen(json));
        }
        free(message);
        cJSON_free(json);
        return sent ? "202 Accepted" : "503 Service Unavailable";
    }
    if (size < 6 || size > 101 || !bytes[4] || bytes[4] > 32 || size < 5u + bytes[4] ||
            size - 5u - bytes[4] > 64 || memchr(bytes + 5, 0, size - 5)) return "422 Unprocessable Content";
    char ssid[33] = {0}, password[65] = {0};
    memcpy(ssid, bytes + 5, bytes[4]);
    memcpy(password, bytes + 5 + bytes[4], size - 5 - bytes[4]);
    const esp_err_t result = wifi_setup_submit_remote(ssid, password, token);
    mbedtls_platform_zeroize(password, sizeof(password));
    return result == ESP_OK ? "202 Accepted" : "422 Unprocessable Content";
}

// TCP only. Never accept a destination from a diagnostic request.
static unsigned probe_port(uint16_t port) {
    if (!port) return 0;
    struct sockaddr_in dst = {.sin_family = AF_INET, .sin_port = htons(port)};
    if (!inet_aton(active.host, &dst.sin_addr)) return 4;
    int fd = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (fd < 0) return 4;
    int error = EIO;
    if (fcntl(fd, F_SETFL, O_NONBLOCK) == 0) {
        error = connect(fd, (struct sockaddr *)&dst, sizeof(dst)) == 0 ? 0 : errno;
        if (error == EINPROGRESS) {
            fd_set writefds;
            FD_ZERO(&writefds);
            FD_SET(fd, &writefds);
            fd_set errors = writefds;
            struct timeval limit = {.tv_usec = 450000};
            int result = select(fd+1, NULL, &writefds, &errors, &limit);
            socklen_t len = sizeof(error);
            if (!result) error = ETIMEDOUT;
            else if (result < 0 || getsockopt(fd, SOL_SOCKET, SO_ERROR, &error, &len) != 0) error = EIO;
        }
    }
    close(fd);
    return !error ? 1 : error == ECONNREFUSED ? 2 : error == ETIMEDOUT ? 3 : 4;
}

// Pack the three observations into a single atomic screen snapshot.
static unsigned check_ports(void) {
    unsigned result = probe_port(web_port);
    result |= probe_port(active.port) << 4;
    result |= probe_port(active.action_port) << 8;
    atomic_store(&link_report, result);
    return result;
}

// Show the latest failed pairing check in the existing diagnostics overlay.
bool panel_http_diagnostic_row(unsigned index, char *line, size_t size) {
    const unsigned report = atomic_load(&link_report);
    if (!report || index >= 3) return false;
    const uint16_t ports[] = {web_port, active.port, active.action_port};
    const char *labels[] = {"Web", "HTTP", "Actions"};
    const char *states[] = {"-", "open", "refused", "timeout", "error"};
    if (!ports[index]) snprintf(line, size, "Studio %s", active.host);
    else snprintf(line, size, "%s TCP %u: %s", labels[index], ports[index], states[(report >> (4*index)) & 15]);
    return true;
}

// Check locally even when Studio cannot reach the panel after the restart.
static void check_boot_link(void *arg) {
    (void)arg;
    if (panel_http_ready()) check_ports();
    vTaskDelete(NULL);
}

// Bind the report to the authenticated command nonce; no callback channel required.
static esp_err_t link_reply(httpd_req_t *req, const char *nonce) {
    const unsigned report = check_ports();
    char response[101];
    memcpy(response, nonce, 32);
    response[32] = '.';
    for (unsigned i = 0; i < 3; i++) response[33+i] = '0' + ((report >> (4*i)) & 15);
    uint8_t digest[32];
    if (!mac("BP-HTTP/2 link ", response, 36, digest)) return reply(req, "503 Service Unavailable", "");
    response[36] = '.';
    hex_encode(response + 37, digest, sizeof(digest));
    response[100] = 0;
    return reply(req, "200 OK", response);
}

static esp_err_t parse_command(httpd_req_t *req, char *message, size_t length) {
    const bool live = req->user_ctx == &live_writer;
    const bool delegated = req->user_ctx == &firmware_context;
    const bool control = req->user_ctx == control_grants;
    if (memchr(message, 0, length)) return reply(req, "400 Bad Request", "");
    message[length] = 0;
    char *signature = message + length - 64;
    if (message[32] != '.' || signature[-1] != '.') return reply(req, "400 Bad Request", "");
    char *next = control ? control_challenge : delegated ? firmware_challenge : live ? live_challenge : challenge;
    if (memcmp(message, next, 32)) return reply(req, "409 Conflict", "");
    const uint32_t token = panel_design_token();
    const bool granted = token && token == live_writer.design_token;
    if ((live && !granted) || (delegated && !panel_http_firmware_active())) return reply(req, "403 Forbidden", "");
    char *separator = strchr(message + 33, '.');
    if (!separator || separator >= signature - 1 || separator - (message + 33) > HTTP_ROUTE_BYTES)
        return reply(req, "400 Bad Request", "");
    size_t hex_length = signature - 1 - (separator + 1);
    uint8_t supplied[32], expected[32];
    if (hex_length / 2 <= HTTP_IV_BYTES + HTTP_TAG_BYTES || hex_length % 2 ||
        hex_length / 2 > (control ? PANEL_CONTROL_REQUEST_MAX : MAX_PAYLOAD) + HTTP_IV_BYTES + HTTP_TAG_BYTES ||
        !hex_decode(supplied, signature, sizeof(supplied)))
        return reply(req, "403 Forbidden", "");
    const uint8_t *key = delegated ? panel_http_firmware_key() : live ? live_writer.key : active.key;
    if (control) {
        key = control_key(message, signature - 1 - message, supplied);
        if (!key) return reply(req, "403 Forbidden", "");
    } else if (!mac_with(key, delegated ? "BP-HTTP/2 firmware " : live ? "BP-HTTP/2 live " : "BP-HTTP/2 command ",
            message, signature - 1 - message, expected) ||
            mbedtls_ct_memcmp(supplied, expected, sizeof(supplied))) {
        return reply(req, "403 Forbidden", "");
    }
    *separator = 0;
    if (delegated && strcmp(message + 33, "firmware/request")) return reply(req, "404 Not Found", "");
    const bool owner = !control && !live && !delegated;
    const bool emoji = owner && !strcmp(message + 33, "core/emoji/set");
    const bool link_check = owner && !strcmp(message + 33, "core/link/check");
    const bool configure_control = owner && !strcmp(message + 33, "core/control/grant");
    const bool configure_firmware = owner && !strcmp(message + 33, "core/firmware/grant");
    const bool configure_live = owner && !strcmp(message + 33, "core/live/grant");
    const bool ethernet_confirm = !strcmp(message + 33, "core/ethernet/confirm");
    const bool configure_ethernet = owner && (ethernet_confirm || !strcmp(message + 33, "core/ethernet/set"));
    const bool configure_wifi = owner && (!strcmp(message + 33, "core/wifi/scan") ||
        !strcmp(message + 33, "core/wifi/set") || !strcmp(message + 33, "core/wifi/confirm"));
    const bool shared_value = !strcmp(message + 33, "core/values/set");
    const bool artwork = (live || owner) && !strcmp(message + 33,"core/media/frame");
    const bool value_batch = artwork || !strcmp(message + 33, "core/values/batch");
    if (control ? !panel_control_allowed(message + 33) : live ? !shared_value && !value_batch :
        !emoji && !link_check && !configure_control && !configure_live && !configure_wifi && !configure_ethernet && !configure_firmware && !value_batch &&
        !panel_http_incidents_accepts(message + 33) && strcmp(message + 33, PANEL_NOTIFICATION_COMMAND) &&
        !panel_pin_command(message + 33) &&
        (!strcmp(message + 33, "core/live/value") || !mqtt_probe_accepts_http_path(message + 33)))
        return reply(req, "404 Not Found", "");
    const size_t sealed_size = hex_length / 2;
    const size_t payload_size = sealed_size - HTTP_IV_BYTES - HTTP_TAG_BYTES;
    if (emoji && payload_size != EMOJI_HEADER + EMOJI_TILE) return reply(req, "422 Unprocessable Content", "");
    uint8_t *sealed = (uint8_t *)separator + 1;
    if (!hex_decode(sealed, (const char *)sealed, sealed_size))
        return reply(req, "400 Bad Request", "");
    packet *item = heap_caps_malloc(sizeof(*item) + payload_size, artwork ? (MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT) : http_server_memory_caps());
    if (!item) return reply(req, "503 Service Unavailable", "");
    strcpy(item->path, live ? "core/live/value" : message + 33);
    item->size = payload_size;
    item->design_token = live ? token : 0;
    item->live_generation = atomic_load(&live_generation);
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    uint8_t limited_key[32];
    const bool limited = !owner;
    const bool decrypted = (!limited || derive_key(key, limited_key)) &&
        mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, limited ? limited_key : encryption_key, 256) == 0 &&
        mbedtls_gcm_auth_decrypt(&gcm, payload_size, sealed, HTTP_IV_BYTES, NULL, 0,
            sealed + sealed_size - HTTP_TAG_BYTES, HTTP_TAG_BYTES, sealed + HTTP_IV_BYTES, item->bytes) == 0;
    mbedtls_gcm_free(&gcm);
    if (decrypted && ((!strcmp(item->path, "firmware/request") && item->size && item->bytes[0] != FW_STATUS) ||
        !strcmp(item->path, "core/design/commit") ||
        !strcmp(item->path, "core/design/archive/get"))) protect_transfer();
    if (control) {
        const esp_err_t result = decrypted ? delegated_control_command(req, item, message, key, limited_key) :
            reply(req, "403 Forbidden", "");
        mbedtls_platform_zeroize(limited_key, sizeof(limited_key));
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        return result;
    }
    if (limited) mbedtls_platform_zeroize(limited_key, sizeof(limited_key));
    if (link_check) {
        const bool ok = decrypted && item->size == 1 && item->bytes[0] == 1;
        free(item);
        if (!ok) return reply(req, "422 Unprocessable Content", "");
        renew_nonce(next);
        return link_reply(req, message);
    }
    if (configure_control) {
        const bool success = decrypted && install_control_grant(item->bytes, item->size);
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        if (!success) return reply(req, "422 Unprocessable Content", "");
        renew_nonce(next);
        return reply(req, "202 Accepted", next);
    }
    if (delegated || configure_firmware) {
        esp_err_t result;
        bool installed;
        if (!decrypted) result = reply(req, "403 Forbidden", "");
        else if (delegated) result = delegated_firmware_command(req, item->bytes, item->size, message);
        else if (panel_http_firmware_install(item->bytes, item->size, active.key, &installed)) {
            if (installed) renew_firmware_challenge();
            renew_nonce(next);
            result = reply(req, "202 Accepted", next);
        } else result = reply(req, "422 Unprocessable Content", "");
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        return result;
    }
    if (decrypted && configure_ethernet) {
        struct sockaddr_in local = {0};
        socklen_t local_size = sizeof(local);
        uint32_t trial = 0;
        const uint32_t ethernet_ip = panel_ethernet_ip();
        const bool valid = item->size == (ethernet_confirm ? sizeof(trial) : sizeof(trial) + 1) &&
            ethernet_ip && getsockname(httpd_req_to_sockfd(req), (struct sockaddr *)&local, &local_size) == 0 &&
            local.sin_family == AF_INET && local.sin_addr.s_addr == ethernet_ip;
        if (valid) memcpy(&trial, item->bytes, sizeof(trial));
        const bool accepted = valid && (ethernet_confirm ? panel_ethernet_confirm(trial) :
            (!firmware_update_trial() && panel_ethernet_request(item->bytes[4], trial)));
        free(item);
        if (!accepted) return reply(req, "422 Unprocessable Content", "");
        renew_nonce(next);
        return reply(req, "202 Accepted", next);
    }
    if (decrypted && configure_wifi) {
        const char *status = wifi_command(item->path, item->bytes, item->size);
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        if (status[0] != '2') return reply(req, status, "");
        renew_nonce(next);
        return reply(req, status, next);
    }
    if (decrypted && value_batch) return receive_value_batch(req, item, live, artwork, next);
    if (decrypted && configure_live) {
        const bool installed = update_live_grant(item->bytes, item->size);
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        if (!installed) return reply(req, "422 Unprocessable Content", "");
        renew_nonce(next);
        return reply(req, "202 Accepted", next);
    }
    if (decrypted && shared_value && granted &&
        guest_field(&live_writer, item->bytes, item->size) != live) {
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        return reply(req, "403 Forbidden", "");
    }
    if (!decrypted || xQueueSend(incoming, &item, 0) != pdPASS) {
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        return reply(req, decrypted ? "503 Service Unavailable" : "403 Forbidden", "");
    }
    renew_nonce(next);
    return reply(req, "202 Accepted", next);
}

static esp_err_t receive_command(httpd_req_t *req) {
    const size_t length = req->content_len;
    if (length < 102 || length >= MAX_MESSAGE || (req->user_ctx == control_grants && length > CONTROL_MESSAGE_BYTES))
        return reply(req, "400 Bad Request", "");
    char *message = heap_caps_malloc(length + 1, http_server_memory_caps());
    if (!message) return reply(req, "503 Service Unavailable", "");
    size_t count = 0;
    while (count < length) {
        int n = httpd_req_recv(req, message + count, length - count);
        if (n <= 0) break;
        count += n;
    }
    const esp_err_t result = count == length ? parse_command(req, message, length) : ESP_FAIL;
    free(message);
    return result;
}

size_t panel_http_receive(char path[49], void *data, size_t capacity) {
    packet *item;
    if (!panel_http_ready() || xQueueReceive(incoming, &item, 0) != pdPASS) return 0;
    const bool current = !item->design_token || (item->design_token == panel_design_token() &&
        item->live_generation == atomic_load(&live_generation));
    const bool emoji = !strcmp(item->path, "core/emoji/set");
    if (current && emoji) emoji_install(item->bytes,item->size);
    const size_t size = current && !emoji && item->size <= capacity ? item->size : 0;
    if (size) {
        strcpy(path, item->path);
        memcpy(data, item->bytes, size);
    }
    mbedtls_platform_zeroize(item->bytes, item->size);
    free(item);
    return size;
}

bool panel_http_send(const char *path, const void *data, size_t size) {
    if (!panel_http_ready() || !size || size > MAX_PAYLOAD) return false;
    packet *item = heap_caps_malloc(sizeof(*item) + size, http_server_memory_caps());
    if (!item) return false;
    strcpy(item->path, path);
    item->size = size;
    memcpy(item->bytes, data, size);
    if (xQueueSend(outgoing, &item, 0) == pdPASS) return true;
    free(item);
    return false;
}

static esp_err_t collect_response(esp_http_client_event_t *event) {
    response_body *body = event->user_data;
    if (event->event_id == HTTP_EVENT_ON_DATA && event->data_len > 0) {
        if (body->size + event->data_len >= sizeof(body->text)) return ESP_FAIL;
        memcpy(body->text + body->size, event->data, event->data_len);
        body->size += event->data_len;
        body->text[body->size] = 0;
    }
    return ESP_OK;
}

#ifndef BUTTONPLUS_HTTP_CALLBACK_PATH
#define BUTTONPLUS_HTTP_CALLBACK_PATH "/api/app/nl.tielemanbeheer.buttonplus.studio/studio/panel-http/"
#endif

// Sends a controller callback and retries once if the TCP connection timed out before sending.
static int callback(bool post, const char *message, response_body *body) {
    enum { CALLBACK_TIMEOUT_MS = 3000, SLOW_CALLBACK_MS = 1500 };
    char url[192];
    snprintf(url, sizeof(url), "http://%s:%u" BUTTONPLUS_HTTP_CALLBACK_PATH "%s", active.host, active.port, panel_id);
    const esp_http_client_config_t config = {
        .url = url, .timeout_ms = CALLBACK_TIMEOUT_MS, .disable_auto_redirect = true, .buffer_size = 512,
        .buffer_size_tx = 512, .method = post ? HTTP_METHOD_POST : HTTP_METHOD_GET,
        .event_handler = collect_response, .user_data = body,
    };
    esp_http_client_handle_t client = esp_http_client_init(&config);
    if (!client) return 0;
    if (post) {
        esp_http_client_set_header(client, "Content-Type", "application/json");
        esp_http_client_set_post_field(client, message, strlen(message));
    }
    const int64_t started = esp_timer_get_time();
    esp_err_t result = esp_http_client_perform(client);
    if (result == ESP_ERR_HTTP_CONNECT &&
        esp_http_client_get_and_clear_last_tls_error(client, NULL, NULL) == ESP_ERR_ESP_TLS_CONNECTION_TIMEOUT) {
        ESP_LOGW("panel-http", "Controller connect timed out, retrying once");
        result = esp_http_client_perform(client);
    }
    const int status = result == ESP_OK ? esp_http_client_get_status_code(client) : 0;
    const unsigned elapsed_ms = (unsigned)((esp_timer_get_time() - started) / 1000);
    if (result == ESP_OK && elapsed_ms >= SLOW_CALLBACK_MS)
        ESP_LOGI("panel-http", "Controller %s returned HTTP %d in %u ms", post ? "POST" : "GET", status, elapsed_ms);
    esp_http_client_cleanup(client);
    return status;
}

static bool next_challenge(const response_body *response, char nonce[33], bool *retry) {
    cJSON *body = cJSON_ParseWithOpts(response->text, NULL, true);
    const cJSON *value = cJSON_GetObjectItemCaseSensitive(body, "challenge");
    const bool ok = cJSON_IsString(value) && strlen(value->valuestring) == 32 &&
        strspn(value->valuestring, digits) == 32;
    if (retry) *retry = cJSON_IsTrue(cJSON_GetObjectItemCaseSensitive(body, "retry"));
    if (ok) memcpy(nonce, value->valuestring, 33);
    cJSON_Delete(body);
    return ok;
}

// Only a valid acknowledgement completes this event. A fresh challenge alone can request another POST.
static bool send_event(const char *path, const void *bytes, size_t size, char nonce[33]) {
    if (!nonce[0]) {
        response_body response = {0};
        if (callback(false, NULL, &response) != 200 || !next_challenge(&response, nonce, NULL)) return false;
    }
    const size_t sealed_size = HTTP_IV_BYTES + size + HTTP_TAG_BYTES;
    uint8_t *sealed = heap_caps_malloc(sealed_size, http_server_memory_caps());
    char *json = heap_caps_malloc(2 * sealed_size + 160, http_server_memory_caps());
    if (!sealed || !json) {
        free(sealed);
        free(json);
        return false;
    }
    esp_fill_random(sealed, HTTP_IV_BYTES);
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    const bool encrypted = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, encryption_key, 256) == 0 &&
        mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, size, sealed, HTTP_IV_BYTES, NULL, 0,
            bytes, sealed + HTTP_IV_BYTES, HTTP_TAG_BYTES, sealed + sealed_size - HTTP_TAG_BYTES) == 0;
    mbedtls_gcm_free(&gcm);
    if (!encrypted) {
        free(sealed);
        free(json);
        return false;
    }
    bool accepted = false;
    char *message = json + sizeof("{\"message\":\"") - 1;
    memcpy(json, "{\"message\":\"", message - json);
    for (int attempt = 0; attempt < 2; ++attempt) {
        const int prefix = sprintf(message, "%s.%s.", nonce, path);
        hex_encode(message + prefix, sealed, sealed_size);
        char *end = message + prefix + 2 * sealed_size;
        uint8_t digest[32];
        if (!mac("BP-HTTP/2 event ", message, end - message, digest)) break;
        *end++ = '.';
        hex_encode(end, digest, sizeof(digest));
        strcpy(end + 64, "\"}");
        response_body response = {0};
        bool retry = false;
        if (callback(true, json, &response) != 200 || !next_challenge(&response, nonce, &retry)) nonce[0] = 0;
        accepted = !retry && nonce[0];
        if (accepted) atomic_store(&callback_ok, true);
        if (!retry || !nonce[0]) break;
    }
    free(sealed);
    free(json);
    return accepted;
}

// Wake the worker once per connection. A full queue already guarantees a wake-up.
static void set_http_ready(bool online) {
    if (online == panel_http_ready()) return;
    if (online) atomic_store(&heartbeat_reset, true);
    atomic_store(&ready, online);
    if (online) {
        packet *wake = NULL;
        xQueueSendToFront(outgoing, &wake, 0);
    }
}

// One worker owns the challenge and the heartbeat deadline, including during queue congestion.
static void event_worker(void *arg) {
    (void)arg;
    char nonce[33] = {0};
    char boot_status[16];
    snprintf(boot_status, sizeof(boot_status), "online:%08lx", (unsigned long)(esp_random() | 1u));
    packet *item = NULL;
    int64_t due = 0;
    unsigned retry_seconds = 1;
    while (true) {
        const bool online = panel_http_ready();
        if (online && atomic_exchange(&heartbeat_reset, false)) {
            due = 0;
            retry_seconds = 1;
            nonce[0] = 0;
        }
        const int64_t remaining = due - esp_timer_get_time();
        if (online && remaining <= 0) {
            const bool accepted = send_event("probe/availability", boot_status, strlen(boot_status), nonce);
            due = esp_timer_get_time() + (accepted ? 15 : retry_seconds) * 1000000LL;
            if (accepted) retry_seconds = 1;
            else if (retry_seconds < 8) retry_seconds *= 2;
            continue;
        }
        if (!item) {
            // Check the deadline again after waking, before starting another ordinary callback.
            const TickType_t wait = online ? pdMS_TO_TICKS(remaining / 1000) + 1 : portMAX_DELAY;
            xQueueReceive(outgoing, &item, wait);
            continue;
        }
        if (online) send_event(item->path, item->bytes, item->size, nonce);
        mbedtls_platform_zeroize(item->bytes, item->size);
        free(item);
        item = NULL;
    }
}

static esp_err_t station_only(httpd_handle_t server_handle, int fd) {
    (void)server_handle;
    return wifi_setup_station_client(fd);
}

void panel_http_tick(bool wifi_online) {
    if (!panel_http_selected()) return;
    panel_actions_tick(wifi_online);
    if (check_after_boot && wifi_online && esp_timer_get_time() >= 18000000) {
        check_after_boot = false;
        if (!atomic_load(&callback_ok) || (active.action_port && !panel_actions_connected()))
            xTaskCreate(check_boot_link, "link-check", 4096, NULL, 2, NULL);
    }
    if (atomic_load(&link_report) && atomic_load(&callback_ok) && panel_actions_connected())
        atomic_store(&link_report, 0);
    set_http_ready(wifi_online && server != NULL);
    process_bulk();
    panel_http_firmware_process();
    process_control_command();
    persist_live_grant();
    process_value_batch();
    if (!wifi_online || server) return;
    static bool worker_running;
    if (!incoming) incoming = xQueueCreateWithCaps(8, sizeof(packet *), http_server_memory_caps());
    if (!outgoing) outgoing = xQueueCreateWithCaps(16, sizeof(packet *), http_server_memory_caps());
    if (!incoming || !outgoing) return;
    if (!worker_running)
        worker_running = xTaskCreateWithCaps(event_worker, "panel-http-tx", 6144, NULL, 4, NULL,
            http_server_memory_caps()) == pdPASS;
    if (!worker_running) return;
    httpd_config_t config = http_server_config();
    config.server_port = SERVER_PORT;
    config.ctrl_port = 32770;
    config.stack_size = 10240;
    config.max_open_sockets = 2;
    config.max_uri_handlers = 10;
    config.recv_wait_timeout = 2;
    config.send_wait_timeout = 2;
    config.lru_purge_enable = true;
    config.open_fn = station_only;
    renew_challenge();
    renew_nonce(live_challenge);
    renew_nonce(firmware_challenge);
    renew_nonce(control_challenge);
    const httpd_uri_t get = {.uri=COMMAND_BASE "/challenge", .method=HTTP_GET, .handler=get_challenge};
    const httpd_uri_t post = {.uri=COMMAND_BASE "/command", .method=HTTP_POST, .handler=receive_command};
    const httpd_uri_t live_get = {.uri=COMMAND_BASE "/live/challenge", .method=HTTP_GET, .handler=get_live_challenge};
    const httpd_uri_t live_post = {.uri=COMMAND_BASE "/live", .method=HTTP_POST, .handler=receive_command, .user_ctx=&live_writer};
    const httpd_uri_t bulk = {.uri=COMMAND_BASE "/upload", .method=HTTP_POST, .handler=receive_bulk};
    const httpd_uri_t fw_get = {.uri=COMMAND_BASE "/firmware/challenge", .method=HTTP_GET, .handler=get_firmware_challenge};
    const httpd_uri_t fw_post = {.uri=COMMAND_BASE "/firmware/command", .method=HTTP_POST, .handler=receive_command, .user_ctx=&firmware_context};
    const httpd_uri_t fw_bulk = {.uri=COMMAND_BASE "/firmware/upload", .method=HTTP_POST, .handler=receive_bulk, .user_ctx=&firmware_context};
    const httpd_uri_t control_get = {.uri=COMMAND_BASE "/control/challenge", .method=HTTP_GET, .handler=get_control_challenge};
    const httpd_uri_t control_post = {.uri=COMMAND_BASE "/control", .method=HTTP_POST, .handler=receive_command, .user_ctx=control_grants};
    if (httpd_start(&server, &config) != ESP_OK) return;
    if (httpd_register_uri_handler(server, &get) != ESP_OK ||
        httpd_register_uri_handler(server, &post) != ESP_OK ||
        httpd_register_uri_handler(server, &live_get) != ESP_OK ||
        httpd_register_uri_handler(server, &live_post) != ESP_OK ||
        httpd_register_uri_handler(server, &bulk) != ESP_OK ||
        httpd_register_uri_handler(server, &fw_get) != ESP_OK ||
        httpd_register_uri_handler(server, &fw_post) != ESP_OK ||
        httpd_register_uri_handler(server, &fw_bulk) != ESP_OK ||
        httpd_register_uri_handler(server, &control_get) != ESP_OK ||
        httpd_register_uri_handler(server, &control_post) != ESP_OK) {
        if (httpd_stop(server) == ESP_OK) server = NULL;
        return;
    }
    set_http_ready(true);
}

// Authenticate the entire capability table, including the Bridge destination.
bool panel_http_open_hue(const uint8_t *sealed,size_t size,uint8_t *plain) {
    uint8_t key[32];
    if (!panel_http_selected() || size<=28 || !mac_with(active.key,"BP-HUE/1 ","",0,key)) return false;
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    bool ok=!mbedtls_gcm_setkey(&gcm,MBEDTLS_CIPHER_ID_AES,key,256) &&
        !mbedtls_gcm_auth_decrypt(&gcm,size-28,sealed,12,NULL,0,sealed+size-16,16,sealed+12,plain);
    mbedtls_gcm_free(&gcm);
    mbedtls_platform_zeroize(key,sizeof(key));
    return ok;
}
