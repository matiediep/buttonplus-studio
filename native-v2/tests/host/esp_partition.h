#pragma once
#include "esp_err.h"
typedef struct { size_t size; unsigned address; unsigned subtype; } esp_partition_t;
#define ESP_PARTITION_SUBTYPE_APP_OTA_0 0x10
#define ESP_PARTITION_SUBTYPE_APP_OTA_1 0x11
#define ESP_PARTITION_TYPE_DATA 1
#define ESP_PARTITION_SUBTYPE_DATA_NVS 2
esp_err_t esp_partition_register_external(const void *, size_t, size_t, const char *, int, int, const esp_partition_t **);

#define ESP_PARTITION_SUBTYPE_DATA_LITTLEFS 0x83
esp_err_t esp_partition_read(const esp_partition_t *, size_t, void *, size_t);
esp_err_t esp_partition_write(const esp_partition_t *, size_t, const void *, size_t);
esp_err_t esp_partition_erase_range(const esp_partition_t *, size_t, size_t);
esp_err_t esp_partition_deregister_external(const esp_partition_t *);
