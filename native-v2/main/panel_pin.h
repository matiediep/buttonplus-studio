#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "main_views.h"

enum { PANEL_PIN_OBJECTS = 13, PANEL_PIN_SLOT = 244 };
#define PANEL_PIN_ACCENT ((panel_rgb){255,210,139})

bool panel_pin_valid_routes(const uint8_t *data, size_t size, unsigned page, unsigned count);
bool panel_pin_route(uint8_t page, uint8_t button, int gesture, uint32_t now);
bool panel_pin_active(void);
// Reports whether the current PIN session requests red LEDs.
bool panel_pin_attention(void);
unsigned panel_pin_generation(void);
unsigned panel_pin_lockout_seconds(void);
void panel_pin_tick(uint32_t now);
void panel_pin_press(uint8_t button);
bool panel_pin_button(unsigned button, char text[24], bool *erase);
unsigned panel_pin_objects(main_object out[PANEL_PIN_OBJECTS], panel_rgb *background);
bool panel_pin_command(const char *route);
bool panel_pin_receive(const char *route, const uint8_t *data, size_t size, uint32_t now);
