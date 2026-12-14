#pragma once
#include "esp_err.h"
#include <stddef.h>
#include <stdint.h>

enum { BUTTON_ASSET_BASE = 128, BUTTON_ASSET_COUNT = 32, BUTTON_ASSET_CHUNK = 768 };

static inline int button_asset_uploaded(unsigned id) {
    return id >= BUTTON_ASSET_BASE && id < BUTTON_ASSET_BASE + BUTTON_ASSET_COUNT;
}

esp_err_t button_assets_init(void);
void button_assets_tick(void);
esp_err_t button_assets_receive(const uint8_t *wire, size_t size, uint8_t page_count, uint16_t *received);
esp_err_t button_assets_prepare(uint8_t page, uint32_t references);
void button_assets_prune(uint8_t page, uint32_t references);
esp_err_t button_assets_size(uint8_t page, uint8_t id, size_t *size);
esp_err_t button_assets_load(uint8_t page, uint8_t id, uint8_t **image);

enum {
#define BUTTON_IMAGE(name, width, height) VIEW_IMAGE_##name,
#include "button_images.inc"
#undef BUTTON_IMAGE
    VIEW_IMAGE_COUNT,
};
