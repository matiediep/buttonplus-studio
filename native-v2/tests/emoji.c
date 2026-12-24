#include "emoji_cache.h"
#include "font_fit.h"
#include "main_scene.h"
#include "esp_heap_caps.h"
#include "panel_http.h"
#include "panel_design.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint8_t message[575];
static unsigned calls,allocations;
static uint32_t token=99;

// Capture the exact event without network access.
bool panel_http_send(const char *path,const void *data,size_t size) {
    assert(!strcmp(path,"core/emoji/get") && size==15);
    memcpy(message,data,size);
    assert(message[12]==1);
    calls++;
    return true;
}

// Stub the active owner design and verify external RAM allocation.
uint32_t panel_design_token(void){return token;}
void *heap_caps_malloc(size_t size,unsigned caps) {
    assert(caps==(MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT) && size==560);
    allocations++;
    return malloc(size);
}

// Check longest matches and report the atlas position.
static unsigned match(const char *text) {
    const uint8_t *p=(const uint8_t *)text,*end=p+strlen(text);
    unsigned id=emoji_match(&p,end);
    assert(id && p==end);
    return id;
}

// Exercise the real font renderer, request lifecycle and all dictionary entries.
int main(void) {
    FILE *atlas=fopen("../homey-app/lib/native/emoji-v1.bin","rb");
    assert(atlas && !fseek(atlas,15868,SEEK_SET));
    char strings[48877];
    assert(fread(strings,1,sizeof strings,atlas)==sizeof strings);
    char *s=strings;
    for(unsigned i=1;i<=3963;i++) {
        assert(match(s)==i);
        s+=strlen(s)+1;
    }
    assert(s==strings+sizeof strings);
    assert(match("🎅")!=match("🎅🏻") && match("🇳🇱")!=match("👩🏽‍💻") && match("1️⃣"));
    // A tile can arrive between two presentations of the exact same label.
    main_object label={.type=SHARED_MEDIA_TEXT,.text="Demo: 🎅🏻 testdata"};
    assert(!main_scene_object_supported(&label));
    strcpy(label.text,"Demo: testdata");
    assert(main_scene_object_supported(&label));
    unsigned id=match("🎅🏻");
    FILE *ttf=fopen("assets/inter_text_semibold.ttf","rb");
    assert(ttf && !fseek(ttf,0,SEEK_END));
    size_t n=ftell(ttf);
    rewind(ttf);
    unsigned char *font=malloc(n);
    assert(fread(font,1,n,ttf)==n);
    fclose(ttf);
    font_mask mask;
    assert(!font_fit_render_size(&mask,font,"Demo: 🎅🏻 testdata",250,32,24));
    assert(!mask.colors && mask.alpha);
    font_mask_release(&mask);
    assert(!emoji_tick(0) && calls==1 && id==(unsigned)(message[13]+256*message[14]));
    assert(!emoji_tick(1999999) && calls==1);
    assert(!emoji_tick(2000000) && calls==2);
    assert(!fseek(atlas,64745+(id-1)*560,SEEK_SET) && fread(message+15,1,560,atlas)==560);
    fclose(atlas);
    emoji_install(message,574);
    message[4]^=1;
    emoji_install(message,575);
    message[4]^=1;
    token++;
    emoji_install(message,575);
    token--;
    assert(!emoji_lookup(id));
    emoji_install(message,575);
    assert(emoji_tick(2000001) && emoji_lookup(id) && calls==2);
    emoji_install(message,575);
    assert(!emoji_tick(2000002));
    assert(!font_fit_layout(&mask,font,"Demo: 🎅🏻\ntestdata",200,60,24,FONT_ALIGN_CENTER,9));
    assert(mask.colors);
    unsigned colored=0;
    for(unsigned i=0;i<200*60;i++)if(font_color(&mask,i,0xffff)!=0xffff && mask.alpha[i])colored++;
    assert(colored>40);
    printf("Santa: %u color pixels, fitted mask peak %zu bytes\n",colored,mask.peak_bytes);
    font_mask_release(&mask);
    assert(!font_fit_render_button_label(&mask,font,"🎅🏻",64,40,22,32,true));
    assert(mask.colors);
    font_mask_release(&mask);
    assert(!font_fit_render_scroll(&mask,font,"Demo: 🎅🏻 testdata",70,32,24,FONT_ALIGN_LEFT));
    assert(mask.colors && mask.width>70);
    emoji_cache_reset();
    unsigned retained=0;
    for(unsigned i=0;i<mask.width*mask.height;i++)if(font_color(&mask,i,0xffff)!=0xffff)retained++;
    assert(retained>40);
    font_mask_release(&mask);
    free(font);
    emoji_cache_reset();
    allocations=0;
    for(unsigned i=1;i<=64;i++) {
        assert(!emoji_lookup(i));
        emoji_tick(i);
        emoji_install(message,575);
        assert(emoji_lookup(i));
    }
    assert(allocations==64 && !emoji_lookup(65));
    emoji_begin_frame();
    assert(emoji_lookup(1) && !emoji_lookup(65));
    emoji_tick(100);
    emoji_install(message,575);
    assert(emoji_lookup(65) && allocations==64 && !emoji_lookup(2));
    emoji_cache_reset();
    emoji_install(message,575);
    assert(!emoji_lookup(1));
    emoji_cache_reset();
    puts("3963 matches, retry, stale replies, rollover and LRU passed");
}
