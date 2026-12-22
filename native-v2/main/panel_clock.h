#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

bool panel_clock_valid(const uint8_t *wire, size_t size);
void panel_clock_configure(const uint8_t *wire);
bool panel_clock_tick(bool online);
int panel_clock_minute(void);
bool panel_clock_incident_stamp(uint32_t seconds,char *text,size_t size);
bool panel_clock_text(uint8_t id, char *text, size_t max);
// Current synchronized local date (YYYYMMDD), zero while unavailable.
uint32_t panel_clock_date(void);
