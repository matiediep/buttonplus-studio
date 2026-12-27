#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_partition.h"

enum { FW_STATUS, FW_BEGIN, FW_CHUNK, FW_COMMIT, FW_CONFIRM, FW_MIGRATE_LAYOUT };
enum { FW_OK, FW_BAD_REQUEST, FW_BAD_STATE, FW_BAD_IMAGE, FW_IO_ERROR, FW_NO_MEMORY };
enum { FW_MANIFEST_BYTES = 44, FW_MAX_SIGNATURE = 72, FW_MAX_CHUNK = 4096 };

bool firmware_update_slot(const esp_partition_t *partition);
/* Schedule a normal reboot only when the update supervisor is idle. */
bool firmware_update_schedule_restart(void);
bool firmware_update_trial(void);
/* Returns a stable upload error code, or NULL after taking ownership. */
const char *firmware_update_stage_bulk(uint8_t **body, size_t size);
void firmware_update_init(const esp_partition_t *running);
void firmware_update_tick(bool ready);
size_t firmware_update_request(const uint8_t *data, size_t size, uint8_t reply[24]);

