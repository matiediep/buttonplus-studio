#include "emoji_cache.h"
#include "emoji_index.inc"
#include "panel_design.h"
#include "panel_http.h"
#include "esp_heap_caps.h"
#include <stdlib.h>
#include <string.h>
#ifdef ESP_PLATFORM
#include "esp_random.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
static portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
#define LOCK() portENTER_CRITICAL(&mux)
#define UNLOCK() portEXIT_CRITICAL(&mux)
#else
#define LOCK() ((void)0)
#define UNLOCK() ((void)0)
#endif

// Narrow the sorted interval one byte at a time, retaining complete prefixes.
unsigned emoji_match(const uint8_t **cursor,const uint8_t *end) {
    const uint8_t *p=*cursor;
    if(p>=end || (*p<128 && (end-p<2 || p[1]!=0xef)))return 0;
    unsigned lo=0,hi=sizeof positions/sizeof *positions,id=0;
    for(unsigned n=0;p+n<end && lo<hi && p[n];n++) {
        unsigned a=lo,b=hi;
        while(a<b) {
            unsigned m=(a+b)/2;
            if(sequences[positions[m]+n]<p[n])a=m+1;else b=m;
        }
        lo=a;b=hi;
        while(a<b) {
            unsigned m=(a+b)/2;
            if(sequences[positions[m]+n]<=p[n])a=m+1;else b=m;
        }
        hi=a;
        if(lo<hi && !sequences[positions[lo]+n+1]) {
            *cursor=p+n+1;
            id=++lo;
        }
    }
    return id;
}

enum { LIMIT=64 };
typedef struct { uint8_t *tile; uint32_t used; unsigned id; bool ready,visible; } entry;
static entry slots[LIMIT];
static uint32_t clock_id;
static uint64_t serial;
static uint8_t request[EMOJI_HEADER];
static entry *pending;
static int64_t deadline;
static unsigned retries;
static bool dirty,missing;

// Drop volatile cache and invalidate replies on replacement of the owning design.
void emoji_cache_reset(void) {
    for(unsigned i=0;i<LIMIT;i++)free(slots[i].tile);
    memset(slots,0,sizeof slots);
    pending=NULL;
    dirty=missing=false;
}

// Workers pin entries they use until the next complete composition.
void emoji_begin_frame(void) {
    missing=false;
    for(unsigned i=0;i<LIMIT;i++)slots[i].visible=false;
}

// Reserve on actual draw only. Never replace a tile being used by another worker.
const uint8_t *emoji_lookup(unsigned id) {
    entry *victim=NULL;
    const uint8_t *tile=NULL;
    LOCK();
    for(unsigned i=0;i<LIMIT;i++) {
        entry *e=slots+i;
        if(e->id==id){victim=e;break;}
        if(!e->visible && (!victim || e->used<victim->used))victim=e;
    }
    if(victim) {
        if(victim->id!=id) {
            if(pending==victim)pending=NULL;
            victim->id=id;
            victim->ready=false;
        }
        victim->visible=true;
        victim->used=++clock_id;
        if(victim->ready)tile=victim->tile;
        else missing=true;
    }
    UNLOCK();
    return tile;
}

// Serialize misses via the ordinary authenticated callback queue. Retry after outages.
bool emoji_tick(int64_t now) {
    if(pending && !pending->visible)pending=NULL;
    uint32_t token=missing && !pending ? panel_design_token() : 0;
    if(token) {
        missing=false;
        for(unsigned i=0;i<LIMIT;i++)if(slots[i].visible && !slots[i].ready) {
            pending=slots+i;
#ifdef ESP_PLATFORM
            if(!serial)esp_fill_random(&serial,sizeof serial);
#endif
            ++serial;
            memcpy(request,&token,4);
            memcpy(request+4,&serial,8);
            request[12]=1;
            request[13]=(uint8_t)pending->id;
            request[14]=(uint8_t)(pending->id>>8);
            retries=0;
            deadline=now;
            break;
        }
    }
    if(pending && now>=deadline) {
        panel_http_send("core/emoji/get",request,sizeof request);
        deadline=now+(2000000LL<<retries);
        if(retries<4)retries++;
    }
    bool changed=dirty;
    dirty=false;
    return changed;
}

// Reject stale, duplicate and malformed responses before touching PSRAM.
void emoji_install(const uint8_t *data,size_t size) {
    uint32_t token=panel_design_token();
    if(!pending || !pending->visible || size!=EMOJI_HEADER+EMOJI_TILE ||
       memcmp(data,request,EMOJI_HEADER) || memcmp(data,&token,4))return;
    if(!pending->tile) {
        pending->tile=heap_caps_malloc(EMOJI_TILE,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(!pending->tile)return;
#ifdef ESP_PLATFORM
        // Report allocation milestones once per design, without any text or tile identifiers.
        unsigned count=0;
        for(unsigned i=0;i<LIMIT;i++)if(slots[i].tile)count++;
        if(!(count & (count-1)))ESP_LOGI("emoji","tiles=%u bytes=%u",count,count*EMOJI_TILE);
#endif
    }
    memcpy(pending->tile,data+EMOJI_HEADER,EMOJI_TILE);
    pending->ready=dirty=missing=true;
    pending=NULL;
}
