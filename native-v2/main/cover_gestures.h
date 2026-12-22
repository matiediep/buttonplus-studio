#pragma once
#include "panel_model.h"
#include <string.h>

// The low two triples in each byte describe single/double and triple/hold respectively.
enum { COVER_NONE, COVER_DETAIL, COVER_OPEN, COVER_CLOSE, COVER_TOGGLE, COVER_MOVE, COVER_MOVE_STEPS };
enum { COVER_CUSTOM = 128, COVER_STOP_EVENT = 229, COVER_REVERSE_MS = 1000 };

// Byte two marks fixed holds separately so previously placed endpoint actions stay compatible.
enum { COVER_FIXED_STOP = 64, COVER_FIXED_STEPS = 128 };

typedef struct {
    uint16_t index;
    uint8_t page, direction;
    bool moving, reverse, stepping;
    uint32_t released;
} cover_hold;

// Reject reserved bits and actions that cannot be executed for this gesture.
static inline bool cover_gestures_valid(uint8_t taps, uint8_t more) {
    const unsigned hold = (more >> 3) & 7;
    const unsigned mode = more & (COVER_FIXED_STOP | COVER_FIXED_STEPS);
    if (mode && (mode == (COVER_FIXED_STOP | COVER_FIXED_STEPS) ||
                 (hold != COVER_OPEN && hold != COVER_CLOSE))) return false;
    return (taps & 192) == COVER_CUSTOM && (taps & 7) <= COVER_TOGGLE &&
        ((taps >> 3) & 7) <= COVER_TOGGLE && (more & 7) <= COVER_TOGGLE &&
        (hold == COVER_NONE || hold == COVER_OPEN || hold == COVER_CLOSE || hold == COVER_MOVE || hold == COVER_MOVE_STEPS);
}

// Only a held position command may repeat. Never repeat a motor start.
static inline bool cover_hold_steps(uint16_t packed) {
    return (packed >> 11)==COVER_MOVE_STEPS || ((packed >> 8) & COVER_FIXED_STEPS);
}

// Both the legacy shortcut and configurable gestures use the reported position.
static inline unsigned cover_direction(const char *status) {
    if (status && (!strcmp(status,"closed") || !strcmp(status,"closing"))) return COVER_OPEN;
    if (status && (!strcmp(status,"open") || !strcmp(status,"opening") || !strcmp(status,"partial"))) return COVER_CLOSE;
    return COVER_NONE;
}

// The bound level is normalized to percent closed, even on inverted motors.
static inline const char *cover_hold_status(const char *level, const char *status) {
    if (!level || *level<'0' || *level>'9') return status;
    unsigned closed=0;
    while (*level>='0' && *level<='9') {
        closed=closed*10+(*level++-'0');
        if (closed>100) return status;
    }
    if (strcmp(level,"%")) return status;
    return closed>50 ? "closed" : "open";
}

// Consume one release, even if navigation and a physical release both arrive.
static inline bool cover_hold_release(cover_hold *hold, uint32_t now) {
    if (!hold->moving) return false;
    hold->moving=false;
    hold->released=now;
    return true;
}

// Decide reversal at the leading edge, before the one-second long press threshold.
static inline unsigned cover_gesture_action(cover_hold *hold, unsigned page, unsigned index,
        uint16_t packed, uint8_t gesture, uint32_t now, const char *status) {
    if (gesture == PANEL_DOWN) {
        hold->reverse = hold->direction && hold->page == page && hold->index == index &&
            (uint32_t)(now - hold->released) <= COVER_REVERSE_MS;
        return COVER_NONE;
    }
    if (gesture == PANEL_REPEAT && hold->stepping && hold->moving &&
        hold->page==page && hold->index==index) return hold->direction;
    unsigned offset;
    switch (gesture) {
        case PANEL_SINGLE: offset = 0; break;
        case PANEL_DOUBLE: offset = 3; break;
        case PANEL_TRIPLE: offset = 8; break;
        case PANEL_LONG: offset = 11; break;
        default: return COVER_NONE;
    }
    const unsigned action = (packed >> offset) & 7;
    const bool move=action==COVER_MOVE || action==COVER_MOVE_STEPS;
    const bool fixed=gesture==PANEL_LONG && ((packed>>8) & (COVER_FIXED_STOP|COVER_FIXED_STEPS));
    if (action != COVER_TOGGLE && !move && !fixed) return action;
    unsigned direction;
    if (fixed) direction=action;
    else if (move && hold->reverse) direction = hold->direction == COVER_OPEN ? COVER_CLOSE : COVER_OPEN;
    else direction = cover_direction(status);
    if (!direction) return COVER_NONE;
    if (move || fixed)
        *hold = (cover_hold){.page=page,.index=index,.direction=direction,.moving=true,
                             .stepping=cover_hold_steps(packed)};
    return direction;
}

// Defer endpoint taps until release. A repeated position step consumes the tap.
typedef struct {
    uint16_t detail;
    uint8_t page;
    bool stepped;
} cover_endpoint_press;

enum { COVER_WAIT, COVER_TAP, COVER_STEP };

static inline unsigned cover_endpoint_edge(cover_endpoint_press *press, uint8_t page,
                                           uint16_t detail, uint8_t kind) {
    if (kind == PANEL_DOWN) *press = (cover_endpoint_press){.page=page,.detail=detail};
    if (!detail || press->detail != detail || press->page != page) return COVER_WAIT;
    if (kind == PANEL_LONG || kind == PANEL_REPEAT) {
        press->stepped = true;
        return COVER_STEP;
    }
    if (kind != PANEL_UP) return COVER_WAIT;
    press->detail = 0;
    return press->stepped ? COVER_WAIT : COVER_TAP;
}
