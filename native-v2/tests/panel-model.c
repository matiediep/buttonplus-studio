#include <assert.h>
#include <string.h>
#include "panel_model.h"

static uint8_t received[24][3];
static size_t event_count;

static void emit(uint8_t page, uint8_t button, uint8_t kind) {
    assert(event_count < sizeof(received) / sizeof(received[0]));
    received[event_count][0] = page;
    received[event_count][1] = button;
    received[event_count++][2] = kind;
}

static void configuration(void) {
    panel_config config = {.version = PANEL_SCHEMA, .count = PANEL_MAX_PAGES};
    assert(panel_config_size(&config) == 5637);
    assert(panel_config_valid(&config, 5637));
    assert(!panel_config_valid(&config, 5636));
    assert(!panel_config_valid(&config, 5638));
    config.pages[63].mini_percent = 101;
    assert(!panel_config_valid(&config, 5637));
    config.pages[63].mini_percent = 100;
    config.pages[63].buttons[7].flags = 3;
    assert(!panel_config_valid(&config, 5637));
    config.pages[63].buttons[7].flags = PANEL_NEXT | PANEL_FLASH_REAR;
    assert(panel_config_valid(&config, 5637));
    config.count = 65;
    assert(!panel_config_valid(&config, sizeof(config)));
    config.count = 1;
    assert(panel_config_valid(&config, 93));
    config.count = 0;
    assert(!panel_config_valid(&config, 5));

    assert(panel_page_number(10, 2) == 1);
    assert(panel_page_number(0, 2) == 1);
    assert(panel_page_number(2, 2) == 2);
    assert(panel_page_step(2, 2, PANEL_NEXT) == 1);
    assert(panel_page_step(1, 2, PANEL_PREVIOUS) == 2);
    assert(panel_page_step(1, 1, PANEL_PREVIOUS) == 1);
    assert(panel_page_step(2, 2, 0) == 2);
}

static void rear_lighting(void) {
    panel_rear_lighting light = {.mode = PANEL_REAR_FIXED, .percent = 75};
    assert(panel_rear_lighting_valid(&light));
    assert(panel_rear_lighting_level(&light, 20) == 75);
    light.mode = PANEL_REAR_AUTO;
    assert(panel_rear_lighting_level(&light, 20) == 15);
    assert(panel_rear_lighting_level(&light, 100) == 75);
    light.percent = 0;
    assert(panel_rear_lighting_level(&light, 100) == 0);
    light.percent = 101;
    assert(!panel_rear_lighting_valid(&light));
    light.percent = 100;
    light.mode = 3;
    assert(!panel_rear_lighting_valid(&light));
}

static void gestures(void) {
    panel_click a = {0}, b = {0};
    assert(panel_click_edge(&a, 1, 3, 100, true, emit)); // nav now changes page
    assert(!panel_click_edge(&a, 1, 4, 140, false, emit));
    panel_click_expire(&a, 1, 450, emit); // exact boundary still accepts next down
    assert(event_count == 2);
    assert(!panel_click_edge(&a, 1, 4, 450, true, emit));
    assert(!panel_click_edge(&a, 1, 4, 480, false, emit));
    assert(panel_click_edge(&b, 2, 4, 550, true, emit));
    assert(!panel_click_edge(&a, 1, 4, 800, true, emit));
    assert(event_count == 7); // triple emitted immediately on third down
    assert(!panel_click_edge(&a, 1, 4, 830, false, emit));
    panel_click_expire(&b, 2, 849, emit);
    panel_click_expire(&b, 2, 901, emit);
    assert(!panel_click_edge(&b, 2, 4, 960, false, emit));
    panel_click_expire(&a, 1, 1200, emit);
    const uint8_t expected[][3] = {
        {3, 1, PANEL_DOWN}, {3, 1, PANEL_UP}, {3, 1, PANEL_DOWN}, {3, 1, PANEL_UP},
        {4, 2, PANEL_DOWN}, {3, 1, PANEL_DOWN}, {3, 1, PANEL_TRIPLE}, {3, 1, PANEL_UP},
        {4, 2, PANEL_UP}, {4, 2, PANEL_SINGLE},
    };
    assert(event_count == sizeof(expected) / sizeof(expected[0]));
    assert(memcmp(received, expected, sizeof(expected)) == 0);

    event_count = 0;
    assert(panel_click_edge(&a, 1, 5, UINT32_MAX - 100, true, emit));
    assert(!panel_click_edge(&a, 1, 5, UINT32_MAX - 20, false, emit));
    assert(!panel_click_edge(&a, 1, 5, 80, true, emit));
    assert(!panel_click_edge(&a, 1, 5, 160, false, emit));
    panel_click_expire(&a, 1, 70, emit); // sample was taken just before reading the queue
    assert(event_count == 4);
    panel_click_expire(&a, 1, 431, emit);
    assert(event_count == 5 && received[4][2] == PANEL_DOUBLE);
    assert(panel_click_edge(&a, 1, 6, 500, true, emit));
    assert(!panel_click_edge(&a, 1, 6, 550, false, emit));
    assert(panel_click_edge(&a, 1, 6, 851, true, emit));
    assert(event_count == 9 && received[7][2] == PANEL_SINGLE);
}

static void long_press(void) {
    panel_click click = {0};
    event_count = 0;
    assert(panel_click_edge(&click, 3, 1, 100, true, emit));
    panel_click_expire(&click, 3, 1099, emit);
    assert(event_count == 1);
    panel_click_expire(&click, 3, 1100, emit);
    assert(event_count == 2 && received[1][2] == PANEL_LONG);
    panel_click_expire(&click, 3, 1599, emit);
    assert(event_count == 2);
    panel_click_expire(&click, 3, 1600, emit);
    assert(event_count == 3 && received[2][2] == PANEL_REPEAT);
    assert(!panel_click_edge(&click, 3, 1, 2100, false, emit));
    panel_click_expire(&click, 3, 2500, emit);
    assert(event_count == 4 && received[3][2] == PANEL_UP);
}

static void configuration_button(void) {
    panel_config_button button = {0};
    assert(panel_config_button_update(&button, true, 10000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, false, 80000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, false, 580000) == CONFIG_BUTTON_IDLE);
    assert(button.diagnostics_until == 0);
    assert(panel_config_button_update(&button, false, 600000) == CONFIG_BUTTON_IDLE);
    assert(button.diagnostics_until == 60600000);

    // An isolated tap after expiry opens a fresh minute. One more closes it.
    panel_config_button_update(&button, true, 61000000);
    panel_config_button_update(&button, false, 61100000);
    panel_config_button_update(&button, false, 61620000);
    assert(button.diagnostics_until == 121620000);
    panel_config_button_update(&button, true, 62000000);
    panel_config_button_update(&button, false, 62100000);
    panel_config_button_update(&button, false, 62620000);
    assert(button.diagnostics_until == 0);

    // Pairing takes precedence even when the diagnostics screen is already open.
    button.diagnostics_until = 120000000;
    panel_config_button_update(&button, true, 63000000);
    panel_config_button_update(&button, false, 63100000);
    panel_config_button_update(&button, true, 63300000);
    assert(panel_config_button_update(&button, false, 63400000) == CONFIG_BUTTON_PAIR);
    assert(panel_config_button_update(&button, false, 64000000) == CONFIG_BUTTON_IDLE);
    assert(button.diagnostics_until == 0);

    button.diagnostics_until = 120000000;
    panel_config_button_update(&button, true, 65000000);
    assert(panel_config_button_update(&button, true, 69980000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, true, 70000000) == CONFIG_BUTTON_WIFI);
    assert(panel_config_button_update(&button, true, 71000000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, false, 71100000) == CONFIG_BUTTON_IDLE);
    assert(button.diagnostics_until == 0);

    assert(panel_config_button_update(&button, true, 72000000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, true, 77000000) == CONFIG_BUTTON_WIFI);
    assert(panel_config_button_update(&button, true, 81999999) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, true, 82000000) == CONFIG_BUTTON_FACTORY_RESET);
    assert(panel_config_button_update(&button, true, 82000001) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, false, 82000010) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, false, 82100000) == CONFIG_BUTTON_IDLE);

    panel_config_button_update(&button, true, 83000000);
    panel_config_button_update(&button, false, 83020000);
    panel_config_button_update(&button, false, 83600000);
    assert(button.diagnostics_until == 0);

    // If the release is sampled just after a threshold, it still opens the correct prompt once.
    assert(panel_config_button_update(&button, true, 85000000) == CONFIG_BUTTON_IDLE);
    assert(panel_config_button_update(&button, true, 90000000) == CONFIG_BUTTON_WIFI);
    assert(panel_config_button_update(&button, false, 95000000) == CONFIG_BUTTON_FACTORY_RESET);
    assert(panel_config_button_update(&button, false, 95020000) == CONFIG_BUTTON_IDLE);
}

static void reset_confirmation(void) {
    panel_confirmation prompt = {0};
    panel_confirmation_open(&prompt, CONFIG_BUTTON_WIFI, 1000000);
    assert(panel_confirmation_choose(&prompt, true, false, 1200000) == CONFIG_BUTTON_IDLE);
    assert(prompt.action == CONFIG_BUTTON_WIFI);
    prompt.displayed = true;
    assert(panel_confirmation_choose(&prompt, false, false, 1200000) == CONFIG_BUTTON_IDLE);
    assert(prompt.action == CONFIG_BUTTON_IDLE);
    panel_confirmation_open(&prompt, CONFIG_BUTTON_WIFI, 1300000);
    prompt.displayed = true;
    assert(panel_confirmation_choose(&prompt, true, false, 1400000) == CONFIG_BUTTON_WIFI);
    panel_confirmation_open(&prompt, CONFIG_BUTTON_FACTORY_RESET, 2000000);
    prompt.displayed = true;
    assert(panel_confirmation_choose(&prompt, true, false, 32000000) == CONFIG_BUTTON_IDLE);
    assert(prompt.action == CONFIG_BUTTON_IDLE);
    panel_confirmation_open(&prompt, CONFIG_BUTTON_FACTORY_RESET, 33000000);
    prompt.displayed = true;
    assert(panel_confirmation_choose(&prompt, false, false, 34000000) == CONFIG_BUTTON_IDLE);
    panel_confirmation_open(&prompt, CONFIG_BUTTON_FACTORY_RESET, 35000000);
    prompt.displayed = true;
    assert(panel_confirmation_choose(&prompt, true, true, 35900000) == CONFIG_BUTTON_IDLE);
    assert(prompt.action == CONFIG_BUTTON_FACTORY_RESET);
    assert(panel_confirmation_choose(&prompt, true, false, 36000000) == CONFIG_BUTTON_FACTORY_RESET);
    assert(panel_confirmation_choose(&prompt, true, false, 36100000) == CONFIG_BUTTON_IDLE);
}

int main(void) {
    configuration();
    rear_lighting();
    gestures();
    long_press();
    configuration_button();
    reset_confirmation();
}
