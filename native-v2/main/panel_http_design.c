#include "panel_http_design.h"

#include <stdlib.h>
#include <string.h>

#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "main_views.h"
#include "panel_design.h"

typedef enum { UNKNOWN_ROUTE, COMMIT, STATUS, ARCHIVE } design_route;

// Identifies the secured HTTP commands used to commit and read back a design.
static design_route find_route(const char *path) {
    if (!strcmp(path, "core/design/commit")) return COMMIT;
    if (!strcmp(path, "core/design/get")) return STATUS;
    if (!strcmp(path, "core/design/archive/get")) return ARCHIVE;
    return UNKNOWN_ROUTE;
}

// Recognizes routes handled by this adapter after owner authentication.
bool panel_http_design_accepts(const char *path) {
    return find_route(path) != UNKNOWN_ROUTE;
}

// Keeps one immutable readback at a time, correlated by request nonce and offset.
static uint8_t *archive_bytes;
static size_t archive_size;
static uint8_t archive_nonce[5];
static int64_t archive_until;

// Drops the current archive so a new first chunk can select a revision.
static void clear_archive(void) {
    free(archive_bytes);
    archive_bytes = NULL;
    archive_size = 0;
    archive_until = 0;
}

// Releases expired readback data without changing the active design.
void panel_http_design_expire_archive(int64_t now, bool connected) {
    if (archive_until && (now >= archive_until || !connected)) clear_archive();
}

// Decodes the little-endian offset of the requested archive chunk.
static uint32_t read_offset(const uint8_t *data) {
    return (uint32_t)data[0] | (uint32_t)data[1] << 8 |
        (uint32_t)data[2] << 16 | (uint32_t)data[3] << 24;
}

// Sends the requested slice of the source archive or custom icons.
static void send_archive(const uint8_t *data, size_t size, panel_http_design_send send) {
    enum { HEADER = 13, CHUNK = MAIN_WIRE_MAX - HEADER };
    if (size != 9 || data[0] > 1) return;
    const size_t offset = read_offset(data + 5);
    const int64_t now = esp_timer_get_time();
    if (!archive_until || memcmp(archive_nonce, data, sizeof(archive_nonce))) {
        if (offset) return;
        clear_archive();
        memcpy(archive_nonce, data, sizeof(archive_nonce));
        const esp_err_t error = data[0] ? panel_design_copy_icons(&archive_bytes, &archive_size) :
            panel_design_copy_source(&archive_bytes, &archive_size);
        if (error != ESP_OK) {
            clear_archive();
            return;
        }
    }
    archive_until = now + 15000000;
    if (offset > archive_size) return;
    const size_t remaining = archive_size - offset;
    const size_t length = remaining < CHUNK ? remaining : CHUNK;
    uint8_t *response = heap_caps_malloc(HEADER + length, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!response) return;
    memcpy(response, data, 9);
    for (unsigned i = 0; i < 4; ++i) response[9 + i] = archive_size >> (8 * i);
    if (length) memcpy(response + HEADER, archive_bytes + offset, length);
    send("core/design/archive/state", response, HEADER + length);
    free(response);
}

// Applies a staged design and sends the original token and placement status.
static panel_http_design_result commit_design(const uint8_t *data, size_t size, panel_http_design_send send) {
    const esp_err_t error = panel_design_commit(data, size);
    uint8_t ack[5] = {0};
    if (size >= 4) memcpy(ack, data, 4);
    ack[4] = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
    send("core/design/ack", ack, sizeof(ack));
    return error == ESP_OK ? PANEL_HTTP_DESIGN_COMMITTED : PANEL_HTTP_DESIGN_HANDLED;
}

// Dispatches a command in the incoming FIFO and suppresses placement during an OTA trial.
panel_http_design_result panel_http_design_dispatch(const char *path, const uint8_t *data,
    size_t size, bool firmware_trial, panel_http_design_send send) {
    const design_route route = find_route(path);
    if (route == UNKNOWN_ROUTE) return PANEL_HTTP_DESIGN_UNHANDLED;
    if (firmware_trial) return PANEL_HTTP_DESIGN_HANDLED;
    if (route == COMMIT) return commit_design(data, size, send);
    if (route == STATUS) {
        uint8_t status[8];
        panel_design_status(status);
        send("core/design/state", status, sizeof(status));
    } else {
        send_archive(data, size, send);
    }
    return PANEL_HTTP_DESIGN_HANDLED;
}
