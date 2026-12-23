#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <math.h>
#include "rgb565.h"

// Angles are clockwise from the positive x axis. Studio normalises the source to 0..1000.
typedef struct {
    uint16_t start, sweep, duration_ms, track;
    uint8_t thickness;
    bool gradient;
    uint16_t goal; // Normalised marker position, zero hides the marker.
} ring_style;

typedef struct {
    uint32_t started;
    uint16_t from, target;
} ring_motion;

// Reject partial numbers, missing readings and positions beyond the scale.
static inline int ring_position(const char *text) {
    if (!*text) return -1;
    unsigned n=0;
    for (;*text;++text) {
        if (*text<'0' || *text>'9') return -1;
        n=n*10+(*text-'0');
        if (n>1000) return -1;
    }
    return (int)n;
}

// Exclude page composition and limit the first visible step if button displays are still busy.
static inline uint32_t ring_entry_start(uint32_t presented,uint32_t now) {
    return now-presented>50 ? now-50 : presented;
}

// Smoothstep accelerates and brakes symmetrically. Unsigned subtraction tolerates tick wrapping.
static inline unsigned ring_sample(ring_motion *motion, unsigned duration, uint32_t now, bool *moving) {
    const uint32_t elapsed=now-motion->started;
    if (elapsed>=duration || motion->from==motion->target) {
        motion->from=motion->target;
        return motion->target;
    }
    *moving=true;
    const float t=(float)elapsed/duration;
    const float progress=t*t*(3.0f-2.0f*t);
    return (unsigned)(motion->from+((int)motion->target-motion->from)*progress+.5f);
}

// A missing reading clears the active arc. Changes during motion start at the current position.
static inline unsigned ring_step(ring_motion *motion, unsigned duration, uint32_t now, int target, bool *moving) {
    if (target<0) *motion=(ring_motion){0};
    else if (target!=motion->target) {
        bool ignored=false;
        motion->from=ring_sample(motion,duration,now,&ignored);
        motion->started=now;
        motion->target=target;
    }
    return ring_sample(motion,duration,now,moving);
}

typedef struct { float x,y; } ring_vector;

// Calculate trigonometry once per endpoint instead of once per pixel.
static inline ring_vector ring_direction(float degrees) {
    const float radians=degrees*.01745329252f;
    return (ring_vector){cosf(radians),sinf(radians)};
}

// Pixels outside the angular sector are covered only by its two round ends.
static inline float ring_distance(float x,float y,float radial,float radius,
        ring_vector start,ring_vector end,float sweep) {
    const bool after=start.x*y-start.y*x>=0, before=x*end.y-y*end.x>=0;
    if (sweep>=360 || (sweep>180 ? after||before : after&&before)) return radial;
    const float ax=x-radius*start.x,ay=y-radius*start.y;
    const float bx=x-radius*end.x,by=y-radius*end.y;
    return sqrtf(fminf(ax*ax+ay*ay,bx*bx+by*by));
}

// Interpolate red, orange, yellow, lime and green relative to the moving goal.
static inline uint16_t ring_color(unsigned position,unsigned goal) {
    static const uint16_t palette[]={0xf986,0xfc03,0xff46,0x9f66,0x170c};
    const unsigned limit=goal?goal:1000;
    if (position>=limit) return palette[4];
    const unsigned scaled=position*4, i=scaled/limit;
    return blend_rgb565(palette[i+1],palette[i],(scaled%limit)*255/limit);
}

// Show the first known goal immediately and ease subsequent changes independently.
static inline unsigned ring_goal(ring_motion *motion,unsigned duration,uint32_t now,unsigned goal,bool *moving) {
    if (!motion->target || !goal) *motion=(ring_motion){now,goal,goal};
    return ring_step(motion,duration,now,goal,moving);
}

// Overlay a white radial tick with antialiased edges, bounded by the meter box.
static inline void ring_marker(uint16_t *pixels,unsigned stride,unsigned width,unsigned height,
        ring_style style,float radius,float half) {
    const ring_vector dir=ring_direction(style.start+style.sweep*(style.goal*.001f));
    const float cx=width*.5f+dir.x*radius,cy=height*.5f+dir.y*radius;
    const int span=(int)half+6;
    for (int y=(int)cy-span;y<=(int)cy+span;++y) {
        if ((unsigned)y>=height) continue;
        for (int x=(int)cx-span;x<=(int)cx+span;++x) {
            if ((unsigned)x>=width) continue;
            const float dx=x+.5f-cx,dy=y+.5f-cy;
            const float across=fabsf(dx*dir.y-dy*dir.x),along=fabsf(dx*dir.x+dy*dir.y);
            const float coverage=fminf(2-across,half+2.5f-along);
            if (coverage<=0) continue;
            uint16_t *p=pixels+y*stride+x;
            *p=blend_rgb565(0xffff,*p,(unsigned)(255*fminf(coverage,1)+.5f));
        }
    }
}

// Draw only the annulus. Blend fractional edge coverage against the underlying screen.
static inline void ring_draw(uint16_t *pixels,unsigned stride,unsigned width,unsigned height,
        ring_style style,unsigned position,uint16_t color) {
    if (style.gradient) color=ring_color(position,style.goal);
    const float cx=width*.5f,cy=height*.5f,half=style.thickness*.5f;
    const float radius=fminf(cx,cy)-half-2,edge=half+.5f;
    const float inner=(radius-edge)*(radius-edge),outer=(radius+edge)*(radius+edge);
    const float sweep=style.sweep*(position*.001f);
    const ring_vector start=ring_direction(style.start),end=ring_direction(style.start+style.sweep);
    const ring_vector tip=ring_direction(style.start+sweep);
    for (unsigned row=0;row<height;++row) {
        const float y=row+.5f-cy;
        for (unsigned col=0;col<width;++col) {
            const float x=col+.5f-cx,d2=x*x+y*y;
            if (d2<inner || d2>outer) continue;
            const float radial=fabsf(sqrtf(d2)-radius);
            const float track=edge-ring_distance(x,y,radial,radius,start,end,style.sweep);
            if (track<=0) continue;
            const float lit=position?edge-ring_distance(x,y,radial,radius,start,tip,sweep):0;
            // Composite the two strokes once, so their common edge has no grey fringe.
            const float coverage=fminf(track,1);
            const uint16_t ink=lit<=0?style.track:lit>=coverage?color:
                blend_rgb565(color,style.track,(unsigned)(255*lit/coverage+.5f));
            uint16_t *pixel=pixels+row*stride+col;
            *pixel=blend_rgb565(ink,*pixel,(unsigned)(255*coverage+.5f));
        }
    }
    if (style.goal) ring_marker(pixels,stride,width,height,style,radius,half);
}
