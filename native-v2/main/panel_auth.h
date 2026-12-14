#pragma once
#include "panel_model.h"
#include "hardware.h"

enum { PANEL_AUTH_HEADER = 16, PANEL_AUTH_MAX_STEPS = 5, PANEL_AUTH_STEP_BYTES = 4 };
bool panel_auth_valid(const uint8_t *wire, size_t size);
void panel_auth_set_button_source(uint8_t (*source)(uint8_t page, uint8_t button));
void panel_auth_configure(const uint8_t *wire, size_t size);
bool panel_auth_allow_on_page(unsigned page, unsigned button, uint32_t now, bool feedback);
bool panel_auth_allow(unsigned button, uint32_t now, bool feedback);
bool panel_auth_edge(const hardware_button_edge *edge, uint8_t page, panel_emit emit);
void panel_auth_tick(uint32_t now, panel_emit emit);
bool panel_auth_overlay(uint8_t *icon, panel_rgb *color);
unsigned panel_auth_generation(void);

unsigned panel_auth_session_generation(void);

void panel_auth_cancel_inputs(void);
