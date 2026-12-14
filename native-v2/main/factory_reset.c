#include "factory_reset.h"
#include "design_store.h"

#include "esp_partition.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "nvs_flash.h"
#include "wifi_setup.h"

// The Studio stores are outside the vendor partitions. Keep Wi-Fi last
// because its reset marker lets the next boot resume an interrupted reset.
static const struct {
    const char *label;
    uint32_t address, size;
} studio_stores[] = {
    {"bp_mqtt",   0x617000, 0x003000},
    {"bp_views",  0x61a000, 0x004000},
    {"bp_images", 0x620000, 0x040000},
    {"bp_main",   0x660000, 0x030000},
    {"bp_design", 0x690000, 0x180000},
    {"bp_wifi",   0x614000, 0x003000},
};

esp_err_t factory_reset(void) {
    const esp_partition_t *parts[sizeof(studio_stores) / sizeof(studio_stores[0])];
    for (unsigned i = 0; i < sizeof(parts) / sizeof(parts[0]); ++i) {
        parts[i] = esp_partition_find_first(ESP_PARTITION_TYPE_DATA,
                ESP_PARTITION_SUBTYPE_DATA_NVS, studio_stores[i].label);
        if (!parts[i] || parts[i]->address != studio_stores[i].address ||
                parts[i]->size != studio_stores[i].size)
            return ESP_ERR_INVALID_STATE;
    }
    esp_err_t error = wifi_setup_prepare_reset();
    if (error != ESP_OK) return error;
    error = design_store_clear();
    if (error != ESP_OK) return error;
    for (unsigned i = 0; i < sizeof(parts) / sizeof(parts[0]); ++i) {
        error = nvs_flash_deinit_partition(parts[i]->label);
        if (error != ESP_OK && error != ESP_ERR_NVS_NOT_INITIALIZED) return error;
        for (uint32_t offset = 0; offset < parts[i]->size; offset += 0x10000) {
            const uint32_t remaining = parts[i]->size - offset;
            esp_task_wdt_reset();
            error = esp_partition_erase_range(parts[i], offset, remaining < 0x10000 ? remaining : 0x10000);
            if (error != ESP_OK) return error;
        }
    }
    esp_restart();
}
