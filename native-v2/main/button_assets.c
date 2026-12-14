#include "button_assets.h"
#include "button_views.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "nvs.h"
#include "nvs_flash.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define ASSET_STORE_OFFSET 0x620000
#define ASSET_STORE_SIZE   0x40000
#define ASSET_STORE_LABEL  "bp_images"

enum { IMAGE_HEADER = 2, CHUNK_HEADER = 10, STAGE_TIMEOUT_S = 120 };
static const char *TAG = "images";
static bool ready;
static struct {
    uint8_t *image;
    uint8_t page, id, token[4];
    uint16_t total, received;
    int64_t deadline;
} stage;

static void clear_stage(void) {
    free(stage.image);
    memset(&stage, 0, sizeof(stage));
}

void button_assets_tick(void) {
    if (stage.image && esp_timer_get_time() >= stage.deadline) clear_stage();
}

static esp_err_t open_page(uint8_t page, nvs_open_mode_t mode, nvs_handle_t *handle) {
    if (!ready) return ESP_ERR_INVALID_STATE;
    char name[6];
    snprintf(name, sizeof(name), "p%u", page);
    return nvs_open_from_partition(ASSET_STORE_LABEL, name, mode, handle);
}

static void asset_key(char key[6], uint8_t id) {
    snprintf(key, 6, "i%u", id);
}

static size_t image_bytes(uint8_t width, uint8_t height) {
    if (!width || width > VIEW_SCREEN_WIDTH || !height || height > VIEW_SCREEN_HEIGHT) return 0;
    return 2u * width * height;
}

esp_err_t button_assets_init(void) {
    const esp_partition_t *partition = NULL;
    esp_err_t error = esp_partition_register_external(NULL, ASSET_STORE_OFFSET, ASSET_STORE_SIZE,
        ASSET_STORE_LABEL, ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &partition);
    if (error == ESP_OK) error = nvs_flash_init_partition_ptr(partition);
    ready = error == ESP_OK;
    return error;
}

esp_err_t button_assets_size(uint8_t page, uint8_t id, size_t *size) {
    nvs_handle_t handle;
    char key[6];
    asset_key(key, id);
    esp_err_t error = open_page(page, NVS_READONLY, &handle);
    if (error != ESP_OK) return error;
    error = nvs_get_blob(handle, key, NULL, size);
    nvs_close(handle);
    return error;
}

esp_err_t button_assets_load(uint8_t page, uint8_t id, uint8_t **image) {
    nvs_handle_t handle;
    char key[6];
    asset_key(key, id);
    esp_err_t error = open_page(page, NVS_READONLY, &handle);
    if (error != ESP_OK) return error;
    size_t size = 0;
    error = nvs_get_blob(handle, key, NULL, &size);
    uint8_t *buffer = NULL;
    if (error == ESP_OK) {
        if (size <= IMAGE_HEADER || size > IMAGE_HEADER + 2u * VIEW_SCREEN_WIDTH * VIEW_SCREEN_HEIGHT)
            error = ESP_ERR_INVALID_SIZE;
        else {
            buffer = heap_caps_malloc(size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
            error = buffer ? nvs_get_blob(handle, key, buffer, &size) : ESP_ERR_NO_MEM;
        }
    }
    nvs_close(handle);
    if (error == ESP_OK && image_bytes(buffer[0], buffer[1]) + IMAGE_HEADER != size)
        error = ESP_ERR_INVALID_SIZE;
    if (error == ESP_OK) *image = buffer;
    else free(buffer);
    return error;
}

esp_err_t button_assets_receive(const uint8_t *wire, size_t size, uint8_t page_count, uint16_t *received) {
    if (size <= CHUNK_HEADER || size > CHUNK_HEADER + BUTTON_ASSET_CHUNK) return ESP_ERR_INVALID_ARG;
    const uint8_t page = wire[0], id = wire[1], width = wire[2], height = wire[3];
    const unsigned offset = wire[8] | wire[9] << 8;
    const size_t bytes = size - CHUNK_HEADER, total = image_bytes(width, height);
    if (!page || page > page_count || !button_asset_uploaded(id) || !total || offset + bytes > total)
        return ESP_ERR_INVALID_ARG;
    button_assets_tick();
    if (!stage.image) {
        if (offset) return ESP_ERR_INVALID_ARG;
        size_t stored_size;
        const esp_err_t error = button_assets_size(page, id, &stored_size);
        if (error != ESP_ERR_NVS_NOT_FOUND) return error == ESP_OK ? ESP_ERR_INVALID_ARG : error;
        stage.image = heap_caps_malloc(total + IMAGE_HEADER, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (!stage.image) return ESP_ERR_NO_MEM;
        stage.page = page;
        stage.id = id;
        memcpy(stage.token, wire + 4, sizeof(stage.token));
        stage.image[0] = width;
        stage.image[1] = height;
        stage.total = total;
    }
    if (page != stage.page || id != stage.id || memcmp(stage.token, wire + 4, sizeof(stage.token)))
        return ESP_ERR_INVALID_STATE;
    if (width != stage.image[0] || height != stage.image[1] || offset > stage.received)
        return ESP_ERR_INVALID_ARG;

    uint8_t *target = stage.image + IMAGE_HEADER + offset;
    if (offset == stage.received) {
        memcpy(target, wire + CHUNK_HEADER, bytes);
        stage.received += bytes;
    } else if (offset + bytes > stage.received || memcmp(target, wire + CHUNK_HEADER, bytes)) {
        return ESP_ERR_INVALID_ARG;
    }
    stage.deadline = esp_timer_get_time() + STAGE_TIMEOUT_S * 1000000LL;
    *received = stage.received;
    return ESP_OK;
}

esp_err_t button_assets_prepare(uint8_t page, uint32_t references) {
    bool write_stage = false;
    for (unsigned i = 0; i < BUTTON_ASSET_COUNT; ++i) {
        if (!(references & (UINT32_C(1) << i))) continue;
        const uint8_t id = BUTTON_ASSET_BASE + i;
        size_t size;
        const esp_err_t error = button_assets_size(page, id, &size);
        if (error == ESP_OK) continue;
        if (error != ESP_ERR_NVS_NOT_FOUND) return error;
        if (!stage.image || stage.page != page || stage.id != id || stage.received != stage.total)
            return ESP_ERR_INVALID_ARG;
        write_stage = true;
    }
    if (!write_stage) return ESP_OK;
    nvs_handle_t handle;
    esp_err_t error = open_page(page, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    char key[6];
    asset_key(key, stage.id);
    error = nvs_set_blob(handle, key, stage.image, stage.total + IMAGE_HEADER);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK)
        ESP_LOGI(TAG, "Stored P%02u image %u, %u pixel bytes", page, stage.id, stage.total);
    return error;
}

void button_assets_prune(uint8_t page, uint32_t references) {
    nvs_handle_t handle;
    // Read-only open avoids creating empty namespaces for pages without images.
    if (open_page(page, NVS_READONLY, &handle) == ESP_OK) {
        nvs_close(handle);
        if (open_page(page, NVS_READWRITE, &handle) == ESP_OK) {
            uint32_t removed = 0;
            for (unsigned i = 0; i < BUTTON_ASSET_COUNT; ++i) {
                if (references & (UINT32_C(1) << i)) continue;
                char key[6];
                asset_key(key, BUTTON_ASSET_BASE + i);
                const esp_err_t error = nvs_erase_key(handle, key);
                if (error == ESP_OK) removed |= UINT32_C(1) << i;
                else if (error != ESP_ERR_NVS_NOT_FOUND) ESP_LOGW(TAG, "Remove %s: %s", key, esp_err_to_name(error));
            }
            const esp_err_t error = removed ? nvs_commit(handle) : ESP_OK;
            nvs_close(handle);
            if (error != ESP_OK) ESP_LOGW(TAG, "Prune P%02u: %s", page, esp_err_to_name(error));
            else if (removed) ESP_LOGI(TAG, "Pruned P%02u image mask %08lx", page, (unsigned long)removed);
        }
    }
    if (stage.image && stage.page == page &&
            (references & (UINT32_C(1) << (stage.id - BUTTON_ASSET_BASE)))) clear_stage();
}
