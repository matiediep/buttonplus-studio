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
// Exercise the receiver independently of the chip ROM.
uint8_t *camera_jpeg_decode(const uint8_t *bytes,size_t size,unsigned *w,unsigned *h) {
    if(size!=4 || bytes[0]!=255 || *w!=640 || *h!=360)return NULL;
    *w=320;*h=180;
    uint8_t *out=heap_caps_malloc(320*180*2,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(out)memset(out,bytes[1],320*180*2);
    return out;
}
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
    // A shared transparent image outlives a player lease and survives a failed replacement.
    layout[10]=ART_DYNAMIC;
    assert(!media_art_valid(layout,sizeof layout,1));
    layout[ART_ENTRY+10]=ART_DYNAMIC;
    assert(media_art_valid(layout,sizeof layout,1));
    uint8_t frame[ART_HEADER+8*8*3]={0};
    frame[4]=frame[12]=frame[13]=1;
    frame[14]=frame[16]=8;
    frame[ART_HEADER]=0xf8;
    frame[ART_HEADER+2]=128;
    assert(!media_art_receive(frame,sizeof frame,1));
    frame[4]++;
    fail=true;
    assert(media_art_receive(frame,sizeof frame,2));
    fail=false;
    assert(!media_art_receive(frame,ART_HEADER+5,3));
    media_art_dirty(3600000000LL);
    assert(blocks==1);
    for(int button=0;button<=3;button+=3){
        uint16_t screen[64];
        for(unsigned j=0;j<64;j++)screen[j]=31;
        media_art_draw(1,button,screen,8);
        assert(screen[56]==0x800f && screen[57]==31);
    }
    media_art_reset();assert(!blocks);
    // 57 chunks at 250 ms intervals exceed ten seconds without stalling.
    uint8_t large[ART_HEADER+4075]={0};
    large[4]=large[12]=large[13]=1;
    large[14]=64;large[15]=1;large[16]=240;
    unsigned total=320*240*3;
    int64_t now=0;
    for(unsigned offset=0;offset<total;offset+=4075){
        now+=250000;
        media_art_dirty(now);
        large[18]=offset;large[19]=offset>>8;large[20]=offset>>16;
        unsigned length=total-offset>4075?4075:total-offset;
        assert(!media_art_receive(large,ART_HEADER+length,now));
    }
    assert(current[0].pixels && current[0].width==320 && current[0].height==240);
    media_art_reset();assert(!blocks);
    // A validated binary buffer is adopted once. Lost replies and bad uploads keep the visible image.
    for(int dynamic=0;dynamic<=1;dynamic++){
        layout[10]=layout[ART_ENTRY+10]=dynamic?ART_DYNAMIC:0;
        size_t size=ART_HEADER+64*(dynamic?3:2);
        uint8_t *body=heap_caps_malloc(size,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        memset(body,0,size);
        body[4]=2;body[12]=body[13]=1;body[14]=body[16]=8;
        assert(media_art_install(&body,size-1,0));
        body[18]=1;assert(media_art_install(&body,size,0));body[18]=0;
        body[13]=3;assert(media_art_install(&body,size,0));body[13]=1;
        uint8_t *retry=heap_caps_malloc(size,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        memcpy(retry,body,size);
        assert(!media_art_install(&body,size,1)&&!body);
        assert(!media_art_install(&retry,size,2)&&retry);
        retry[ART_HEADER]++;assert(media_art_install(&retry,size,3));
        retry[4]=1;assert(media_art_install(&retry,size,4));
        assert(current[0].pixels[0]==0&&blocks==2);
        dispose(retry);media_art_reset();assert(!blocks);
    }
    layout[10]=ART_CAMERA;
    assert(!media_art_valid(layout,sizeof layout,1));
    layout[ART_ENTRY+10]=ART_CAMERA|1;
    assert(media_art_valid(layout,sizeof layout,1));
    uint8_t jpeg[ART_HEADER+4]={[4]=3,[12]=1,[13]=1,[14]=128,[15]=2,[16]=104,[17]=1,[21]=255};
    uint8_t *wire=jpeg;
    assert(media_art_receive(jpeg,sizeof jpeg,0));
    assert(!media_art_install(&wire,sizeof jpeg,1));
    assert(wire==jpeg && blocks==1 && current[0].height==180);
    assert(!media_art_install(&wire,sizeof jpeg,2));
    jpeg[22]=42;
    assert(media_art_install(&wire,sizeof jpeg,3));
    jpeg[4]=4;fail=true;
    assert(media_art_install(&wire,sizeof jpeg,4));fail=false;
    assert(current[0].generation==3 && !current[0].pixels[0]);
    media_art_dirty(5000002);assert(!blocks);
    puts("1000 replacements, 2 peak allocations, 0 outstanding");
}
