#include "panel_http_firmware.h"

#include <stdatomic.h>
#include <stdio.h>
#include <string.h>

#include "esp_app_desc.h"
#include "esp_timer.h"
#include "firmware_update.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "mbedtls/constant_time.h"
#include "mbedtls/platform_util.h"

enum { FW_GRANT_BYTES = 72, FW_KEY_BYTES = 32, FW_GRANT_US = 300000000, FW_RESUME_US = 120000000 };
typedef struct {
    uint8_t bytes[FW_GRANT_BYTES];  /* key, image hash, version, operation token */
    int64_t expires;
    bool staged;
    bool resume;
} firmware_grant;
static firmware_grant firmware_writer;
static const char *partition_label;

// Reads a little-endian field in the grant.
static uint32_t wire32(const uint8_t *bytes) {
    return bytes[0] | (uint32_t)bytes[1] << 8 | (uint32_t)bytes[2] << 16 | (uint32_t)bytes[3] << 24;
}

// Finds the build number used to scope the grant to the update.
static uint32_t running_firmware_build(void) {
    unsigned build;
    char extra;
    return sscanf(esp_app_get_description()->version, "0.3.%u%c", &build, &extra) == 1 ? build : 0;
}

// Checks the original expiry for a delegated grant.
bool panel_http_firmware_active(void) {
    return firmware_writer.expires > esp_timer_get_time();
}

// Persists or clears the one-shot handoff using the existing NVS transaction.
static bool store_firmware_resume(bool enable) {
    nvs_handle_t handle;
    if (nvs_open_from_partition(partition_label, "probe", NVS_READWRITE, &handle) != ESP_OK) return false;
    esp_err_t error = enable ? nvs_set_blob(handle, "fw-writer", firmware_writer.bytes, FW_GRANT_BYTES) :
        panel_http_firmware_clear_resume(handle);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    return error == ESP_OK;
}

// Clears the saved handoff in the caller's existing pairing or grant transaction.
esp_err_t panel_http_firmware_clear_resume(nvs_handle_t handle) {
    const esp_err_t error = nvs_erase_key(handle, "fw-writer");
    return error == ESP_ERR_NVS_NOT_FOUND ? ESP_OK : error;
}

// Takes and consumes the one-shot grant on the matching build after restart.
void panel_http_firmware_init(const char *partition) {
    partition_label = partition;
    nvs_handle_t handle;
    if (nvs_open_from_partition(partition_label, "probe", NVS_READONLY, &handle) == ESP_OK) {
        size_t size = FW_GRANT_BYTES;
        const bool found = nvs_get_blob(handle, "fw-writer", firmware_writer.bytes, &size) == ESP_OK;
        nvs_close(handle);
        if (found && store_firmware_resume(false) && size == FW_GRANT_BYTES &&
            wire32(firmware_writer.bytes + 64) == running_firmware_build()) {
            firmware_writer.resume = true;
            firmware_writer.expires = esp_timer_get_time() + FW_RESUME_US;
        } else {
            mbedtls_platform_zeroize(&firmware_writer, sizeof(firmware_writer));
        }
    }
}

// Supplies the existing key for authenticated delegated HTTP messages.
const uint8_t *panel_http_firmware_key(void) { return firmware_writer.bytes; }

// Allows an upload only before the staged update has restarted.
bool panel_http_firmware_can_upload(void) {
    return panel_http_firmware_active() && !firmware_writer.resume;
}

// Restricts the authenticated upload to the granted operation, build and image digest.
bool panel_http_firmware_matches_upload(const uint8_t *body, size_t size) {
    return panel_http_firmware_active() && size >= 5 + FW_MANIFEST_BYTES &&
        !memcmp(body, firmware_writer.bytes + 68, 4) &&
        !memcmp(body + 13, firmware_writer.bytes + 64, 4) &&
        !mbedtls_ct_memcmp(body + 17, firmware_writer.bytes + FW_KEY_BYTES, 32);
}

// Records that the OTA service accepted the image for this grant.
void panel_http_firmware_staged(void) { firmware_writer.staged = true; }

// Installs or recognizes an identical owner-authorized grant and reports whether it is new.
bool panel_http_firmware_install(const uint8_t *bytes, size_t size, const uint8_t owner_key[32], bool *installed) {
    *installed = false;
    const uint8_t zero[32] = {0};
    if (size != FW_GRANT_BYTES || !wire32(bytes + 68) || wire32(bytes + 64) <= running_firmware_build() ||
        firmware_update_trial() || !mbedtls_ct_memcmp(bytes, zero, sizeof(zero)) ||
        !mbedtls_ct_memcmp(bytes, owner_key, sizeof(zero))) return false;
    if (panel_http_firmware_active()) return !firmware_writer.resume &&
        mbedtls_ct_memcmp(firmware_writer.bytes, bytes, size) == 0;
    mbedtls_platform_zeroize(&firmware_writer, sizeof(firmware_writer));
    memcpy(firmware_writer.bytes, bytes, size);
    firmware_writer.expires = esp_timer_get_time() + FW_GRANT_US;
    *installed = true;
    return true;
}

typedef struct {
    uint8_t data[9], result[24];
    size_t size, result_size;
    SemaphoreHandle_t done;
} firmware_command_job;
static _Atomic(firmware_command_job *) pending_firmware_command;

// Executes the pending delegated command on the supervisor at the existing point.
void panel_http_firmware_process(void) {
    firmware_command_job *job = atomic_exchange(&pending_firmware_command, NULL);
    if (!job) return;
    const bool commit = job->data[0] == FW_COMMIT;
    if (panel_http_firmware_active() && (!commit || store_firmware_resume(true))) {
        job->result_size = firmware_update_request(job->data, job->size, job->result);
        if (commit && (!job->result_size || job->result[5] != FW_OK)) store_firmware_resume(false);
    }
    xSemaphoreGive(job->done);
}

// Checks the delegated operation before queueing it for the OTA service.
panel_fw_command_result panel_http_firmware_command(const uint8_t *bytes, size_t size,
    void (*accepted)(void), uint8_t result[24]) {
    if (!size) return PANEL_FW_COMMAND_DENIED;
    const uint8_t op = bytes[0];
    if (size != (op == FW_CONFIRM ? 9 : 5) || memcmp(bytes + 1, firmware_writer.bytes + 68, 4) ||
        (op != FW_STATUS && (op != FW_COMMIT || firmware_writer.resume || !firmware_writer.staged) &&
         (op != FW_CONFIRM || !firmware_writer.resume))) return PANEL_FW_COMMAND_DENIED;
    firmware_command_job job = {.size = size, .done = xSemaphoreCreateBinary()};
    if (!job.done) return PANEL_FW_COMMAND_UNAVAILABLE;
    memcpy(job.data, bytes, size);
    accepted();
    atomic_store(&pending_firmware_command, &job);
    xSemaphoreTake(job.done, portMAX_DELAY);
    vSemaphoreDelete(job.done);
    if (!job.result_size) return PANEL_FW_COMMAND_UNAVAILABLE;
    memcpy(result, job.result, sizeof(job.result));
    return PANEL_FW_COMMAND_OK;
}
