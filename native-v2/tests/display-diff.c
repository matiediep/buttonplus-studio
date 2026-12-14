#include "display_diff.h"
#include <assert.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
enum { W=320,H=240,N=W*H };
static uint16_t target[N],panel[N];
static unsigned calls;
static bool fail;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
#include "esp_timer.h"
enum { TICK_US = 17 };
// Uses a deterministic clock so the phase boundaries can be checked on the host.
int64_t esp_timer_get_time(void) {
    static int64_t now;
    now += TICK_US;
    return now;
}
#endif
static uint16_t source(void *ctx,unsigned x,unsigned y) {(void)ctx;return target[y*W+x];}
static int write_window(void *ctx,font_rect w) {
    (void)ctx;++calls;
    for(unsigned y=w.top;y<w.bottom;++y)for(unsigned x=w.left;x<w.right;++x) {
        panel[y*W+x]=target[y*W+x];
        if(fail)return 7; // A real failed SPI write may have changed some pixels already.
    }
    return 0;
}
static void equal_region(font_rect a) {
    for(unsigned y=a.top;y<a.bottom;++y)for(unsigned x=a.left;x<a.right;++x)
        assert(panel[y*W+x]==target[y*W+x]);
}
// Exercises the same expected writes through the callback and RGB565 paths.
static int apply(display_diff *cache, font_rect area, display_diff_stats *stats, bool use_pixels) {
    if (use_pixels)
        return display_diff_apply_pixels(cache, area, &target[area.top * W + area.left],
                                         W, write_window, NULL, stats);
    return display_diff_apply(cache, area, source, write_window, NULL, stats);
}
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Verifies the extra-pixel threshold, grouping order, clipping and failed-window replay.
static void check_window_merging(void) {
    display_diff *cache = malloc(display_diff_size(W,H));
    assert(cache);
    display_diff_init(cache,W,H);
    const font_rect full = {0,0,W,H};
    display_diff_stats stats;
    assert(!display_diff_replace(cache,target,write_window,NULL,&stats));

    // The aligned gap is exactly one 16 × 8 tile.
    target[1 * W + 1] ^= 0xffff;
    target[1 * W + 33] ^= 0xffff;
    assert(!display_diff_apply_pixels_merged(cache,full,target,W,128,write_window,NULL,&stats));
    assert(stats.changed==2 && stats.base_windows==2 && stats.windows==2 && stats.bytes==512);
    target[1 * W + 1] ^= 0xffff;
    target[1 * W + 33] ^= 0xffff;
    assert(!display_diff_apply_pixels_merged(cache,full,target,W,129,write_window,NULL,&stats));
    assert(stats.changed==2 && stats.base_windows==2 && stats.windows==1 && stats.bytes==768);
    assert(stats.base_bytes==512 && stats.merge_us==TICK_US);
    equal_region(full);

    // Stay inside the requested clipped patch, including on failure and retry.
    const font_rect patch = {4,10,37,15};
    const uint16_t *pixels = &target[patch.top * W + patch.left];
    target[11 * W + 6] ^= 0xffff;
    target[13 * W + 33] ^= 0xffff;
    fail = true;
    assert(display_diff_apply_pixels_merged(cache,patch,pixels,W,81,write_window,NULL,&stats)==7);
    fail = false;
    assert(!display_diff_apply_pixels_merged(cache,patch,pixels,W,81,write_window,NULL,&stats));
    assert(stats.changed==165 && stats.windows==1 && stats.bytes==330);
    assert(!display_diff_apply_pixels_merged(cache,full,target,W,400,write_window,NULL,&stats));
    assert(!stats.changed && !stats.windows);
    equal_region(full);

    // A dense checkerboard crosses multiple bounded planning batches.
    for (unsigned y=0;y<H;y+=DIFF_TILE_HEIGHT)
        for (unsigned x=0;x<W;x+=DIFF_TILE_WIDTH)
            if ((y/DIFF_TILE_HEIGHT + x/DIFF_TILE_WIDTH) % 2) target[y*W+x] ^= 0xff00;
    assert(!display_diff_apply_pixels_merged(cache,full,target,W,140,write_window,NULL,&stats));
    assert(stats.changed==300 && stats.base_windows==300 && stats.windows<stats.base_windows);
    equal_region(full);
    assert(!display_diff_apply_pixels_merged(cache,full,target,W,140,write_window,NULL,&stats));
    assert(!stats.windows);
    free(cache);
}
#endif

int main(int argc, char **argv) {
    const bool use_pixels = argc == 2 && strcmp(argv[1], "pixels") == 0;
    display_diff *c=malloc(display_diff_size(W,H));assert(c);display_diff_init(c,W,H);
    const font_rect full={0,0,W,H};display_diff_stats s;
    assert(!apply(c,full,&s,use_pixels));
    assert(s.changed==N && s.bytes==N*2 && s.windows==1);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    assert(s.compare_us == TICK_US && s.cache_us == TICK_US);
#endif
    assert(!apply(c,full,&s,use_pixels));assert(!s.windows&&!s.bytes);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    assert(s.compare_us == TICK_US && s.cache_us == 0);
#endif
    target[10*W+10]=0xFFFF;target[200*W+300]=0x1234;
    assert(!apply(c,full,&s,use_pixels));
    assert(s.changed==2 && s.windows==2 && s.bytes==512);equal_region(full);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    assert(s.compare_us == TICK_US && s.cache_us == 2 * TICK_US);
#endif
    // Move/remove content, retain distant pixels; returning to a layout restores exactly the original pixels.
    target[10*W+10]=0;target[11*W+11]=0xFFF0;
    assert(!apply(c,full,&s,use_pixels));assert(s.bytes<1024);equal_region(full);
    const font_rect clipped={301,227,319,239};
    for(unsigned y=clipped.top;y<clipped.bottom;++y)for(unsigned x=clipped.left;x<clipped.right;++x)target[y*W+x]=55;
    assert(!apply(c,clipped,&s,use_pixels));equal_region(full);
    // A failed window is retried, not mistaken for committed display pixels.
    target[230*W+305]=99;fail=true;
    assert(apply(c,clipped,&s,use_pixels)==7);
    fail=false;assert(!apply(c,clipped,&s,use_pixels));assert(s.windows);equal_region(full);
    // Mixed partial patches exercise clipping, tile merging and unaligned origin/strides.
    srand(7);
    for(unsigned k=0;k<200;++k) {
        unsigned x=rand()%W,y=rand()%H;
        unsigned right=x+1+rand()%(W-x),bottom=y+1+rand()%(H-y);
        font_rect a={x,y,right,bottom};
        for(unsigned j=0;j<20;++j)target[(y+rand()%(bottom-y))*W+x+rand()%(right-x)]=(uint16_t)rand();
        assert(!apply(c,a,&s,use_pixels));equal_region(full);
        assert(!apply(c,a,&s,use_pixels));assert(s.bytes==0);
    }
    // Different full-screen backgrounds really require a full transfer, grouped as one window.
    for(unsigned i=0;i<N;++i)target[i]=0x6421;
    assert(!apply(c,full,&s,use_pixels));assert(s.windows==1&&s.bytes==N*2);equal_region(full);
    // An explicitly requested full repaint sends one window even for sparse differences.
    target[5*W+5]=0x1234;target[200*W+300]=0xefab;
    unsigned before=calls;
    assert(!display_diff_replace(c,target,write_window,NULL,&s));
    assert(calls==before+1&&s.windows==1&&s.bytes==N*2);equal_region(full);
    // The next live value can use a partial write against the new baseline.
    target[5*W+5]=0x5555;
    assert(!apply(c,full,&s,use_pixels));
    assert(s.changed==1&&s.windows==1&&s.bytes<N*2);equal_region(full);
    // A full composited frame restores the image under a shorter live reading.
    for(unsigned y=0;y<H;++y)for(unsigned x=0;x<W;++x)target[y*W+x]=(uint16_t)(y*W+x);
    for(unsigned x=40;x<62;++x)target[51*W+x]=0xffff;
    assert(!display_diff_replace(c,target,write_window,NULL,&s));
    for(unsigned x=50;x<62;++x)target[51*W+x]=(uint16_t)(51*W+x);
    assert(!apply(c,full,&s,use_pixels));
    assert(s.changed==12&&s.bytes<N*2);equal_region(full);
    fail=true;
    assert(display_diff_replace(c,target,write_window,NULL,&s)==7);
    fail=false;
    assert(!apply(c,full,&s,use_pixels));
    assert(s.changed==N&&s.windows==1);equal_region(full);
    display_diff_invalidate(c);
    assert(!apply(c,full,&s,use_pixels));assert(s.changed==N);
    free(c);
    // The same engine handles both mini-screen orientations; dimensions stay logical here.
    c=malloc(display_diff_size(160,80));assert(c);display_diff_init(c,160,80);
    assert(!apply(c,(font_rect){0,0,160,80},&s,use_pixels));
    assert(s.windows==1&&s.bytes==25600);free(c);
    // With an odd width the validity byte can contain pixels from neighbouring rows.
    c=malloc(display_diff_size(31,13));assert(c);display_diff_init(c,31,13);
    const font_rect odd_screen={0,0,31,13}, edge={2,2,29,12};
    assert(!apply(c,odd_screen,&s,use_pixels));
    target[edge.top*W+edge.left] ^= 0xffff;
    fail=true;assert(apply(c,edge,&s,use_pixels)==7);fail=false;
    assert(!apply(c,edge,&s,use_pixels));
    assert(s.windows==1 && s.changed==(16-edge.left)*(8-edge.top));
    assert(!apply(c,odd_screen,&s,use_pixels) && s.changed==0);
    equal_region(odd_screen);free(c);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    if (use_pixels) check_window_merging();
#endif
    printf("Display diff: sparse updates, page/content changes, partial windows, retry, 200 random patches and no-op: OK (%u writes)\n",calls);
}
