#pragma once
#include "lamp_gestures.h"

// Four gestures, five ordered logical controls (255 = unused), then the opening view.
enum { MEDIA_CONTROL_BYTES=10, MEDIA_DETAIL=1, MEDIA_FAVORITES=7, MEDIA_ROOMS=8 };
static inline bool media_controls_valid(const uint8_t *map) {
    for (unsigned i=0;i<4;i++) if (map[i]>12 || (i<3 && map[i]==11)) return false;
    unsigned seen=0;
    for (unsigned i=4;i<9;i++) {
        unsigned slot=map[i];
        if (slot==255) continue;
        if (slot>=5 || (seen & (1u<<slot))) return false;
        seen|=1u<<slot;
    }
    return map[9]==0 || map[9]==1 || map[9]==4 || map[9]==5;
}

// Reuse the overview timer and reverse only a second alternating hold.
static inline unsigned media_control_action(overview_hold *hold,unsigned index,const uint8_t *map,
        unsigned mask,unsigned gesture,uint32_t now) {
    const unsigned slot=gesture==PANEL_SINGLE?0:gesture==PANEL_DOUBLE?1:gesture==PANEL_TRIPLE?2:3;
    const unsigned action=map[slot];
    if (slot==3 && !overview_adjust(hold,index,gesture,now)) return 0;
    if (!(mask&(1u<<slot)) || (gesture==PANEL_REPEAT && (action<9 || action>11))) return 0;
    if (action>=2 && action<=6) return 241+action-2;
    if (action==12) return 246;
    if (action>=9) return 226+(action==10 || (action==11 && hold->reverse));
    return action;
}

// Prefer the requested view, falling back to the first enabled available view.
static inline unsigned media_open_view(const uint8_t *map,unsigned last,bool favorites,bool rooms) {
    const unsigned wanted=map[9]==5?last:map[9];
    unsigned first=5;
    for (unsigned i=4;i<9;i++) {
        const unsigned view=map[i];
        if (view==0 || (view==1 && favorites) || (view==4 && rooms)) {
            if (view==wanted) return view;
            if (first==5) first=view;
        }
    }
    return first==5?0:first;
}
