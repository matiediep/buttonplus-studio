#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <string.h>

// A live value contains exactly 24 base-36 heights (0..35); '-' means no data.
static inline int rain_chart_level(char c) {
    return c >= '0' && c <= '9' ? c-'0' : c >= 'a' && c <= 'z' ? c-'a'+10 : -1;
}
static inline void rain_chart_draw(uint16_t *frame, unsigned stride,
        unsigned left, unsigned top, unsigned width, unsigned height,
        const char *series, uint16_t color, uint16_t grid, uint16_t missing) {
    if (!width || height < 8) return;
    bool valid = series && strlen(series) == 24;
    if(valid)for(unsigned i=0;i<24;++i)if(series[i]!='-'&&rain_chart_level(series[i])<0){valid=false;break;}
    const unsigned bottom = height - 2, peak = 2, span = bottom - peak;
    for (unsigned x=0;x<width;++x) {
        frame[(top+peak)*stride+left+x]=grid;
        frame[(top+peak+span/2)*stride+left+x]=grid;
        frame[(top+bottom)*stride+left+x]=grid;
    }
    for (unsigned i=0;i<24;++i) {
        const unsigned start=i*width/24, end=(i+1)*width/24;
        if (end<=start+1) continue;
        const int level=valid ? rain_chart_level(series[i]) : -1;
        if (level<0) {
            for(unsigned j=0;j<5;++j) {
                const unsigned x=start+1+j*(end-start-2)/4;
                frame[(top+bottom-1-j)*stride+left+x]=missing;
                frame[(top+bottom-5+j)*stride+left+x]=missing;
            }
        } else if(level>0) {
            unsigned pixels=(span*(unsigned)level+17)/35;
            if(!pixels)pixels=1;
            for(unsigned y=bottom-pixels;y<bottom;++y)
                for(unsigned x=start+1;x<end;++x)frame[(top+y)*stride+left+x]=color;
        }
    }
}

static inline int day_chart_level(char point) {
    const char *alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";
    const char *index = strchr(alphabet, point);
    return index && point ? (int)(index - alphabet) : -1;
}

static inline void day_chart_draw(uint16_t *frame, unsigned stride,
        unsigned left, unsigned top, unsigned width, unsigned height, const char *series,
        uint16_t positive, uint16_t negative, uint16_t grid, uint16_t missing) {
    if (!series || height < 8) return;
    const size_t length = strlen(series);
    if (length != 93 && length != 97 && length != 101) return;
    const unsigned count = length - 1;
    const int zero = day_chart_level(series[0]);
    if (zero < 0) return;
    const unsigned span = height - 2;
    const unsigned baseline = top + (63 - zero) * span / 63;
    for (unsigned x = left; x < left + width; ++x) {
        frame[top * stride + x] = grid;
        frame[baseline * stride + x] = grid;
        frame[(top + span) * stride + x] = grid;
    }
    for (unsigned i = 0; i < count; ++i) {
        const unsigned start = left + i * width / count;
        const unsigned end = left + (i + 1) * width / count;
        if (end <= start) continue;
        const unsigned bar_end = end - (end - start > 1);
        const int level = day_chart_level(series[i + 1]);
        if (level < 0) {
            for (unsigned x = start; x < bar_end; ++x) frame[baseline * stride + x] = missing;
            continue;
        }
        const unsigned edge = top + (63 - level) * span / 63;
        const unsigned first = edge < baseline ? edge : baseline;
        const unsigned last = edge < baseline ? baseline : edge;
        for (unsigned y = first; y < last; ++y)
            for (unsigned x = start; x < bar_end; ++x)
                frame[y * stride + x] = level < zero ? negative : positive;
    }
}
