#include "panel_auth.h"
#include "panel_design.h"
#include <string.h>

enum { STEP_GAP_MS = 10000, FEEDBACK_MS = 1000 };
static uint8_t policy[PANEL_AUTH_HEADER + PANEL_AUTH_MAX_STEPS * PANEL_AUTH_STEP_BYTES + 1 + 2 * PANEL_MAX_PAGES];
static bool enabled, session;
static unsigned progress, generation, session_generation;
static uint32_t current_time, unlock_until, last_step, feedback_until;
static uint8_t feedback_icon = 255;
static panel_rgb feedback_color;
typedef struct {
    uint32_t down_at, up_at, repeat_at;
    uint8_t count, page;
    bool held, normal_long, discard;
} auth_key;
static auth_key keys[2];
static uint32_t u32(const uint8_t *p) {return p[0] | (uint32_t)p[1]<<8 | (uint32_t)p[2]<<16 | (uint32_t)p[3]<<24;}
static unsigned u16(const uint8_t *p) {return p[0] | (unsigned)p[1]<<8;}
static bool elapsed(uint32_t now, uint32_t deadline) {return (int32_t)(now-deadline)>=0;}

bool panel_auth_valid(const uint8_t *wire, size_t size) {
    if (!wire || size < PANEL_AUTH_HEADER || (wire[0]<1 || wire[0]>3) || (wire[0]==1 && !wire[1]) || wire[2]>=PANEL_BUTTON_COUNT/2 ||
            wire[3]<1 || wire[3]>PANEL_AUTH_MAX_STEPS ||
            !u32(wire+4) || u32(wire+4)>86400) return false;
    const size_t base=PANEL_AUTH_HEADER+wire[3]*PANEL_AUTH_STEP_BYTES;
    if(wire[0]==1){if(size!=base)return false;}
    else {
        const unsigned width=wire[0]==3 ? 2 : 1;
        if(size<=base || !wire[base] || wire[base]>PANEL_MAX_PAGES || size!=base+1+width*wire[base])return false;
        unsigned combined=0;
        for(unsigned i=0;i<wire[base];i++){
            const uint8_t *mask=wire+base+1+width*i;
            combined|=width==2 ? u16(mask) : *mask;
        }
        if(combined >= (1u<<PANEL_BUTTON_COUNT) || (uint8_t)combined!=wire[1])return false;
    }
    for (unsigned i=0;i<wire[3];++i) {
        const uint8_t *step=wire+PANEL_AUTH_HEADER+i*PANEL_AUTH_STEP_BYTES;
        if (step[0]<1 || step[0]>3 || (step[1]!=PANEL_SINGLE && step[1]!=PANEL_DOUBLE &&
                step[1]!=PANEL_TRIPLE && step[1]!=PANEL_LONG)) return false;
        if (step[1]==PANEL_LONG ? u16(step+2)<1000 || u16(step+2)>60000 : u16(step+2)!=0) return false;
    }
    return true;
}

void panel_auth_configure(const uint8_t *wire, size_t size) {
    enabled=panel_auth_valid(wire,size);
    memset(policy,0,sizeof(policy));
    if (enabled) memcpy(policy,wire,size);
    session=false;progress=0;feedback_icon=255;++session_generation;
    memset(keys,0,sizeof(keys));++generation;
}

static void reset_inputs(void) {
    for(unsigned i=0;i<2;++i){keys[i].count=0;keys[i].normal_long=false;keys[i].discard=keys[i].held;}
}
static void expire(uint32_t now) {
    current_time=now;
    if (session && elapsed(now,unlock_until)) {session=false;progress=0;++generation;++session_generation;reset_inputs();}
    if (feedback_icon!=255 && elapsed(now,feedback_until)) {feedback_icon=255;++generation;}
    if (progress && !keys[0].held && !keys[1].held && (uint32_t)(now-last_step)>STEP_GAP_MS) progress=0;
}
static void feedback(bool success, uint32_t now) {
    const unsigned offset=success?12:8;
    feedback_icon=policy[offset];
    feedback_color=(panel_rgb){policy[offset+1],policy[offset+2],policy[offset+3]};
    feedback_until=now+FEEDBACK_MS;++generation;
}
static uint8_t (*button_source)(uint8_t page, uint8_t button);

void panel_auth_set_button_source(uint8_t (*source)(uint8_t page, uint8_t button)) {
    button_source = source;
}

bool panel_auth_allow_on_page(unsigned page,unsigned button,uint32_t now,bool show_feedback) {
    expire(now);
    unsigned mask=policy[1];
    if(enabled && policy[0]>=2){
        const unsigned base=PANEL_AUTH_HEADER+policy[3]*PANEL_AUTH_STEP_BYTES;
        if(page && page<=policy[base]) {
            const unsigned width=policy[0]==3 ? 2 : 1;
            mask=design_button_mask(policy+base+1+width*(page-1),width);
            const uint8_t source = button_source && button && button <= PANEL_BUTTON_COUNT ? button_source(page,button) : 0;
            if (source && source<=policy[base]) mask |= design_button_mask(policy+base+1+width*(source-1),width);
        }
    }
    if (!enabled || !button || button>PANEL_BUTTON_COUNT || !(mask&(1u<<(button-1))) || session) return true;
    if (show_feedback) feedback(false,now);
    return false;
}
static bool step_matches(const uint8_t *step, unsigned key, uint8_t kind, uint32_t held) {
    return (step[0]&(1u<<key)) && step[1]==kind && (kind!=PANEL_LONG || held>=u16(step+2));
}
static void gesture(unsigned key, uint8_t page, uint8_t kind, uint32_t held, uint32_t now, panel_emit emit) {
    expire(now);
    const uint8_t *step=policy+PANEL_AUTH_HEADER+progress*PANEL_AUTH_STEP_BYTES;
    if (step_matches(step,key,kind,held)) {
        last_step=now;
        if (++progress==policy[3]) {
            session=!session;unlock_until=now+u32(policy+4)*1000;
            progress=0;feedback(session,now);++generation;++session_generation;reset_inputs();
        }
        return;
    }
    if (progress) {progress=0;feedback(false,now);return;}
    // A too-short reserved long press remains an authentication attempt.
    const uint8_t *first=policy+PANEL_AUTH_HEADER;
    if ((first[0]&(1u<<key)) && first[1]==kind) {feedback(false,now);return;}
    const unsigned button=2*policy[2]+key+1;
    if (!panel_auth_allow_on_page(page,button,now,true)) return;
    emit(page,button,PANEL_DOWN);
    emit(page,button,kind);
    emit(page,button,PANEL_UP);
}
static void finish_click(unsigned key,uint32_t now,panel_emit emit) {
    auth_key *k=&keys[key];
    if (!k->count) return;
    const unsigned count=k->count;k->count=0;
    gesture(key,k->page,count==1?PANEL_SINGLE:count==2?PANEL_DOUBLE:PANEL_TRIPLE,0,now,emit);
}

bool panel_auth_edge(const hardware_button_edge *edge,uint8_t page,panel_emit emit) {
    if (!enabled) return false;
    expire(edge->ms);
    const unsigned first=2*policy[2]+1;
    if (edge->number<first || edge->number>first+1) {
        const bool allowed=panel_auth_allow_on_page(page,edge->number,edge->ms,edge->down);
        if (edge->down && progress) progress=0;
        return !allowed;
    }
    const unsigned key=edge->number-first;
    auth_key *k=&keys[key],*other=&keys[1-key];
    if (edge->down==k->held) return true;
    if (edge->down) {
        (void)panel_auth_allow_on_page(page,edge->number,edge->ms,true);
        if (other->held) {progress=0;k->discard=other->discard=true;k->count=other->count=0;}
        else if (other->count) finish_click(1-key,edge->ms,emit);
        if (k->count && (uint32_t)(edge->ms-k->up_at)>PANEL_CLICK_MS) finish_click(key,edge->ms,emit);
        k->held=true;k->down_at=edge->ms;k->page=page;
    } else {
        if(progress)last_step=edge->ms;
        k->held=false;
        if (k->discard) {k->discard=false;k->count=0;return true;}
        if (k->normal_long) {emit(k->page,edge->number,PANEL_UP);k->normal_long=false;k->count=0;return true;}
        const uint32_t held=edge->ms-k->down_at;
        if (held>=PANEL_LONG_MS) {k->count=0;gesture(key,k->page,PANEL_LONG,held,edge->ms,emit);}
        else {k->up_at=edge->ms;if (++k->count==3) finish_click(key,edge->ms,emit);}
    }
    return true;
}
void panel_auth_tick(uint32_t now,panel_emit emit) {
    if (!enabled) return;
    expire(now);
    for (unsigned key=0;key<2;++key) {
        auth_key *k=&keys[key];const unsigned button=2*policy[2]+key+1;
        if (k->discard) continue;
        const uint8_t *first=policy+PANEL_AUTH_HEADER;
        const bool reserved_long=progress || ((first[0]&(1u<<key)) && first[1]==PANEL_LONG);
        if (k->held && !reserved_long && (uint32_t)(now-k->down_at)>=PANEL_LONG_MS) {
            if (!panel_auth_allow_on_page(k->page,button,now,false)) continue;
            if (!k->normal_long) {k->normal_long=true;k->count=0;k->repeat_at=now+PANEL_REPEAT_MS;emit(k->page,button,PANEL_DOWN);emit(k->page,button,PANEL_LONG);}
            else if (elapsed(now,k->repeat_at)) {k->repeat_at=now+PANEL_REPEAT_MS;emit(k->page,button,PANEL_REPEAT);}
        } else if (!k->held && k->count && (uint32_t)(now-k->up_at)>PANEL_CLICK_MS) finish_click(key,now,emit);
    }
}
bool panel_auth_overlay(uint8_t *icon,panel_rgb *color) {
    if (!enabled || feedback_icon==255 || elapsed(current_time,feedback_until)) return false;
    *icon=feedback_icon;*color=feedback_color;return true;
}
unsigned panel_auth_generation(void) {return generation;}

unsigned panel_auth_session_generation(void) {return session_generation;}

void panel_auth_cancel_inputs(void) {memset(keys,0,sizeof(keys));progress=0;}

bool panel_auth_allow(unsigned button,uint32_t now,bool feedback) {return panel_auth_allow_on_page(1,button,now,feedback);}
