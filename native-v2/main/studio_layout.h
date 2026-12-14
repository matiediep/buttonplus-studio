#pragma once

#include <stdbool.h>
#include "esp_partition.h"

enum {
    STUDIO_FLASH_BYTES = 0x1000000,
    STUDIO_LEGACY_SLOT_BYTES = 0x200000,
    STUDIO_SLOT_BYTES = 0x300000,
    STUDIO_SLOT_A = 0x10000,
    STUDIO_SLOT_B = 0x310000,
    STUDIO_LEGACY_FILES = 0xa10000,
    STUDIO_LEGACY_FILES_BYTES = 0x400000,
    STUDIO_FILES = 0x810000,
    STUDIO_FILES_BYTES = 0x600000,
};

static inline bool studio_layout_expanded(const esp_partition_t *running) {
    return running && running->size == STUDIO_SLOT_BYTES &&
        ((running->address == STUDIO_SLOT_A && running->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_0) ||
         (running->address == STUDIO_SLOT_B && running->subtype == ESP_PARTITION_SUBTYPE_APP_OTA_1));
}
