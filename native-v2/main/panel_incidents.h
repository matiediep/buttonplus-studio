#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "main_views.h"
#include "button_views.h"

enum { INCIDENT_CONFIG_SIZE = 31, INCIDENT_COLORS_CONFIG_SIZE = 40, INCIDENT_HOURS_CONFIG_SIZE = 44, INCIDENT_NAME = 241, INCIDENT_TILE_NAME = 242, INCIDENT_DEVICE_NAME = 243, INCIDENT_FRAME_OBJECTS = 36 };
enum { INCIDENT_DISMISS_ICON_SIZE = 38 };
bool panel_incidents_valid_config(const uint8_t *wire, size_t size, unsigned pages);
bool panel_incidents_receive(const uint8_t *wire, size_t size, uint32_t now);
bool panel_incidents_active(unsigned page);
bool panel_incidents_button_background(unsigned page,panel_rgb *out);
unsigned panel_incidents_generation(unsigned page, uint32_t now);
bool panel_incidents_click(unsigned page, unsigned button, uint8_t *return_page);
const button_view *panel_incidents_button(unsigned page, unsigned button);
unsigned panel_incidents_objects(unsigned page, main_object output[INCIDENT_FRAME_OBJECTS], panel_rgb *background);

enum { INCIDENT_STABLE_KEY_SIZE = 16, INCIDENT_PERMANENT_MAX = 32,
       INCIDENT_PERMANENT_NAME = 56, INCIDENT_PERMANENT_ROOM = 65, INCIDENT_PERMANENT_CATEGORY = 56,
       INCIDENT_PERMANENT_WIRE_MAX = INCIDENT_PERMANENT_MAX *
           (INCIDENT_STABLE_KEY_SIZE + 3 + INCIDENT_PERMANENT_NAME + INCIDENT_PERMANENT_ROOM + INCIDENT_PERMANENT_CATEGORY) };

// Reads saved per-panel suppressions into length-prefixed wire rows.
bool panel_incidents_permanent_list(uint8_t out[INCIDENT_PERMANENT_WIRE_MAX], size_t *written);
// Restores reports for one stable key, including any occurrence already in memory.
bool panel_incidents_permanent_remove(const uint8_t key[INCIDENT_STABLE_KEY_SIZE]);

// Preview or confirm a bounded list of sources on one active incident page for the paired owner.
unsigned panel_incidents_permanent_selection(const uint8_t *request,size_t size,uint8_t *out,size_t *written);
