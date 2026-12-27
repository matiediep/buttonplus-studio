#include "firmware_update.h"
#include "panel_http.h"

#include <stdlib.h>
#include <string.h>
#include "esp_app_desc.h"
#include "esp_app_format.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "sdkconfig.h"

#include "studio_layout.h"
#ifdef BUTTONPLUS_LAYOUT_MIGRATION
#include "layout_migration.h"
#endif

bool firmware_update_slot(const esp_partition_t *partition) {
    if (!partition) return false;
    if (studio_layout_expanded(partition))
        return strcmp(partition->label, partition->address == STUDIO_SLOT_A ? "app1" : "app2") == 0;
    if (partition->size != STUDIO_LEGACY_SLOT_BYTES) return false;
    if (partition->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_1)
        return partition->address == 0x210000 && strcmp(partition->label, "app1") == 0;
#ifdef CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE
    if (partition->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_2)
        return partition->address == 0x810000 && strcmp(partition->label, "app2") == 0;
#endif
    return false;
}

#ifdef CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE
#include <stdatomic.h>
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "mbedtls/pk.h"
#include "mbedtls/sha256.h"

enum { VERIFY_IO_BYTES = 512, FLASH_IO_BYTES = 4096 };
enum { FW_DISABLED, FW_STABLE, FW_TRIAL, FW_READY, FW_RESTARTING };
extern const uint8_t ota_public_start[] asm("_binary_ota_public_pem_start");
extern const uint8_t ota_public_end[] asm("_binary_ota_public_pem_end");

static const esp_partition_t *running, *target;
static uint8_t *staged, *staged_allocation;
static uint32_t flash_ms;
static bool healthy, restore_power_save;
static wifi_ps_type_t previous_power_save;
static atomic_uchar state;
static StaticSemaphore_t update_lock_storage;
static SemaphoreHandle_t update_lock;
static uint32_t trial_token, transfer_token, image_bytes, received, release;
static uint8_t expected_hash[32];
static int64_t deadline, transfer_expiry, restart_at;

static uint32_t read32(const uint8_t *bytes) {
    return (uint32_t)bytes[0] | (uint32_t)bytes[1] << 8 |
           (uint32_t)bytes[2] << 16 | (uint32_t)bytes[3] << 24;
}

static void put32(uint8_t *bytes, uint32_t value) {
    for (unsigned i = 0; i < 4; ++i) bytes[i] = value >> (8 * i);
}

static uint32_t version_number(const char *text) {
    if (strncmp(text, "0.3.", 4) != 0) return 0;
    uint32_t version = 0;
    for (const char *c = text + 4; *c; ++c) {
        if (*c < '0' || *c > '9' || version > 99999) return 0;
        version = version * 10 + (*c - '0');
    }
    return version;
}

static void release_buffer(void) {
    free(staged_allocation);
    staged_allocation = staged = NULL;
    if (restore_power_save) {
        esp_wifi_set_ps(previous_power_save);
        restore_power_save = false;
    }
}

static void cancel_transfer(void) {
    release_buffer();
    received = 0;
    transfer_token = 0;
}

void firmware_update_init(const esp_partition_t *partition) {
    running = partition;
    update_lock = xSemaphoreCreateMutexStatic(&update_lock_storage);
    esp_ota_img_states_t current;
    if (esp_ota_get_state_partition(running, &current) != ESP_OK) return;
    if (current == ESP_OTA_IMG_PENDING_VERIFY) {
        state = FW_TRIAL;
        trial_token = esp_random() | 1;
        deadline = esp_timer_get_time() + 90000000;
    }
    const bool expanded = studio_layout_expanded(running);
    const bool in_a = strcmp(running->label, "app1") == 0;
    const unsigned subtype = ESP_PARTITION_SUBTYPE_APP_OTA_0 + (expanded ? 0 : 1) + (in_a ? 1 : 0);
    target = esp_partition_find_first(ESP_PARTITION_TYPE_APP, subtype, in_a ? "app2" : "app1");
    if (!firmware_update_slot(target)) {
        target = NULL;
        return;
    }
    if (current == ESP_OTA_IMG_VALID) state = FW_STABLE;
}

bool firmware_update_trial(void) {
    return state == FW_TRIAL || state == FW_READY;
}

/* Reserve the stable slot until reboot so no upload can start after acceptance. */
bool firmware_update_schedule_restart(void) {
    if (!update_lock || xSemaphoreTake(update_lock, 0) != pdTRUE) return false;
    const bool allowed = state == FW_STABLE && healthy && !staged && panel_http_ready();
    if (allowed) {
        state = FW_RESTARTING;
        restart_at = esp_timer_get_time() + 2000000;
    }
    xSemaphoreGive(update_lock);
    return allowed;
}

void firmware_update_tick(bool ready) {
    const int64_t now = esp_timer_get_time();
    if (!update_lock || xSemaphoreTake(update_lock, 0) != pdTRUE) return;
    healthy = ready;
    if (firmware_update_trial()) {
        state = ready && target ? FW_READY : FW_TRIAL;
        if (now >= deadline) {
            esp_ota_mark_app_invalid_rollback_and_reboot();
            esp_restart();
        }
    }
    if (staged && (!panel_http_ready() || now >= transfer_expiry)) cancel_transfer();
    if (restart_at && now >= restart_at) esp_restart();
    xSemaphoreGive(update_lock);
}

static bool authentic(const uint8_t *manifest, size_t size) {
    if (size <= FW_MANIFEST_BYTES || size > FW_MANIFEST_BYTES + FW_MAX_SIGNATURE ||
            memcmp(manifest, "BPF1", 4) != 0) return false;
    uint8_t hash[32];
    if (mbedtls_sha256(manifest, FW_MANIFEST_BYTES, hash, 0) != 0) return false;
    mbedtls_pk_context key;
    mbedtls_pk_init(&key);
    const bool valid = mbedtls_pk_parse_public_key(&key, ota_public_start,
            ota_public_end - ota_public_start) == 0 &&
        mbedtls_pk_can_do(&key, MBEDTLS_PK_ECDSA) &&
        mbedtls_pk_verify(&key, MBEDTLS_MD_SHA256, hash, sizeof(hash),
            manifest + FW_MANIFEST_BYTES, size - FW_MANIFEST_BYTES) == 0;
    mbedtls_pk_free(&key);
    return valid;
}

static uint8_t begin(uint32_t token, const uint8_t *manifest, size_t size, uint8_t **package, size_t package_size) {
    if (state != FW_STABLE || !target || !token || !healthy) return FW_BAD_STATE;
    if (staged) return !package && token == transfer_token ? FW_OK : FW_BAD_STATE;
    if (!authentic(manifest, size)) return FW_BAD_IMAGE;
    image_bytes = read32(manifest + 4);
    release = read32(manifest + 8);
    const size_t prefix = package ? 5 + size : 0;
    if (image_bytes < 288 || image_bytes > target->size ||
            release <= version_number(esp_app_get_description()->version) ||
            (package && package_size - prefix != image_bytes)) return FW_BAD_IMAGE;
    memcpy(expected_hash, manifest + 12, sizeof(expected_hash));
    staged_allocation = package ? *package : heap_caps_malloc(image_bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!staged_allocation) return FW_NO_MEMORY;
    if (package) *package = NULL;
    staged = staged_allocation + prefix;
    restore_power_save = esp_wifi_get_ps(&previous_power_save) == ESP_OK &&
        previous_power_save != WIFI_PS_NONE && esp_wifi_set_ps(WIFI_PS_NONE) == ESP_OK;
    transfer_token = token;
    received = package ? image_bytes : 0;
    flash_ms = 0;
    transfer_expiry = esp_timer_get_time() + 30000000;
    return FW_OK;
}

const char *firmware_update_stage_bulk(uint8_t **body, size_t size) {
    if (!update_lock) return "firmware_not_ready";
    if (xSemaphoreTake(update_lock, 0) != pdTRUE) return "firmware_busy";
    const char *error = NULL;
    if (staged) error = "firmware_busy";
    else if (size < 5 || (*body)[4] > size - 5) error = "invalid_firmware_package";
    else {
        const uint8_t code = begin(read32(*body), *body + 5, (*body)[4], body, size);
        switch (code) {
            case FW_OK: break;
            case FW_BAD_STATE: error = "firmware_not_ready"; break;
            case FW_NO_MEMORY: error = "upload_memory"; break;
            default: error = "invalid_firmware_package"; break;
        }
    }
    xSemaphoreGive(update_lock);
    return error;
}

static uint8_t chunk(uint32_t token, const uint8_t *data, size_t size) {
    if (!staged || token != transfer_token) return FW_BAD_STATE;
    if (size <= 4 || size > 4 + FW_MAX_CHUNK) return FW_BAD_REQUEST;
    const uint32_t offset = read32(data);
    size -= 4;
    if (offset < received)
        return size <= received - offset && !memcmp(staged + offset, data + 4, size) ? FW_OK : FW_BAD_REQUEST;
    if (offset != received || size > image_bytes - received) return FW_BAD_REQUEST;
    memcpy(staged + offset, data + 4, size);
    received += size;
    transfer_expiry = esp_timer_get_time() + 30000000;
    return FW_OK;
}

static bool staged_image_valid(void) {
    esp_image_header_t header;
    esp_app_desc_t description;
    memcpy(&header, staged, sizeof(header));
    if (header.magic != ESP_IMAGE_HEADER_MAGIC || header.chip_id != ESP_CHIP_ID_ESP32S3 ||
        !header.segment_count || header.segment_count > ESP_IMAGE_MAX_SEGMENTS || header.hash_appended != 1)
        return false;

    uint32_t offset = sizeof(header);
    uint8_t checksum = 0xef;
    for (unsigned i = 0; i < header.segment_count; ++i) {
        if (image_bytes - offset < sizeof(esp_image_segment_header_t)) return false;
        esp_image_segment_header_t segment;
        memcpy(&segment, staged + offset, sizeof(segment));
        offset += sizeof(segment);
        if (segment.data_len > image_bytes - offset) return false;
        if (!i) {
            if (segment.data_len < sizeof(description)) return false;
            memcpy(&description, staged + offset, sizeof(description));
            if (description.magic_word != ESP_APP_DESC_MAGIC_WORD ||
                strncmp(description.project_name, "buttonplus-native", sizeof(description.project_name)) ||
                !memchr(description.version, 0, sizeof(description.version)) ||
                version_number(description.version) != release) return false;
        }
        for (uint32_t j = 0; j < segment.data_len; ++j) checksum ^= staged[offset + j];
        offset += segment.data_len;
    }
    const uint32_t checksum_offset = (offset | 15u);
    uint8_t hash[32];
    return checksum_offset + 1 + sizeof(hash) == image_bytes && staged[checksum_offset] == checksum &&
        mbedtls_sha256(staged, checksum_offset + 1, hash, 0) == 0 &&
        !memcmp(hash, staged + checksum_offset + 1, sizeof(hash)) &&
        mbedtls_sha256(staged, image_bytes, hash, 0) == 0 &&
        !memcmp(hash, expected_hash, sizeof(hash));
}

static uint8_t write_image(void) {
    uint8_t *block = heap_caps_malloc(FLASH_IO_BYTES, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!block) return FW_NO_MEMORY;
    esp_ota_handle_t writer = 0;
    if (esp_ota_begin(target, image_bytes, &writer) != ESP_OK) {
        if (writer) esp_ota_abort(writer);
        free(block);
        return FW_IO_ERROR;
    }
    esp_err_t error = ESP_OK;
    for (uint32_t offset = 0; offset < image_bytes && error == ESP_OK;) {
        const size_t remaining = image_bytes - offset;
        const size_t count = remaining < FLASH_IO_BYTES ? remaining : FLASH_IO_BYTES;
        // Flash operations disable the cache for PSRAM. Feed them from internal RAM.
        memcpy(block, staged + offset, count);
        error = esp_ota_write(writer, block, count);
        offset += count;
    }
    free(block);
    if (error != ESP_OK) {
        esp_ota_abort(writer);
        return FW_IO_ERROR;
    }
    return esp_ota_end(writer) == ESP_OK ? FW_OK : FW_BAD_IMAGE;
}

static bool image_matches(void) {
    esp_app_desc_t description;
    if (esp_ota_get_partition_description(target, &description) != ESP_OK ||
            strncmp(description.project_name, "buttonplus-native", sizeof(description.project_name)) != 0 ||
            !memchr(description.version, 0, sizeof(description.version)) ||
            version_number(description.version) != release) return false;
    // Hash in small reads to avoid a separate large internal verification buffer.
    uint8_t buffer[VERIFY_IO_BYTES];
    uint8_t result[32];
    mbedtls_sha256_context sha;
    mbedtls_sha256_init(&sha);
    bool ok = mbedtls_sha256_starts(&sha, 0) == 0;
    for (uint32_t offset = 0; ok && offset < image_bytes;) {
        const size_t remaining = image_bytes - offset;
        const size_t count = remaining < sizeof(buffer) ? remaining : sizeof(buffer);
        ok = esp_partition_read(target, offset, buffer, count) == ESP_OK &&
            mbedtls_sha256_update(&sha, buffer, count) == 0;
        offset += count;
    }
    ok = ok && mbedtls_sha256_finish(&sha, result) == 0 &&
         memcmp(result, expected_hash, sizeof(result)) == 0;
    mbedtls_sha256_free(&sha);
    return ok;
}

static uint8_t commit(uint32_t token) {
    if (state == FW_RESTARTING && token == transfer_token) return FW_OK;
    if (!staged || token != transfer_token) return FW_BAD_STATE;
    if (received != image_bytes || !panel_http_ready()) {
        cancel_transfer();
        return FW_BAD_STATE;
    }
    if (!staged_image_valid()) {
        cancel_transfer();
        return FW_BAD_IMAGE;
    }
    if (!panel_http_ready()) {
        cancel_transfer();
        return FW_BAD_STATE;
    }
    const int64_t flash_started = esp_timer_get_time();
    const uint8_t result = write_image();
    flash_ms = (esp_timer_get_time() - flash_started) / 1000;
    release_buffer();
    uint8_t status = result;
    if (status == FW_OK && !image_matches()) status = FW_BAD_IMAGE;
    if (status == FW_OK && esp_ota_set_boot_partition(target) != ESP_OK) status = FW_IO_ERROR;
    if (status != FW_OK) {
        cancel_transfer();
        return status;
    }
    state = FW_RESTARTING;
    restart_at = esp_timer_get_time() + 1000000;
    return FW_OK;
}

#ifdef BUTTONPLUS_LAYOUT_MIGRATION
static void run_layout_migration(void *context) {
    (void)context;
    vTaskDelay(pdMS_TO_TICKS(350));
    esp_err_t error = layout_migration_commit(running);
    if (!error) esp_restart();
    ESP_LOGE("layout_migration", "Flash layout commit failed: %s", esp_err_to_name(error));
    if (xSemaphoreTake(update_lock, portMAX_DELAY) == pdTRUE) {
        state = FW_STABLE;
        transfer_token = 0;
        xSemaphoreGive(update_lock);
    }
    vTaskDelete(NULL);
}
#endif

size_t firmware_update_request(const uint8_t *data, size_t size, uint8_t reply[24]) {
    if (size < 5 || !update_lock || xSemaphoreTake(update_lock, pdMS_TO_TICKS(2500)) != pdTRUE) return 0;
    const uint8_t op = data[0];
    const uint32_t token = read32(data + 1);
    uint8_t code = FW_BAD_REQUEST;
    if (op == FW_STATUS && size == 5) code = FW_OK;
    if (op == FW_BEGIN) code = begin(token, data + 5, size - 5, NULL, 0);
    if (op == FW_CHUNK) code = chunk(token, data + 5, size - 5);
    if (op == FW_COMMIT && size == 5) code = commit(token);
#ifdef BUTTONPLUS_LAYOUT_MIGRATION
    if (op == FW_MIGRATE_LAYOUT && size == 9 && token && read32(data + 5) == 0x314d5042) {
        if (state == FW_RESTARTING && transfer_token == token) code = FW_OK;
        else if (state != FW_STABLE || staged || !healthy || !panel_http_ready()) code = FW_BAD_STATE;
        else {
            transfer_token = token;
            state = FW_RESTARTING;
            if (xTaskCreate(run_layout_migration, "layout_migration", 6144, NULL, 3, NULL) == pdPASS)
                code = FW_OK;
            else {
                transfer_token = 0;
                state = FW_STABLE;
                code = FW_NO_MEMORY;
            }
        }
    }
#endif
    if (op == FW_CONFIRM && size == 9) {
        if (state == FW_STABLE && trial_token && read32(data + 5) == trial_token) code = FW_OK;
        else if (state != FW_READY || read32(data + 5) != trial_token) code = FW_BAD_STATE;
        else if (esp_ota_mark_app_valid_cancel_rollback() != ESP_OK) code = FW_IO_ERROR;
        else {
            state = FW_STABLE;
            code = FW_OK;
        }
    }
    memcpy(reply, data, 5);
    reply[5] = code;
    reply[6] = state;
    reply[7] = running ? (strcmp(running->label, "app1") == 0 ? 1 : 2) : 0;
    put32(reply + 8, version_number(esp_app_get_description()->version));
    put32(reply + 12, trial_token);
    put32(reply + 16, received);
    put32(reply + 20, op == FW_COMMIT ? flash_ms : op == FW_CHUNK && size >= 9 ? read32(data + 5) : 0);
    xSemaphoreGive(update_lock);
    return 24;
}

#else
const char *firmware_update_stage_bulk(uint8_t **body, size_t size) { (void)body; (void)size; return "firmware_not_ready"; }
/* Builds without the update supervisor have no deferred restart. */
bool firmware_update_schedule_restart(void) { return false; }
bool firmware_update_trial(void) { return false; }
void firmware_update_init(const esp_partition_t *running) { (void)running; }
void firmware_update_tick(bool ready) { (void)ready; }
size_t firmware_update_request(const uint8_t *data, size_t size, uint8_t reply[24]) {
    (void)data; (void)size; (void)reply;
    return 0;
}
#endif
