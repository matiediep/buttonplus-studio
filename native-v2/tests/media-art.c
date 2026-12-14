#include "media_art.h"
#include "panel_design.h"
#include "esp_heap_caps.h"
#include <assert.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
static uint8_t layout[]={1,0,1,1, 0,0,8,0,8,0,0,0,0,0, 1,3,1,1,0,0,8,0,8,0,1,0,0,0};
// No detail selected on this static screen.
unsigned main_media_status(void){return 0;}
static unsigned blocks,peak;
static bool fail;
// Track every PSRAM allocation and forbid fallback to internal RAM.
void *heap_caps_malloc(size_t size,unsigned caps) {
    assert(caps==(MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT));
    if(fail)return NULL;
    if(++blocks>peak)peak=blocks;
    return malloc(size);
}
// Count only releases of allocated blocks.
static void dispose(void *p){if(p){assert(blocks);blocks--;free(p);}}
#define free dispose
#include "../main/media_art.c"
#undef free
// Supply one shared player on a main screen and a physical button.
const uint8_t *panel_design_record(uint8_t kind,uint8_t page,uint8_t id,size_t *size) {
    assert(kind==DESIGN_MEDIA_ART&&!page&&!id);
    *size=sizeof layout;
    return layout;
}
// Exercise replacement, missing packets, pressure, expiry and both scale modes.
int main(void){
    assert(media_art_valid(layout,sizeof layout,1));
    layout[9]=239;assert(!media_art_valid(layout,sizeof layout,1));layout[9]=0;
    uint8_t data[ART_HEADER+64]={0};
    data[12]=data[13]=1;data[14]=8;data[16]=4;
    for(uint64_t generation=1;generation<=1000;generation++){
        memcpy(data+4,&generation,8);
        data[ART_HEADER+1]=1;
        data[18]=0;
        assert(!media_art_receive(data,ART_HEADER+32,0));
        assert(!media_art_receive(data,ART_HEADER+32,0));
        data[18]=33;assert(media_art_receive(data,ART_HEADER+31,0));
        data[18]=32;assert(!media_art_receive(data,ART_HEADER+32,0));
        assert(blocks==1);
        uint16_t screen[64]={0};
        media_art_draw(1,0,screen,8);
        assert(!screen[0]&&screen[5*8]==1&&!screen[6*8]);
        memset(screen,0,sizeof screen);
        media_art_draw(1,3,screen,8);
        assert(screen[0]==0);
    }
    assert(peak==2);
    data[18]=0;
    assert(!media_art_receive(data,ART_HEADER,10000000));
    media_art_dirty(50000000);assert(blocks==1);
    media_art_dirty(56000000);assert(!blocks);
    assert(!media_art_receive(data,ART_HEADER+10,60000000));
    media_art_dirty(71000000);assert(!blocks);
    fail=true;assert(media_art_receive(data,sizeof data,72000000));assert(!blocks);
    fail=false;assert(!media_art_receive(data,sizeof data,73000000));
    data[4]++;data[14]=data[16]=0;
    assert(!media_art_receive(data,ART_HEADER,74000000));assert(!blocks);
    media_art_reset();assert(!blocks);
    puts("1000 replacements, 2 peak allocations, 0 outstanding");
}
