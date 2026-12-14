#include "panel_runtime.h"
#include "button_views.h"
#include "main_views.h"
#include "panel_auth.h"
#include "panel_design.h"
#include "panel_incidents.h"
#include "panel_pin.h"

#include <string.h>

// Button recognition and controller callbacks run on the supervisor.
static panel_click clicks[PANEL_BUTTON_COUNT];
static panel_emit event_sink;
static uint32_t input_now;
static bool switches_waiting;

// Records whether initial switch synchronization suppresses local toggles.
void panel_core_switch_sync(bool pending) { switches_waiting = pending; }

// Clears pending gestures and their visual feedback.
void panel_core_cancel_clicks(void) {
    panel_device_cancel_holds();
    panel_lights_invalidate_highlights();
    panel_buttons_reset_clicks();
    panel_lights_clear_pulses();
    panel_lights_mark_dirty();
}

// Encodes and emits an event for an alternate or a legacy device action.
void panel_buttons_emit_context(uint8_t page, uint8_t button, uint8_t kind, uint8_t context) {
    event_sink(page | ((context >> 4) << 5), button | ((context & 15u) << 4), kind);
}

// Applies input restrictions and dispatches a recognised gesture.
static void emit_click(uint8_t page, uint8_t button, uint8_t kind) {
    if (!panel_auth_allow_on_page(page,button,input_now,false)) return;
    if (panel_pin_active() || panel_pin_route(page,button,panel_navigation_gesture_index(kind),input_now)) return;
    if (page==panel_core_page() && panel_incidents_active(page)) {
        if(kind==PANEL_DOUBLE && panel_incidents_is_back_button(page,button)) {
            panel_core_go_home();
            return;
        }
        uint8_t destination=0;
        if(kind==PANEL_SINGLE && panel_incidents_click(page,button,&destination) && destination)
            panel_navigation_return(destination==255?0:destination);
        return;
    }
    if (kind == PANEL_DOUBLE && page == panel_core_page() && button >= 1 && button <= PANEL_BUTTON_COUNT &&
            panel_device_allows_home(button) &&
            !panel_navigation_button_context(button) && panel_navigation_screen_route(page, button, 1) == DESIGN_ROUTE_HOME) {
        panel_core_go_home();
        return;
    }
    if (panel_device_active()) {
        panel_device_gesture(page, button, kind, input_now);
        return;
    }
    const uint8_t context = page == panel_core_page() ? panel_navigation_button_context(button) : 0;
    const int gesture = panel_navigation_gesture_index(kind == PANEL_REPEAT ? PANEL_LONG : kind);
    const uint8_t override = panel_navigation_route_override(page, button, gesture);
    if (override) {
        panel_navigation_route(page, button, kind);
        event_sink(override, button, kind);
        return;
    }
    if (context) {
        panel_buttons_emit_context(page, button, kind, context);
        return;
    }
    if (page==panel_core_page() && panel_navigation_has_device_link(page,button)) {
        if (kind==PANEL_SINGLE) panel_navigation_route(page,button,kind);
        return;
    }
    const uint8_t source = panel_core_button_page(page, button);
    const bool routed = panel_navigation_route(page, button, kind);
    event_sink(source, button, kind);
    page = source;
    if (routed || kind != PANEL_SINGLE || switches_waiting || !page || page > panel_core_config()->count) return;
    const uint8_t flags = panel_core_config()->pages[page - 1].buttons[button - 1].flags;
    bool on;
    if (!(flags & 3) && button_views_state(page, button, &on) == ESP_OK &&
            button_views_set_state(page, button, !on) == ESP_OK) {
        event_sink(page, button, on ? PANEL_OFF : PANEL_ON);
        panel_lights_mark_dirty();
    }
}

// Handles gestures released by the local input restriction layer.
static void auth_emit(uint8_t page,uint8_t button,uint8_t kind) {
    if(!panel_auth_allow_on_page(page,button,input_now,false)) return;
    const uint8_t flags = page && page <= panel_core_config()->count ? panel_runtime_visible_button(page,button)->flags : 0;
    emit_click(page,button,kind);
    if (kind == PANEL_DOWN && page && page <= panel_core_config()->count)
        panel_lights_authenticated_down(button, page, flags, input_now);
    if (kind == PANEL_SINGLE && page == panel_core_page() && page && page <= panel_core_config()->count &&
            !panel_pin_active() && !panel_device_active() && !panel_navigation_has_device_link(page, button) &&
            !panel_navigation_button_context(button) && !panel_navigation_has_part_routes(button)) {
        panel_core_select(panel_navigation_step_page(page, flags&3));
    }
}

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Routes only the physical start-page keys and consumes both edges of a test press.
static bool display_spi_test_edge(const hardware_button_edge *edge) {
    static uint8_t test_presses;
    const uint8_t bit = 1u << (edge->number - 1);
    if (!edge->down) {
        const bool consumed = (test_presses & bit) != 0;
        test_presses &= ~bit;
        return consumed;
    }

    const int main_slot = hardware_main_display_slot();
    if (main_slot < 0 || !panel_core_at_home()) return false;
    const unsigned left = 2 * main_slot + 1;
    if (edge->number != left && edge->number != left + 1) return false;
    if (!hardware_step_display_spi(edge->number == left + 1)) return false;
    test_presses |= bit;
    return true;
}
#endif

// Interprets a hardware edge and applies immediate feedback in supervisor order.
void panel_core_edge(const hardware_button_edge *edge, panel_emit emit) {
    event_sink = emit;
    input_now=edge->ms;
    panel_pin_tick(input_now);
    if (panel_pin_active()) {
        if (edge->down) panel_pin_press(edge->number);
        return;
    }
    if(panel_auth_edge(edge,panel_core_page(),auth_emit)) return;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    if (display_spi_test_edge(edge)) return;
#endif
    const unsigned b = edge->number - 1;
    const uint8_t origin = panel_core_page();
    const bool first = panel_click_edge(&clicks[b], edge->number, origin, edge->ms, edge->down, emit_click);
    if (!edge->down || panel_incidents_active(origin)) return;
    const uint8_t flags = panel_runtime_visible_button(origin,edge->number)->flags;
    panel_lights_button_down(edge->number, origin, flags, edge->ms);
    // A double or triple click on a navigation button moves just one page.
    if (first && origin == panel_core_page() && !panel_device_active() &&
            !panel_navigation_has_device_link(origin, edge->number) && !panel_navigation_button_context(edge->number) &&
            !panel_navigation_has_part_routes(edge->number)) {
        panel_core_select(panel_navigation_step_page(origin, flags & 3));
    }
}

// Releases a held button on the old page, then resets its click history.
void panel_buttons_release(uint8_t button, uint8_t context) {
    panel_click *click = &clicks[button - 1];
    if (click->held && event_sink)
        panel_buttons_emit_context(panel_core_button_page(panel_core_page(), button), button, PANEL_UP, context);
    *click = (panel_click){0};
}

// Resets clicks when a new design becomes active.
void panel_buttons_reset_clicks(void) { memset(clicks, 0, sizeof(clicks)); }

// Processes timed input restrictions and visual predictions before sleep or click expiry.
void panel_buttons_prepare_tick(uint32_t now, panel_emit emit) {
    input_now=now;event_sink=emit;
    main_views_expire_adjustments(now);
    button_views_expire_playback(now);
    panel_auth_tick(now,auth_emit);
    static unsigned auth_session;
    const unsigned current_session=panel_auth_session_generation();
    if(auth_session!=current_session){auth_session=current_session;panel_core_cancel_clicks();}
}

// Expires each button gesture before expiring that button's visual pulse.
void panel_buttons_tick(uint32_t now, panel_emit emit) {
    event_sink = emit;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        panel_click_expire(&clicks[b], b + 1, now, emit_click);
        panel_lights_expire_pulse(b, now);
    }
}
