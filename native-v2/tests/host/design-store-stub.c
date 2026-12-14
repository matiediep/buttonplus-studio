#include "design_store.h"
#include <stdlib.h>
#include <string.h>

static uint8_t *saved;
static size_t saved_size;
static bool fail_save;

// Simulates a write failure before replacing the confirmed design.
void test_design_store_fail_next_save(void) { fail_save = true; }

esp_err_t design_store_init(void) { return ESP_OK; }
bool design_store_ready(void) { return true; }

esp_err_t design_store_load(uint8_t **blob, size_t *size) {
    if (!saved) return ESP_ERR_NOT_FOUND;
    *blob = malloc(saved_size);
    if (!*blob) return ESP_ERR_NO_MEM;
    memcpy(*blob, saved, saved_size);
    *size = saved_size;
    return ESP_OK;
}

// Stores a copy of the exact blob that a subsequent startup will load.
esp_err_t design_store_save(const uint8_t *blob, size_t size) {
    if (fail_save) {
        fail_save = false;
        return ESP_FAIL;
    }
    uint8_t *next = malloc(size);
    if (!next) return ESP_ERR_NO_MEM;
    memcpy(next, blob, size);
    free(saved);
    saved = next;
    saved_size = size;
    return ESP_OK;
}

esp_err_t design_store_clear(void) {
    free(saved);
    saved = NULL;
    saved_size = 0;
    return ESP_OK;
}
