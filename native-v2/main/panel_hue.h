#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>

struct panel_hue;
// Start only for a paired local design and release on replacement.
struct panel_hue *panel_hue_start(const uint8_t *data,size_t size);
void panel_hue_stop(struct panel_hue *bridge);
// Relay button input and drain refreshed values on the panel thread.
bool panel_hue_input(struct panel_hue *bridge,uint8_t page,uint16_t index,uint8_t code);
void panel_hue_publish(struct panel_hue *bridge);
