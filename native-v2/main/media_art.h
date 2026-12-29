#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { ART_ENTRY=14, ART_HEADER=21, ART_DYNAMIC=4, ART_CAMERA=8 };
// Reads a little-endian field without requiring alignment.
static inline unsigned art_u16(const uint8_t *p) {return p[0]+256u*p[1];}

// Validate destinations before indexing the confirmed design.
static inline bool media_art_valid(const uint8_t *p,size_t n,unsigned pages) {
    if (!n || n%ART_ENTRY) return false;
    uint16_t fields[UINT8_MAX+1]={0};
    for (;n;n-=ART_ENTRY,p+=ART_ENTRY) {
        unsigned w=art_u16(p+6),h=p[8];
        const bool alternate = p[0]>128 && p[0]<=228 && !p[1] && !art_u16(p+12);
        if (!p[0] || (p[0]>pages && !alternate) || p[1]>12 || !p[2] || !p[3] ||
            w<8 || h<8 || art_u16(p+4)+w>(p[1]?160:320) || p[9]+h>(p[1]?80:240) ||
            (p[10]>5 && (p[10]&~1)!=ART_CAMERA) || ((p[10]&(ART_DYNAMIC|ART_CAMERA)) && art_u16(p+12)) || 2*p[11]>w || 2*p[11]>h) return false;
        unsigned slot=p[2];
        unsigned format=p[3] | ((p[10]&(ART_DYNAMIC|ART_CAMERA))<<8);
        if(fields[slot] && fields[slot]!=format)return false;
        fields[slot]=format;
    }
    return true;
}
void media_art_reset(void);
bool media_art_dirty(int64_t now);
void media_art_painted(void);
unsigned main_media_status(void);
bool media_art_target(unsigned page,unsigned button);
void media_art_draw(unsigned page,unsigned button,uint16_t *pixels,unsigned stride);
// On successful replacement the validated PSRAM buffer moves to the display.
const char *media_art_install(uint8_t **body,size_t size,int64_t now);
const char *media_art_receive(const uint8_t *p,size_t n,int64_t now);
