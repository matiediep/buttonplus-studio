#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

struct panel_weather;
// Validate routes before saving and detach the task on replacement.
bool panel_weather_valid(const uint8_t *data,size_t size);
struct panel_weather *panel_weather_start(const uint8_t *data,size_t size);
void panel_weather_stop(struct panel_weather *weather);
// Publish on the display thread only.
void panel_weather_publish(struct panel_weather *weather);
