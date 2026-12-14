#pragma once

#include <stdint.h>
#include "esp_partition.h"
#include "sdkconfig.h"

#define MEMORY_ICACHE_BYTES CONFIG_ESP32S3_INSTRUCTION_CACHE_SIZE
#define MEMORY_DCACHE_BYTES CONFIG_ESP32S3_DATA_CACHE_SIZE

void memory_status_cpu_set(unsigned core, int percent);
int memory_status_cpu(unsigned core);

typedef struct {
    unsigned total;
    unsigned free;
    unsigned largest;
} memory_pool;

typedef struct {
    memory_pool internal;
    memory_pool psram;
    memory_pool app;
    unsigned flash_total;
    unsigned flash_unassigned;
} memory_status;

void memory_status_init(const esp_partition_t *running);
memory_status memory_status_read(void);

// Ratio in hundredths of a percent, rounded down.
unsigned memory_free_percent(unsigned free_bytes, unsigned total_bytes);
