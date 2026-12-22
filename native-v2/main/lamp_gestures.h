#pragma once
#include "panel_model.h"
#include <stdbool.h>
#include <stdint.h>

// Four selectors per page. Each tile's existing shortcut byte gates those four positions.
enum { LAMP_NONE, LAMP_DETAIL, LAMP_SCENES, LAMP_TOGGLE, LAMP_OFF, LAMP_ON,
       LAMP_DIM_DOWN, LAMP_DIM_UP, LAMP_HUE_DOWN, LAMP_HUE_UP, LAMP_WARMER, LAMP_COOLER,
       LAMP_SAT_DOWN, LAMP_SAT_UP, LAMP_DIM, LAMP_HUE, LAMP_TINT, LAMP_SAT };
enum { LAMP_STEP_EVENT=230, LAMP_TOGGLE_EVENT=240 };
typedef struct {
    unsigned item;
    uint32_t released;
    bool held, reverse, previous, pressed;
} overview_hold;

// Only holding can alternate directions. Never accept unknown wire actions.
static inline bool lamp_gestures_valid(const uint8_t *choices) {
    return choices[0]<LAMP_DIM && choices[1]<LAMP_DIM && choices[2]<LAMP_DIM && choices[3]<=LAMP_SAT;
}

// Remember direction only for a quick second hold on the same tile.
static inline bool overview_adjust(overview_hold *hold, unsigned index, unsigned gesture, uint32_t now) {
    if (gesture==PANEL_DOWN) {
        hold->reverse=hold->previous && hold->item==index && (uint32_t)(now-hold->released)<=1000 && !hold->reverse;
        hold->item=index;
        hold->held=hold->previous=false;
        hold->pressed=true;
    } else if (gesture==PANEL_UP) {
        hold->previous=hold->held;
        hold->held=hold->pressed=false;
        hold->released=now;
    } else if (gesture==PANEL_LONG || gesture==PANEL_REPEAT) {
        if (!hold->pressed || hold->item!=index || (gesture==PANEL_REPEAT && !hold->held)) return false;
        hold->held=true;
        return true;
    }
    return false;
}

// Navigation stays local. Only directed adjustments repeat until release.
static inline unsigned lamp_gesture_action(overview_hold *hold, unsigned index, const uint8_t *choices,
        unsigned mask, unsigned gesture, uint32_t now) {
    unsigned slot=gesture==PANEL_SINGLE?0:gesture==PANEL_DOUBLE?1:gesture==PANEL_TRIPLE?2:3;
    unsigned action=choices[slot];
    if (slot==3) {
        if (gesture==PANEL_UP || gesture==PANEL_DOWN) {
            overview_adjust(hold,index,gesture,now);
            return LAMP_NONE;
        }
        if (gesture!=PANEL_LONG && gesture!=PANEL_REPEAT) return LAMP_NONE;
        if (gesture==PANEL_REPEAT && action<LAMP_DIM_DOWN) return LAMP_NONE;
        if (!overview_adjust(hold,index,gesture,now)) return LAMP_NONE;
    }
    if (!(mask&(1u<<slot))) return LAMP_NONE;
    if (action>=LAMP_DIM) action=LAMP_DIM_DOWN+2*(action-LAMP_DIM)+hold->reverse;
    if (action>=LAMP_OFF) return LAMP_STEP_EVENT+action-LAMP_OFF;
    return action==LAMP_TOGGLE?LAMP_TOGGLE_EVENT:action;
}
