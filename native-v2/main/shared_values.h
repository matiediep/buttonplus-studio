#pragma once

#include "esp_err.h"
#include "panel_model.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { SHARED_VALUE_BYTES = 48, SHARED_LIVE_TEXT_BYTES = 192, SHARED_SCALE_FLAG = 0x80, SHARED_TEXT_ALIGN_SHIFT = 5, SHARED_TEXT_ALIGN_MASK = 0x60, SHARED_SCALE_MAX = 8, SHARED_MEDIA_MAX = 16,
       SHARED_MEDIA_HIDDEN = 0, SHARED_MEDIA_TEXT = 1, SHARED_MEDIA_ICON = 2, SHARED_MEDIA_IMAGE = 3, SHARED_MEDIA_TINTED_ICON = 4, SHARED_MEDIA_LIVE_COLOR_ICON = 5, SHARED_TEXT_ICON_FLAG = 0x08 };

typedef struct {
    uint8_t position, asset;  // 1 = before, 2 = after
    panel_rgb color;
} shared_text_icon;

bool shared_value_read_text_icon(const uint8_t **cursor, const uint8_t *end, shared_text_icon *icon);

bool shared_value_read_id(const uint8_t **cursor,const uint8_t *end,uint16_t *id);
const char *shared_value_get(uint16_t id);
bool shared_value_local_valid(const uint8_t *wire, size_t size);
void shared_value_local_configure(const uint8_t *wire, size_t size);
void shared_value_local_sample(int32_t temperature, int lux, void (*notify)(uint16_t));
bool shared_value_clear(uint16_t id);
void shared_value_clear_wide(void);
esp_err_t shared_value_set(const uint8_t *wire, size_t size, bool *changed);
enum { SHARED_VALUE_BATCH_MAX = 100 };
esp_err_t shared_value_set_batch(const uint8_t *wire, size_t size, unsigned count,
    bool (*allow)(uint16_t, const void *), const void *context, void (*notify)(uint16_t, bool));

// Validate and advance over the scale. Resolve its color only when rendering.
bool shared_value_read_scale(const uint8_t **cursor, const uint8_t *end,
                             uint16_t *value_id, panel_rgb *color, bool resolve);

bool shared_value_read_image(const uint8_t **cursor, const uint8_t *end, uint16_t *asset,
                             bool wide, uint32_t *uploaded_references);

bool shared_value_read_media(const uint8_t **cursor, const uint8_t *end,
                             uint16_t *value_id, uint8_t *type, uint16_t *asset,
                             panel_rgb *color, char *text, const char *(*read_value)(uint16_t),
                             bool wide_images, uint32_t *uploaded_references);
