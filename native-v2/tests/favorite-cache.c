#include <assert.h>
#include <stdio.h>
#include "../main/favorite_cache.c"

static uint8_t last[13];
static unsigned sent;
static int64_t clock_us;
// Supply a known active design and capture all panel events.
uint32_t panel_design_token(void){return 0x44332211;}
bool panel_http_send(const char *route,const void *data,size_t size){
    assert(!strcmp(route,"core/media/favorite") && size==sizeof last);
    memcpy(last,data,size);
    assert(last[0]==0x11 && last[3]==0x44);
    ++sent;
    return true;
}
// Simulate an authenticated bulk upload that transfers ownership on success.
static uint8_t *response(void){
    uint8_t *body=calloc(1,ART_HEADER+EDGE*EDGE*2);
    memcpy(body,last,12);
    body[13]=last[12];
    body[14]=body[16]=EDGE;
    for(unsigned i=0;i<EDGE*EDGE*2;i++)body[ART_HEADER+i]=(i+last[12])%256;
    return body;
}
// Select a favourite long enough to finish the debounce.
static void select_slot(unsigned slot){
    favorite_cache_tick(slot,++clock_us);
    favorite_cache_tick(slot,clock_us+=130000);
}
// Check every pixel and the redraw signal.
static void load_cover(unsigned slot){
    unsigned before=sent;
    select_slot(slot);
    assert(sent==before+1 && last[12]==slot);
    uint8_t *body=response();
    assert(!favorite_cache_install(&body,ART_HEADER+12800,clock_us) && !body);
    assert(favorite_cache_tick(slot,++clock_us));
    const uint8_t *pixels=favorite_cache_pixels(slot);
    for(unsigned i=0;i<12800;i++)assert(pixels[i]==(i+slot)%256);
}
// Exercise LRU, expiry, retry, stale responses, invalid sizes and design replacement.
int main(void){
    for(unsigned i=1;i<=16;i++)load_cover(i);
    select_slot(1);
    assert(sent==16);
    load_cover(17);
    assert(!favorite_cache_pixels(2) && favorite_cache_pixels(1));
    load_cover(2);
    favorite_cache_tick(2,clock_us+=IDLE_US);
    assert(!favorite_cache_pixels(1) && favorite_cache_pixels(2));
    favorite_cache_tick(0,++clock_us);
    favorite_cache_tick(0,clock_us+=IDLE_US);
    assert(!favorite_cache_pixels(2));
    load_cover(1);
    select_slot(3);
    uint8_t *body=response();
    assert(favorite_cache_install(&body,ART_HEADER+12799,clock_us));
    unsigned before=sent;
    favorite_cache_tick(3,clock_us+=5000000);
    assert(sent==before+1);
    select_slot(4);
    assert(favorite_cache_install(&body,ART_HEADER+12800,clock_us));
    select_slot(3);
    assert(favorite_cache_install(&body,ART_HEADER+12800,clock_us));
    free(body);
    favorite_cache_reset();
    assert(!favorite_cache_pixels(1));
    puts("Favourite PSRAM cache passed");
}
