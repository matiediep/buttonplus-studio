#pragma once
#include <stddef.h>
#include <stdint.h>

// Return an owned, bounded RGB565 raster or NULL without touching the displayed picture.
uint8_t *camera_jpeg_decode(const uint8_t *data,size_t size,unsigned *width,unsigned *height);
