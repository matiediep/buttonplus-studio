#include "media_art.h"
#include "camera_jpeg.h"
#ifdef BUTTONPLUS_H264
#include "camera_h264.h"
#endif
#include "panel_design.h"
#include "esp_heap_caps.h"
#include <stdlib.h>
#include <string.h>

// The panel supervisor serialises updates with composition of both displays.
typedef struct {
    uint8_t *pixels;
    unsigned width,height;
    uint64_t generation;
    int64_t expiry;
    bool owns_header;
} raster;
static raster current[ART_SOURCES], incoming[ART_SOURCES];
static unsigned received[ART_SOURCES];
static bool dirty;

// Dispose of pixel storage even when an upload was interrupted.
static void release(raster *r) {
    free(r->owns_header ? r->pixels-ART_HEADER : r->pixels);
    *r=(raster){0};
}

// Never carry pictures across design revisions.
void media_art_reset(void) {
#ifdef BUTTONPLUS_H264
    camera_h264_reset(0);
#endif
    for(unsigned i=0;i<ART_SOURCES;i++) {
        release(current+i);
        release(incoming+i);
        received[i]=0;
    }
    dirty=true;
}

// Expire both incomplete transfers and unrenewed pictures.
bool media_art_dirty(int64_t now) {
    for(unsigned i=0;i<ART_SOURCES;i++) {
        if(incoming[i].pixels && now>=incoming[i].expiry) release(incoming+i);
        if(current[i].pixels && now>=current[i].expiry) {
#ifdef BUTTONPLUS_H264
            camera_h264_reset(i+1);
#endif
            release(current+i);
            dirty=true;
        }
    }
    return dirty;
}

// Only acknowledge a completed redraw.
void media_art_painted(void) {dirty=false;}

// Resolve one bound writer from the active layout.
static bool bound(unsigned slot,unsigned field,unsigned *format) {
    size_t n;
    const uint8_t *p=panel_design_record(DESIGN_MEDIA_ART,0,0,&n);
    for(;n>=ART_ENTRY;n-=ART_ENTRY,p+=ART_ENTRY)
        if(p[2]==slot && p[3]==field) { *format=p[10]&(ART_DYNAMIC|ART_CAMERA); return true; }
    return false;
}

// Both transports validate the same active slot, generation, pixel format and dimensions.
static const char *receive(const uint8_t *p,size_t n,int64_t now,uint8_t **body) {
    const char *invalid="422 Unprocessable Content";
    unsigned format=0;
    if(n<ART_HEADER || !p[12] || p[12]>ART_SOURCES || !bound(p[12],p[13],&format)) return invalid;
    const bool dynamic=format==ART_DYNAMIC;
    unsigned i=p[12]-1,w=art_u16(p+14),h=art_u16(p+16);
    unsigned offset=art_u16(p+18)+65536u*p[20];
    uint64_t generation;
    memcpy(&generation,p+4,8);
    raster *next=incoming+i,*old=current+i;
    n-=ART_HEADER;
    if(!generation || (old->generation && generation<old->generation) ||
        (next->generation && generation<next->generation)) return "409 Conflict";
    if(body && (!n || offset)) return invalid;
    if(!w && !h && !n && !offset) {
#ifdef BUTTONPLUS_H264
        camera_h264_reset(i+1);
#endif
        release(next);
        release(old);
        old->generation=generation;
        dirty=true;
        return NULL;
    }
    if(format==ART_CAMERA) {
        if(!body || !w || !h)return invalid;
        uint8_t *pixels;
#ifdef BUTTONPLUS_H264
        if(n>=4 && !memcmp(p+ART_HEADER,"H264",4)) {
            if(generation==old->generation)return invalid;
            pixels=camera_h264_decode(p+ART_HEADER+4,n-4,i+1,&w,&h);
        }else
#endif
        pixels=camera_jpeg_decode(p+ART_HEADER,n,&w,&h);
        if(!pixels)return invalid;
        if(generation==old->generation) {
            bool same=old->pixels && w==old->width && h==old->height && !memcmp(old->pixels,pixels,2*w*h);
            free(pixels);
            return same?NULL:invalid;
        }
        release(old);
        *old=(raster){pixels,w,h,generation,now+5000000,false};
        dirty=true;
        return NULL;
    }
    if(!w || !h || w>320 || h>320 || w*h>76800) return invalid;
    unsigned total=w*h*(dynamic?3:2);
    if(body && n!=total) return invalid;
    if(old->generation==generation && old->pixels && w==old->width && h==old->height) {
        if(body && memcmp(old->pixels,p+ART_HEADER,total))return invalid;
        old->expiry=dynamic?INT64_MAX:now+45000000;
        return NULL;
    }
    if(!n || offset>=total || n>total-offset || generation==old->generation) return invalid;
    if(body) {
        if(next->generation==generation)return "409 Conflict";
        release(next);
        received[i]=0;
        release(old);
        *old=(raster){*body+ART_HEADER,w,h,generation,dynamic?INT64_MAX:now+45000000,true};
        *body=NULL;
        dirty=true;
        return NULL;
    }
    if(!offset && generation!=next->generation) {
        release(next);
        uint8_t *pixels=heap_caps_malloc(total,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(!pixels) {
            if(!dynamic) {release(old);dirty=true;}
            return "503 Service Unavailable";
        }
        *next=(raster){pixels,w,h,generation,now+10000000,false};
        received[i]=0;
    }
    if(next->generation!=generation || next->width!=w || next->height!=h) return invalid;
    if(offset<received[i] && offset+n<=received[i] && !memcmp(next->pixels+offset,p+ART_HEADER,n)) return NULL;
    if(offset!=received[i]) return invalid;
    memcpy(next->pixels+offset,p+ART_HEADER,n);
    received[i]+=n;
    // Allow large frames over slower links while expiring stalled transfers.
    next->expiry=now+10000000;
    if(received[i]==total) {
        release(old);
        *old=*next;
        old->expiry=dynamic?INT64_MAX:now+45000000;
        *next=(raster){0};
        dirty=true;
    }
    return NULL;
}

// Only complete, authenticated images can transfer ownership of their allocation.
const char *media_art_install(uint8_t **body,size_t size,int64_t now) {
    return receive(*body,size,now,body);
}

// Keep lease commands and older senders on the original frame route.
const char *media_art_receive(const uint8_t *p,size_t n,int64_t now) {
    return receive(p,n,now,NULL);
}

// Match configured media details to the selected player, keeping static pages independent.
static bool destination(const uint8_t *p,unsigned page,unsigned button) {
    unsigned status=art_u16(p+12);
    return p[0]==page && p[1]==button && (!status || status==main_media_status());
}

// Identify screens requiring composition even after the image was cleared.
bool media_art_target(unsigned page,unsigned button) {
    size_t n;
    const uint8_t *p=panel_design_record(DESIGN_MEDIA_ART,0,0,&n);
    for(;n>=ART_ENTRY;n-=ART_ENTRY,p+=ART_ENTRY)
        if(destination(p,page,button)) return true;
    return false;
}

// Render a music note directly, without allocating a placeholder bitmap.
static void music_note(const uint8_t *p,uint16_t *pixels,unsigned stride) {
    unsigned w=art_u16(p+6),h=p[8],edge=w<h?w:h;
    unsigned left=art_u16(p+4)+(w-edge)/2,top=p[9]+(h-edge)/2;
    for(unsigned y=0;y<edge;y++)for(unsigned x=0;x<edge;x++) {
        int a=x*24/edge,b=y*24/edge,dx=a-9,dy=b-16;
        if((a>=11 && a<=13 && b>=5 && b<=16) || (a>=11 && a<=18 && b>=5 && b<=7) ||
            dx*dx+dy*dy<=16) pixels[(top+y)*stride+left+x]=0xffff;
    }
}

// Composite straight alpha in the panel's native RGB565 colour space.
static uint16_t composite(uint16_t fg,uint16_t bg,unsigned alpha) {
    if(alpha==255)return fg;
    if(!alpha)return bg;
    unsigned inv=255-alpha;
    unsigned r=((fg>>11)*alpha+(bg>>11)*inv+127)/255;
    unsigned g=(((fg>>5)&63)*alpha+((bg>>5)&63)*inv+127)/255;
    unsigned b=((fg&31)*alpha+(bg&31)*inv+127)/255;
    return (r<<11)|(g<<5)|b;
}

// Centre a native display RGB565 raster and clip it to a rounded destination.
void media_art_draw(unsigned page,unsigned button,uint16_t *pixels,unsigned stride) {
    size_t n;
    const uint8_t *p=panel_design_record(DESIGN_MEDIA_ART,0,0,&n);
    for(;n>=ART_ENTRY;n-=ART_ENTRY,p+=ART_ENTRY) {
        if(!destination(p,page,button)) continue;
        const raster *r=current+p[2]-1;
        if(!r->pixels) {if(p[10]&2) music_note(p,pixels,stride); continue;}
        int w=art_u16(p+6),h=p[8],radius=p[11],sw=r->width,sh=r->height;
        const bool dynamic=(p[10]&ART_DYNAMIC)!=0;
        bool by_width=(w*sh<=h*sw)!=!!(p[10]&1);
        int dw=by_width?w:(sw*h+sh/2)/sh, dh=by_width?(sh*w+sw/2)/sw:h;
        if(dw<1) dw=1;
        if(dh<1) dh=1;
        for(int y=0;y<h;y++) {
            int v=y-(h-dh)/2;
            if(v<0 || v>=dh) continue;
            int dy=radius-(y<h-y-1?y:h-y-1);
            for(int x=0;x<w;x++) {
                int u=x-(w-dw)/2;
                if(u<0 || u>=dw) continue;
                int dx=radius-(x<w-x-1?x:w-x-1);
                if(dx>0 && dy>0 && dx*dx+dy*dy>radius*radius) continue;
                unsigned k=(dynamic?3:2)*((u*sw/dw)*sh+sh-1-v*sh/dh);
                uint16_t *dest=pixels+(p[9]+y)*stride+art_u16(p+4)+x;
                uint16_t color=(r->pixels[k]<<8)|r->pixels[k+1];
                *dest=dynamic?composite(color,*dest,r->pixels[k+2]):color;
            }
        }
    }
}
