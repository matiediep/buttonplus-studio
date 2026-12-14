#pragma once
#include <stddef.h>
#define MALLOC_CAP_SPIRAM 1
#define MALLOC_CAP_8BIT 2
void *heap_caps_malloc(size_t size, unsigned capabilities);
void *heap_caps_realloc(void *block, size_t size, unsigned capabilities);
void *heap_caps_malloc_prefer(size_t size, size_t count, ...);
void *heap_caps_calloc_prefer(size_t count, size_t size, size_t choices, ...);

void *heap_caps_calloc(size_t count, size_t size, unsigned capabilities);
