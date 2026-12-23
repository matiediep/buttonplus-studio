#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum {
    PANEL_LEGACY_SLOTS = 4, PANEL_SLOT_COUNT = 6,
    PANEL_LEGACY_BUTTONS = 2 * PANEL_LEGACY_SLOTS, PANEL_BUTTON_COUNT = 2 * PANEL_SLOT_COUNT,
    PANEL_MAX_PAGES = 64, PANEL_SCHEMA = 2,
};
enum { PANEL_PREVIOUS = 1, PANEL_NEXT = 2, PANEL_FLASH_FRONT = 4, PANEL_FLASH_REAR = 8 };
enum { PANEL_DOWN, PANEL_UP, PANEL_SINGLE, PANEL_DOUBLE, PANEL_TRIPLE, PANEL_OFF, PANEL_ON, PANEL_LONG, PANEL_REPEAT };
enum { PANEL_CLICK_MS = 350, PANEL_PULSE_MS = 600, PANEL_LONG_MS = 1000, PANEL_REPEAT_MS = 500 };

typedef struct { uint8_t red, green, blue; } panel_rgb;
#define PANEL_WIFI_SETUP_BLUE ((panel_rgb){24, 112, 255})
enum { PANEL_REAR_PER_BUTTON, PANEL_REAR_FIXED, PANEL_REAR_AUTO };
typedef struct { uint8_t mode; panel_rgb color; uint8_t percent; } panel_rear_lighting;
_Static_assert(sizeof(panel_rear_lighting) == 5, "Rear lighting wire format");
bool panel_rear_lighting_valid(const panel_rear_lighting *lighting);
uint8_t panel_rear_lighting_level(const panel_rear_lighting *lighting, unsigned scale);

typedef struct {
    panel_rgb front, rear;
    uint8_t flags;
} panel_button_config;

typedef struct {
    uint8_t front_percent, rear_percent, main_percent, mini_percent;
    panel_button_config buttons[PANEL_BUTTON_COUNT];
} panel_page;

typedef struct {
    uint8_t version, count;
    panel_rgb pulse;
    panel_page pages[PANEL_MAX_PAGES];
} panel_config;

_Static_assert(sizeof(panel_page) == 88 && sizeof(panel_config) == 5637, "Panel wire format");

typedef struct {
    uint32_t last_down, repeat_at;
    uint8_t page, count;
    bool held, long_sent;
} panel_click;

typedef void (*panel_emit)(uint8_t page, uint8_t button, uint8_t kind);

typedef enum { CONFIG_BUTTON_IDLE, CONFIG_BUTTON_PAIR, CONFIG_BUTTON_WIFI, CONFIG_BUTTON_FACTORY_RESET } panel_config_action;

typedef struct {
    int64_t pressed_at, tap_at, diagnostics_until;
    panel_config_action hold_action;
} panel_config_button;
enum { PANEL_CONFIRMATION_TIMEOUT_US = 30000000 };
typedef struct {
    panel_config_action action;
    int64_t deadline;
    bool displayed;
} panel_confirmation;

void panel_confirmation_open(panel_confirmation *prompt, panel_config_action action, int64_t now);
panel_config_action panel_confirmation_choose(panel_confirmation *prompt, bool yes, bool config_down, int64_t now);
bool panel_confirmation_expire(panel_confirmation *prompt, int64_t now);

panel_config_action panel_config_button_update(panel_config_button *button, bool down, int64_t now);

// Expands one validated wire page without copying the complete configuration.
void panel_config_read_page(panel_page *out, const panel_config *wire, unsigned index);
bool panel_config_decode(panel_config *out, const panel_config *wire, size_t size);
size_t panel_config_size(const panel_config *config);
bool panel_config_valid(const panel_config *config, size_t size);
uint8_t panel_page_number(uint8_t requested, uint8_t count);
uint8_t panel_page_step(uint8_t page, uint8_t count, uint8_t action);
void panel_click_expire(panel_click *click, uint8_t button, uint32_t now, panel_emit emit);
bool panel_click_edge(panel_click *click, uint8_t button, uint8_t page,
                      uint32_t now, bool down, panel_emit emit);
