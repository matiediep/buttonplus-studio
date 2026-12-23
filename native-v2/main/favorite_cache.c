#include "favorite_cache.h"
#include "panel_design.h"
#include "panel_http.h"
#include "media_art.h"
#include <stdlib.h>
#include <string.h>

// The supervisor owns these PSRAM upload buffers. Display code only borrows pixels during composition.
enum { CAPACITY=16, EDGE=FAVORITE_LARGE_ART_EDGE };
#define IDLE_US (15LL*60*1000000)
typedef struct { uint8_t *body; int64_t used; } cover;
static cover entries[CAPACITY];
static unsigned wanted, attempts;
static int64_t next_request, next_expiry;
static uint64_t serial;
static bool changed;

// Release every image and pending request at a design boundary.
void favorite_cache_reset(void) {
    for(unsigned i=0;i<CAPACITY;i++) free(entries[i].body);
    memset(entries,0,sizeof entries);
    wanted=attempts=0;
    next_expiry=next_request=0;
    changed=false;
}

// Locate only complete responses belonging to the current design.
static cover *find_cover(unsigned slot) {
    for(unsigned i=0;i<CAPACITY;i++)
        if(entries[i].body && entries[i].body[13]==slot) return entries+i;
    return NULL;
}

// The view supplies zero when hidden. A short debounce skips items while scrolling.
bool favorite_cache_tick(unsigned slot,int64_t now) {
    if(slot!=wanted) {
        cover *previous=wanted?find_cover(wanted):NULL;
        if(previous)previous->used=now;
        // Count even a brief cache hit, but delay network requests for misses.
        cover *hit=slot?find_cover(slot):NULL;
        if(hit)hit->used=now;
        wanted=slot;
        attempts=0;
        next_request=hit?INT64_MAX:now+120000;
    }
    if(next_expiry && now>=next_expiry) {
        next_expiry=0;
        for(unsigned i=0;i<CAPACITY;i++) {
            cover *c=entries+i;
            if(!c->body)continue;
            if(c->body[13]==wanted)c->used=now;
            if(now-c->used>=IDLE_US) {
                free(c->body);
                *c=(cover){0};
            } else if(!next_expiry || c->used+IDLE_US<next_expiry)next_expiry=c->used+IDLE_US;
        }
    }
    if(slot && now>=next_request) {
        if(!find_cover(slot)) {
            // Keep the same request ID across retries. Back off when a player is offline.
            if(!attempts)serial++;
            uint8_t request[13];
            const uint32_t token=panel_design_token();
            memcpy(request,&token,4);
            memcpy(request+4,&serial,8);
            request[12]=slot;
            if(panel_http_send("core/media/favorite",request,sizeof request) && attempts<4)attempts++;
            next_request=now+(2000000LL<<attempts);
        }
    }
    bool refresh=changed;
    changed=false;
    return refresh;
}

// Look up the current cover without retaining a pointer in the view.
const uint8_t *favorite_cache_pixels(unsigned slot) {
    cover *c=find_cover(slot);
    return c?c->body+ART_HEADER:NULL;
}

// Adopt only an exact owner response. Keep the 16 most recently used buffers.
const char *favorite_cache_install(uint8_t **body,size_t size,int64_t now) {
    const uint8_t *p=*body;
    if(size!=ART_HEADER+EDGE*EDGE*2 || p[12] || art_u16(p+14)!=EDGE || art_u16(p+16)!=EDGE ||
       p[18] || p[19] || p[20])return "422 Unprocessable Content";
    if(!wanted || !attempts || p[13]!=wanted || memcmp(p+4,&serial,8))return "409 Conflict";
    if(find_cover(wanted))return NULL;
    cover *victim=entries;
    for(unsigned i=0;i<CAPACITY;i++) {
        if(!entries[i].body){victim=entries+i;break;}
        if(entries[i].used<victim->used)victim=entries+i;
    }
    free(victim->body);
    *victim=(cover){*body,now};
    *body=NULL;
    if(!next_expiry)next_expiry=now+IDLE_US;
    next_request=INT64_MAX;
    changed=true;
    return NULL;
}
