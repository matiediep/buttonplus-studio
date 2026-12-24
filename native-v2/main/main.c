#include "emoji_cache.h"
// SPDX-License-Identifier: GPL-3.0-only
#include "media_art.h"
#include "favorite_cache.h"
#include "panel_notifications.h"
#include "panel_incidents.h"
#include "panel_pin.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "driver/gpio.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "esp_app_desc.h"
#include "esp_heap_caps.h"
#include "esp_ipc.h"
#include "esp_log.h"
#include "esp_ota_ops.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "hardware.h"
#include "display_render_internal.h"
#include "firmware_update.h"
#ifdef BUTTONPLUS_LAYOUT_MIGRATION
#include "layout_migration.h"
#endif
#include "button_views.h"
#include "main_views.h"
#include "panel_design.h"
#include "panel_core.h"
#include "panel_overlays.h"
#include "panel_sleep.h"
#include "panel_temperature.h"
#include "panel_clock.h"
#include "shared_values.h"
#include "clock_text.h"
#include "mqtt_probe.h"
#include "mqtt_pair.h"
#include "memory_status.h"
#include "wifi_setup.h"
#include "usb_setup.h"
#include "factory_reset.h"
#include "ambient_light.h"
#include "led_probe.h"
#include "texture_cache.h"

static const char *TAG="boot";
#define INTERNAL_HEAP (MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT)
enum { STARTUP_LOGO_MS = 3250 };
static int64_t start_time;
static int64_t startup_page_at;
static bool startup_healthy;

static void darken_for_restart(void) {
    hardware_set_backlight(true, 0);
    hardware_set_backlight(false, 0);
    led_probe_blackout();
}

static void sample_core1_idle(void *arg) {
    configRUN_TIME_COUNTER_TYPE *counter = arg;
    *counter = ulTaskGetIdleRunTimeCounterForCore(1);
}

static int start_displays(bool *ready) {
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        const bp_module_type type = hardware_module_type(slot);
        const bool main = bp_is_main_display(type);
        if (!main && type != BP_BAR) continue;
        esp_err_t error = hardware_display_init(slot, main);
        if (error != ESP_OK) {
            *ready = false;
            ESP_LOGW(TAG, "Display J%u: %s", slot, esp_err_to_name(error));
        }
    }
    return hardware_main_display_slot();
}

static void supervisor(void *arg) {
    ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
    const int screen = (int)(intptr_t)arg;
    bool first_page_ready = false;
    bool startup_home_selected = false;
    configRUN_TIME_COUNTER_TYPE previous_idle[2] = {ulTaskGetIdleRunTimeCounterForCore(0)};
    ESP_ERROR_CHECK(esp_ipc_call_blocking(1, sample_core1_idle, &previous_idle[1]));
    int64_t previous_sample = esp_timer_get_time();
    int64_t last_report = 0;
    panel_config_button config_button = {0};
    int64_t next_reset_attempt = 0;
    panel_confirmation confirmation = {0};
    panel_config_action confirmed = CONFIG_BUTTON_IDLE;
    uint8_t pressed_buttons = 0, consumed_buttons = 0;
    bool showing_confirmation = false;
    bool sleeping = false, consume_config = false;
    uint32_t drawn_popup = 0;
    unsigned drawn_clock_minute = UINT32_MAX;
    bool drawn_clock_separator_hidden = false;
    unsigned drawn_page = 0, drawn_views = 0, drawn_main = 0;
    unsigned drawn_main_page = 0, drawn_main_view = 0;
    bool drawn_sync = false;
    bool showing_diagnostics = false;
    bool had_design = panel_core_has_config();
    bool diagnostics_dirty = false;
    bool showing_setup = false, showing_wifi = false, wifi_minis_ready = false;
    bool setup_dirty = true;
    const char *shown_pair_status = NULL;
    char shown_setup_code[WIFI_SETUP_CODE_SIZE] = "";
    bool shown_pairing = false;
    bool button_labels_pending = false;
    bool filter_transition_presses = false;
    uint32_t button_labels_ready_ms = 0;
    for(;;) {
        esp_task_wdt_reset();
        int64_t now = esp_timer_get_time();
        const bool show_page = now >= startup_page_at;
        uint64_t elapsed = now - previous_sample;
        bool sample_due = elapsed >= 2000000;
        if (sample_due) {
            // Run on both cores before reading idle accounting. A core that
            // stayed idle otherwise may not have accounted for that interval yet.
            configRUN_TIME_COUNTER_TYPE idle[2] = {ulTaskGetIdleRunTimeCounterForCore(0)};
            ESP_ERROR_CHECK(esp_ipc_call_blocking(1, sample_core1_idle, &idle[1]));
            for (int core = 0; core < 2; core++) {
                uint64_t idle_delta = idle[core] - previous_idle[core];
                previous_idle[core] = idle[core];
                memory_status_cpu_set(core, idle_delta >= elapsed ? 0 :
                    (int)(((elapsed - idle_delta) * 100 + elapsed / 2) / elapsed));
            }
            previous_sample = now;
            if (now - last_report >= 5000000) {
                ESP_LOGI(TAG, "Uptime %lld s, heap %u bytes, PSRAM %u bytes, CPU %d/%d%%, main J%d",
                         (long long)((now - start_time) / 1000000),
                         (unsigned)heap_caps_get_free_size(INTERNAL_HEAP),
                         (unsigned)heap_caps_get_free_size(MALLOC_CAP_SPIRAM),
                         memory_status_cpu(0), memory_status_cpu(1), screen);
                last_report = now;
            }
        }
        const uint8_t previous_page = panel_core_page();
        const bool config_down = !gpio_get_level(9);
        if (config_down) panel_core_cancel_startup_lights();
        bool waking = config_down && panel_sleep_press(now);
        if (waking) {
            consume_config = true;
            config_button = (panel_config_button){0};
        }
        const panel_config_action config_action = consume_config ? CONFIG_BUTTON_IDLE :
            panel_config_button_update(&config_button, config_down, now);
        if (!config_down) consume_config = false;
        if (config_down && confirmation.action) confirmation.deadline = now + PANEL_CONFIRMATION_TIMEOUT_US;
        panel_confirmation_expire(&confirmation, now);
        if (config_action == CONFIG_BUTTON_WIFI || config_action == CONFIG_BUTTON_FACTORY_RESET) {
            if (screen >= 0 && !firmware_update_trial()) {
                panel_confirmation_open(&confirmation, config_action, now);
                consumed_buttons |= pressed_buttons;
                panel_core_cancel_clicks();
            } else if (screen < 0 && config_action == CONFIG_BUTTON_WIFI) {
                confirmed = config_action;
            }
        }
        if (!firmware_update_trial() && (confirmed == CONFIG_BUTTON_FACTORY_RESET ||
                (wifi_setup_reset_pending() && now >= next_reset_attempt))) {
            const esp_err_t error = factory_reset();
            ESP_LOGE(TAG, "Studio factory reset: %s", esp_err_to_name(error));
            next_reset_attempt = now + 5000000;
        }
        const bool clock_changed = panel_clock_tick(wifi_setup_connected());
        wifi_setup_tick(confirmed == CONFIG_BUTTON_WIFI);
        confirmed = CONFIG_BUTTON_IDLE;
        const bool wifi_online = wifi_setup_connected();
        const char *setup_code = wifi_setup_code();
        const bool wifi_portal = *setup_code != '\0';
        if (showing_wifi != wifi_portal) {
            showing_wifi = wifi_portal;
            wifi_minis_ready = false;
            drawn_page = 0;
            consumed_buttons |= pressed_buttons;
            panel_core_cancel_clicks();
        }
        panel_core_set_wifi_setup(wifi_portal);
        const bool pair_online = wifi_online && !wifi_portal;
        const bool usb_pair = !firmware_update_trial() && usb_setup_tick(pair_online, !confirmation.action);
        mqtt_probe_pairing_tick(pair_online,
            usb_pair || (config_action == CONFIG_BUTTON_PAIR && !confirmation.action), !confirmation.action);

        const bool pairing = mqtt_pair_active();
        const bool has_design = panel_core_has_config();
        if (pairing || wifi_portal || (has_design && !had_design)) {
            config_button.diagnostics_until = 0;
            config_button.tap_at = 0;
        }
        had_design = has_design;
        const char *pair_status = pairing ? mqtt_pair_status_text() : NULL;
        if (shown_pair_status != pair_status) {
            shown_pair_status = pair_status;
            setup_dirty = true;
        }
        if (shown_pairing != pairing) {
            shown_pairing = pairing;
            setup_dirty = true;
        }
        if (strcmp(shown_setup_code, setup_code) != 0) {
            snprintf(shown_setup_code, sizeof(shown_setup_code), "%s", setup_code);
            setup_dirty = true;
        }

        const uint32_t input_ms = esp_timer_get_time() / 1000;
        panel_pin_tick(input_ms);
        hardware_button_edge edge;
        const bool route_confirmation = confirmation.action || showing_confirmation;
        const bool route_pairing = !route_confirmation && showing_setup && pairing && !wifi_portal;
        const bool route_diagnostics = screen >= 0 && show_page &&
            !route_confirmation && !pairing && !wifi_portal && config_button.diagnostics_until > now;
        if (route_diagnostics && !showing_diagnostics) {
            consumed_buttons |= pressed_buttons;
            panel_core_cancel_clicks();
        }
        for (unsigned count = 0; count < 32 && hardware_receive_button(&edge); ++count) {
            const uint8_t bit = 1u << (edge.number - 1);
            if (edge.down) {
                pressed_buttons |= bit;
                panel_core_cancel_startup_lights();
            } else pressed_buttons &= ~bit;
            if (consumed_buttons & bit) {
                if (!edge.down) consumed_buttons &= ~bit;
                continue;
            }
            panel_sleep_activity(now);
            if (route_pairing) {
                if (edge.down) {
                    mqtt_pair_dismiss();
                    consumed_buttons |= bit;
                }
                continue;
            }
            if (route_diagnostics) {
                if (edge.down) {
                    config_button.diagnostics_until = 0;
                    config_button.tap_at = 0;
                    consumed_buttons |= bit;
                }
                continue;
            }
            if (edge.down && (waking || panel_sleep_press(now) || sleeping)) {
                waking = true;
                consumed_buttons |= bit;
                continue;
            }
            if (route_confirmation) {
                if (edge.down) {
                    consumed_buttons |= bit;
                    if (confirmation.action && (edge.number == 2 * screen + 1 || edge.number == 2 * screen + 2))
                        confirmed = panel_confirmation_choose(&confirmation, edge.number == 2 * screen + 2, config_down, now);
                }
                continue;
            }
            if (!first_page_ready || wifi_portal) {
                if (edge.down) consumed_buttons |= bit;
                continue;
            }
            // Suppress the matching release even if the notification expires during this press.
            if (edge.down && !panel_pin_active() &&
                panel_notifications_popup_press(drawn_popup, screen, edge.number)) {
                consumed_buttons |= bit;
                continue;
            }
            // A press on an old button label must not trigger the newly selected page's action.
            if (edge.down && (button_labels_pending ||
                (filter_transition_presses && (int32_t)(edge.ms - button_labels_ready_ms) <= 0)) &&
                (screen < 0 || (edge.number - 1) / 2 != screen)) {
                consumed_buttons |= bit;
                continue;
            }
            panel_core_edge(&edge, mqtt_probe_button);
        }
        filter_transition_presses = false;
        mqtt_probe_tick(wifi_online);
        if (show_page && !startup_home_selected) {
            panel_core_go_home();
            startup_home_selected = true;
        }
        const bool sync_pending = mqtt_probe_switch_sync_pending();
        panel_core_switch_sync(sync_pending);
        const bool sleep_available = screen >= 0 && first_page_ready && !pairing && !*setup_code &&
            !firmware_update_trial() && !confirmation.action && config_button.diagnostics_until <= now;
        // Temporarily inhibit standby without overwriting its schedule or navigating home.
        const bool popup_pending = sleep_available && !wifi_portal && panel_notifications_popup_pending(input_ms);
        if (sleeping && popup_pending) panel_sleep_press(now);
        const bool sleep_now = panel_sleep_tick(now, sleep_available, pressed_buttons || config_down || panel_pin_active() || popup_pending);
        if (sleeping && !sleep_now) {
            if (!panel_pin_active() && !popup_pending) panel_core_go_home();
            drawn_page = 0;
            drawn_clock_minute = UINT32_MAX;
        }
        sleeping = sleep_now;
        panel_core_set_sleep(sleeping);
        mqtt_probe_sleep_state();
        panel_core_tick(input_ms, mqtt_probe_button);
        panel_pin_tick(input_ms);
        shared_value_local_sample(panel_temperature_centidegrees(), ambient_light_lux(), hardware_shared_value_changed);
        if (panel_core_page() != previous_page) panel_home_timer_activity(now);
        const bool return_available = !popup_pending && !panel_pin_active() && !sleeping && !pressed_buttons && !config_down &&
            show_page && first_page_ready && !pairing && !wifi_portal &&
            !firmware_update_trial() && !route_confirmation && config_button.diagnostics_until <= now;
        if (panel_home_timer_due(now, return_available) && !panel_core_at_home())
            panel_core_go_home();
        texture_cache_tick();
        mqtt_probe_light(input_ms);
        if (sleeping) {
            favorite_cache_tick(0,esp_timer_get_time());
            const unsigned minute = panel_sleep_minute(now);
            const bool minute_changed = minute != drawn_clock_minute;
            const bool hide_separator = clock_blink_phase(now) % 2 != 0;
            if ((minute_changed || hide_separator != drawn_clock_separator_hidden) &&
                hardware_draw_sleep_clock(screen, minute, panel_sleep_position(minute),
                                          hide_separator, minute_changed) == ESP_OK) {
                drawn_clock_minute = minute;
                drawn_clock_separator_hidden = hide_separator;
            }
            firmware_update_tick(startup_healthy && wifi_online && first_page_ready);
            vTaskDelay(pdMS_TO_TICKS(20));
            continue;
        }
        const unsigned page = panel_core_page();
        const unsigned views = button_views_select(page);
        const unsigned main_generation = main_views_select(panel_core_button_page(page, screen >= 0 ? 2 * screen + 1 : 1));
        const unsigned main_view = main_views_view_generation();
        static unsigned drawn_incidents, drawn_pin, drawn_pin_seconds;
        static bool drawn_pin_active, drawn_banner;
        static unsigned drawn_notifications;
        const unsigned pin_generation=panel_pin_generation(), pin_seconds=panel_pin_lockout_seconds();
        const bool pin_active=panel_pin_active();
        const unsigned incidents_generation=panel_incidents_generation(page,(uint32_t)(esp_timer_get_time()/1000));
        const bool confirmation_screen = confirmation.action != CONFIG_BUTTON_IDLE;
        const bool setup_screen = screen >= 0 && !confirmation_screen && (pairing || *setup_code);
        const bool diagnostic_screen = screen >= 0 && !confirmation_screen && !setup_screen &&
            config_button.diagnostics_until > now;
        const bool leaving_overlay = (!diagnostic_screen && showing_diagnostics) ||
            (!setup_screen && showing_setup) || (!confirmation_screen && showing_confirmation);
        if (leaving_overlay) {
            drawn_page = 0;
        }
        if (!show_page && screen >= 0 && drawn_sync != sync_pending &&
                hardware_draw_sync_icon(screen,sync_pending) == ESP_OK) drawn_sync=sync_pending;
        const bool draw_main = !diagnostic_screen && !setup_screen && !confirmation_screen;
        const notification_view notification_mode = !show_page || screen < 0 || !draw_main || pin_active || wifi_portal
            || firmware_update_trial() ? NOTIFY_HIDDEN :
            panel_core_at_home() && !panel_incidents_active(page) ? NOTIFY_HOME : NOTIFY_OTHER;
        const unsigned notifications = panel_notifications_generation(notification_mode, input_ms);
        const uint32_t popup_order = panel_notifications_popup_order();
        if (popup_order && !drawn_popup && screen >= 0) {
            // Unrelated button modules must still receive releases of ongoing holds.
            consumed_buttons |= pressed_buttons & (3u << (2 * screen));
            panel_core_release_screen_buttons(screen);
        }
        const bool banner = panel_notifications_visible();
        const bool page_transition = draw_main && drawn_main_page && drawn_main_page != page;
        const bool main_transition = draw_main && (leaving_overlay || page_transition || drawn_main_view != main_view || drawn_pin_active != pin_active);
        const bool main_changed = draw_main && (main_transition || drawn_main != main_generation || drawn_pin_seconds != pin_seconds || drawn_notifications != notifications);
        const unsigned favorite=show_page && draw_main && !pin_active && !wifi_portal &&
            !panel_incidents_active(page) ? main_views_favorite_request() : 0;
        const bool cover_changed=favorite_cache_tick(favorite,esp_timer_get_time());
        const bool refresh_panel = emoji_tick(esp_timer_get_time()) || cover_changed || media_art_dirty(esp_timer_get_time()) || page_transition || drawn_page != page || drawn_views != views ||
            drawn_sync != sync_pending || drawn_pin != pin_generation || drawn_incidents != incidents_generation || clock_changed || hardware_shared_values_dirty() || (draw_main && drawn_banner && !banner && !main_views_active());
        if (show_page && wifi_portal && !wifi_minis_ready)
            wifi_minis_ready = hardware_draw_wifi_setup(panel_core_has_config()) == ESP_OK;
        if (show_page && !wifi_portal && (refresh_panel || main_changed)) {
            if (refresh_panel && main_transition) button_labels_pending = true;
            const esp_err_t result = !refresh_panel && draw_main && (main_views_active() || banner) ?
                hardware_draw_main_screen(sync_pending, false) :
                hardware_draw_page(page, draw_main, sync_pending, main_transition);
            if (result == ESP_OK) {
                if (refresh_panel && button_labels_pending) {
                    button_labels_ready_ms = (uint32_t)(esp_timer_get_time() / 1000);
                    filter_transition_presses = true;
                    button_labels_pending = false;
                }
                if (draw_main) {
                    drawn_main_page = page;
                    drawn_main_view = main_view;
                    drawn_main = main_generation;
                    drawn_pin = pin_generation;
                    drawn_pin_seconds = pin_seconds;
                    drawn_pin_active = pin_active;
                    drawn_notifications = notifications;
                    drawn_popup = popup_order;
                    drawn_banner = banner;
                }
                media_art_painted();
                drawn_page = page;
                drawn_views = views;
                drawn_incidents=incidents_generation;
                drawn_sync = sync_pending;
            }
        }
        if (!popup_order && show_page && !panel_pin_active() && !diagnostic_screen && !setup_screen && !confirmation_screen &&
                drawn_main == main_generation && drawn_sync == sync_pending)
            hardware_tick_main_clock(screen, sync_pending);
        const bool redraw_diagnostics = diagnostic_screen && (!showing_diagnostics || diagnostics_dirty || sample_due);
        const bool redraw_setup = setup_screen && (!showing_setup || setup_dirty);
        const bool redraw_confirmation = confirmation_screen && !confirmation.displayed;
        if (show_page && (redraw_diagnostics || redraw_setup || redraw_confirmation)) {
            diagnostic_rows *rows = heap_caps_calloc(1, sizeof(*rows), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
            if (redraw_diagnostics)
                diagnostics_dirty = !rows || panel_overlay_draw_diagnostics(screen, *rows) != ESP_OK;
            else if (redraw_setup)
                setup_dirty = !rows || panel_overlay_draw_setup(screen, setup_code, *rows) != ESP_OK;
            else
                confirmation.displayed = rows && panel_overlay_draw_confirmation(screen, confirmation.action, *rows) == ESP_OK;
            free(rows);
        }
        showing_diagnostics = show_page && diagnostic_screen;
        showing_setup = show_page && setup_screen;
        showing_confirmation = show_page && confirmation_screen;
        const bool page_ready = wifi_portal ? wifi_minis_ready : drawn_page != 0;
        const bool main_ready = screen < 0 ||
            (confirmation_screen ? confirmation.displayed :
             setup_screen ? showing_setup && !setup_dirty :
             diagnostic_screen ? showing_diagnostics && !diagnostics_dirty : draw_main);
        const bool startup_frame = page_ready && main_ready;
        if (!first_page_ready && startup_frame) {
            first_page_ready = true;
            panel_core_finish_startup();
            ESP_LOGI(TAG, "First page P%02u ready after %lld ms, supervisor stack reserve %u bytes", page,
                     (long long)((now - start_time) / 1000), (unsigned)uxTaskGetStackHighWaterMark(NULL));
        }
        firmware_update_tick(startup_healthy && wifi_online && first_page_ready);
        if (screen >= 0 && first_page_ready && show_page && !wifi_portal && draw_main &&
            !popup_order && !pin_active && !refresh_panel && !main_changed)
            main_display_prepare_static_tick();
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

void app_main(void) {
    const esp_partition_t *part = esp_ota_get_running_partition();
    if (!firmware_update_slot(part)) {
        ESP_LOGE(TAG, "Unsupported Studio slot; stopping");
        return;
    }
#ifdef BUTTONPLUS_LAYOUT_MIGRATION
    esp_err_t migration_error = layout_migration_resume(part);
    if (migration_error != ESP_OK) {
        ESP_LOGE(TAG, "Studio layout migration failed: %s", esp_err_to_name(migration_error));
        return;
    }
#endif
    firmware_update_init(part);
    const bool trial = firmware_update_trial();
    if (trial) ESP_ERROR_CHECK(esp_task_wdt_add(NULL));

    start_time = esp_timer_get_time();
    ESP_LOGI(TAG, "Native %s, slot %s, reset=%d",
             esp_app_get_description()->version, part->label, esp_reset_reason());
    const esp_err_t blackout = led_probe_blackout();
    if (blackout != ESP_OK)
        ESP_LOGW(TAG, "Switching off LEDs at boot: %s", esp_err_to_name(blackout));
    const esp_err_t shutdown = esp_register_shutdown_handler(darken_for_restart);
    if (shutdown != ESP_OK)
        ESP_LOGW(TAG, "Restart blackout handler: %s", esp_err_to_name(shutdown));
    const esp_err_t hardware_error = hardware_init();
    if (hardware_error != ESP_OK)
        ESP_LOGE(TAG, "Hardware setup failed; management remains available");
    esp_err_t mqtt_error = mqtt_probe_init();
    if (mqtt_error != ESP_OK) ESP_LOGE(TAG, "MQTT probe setup: %s", esp_err_to_name(mqtt_error));
    if (!panel_core_config()) {
        if (trial) abort();
        return;
    }
    esp_err_t views_error = button_views_init(!trial);
    if (views_error != ESP_OK) ESP_LOGW(TAG, "Button view storage: %s", esp_err_to_name(views_error));
    const esp_err_t main_error = main_views_init();
    if (main_error != ESP_OK) ESP_LOGW(TAG, "Main view storage: %s", esp_err_to_name(main_error));
    const esp_err_t design_error = panel_design_init();
    if (design_error != ESP_OK) ESP_LOGW(TAG, "Design storage: %s", esp_err_to_name(design_error));
    main_views_select(panel_core_page());
    button_views_select(panel_core_page());
    bool displays_ready = true;
    const int screen = start_displays(&displays_ready);
    panel_core_set_device_input(mqtt_probe_device_button);
    panel_core_tick(esp_timer_get_time() / 1000, mqtt_probe_button);
    gpio_config_t config_button={.pin_bit_mask=1ULL<<9,.mode=GPIO_MODE_INPUT,.pull_up_en=true};
    ESP_ERROR_CHECK(gpio_config(&config_button));
    esp_err_t wifi_error = wifi_setup_init();
    if (wifi_error != ESP_OK)
        ESP_LOGE(TAG, "Wi-Fi setup: %s; local controls remain available", esp_err_to_name(wifi_error));
    startup_healthy = displays_ready && hardware_error == ESP_OK && mqtt_error == ESP_OK &&
        views_error == ESP_OK && main_error == ESP_OK && design_error == ESP_OK && wifi_error == ESP_OK;
    memory_status_init(part);
    if (screen >= 0) {
        // Keep the full sequence even if initializing the Wi-Fi driver is slow.
        startup_page_at = esp_timer_get_time() + STARTUP_LOGO_MS * 1000;
        panel_core_startup_lights(startup_page_at / 1000);
    }
    // The supervisor renders saved screen designs, including custom vectors, during startup.
    if (xTaskCreatePinnedToCore(supervisor, "supervisor", 10240, (void *)(intptr_t)screen, 4, NULL, 0) != pdPASS)
        abort();
    if (trial) ESP_ERROR_CHECK(esp_task_wdt_delete(NULL));
}
