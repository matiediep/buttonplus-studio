#pragma once

#include <stdlib.h>
#include <string.h>
#include "esp_heap_caps.h"

static inline void *network_psram_malloc(size_t size) {
    return heap_caps_malloc_prefer(size, 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}

static inline void *network_psram_calloc(size_t count, size_t size) {
    return heap_caps_calloc_prefer(count, size, 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}

static inline void *network_psram_realloc(void *buffer, size_t size) {
    return heap_caps_realloc_prefer(buffer, size, 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}

static inline char *network_psram_strdup(const char *string) {
    const size_t size = strlen(string) + 1;
    char *copy = network_psram_malloc(size);
    if (copy) memcpy(copy, string, size);
    return copy;
}

// Force-included only for SDK components that own network buffers.
#define malloc network_psram_malloc
#define calloc network_psram_calloc
#define realloc network_psram_realloc
#define strdup network_psram_strdup
