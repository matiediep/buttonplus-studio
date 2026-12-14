#pragma once
#include "esp_err.h"
typedef int nvs_handle_t;
#define NVS_KEY_NAME_MAX_SIZE 16
#define ESP_ERR_NVS_KEY_TOO_LONG 0x1109
#define NVS_READONLY 0
#define NVS_READWRITE 1
esp_err_t nvs_open_from_partition(const char *, const char *, int, nvs_handle_t *);
esp_err_t nvs_get_blob(nvs_handle_t, const char *, void *, size_t *);
esp_err_t nvs_set_blob(nvs_handle_t, const char *, const void *, size_t);
esp_err_t nvs_commit(nvs_handle_t);
void nvs_close(nvs_handle_t);
esp_err_t nvs_get_u8(nvs_handle_t, const char *, uint8_t *);
esp_err_t nvs_set_u8(nvs_handle_t, const char *, uint8_t);

static inline esp_err_t nvs_get_u32(nvs_handle_t handle, const char *key, uint32_t *value) {
    size_t size = sizeof(*value);
    return nvs_get_blob(handle, key, value, &size);
}
static inline esp_err_t nvs_set_u32(nvs_handle_t handle, const char *key, uint32_t value) {
    return nvs_set_blob(handle, key, &value, sizeof(value));
}
static inline esp_err_t nvs_erase_key(nvs_handle_t handle, const char *key) {
    uint8_t ignored = 0;
    return nvs_set_blob(handle, key, &ignored, 0);
}
