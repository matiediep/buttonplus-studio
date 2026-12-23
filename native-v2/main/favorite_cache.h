#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

// Supervisor-only operations for demand-driven favourite images.
void favorite_cache_reset(void);
bool favorite_cache_tick(unsigned slot,int64_t now);
const uint8_t *favorite_cache_pixels(unsigned slot);
const char *favorite_cache_install(uint8_t **body,size_t size,int64_t now);
