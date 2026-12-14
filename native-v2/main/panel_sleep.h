#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { PANEL_HOME_RETURN_MAX_SECONDS = 86400 };

bool panel_sleep_valid(const uint8_t *wire, size_t size);
void panel_sleep_configure(const uint8_t *wire);
void panel_sleep_clock(uint32_t seconds, int64_t now);
unsigned panel_sleep_minute(int64_t now);
unsigned panel_sleep_position(unsigned minute);
void panel_sleep_activity(int64_t now);
void panel_home_timer_configure(uint32_t seconds, int64_t now);
void panel_home_timer_activity(int64_t now);
bool panel_home_timer_due(int64_t now, bool available);
bool panel_sleep_press(int64_t now);
bool panel_sleep_tick(int64_t now, bool available, bool held);

/* Runtime overrides: 0 design settings, 1 one-shot sleep, 2 recurring idle,
 * 3 stay awake; command 4 wakes without disabling recurring idle. */
bool panel_sleep_control(unsigned command, int64_t now);
void panel_sleep_status(uint8_t state[4]);
