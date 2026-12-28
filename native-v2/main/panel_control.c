#include "panel_control.h"

#include <stdio.h>
#include <string.h>

#include "ambient_light.h"
#include "esp_timer.h"
#include "button_views.h"
#include "panel_core.h"
#include "panel_sleep.h"
#include "firmware_update.h"
#include "panel_temperature.h"

/* Runtime commands only. In particular design, Wi-Fi, pairing and firmware
   requests must always use their own owner-authorized paths. */
enum {
    RESTART,
    SLEEP_GET,
    SLEEP_SET,
    PAGE_GET,
    PAGE_SET,
    BUTTONS_GET,
    BUTTON_SET,
    LIGHTING_GET,
    AUTO_DIM_SET,
    AUTO_DIM_STATE,
    LUX_STATE,
    MAIN_BRIGHTNESS,
    MINI_BRIGHTNESS,
    LED_BRIGHTNESS,
    REAR_GET,
    REAR_SET,
    SELECTABLE_PAGES,
    TEMPERATURE_STATE,
};

static const char *const routes[] = {
    [RESTART] = PANEL_RESTART_COMMAND,
    [SLEEP_GET] = "core/sleep/get",
    [SLEEP_SET] = "core/sleep/set",
    [PAGE_GET] = "core/page/get",
    [PAGE_SET] = "core/page/set",
    [BUTTONS_GET] = "core/button/states/get",
    [BUTTON_SET] = "core/button/set",
    [LIGHTING_GET] = "core/lighting/get",
    [AUTO_DIM_SET] = "core/auto-dim/set",
    [AUTO_DIM_STATE] = "core/auto-dim/state",
    [LUX_STATE] = "core/illuminance/state",
    [MAIN_BRIGHTNESS] = "core/brightness/main/set",
    [MINI_BRIGHTNESS] = "core/brightness/mini/set",
    [LED_BRIGHTNESS] = "core/brightness/led/set",
    [REAR_GET] = "core/rear-light/get",
    [REAR_SET] = "core/rear-light/set",
    [SELECTABLE_PAGES] = "core/page/selectable",
    [TEMPERATURE_STATE] = "core/temperature/state",
};

static int operation(const char *route) {
    for (size_t i = 0; i < sizeof(routes) / sizeof(*routes); ++i)
        if (!strcmp(route, routes[i])) return (int)i;
    return -1;
}

bool panel_control_allowed(const char *route) { return !strcmp(route, PANEL_NOTIFICATION_COMMAND) || operation(route) >= 0; }

static bool query(const uint8_t *request, size_t size) {
    return size == 1 && request[0] == 0;
}

static int percent(const uint8_t *data, size_t size) {
    if (!size || size > 3) return -1;
    int value = 0;
    for (size_t i = 0; i < size; ++i) {
        if (data[i] < '0' || data[i] > '9') return -1;
        value = value * 10 + data[i] - '0';
    }
    return value <= 100 ? value : -1;
}

static size_t read_buttons(uint8_t *result) {
    const unsigned count = panel_core_config()->count;
    result[0] = 2;
    result[1] = count;
    for (unsigned i = 0; i < count; ++i) {
        uint16_t mask, on;
        if (!button_views_states(i + 1, &mask, &on)) return 0;
        uint8_t record[] = {i + 1, mask & 255, mask >> 8, on & 255, on >> 8};
        memcpy(result + 2 + i * sizeof(record), record, sizeof(record));
    }
    return 2 + count * 5;
}

size_t panel_control_apply(const char *route, const uint8_t *request, size_t size,
        uint8_t result[PANEL_CONTROL_RESULT_MAX]) {
    if (!strcmp(route, PANEL_NOTIFICATION_COMMAND) && size >= 5) {
        memcpy(result, request, 4);
        result[4] = panel_notifications_command(true, request + 4, size - 4);
        return 5;
    }
    const int op = operation(route);
    const panel_config *config = panel_core_config();
    switch (op) {
        case RESTART:
            if (size != 4) return 0;
            memcpy(result, request, 4);
            result[4] = !firmware_update_schedule_restart();
            return 5;
        case SLEEP_GET:
            if (size != 4) return 0;
            memcpy(result, request, 4);
            panel_sleep_status(result + 4);
            return 8;
        case SLEEP_SET:
            if (size != 5 || request[4] < 1 || request[4] > 4) return 0;
            memcpy(result, request, 5);
            result[5] = !panel_sleep_control(request[4], esp_timer_get_time());
            return 6;
        case PAGE_GET:
        case PAGE_SET:
            if (op == PAGE_SET) {
                if (size != 1 || !request[0] || request[0] > config->count) return 0;
                panel_core_select(request[0]);
            } else if (!query(request, size)) return 0;
            result[0] = panel_core_page();
            result[1] = config->count;
            return 2;
        case BUTTONS_GET:
            return query(request, size) ? read_buttons(result) : 0;
        case BUTTON_SET:
            if (size != 3 || !request[0] || request[0] > config->count || request[2] > 1) return 0;
            memcpy(result, request, 2);
            result[2] = button_views_set_state(request[0], request[1], request[2]) != ESP_OK;
            return 3;
        case LIGHTING_GET: {
            if (!query(request, size)) return 0;
            const panel_page *page = &config->pages[panel_core_page() - 1];
            result[0] = page->front_percent;
            result[1] = page->rear_percent;
            result[2] = page->main_percent;
            result[3] = page->mini_percent;
            return 4;
        }
        case AUTO_DIM_SET:
            if (size != 1 || request[0] > 1) return 0;
            result[0] = panel_core_set_auto_dim(request[0]) != ESP_OK;
            return 1;
        case AUTO_DIM_STATE: {
            if (!query(request, size)) return 0;
            uint8_t levels[3];
            panel_core_dim_state(levels);
            return snprintf((char *)result, PANEL_CONTROL_RESULT_MAX, "{\"enabled\":%s,\"main\":%u,\"mini\":%u}",
                            levels[0] ? "true" : "false", levels[1], levels[2]);
        }
        case LUX_STATE: {
            if (!query(request, size)) return 0;
            const int lux = ambient_light_lux();
            if (lux >= 0) return snprintf((char *)result, PANEL_CONTROL_RESULT_MAX, "%d", lux);
            memcpy(result, "null", 4);
            return 4;
        }
        case MAIN_BRIGHTNESS:
        case MINI_BRIGHTNESS:
        case LED_BRIGHTNESS: {
            const int value = percent(request, size);
            if (value < 0) return 0;
            result[0] = (op == LED_BRIGHTNESS ? panel_core_set_led_brightness(value) :
                         panel_core_set_brightness(op == MAIN_BRIGHTNESS, value)) != ESP_OK;
            return 1;
        }
        case REAR_GET:
            if (!query(request, size)) return 0;
            panel_core_rear_lighting_state(result);
            return 6;
        case REAR_SET: {
            if (size != sizeof(panel_rear_lighting)) return 0;
            panel_rear_lighting lighting;
            memcpy(&lighting, request, sizeof(lighting));
            memcpy(result + 1, request, sizeof(lighting));
            result[0] = panel_core_set_rear_lighting(&lighting) != ESP_OK;
            return 1 + sizeof(lighting);
        }
        case SELECTABLE_PAGES: {
            if (!query(request, size)) return 0;
            const size_t bytes = config->count > 16 ? 8 : 2;
            memset(result, 0, bytes);
            for (unsigned i = 0; i < config->count; ++i)
                if (panel_core_page_selectable(i + 1)) result[i / 8] |= 1u << (i % 8);
            return bytes;
        }
        case TEMPERATURE_STATE: {
            if (!query(request, size)) return 0;
            const int temperature = panel_temperature_centidegrees();
            if (temperature != PANEL_TEMPERATURE_UNAVAILABLE)
                return snprintf((char *)result, PANEL_CONTROL_RESULT_MAX, "%.2f", temperature / 100.0);
            memcpy(result, "null", 4);
            return 4;
        }
        default:
            return 0;
    }
}
