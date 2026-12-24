#include "emoji_cache.h"
#include "display_utf8.h"
#include "font_fit.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#ifdef ESP_PLATFORM
#include "esp_heap_caps.h"
#endif

typedef struct {
    size_t live, peak;
    bool failed;
} font_memory;

typedef union {
    size_t size;
    max_align_t align;
} allocation_header;

static void *font_alloc(size_t size, void *context) {
    font_memory *memory = context;
    const size_t total = size + sizeof(allocation_header);
#ifdef ESP_PLATFORM
    allocation_header *block = heap_caps_malloc(total, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
#else
    allocation_header *block = malloc(total);
#endif
    if (!block) {
        memory->failed = true;
        return NULL;
    }
    block->size = total;
    memory->live += total;
    if (memory->peak < memory->live) memory->peak = memory->live;
    return block + 1;
}

static void font_free(void *data, void *context) {
    if (!data) return;
    allocation_header *block = (allocation_header *)data - 1;
    if (context) ((font_memory *)context)->live -= block->size;
    free(block);
}

#define STBTT_malloc(size, context) font_alloc(size, context)
#define STBTT_free(ptr, context) font_free(ptr, context)
#define STBTT_STATIC
#define STB_TRUETYPE_IMPLEMENTATION
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wunused-function"
#include "third_party/stb_truetype.h"
#pragma GCC diagnostic pop

enum { MAX_TEXT_GLYPHS = 192, MAX_BOX_WIDTH = 320, MAX_BOX_HEIGHT = 240 };
typedef struct {
    int index, pen;
} glyph;

typedef struct {
    int left, top, right, bottom;
} bounds;

static struct {
    const unsigned char *ttf;
    const uint8_t *data;
    size_t bytes, index_end;
    unsigned first_size, last_size, glyph_count;
} hints;

void font_fit_use_hints(const unsigned char *ttf, const uint8_t *data, size_t bytes) {
    hints.ttf = NULL;
    if (!data || bytes < 8 || memcmp(data, "BPH1", 4) != 0 || !data[4] || data[4] > data[5]) return;
    const unsigned glyph_count = data[6] | data[7] << 8;
    const size_t index_end = 8 + (size_t)(data[5] - data[4] + 1) * glyph_count * 4;
    if (!glyph_count || index_end > bytes) return;
    hints.ttf = ttf;
    hints.data = data;
    hints.bytes = bytes;
    hints.index_end = index_end;
    hints.first_size = data[4];
    hints.last_size = data[5];
    hints.glyph_count = glyph_count;
}

static const uint8_t *hinted_glyph(const unsigned char *ttf, unsigned size, unsigned index) {
    if (ttf != hints.ttf || size < hints.first_size || size > hints.last_size || index >= hints.glyph_count)
        return NULL;
    const size_t start = 8 + 4 * ((size_t)(size - hints.first_size) * hints.glyph_count + index);
    const uint8_t *entry = hints.data + start;
    const uint32_t offset = entry[0] | (uint32_t)entry[1] << 8 | (uint32_t)entry[2] << 16 | (uint32_t)entry[3] << 24;
    const size_t data_bytes = hints.bytes - hints.index_end;
    if (offset > data_bytes || data_bytes - offset < 4) return NULL;
    const uint8_t *glyph = hints.data + hints.index_end + offset;
    if (((unsigned)glyph[2] * glyph[3] + 1) / 2 > data_bytes - offset - 4) return NULL;
    return glyph;
}

static int glyph_origin(const stbtt_fontinfo *font, const glyph *glyph, float scale,
                        const uint8_t *record, float *previous_error) {
    const float pen = glyph->pen * scale;
    int left, right;
    if (!record || !record[2] || !stbtt_GetGlyphBox(font, glyph->index, &left, NULL, &right, NULL)) {
        *previous_error = 0;
        return STBTT_ifloor(pen + 0.5f);
    }
    // Hinting can move the ink independently of the font's kerning and advance.
    const float outline_center = (left + right) * scale * 0.5f;
    const float hinted_center = (int8_t)record[0] + record[2] * 0.5f;
    const float x = pen + outline_center - hinted_center;
    // Balance the error in absolute placement with the change in spacing to the preceding glyph.
    const int pixel = STBTT_ifloor(x + *previous_error * 0.5f + 0.5f);
    *previous_error = pixel - x;
    return pixel;
}

static bounds measure(const stbtt_fontinfo *font, const glyph *glyphs, unsigned count, float scale,
                      unsigned size, bool use_hints) {
    bounds result = {0};
    float previous_error = 0;
    for (unsigned i = 0; i < count; ++i) {
        bounds b;
        const uint8_t *record = use_hints ? hinted_glyph(font->data, size, glyphs[i].index) : NULL;
        const int x = glyph_origin(font, &glyphs[i], scale, record, &previous_error);
        if (glyphs[i].index<0) {
            b.left=0;
            b.right=(int)size;
            b.top=-(int)(size*4/5);
            b.bottom=b.top+(int)size;
        } else if (record) {
            b.left = (int8_t)record[0];
            b.top = (int8_t)record[1];
            b.right = b.left + record[2];
            b.bottom = b.top + record[3];
        } else {
            stbtt_GetGlyphBitmapBox(font, glyphs[i].index, scale, scale, &b.left, &b.top, &b.right, &b.bottom);
        }
        if (b.left == b.right || b.top == b.bottom) continue;
        if (x + b.left < result.left) result.left = x + b.left;
        if (x + b.right > result.right) result.right = x + b.right;
        if (b.top < result.top) result.top = b.top;
        if (b.bottom > result.bottom) result.bottom = b.bottom;
    }
    return result;
}

static unsigned hinted_coverage(const uint8_t *record, unsigned pixel) {
    return (record[4 + pixel / 2] >> (pixel % 2 ? 0 : 4)) & 15;
}

font_rect font_rect_union(font_rect a, font_rect b) {
    if (a.left == a.right || a.top == a.bottom) return b;
    if (b.left == b.right || b.top == b.bottom) return a;
    return (font_rect){
        a.left < b.left ? a.left : b.left,
        a.top < b.top ? a.top : b.top,
        a.right > b.right ? a.right : b.right,
        a.bottom > b.bottom ? a.bottom : b.bottom,
    };
}

static int collect_glyphs(const stbtt_fontinfo *font,const char *text,glyph glyphs[MAX_TEXT_GLYPHS]) {
    unsigned count = 0;
    int pen = 0;
    const unsigned char *p = (const unsigned char *)text;
    const unsigned char *end = p + strlen(text);
    while (p < end && count < MAX_TEXT_GLYPHS) {
        unsigned id=emoji_match(&p,end);
        if(id) {
            int ascent,descent;
            stbtt_GetFontVMetrics(font,&ascent,&descent,NULL);
            glyphs[count++]=(glyph){-(int)id,pen};
            pen+=ascent-descent;
            continue;
        }
        int cp = display_next(&p, end);
        if (cp < 0) return -1;
        // The bundled format-4 fonts cover only the BMP. Never truncate a scalar to 16 bits.
        int index = cp <= 0xffff ? stbtt_FindGlyphIndex(font, cp) : 0;
        if (!index) index = stbtt_FindGlyphIndex(font, '?');
        if (count && glyphs[count-1].index>=0) pen += stbtt_GetGlyphKernAdvance(font, glyphs[count - 1].index, index);
        glyphs[count++] = (glyph){index, pen};
        int advance;
        stbtt_GetGlyphHMetrics(font, index, &advance, NULL);
        pen += advance;
    }
    return *p ? -1 : (int)count;

}

// Keep the legacy centre rounding for oversized rows and align only spare space.
static int block_top(int space, font_alignment alignment) {
    if (space > 0 && (alignment & FONT_ALIGN_TOP)) return 0;
    if (space > 0 && (alignment & FONT_ALIGN_BOTTOM)) return space;
    return space / 2;
}

// Transfer ownership into the final fitted mask without duplicating tile buffers.
static void move_colors(font_mask *dst,font_mask *src,unsigned y) {
    while(src->colors) {
        font_tile *t=src->colors;
        src->colors=t->next;
        t->y+=(int)y;
        t->next=dst->colors;
        dst->colors=t;
    }
}

// Release transient snapshots, including partially composed masks on allocation failure.
static void free_colors(font_tile *colors) {
    while(colors) {
        font_tile *next=colors->next;
        font_free(colors,NULL);
        colors=next;
    }
}

static int render(font_mask *mask, const unsigned char *ttf, const char *text,
                  unsigned width, unsigned height, unsigned max_size, font_alignment alignment, bool exact, uint16_t hidden_glyphs, bool scroll, bool fixed_baseline) {
    *mask = (font_mask){0};
    if (!width || !height || width > MAX_BOX_WIDTH || height > MAX_BOX_HEIGHT) return -1;
    font_memory memory = {0};
    stbtt_fontinfo font = {.userdata = &memory};
    if (!stbtt_InitFont(&font, ttf, 0)) return -1;

    glyph glyphs[MAX_TEXT_GLYPHS];
    const int count=collect_glyphs(&font,text,glyphs);
    if(count<0)return -1;

    // Measure ink extents at each candidate size, including ascenders,
    // descenders and negative bearings.
    int fit_width = width > 4 ? width - 4 : width;
    const int fit_height = height > 4 ? height - 4 : height;
    int low = 1, high = fit_height * 3;
    if (max_size && max_size < (unsigned)high) high = max_size;
    if (exact) low = high = max_size;
    bounds fit = {0};
    unsigned size = 0;
    while (low <= high) {
        const int candidate = low + (high - low) / 2;
        const float scale = stbtt_ScaleForPixelHeight(&font, candidate);
        const bounds b = measure(&font, glyphs, count, scale, candidate, false);
        if (exact || ((scroll || b.right - b.left <= fit_width) && b.bottom - b.top <= fit_height)) {
            fit = b;
            size = candidate;
            low = candidate + 1;
        } else {
            high = candidate - 1;
        }
    }
    if (!size) return -1;

    if (!fixed_baseline && ttf == hints.ttf && size >= hints.first_size && size <= hints.last_size) {
        for (;;) {
            fit = measure(&font, glyphs, count, stbtt_ScaleForPixelHeight(&font, size), size, true);
            if (exact || size == 1 || ((scroll || fit.right - fit.left <= fit_width) && fit.bottom - fit.top <= fit_height))
                break;
            --size;
        }
    }

    if (scroll && fit.right - fit.left > fit_width) {
        if (fit.right - fit.left > 8192) return -1;
        fit_width = fit.right - fit.left;
        width = fit_width + 4;
        alignment = (alignment & ~FONT_HORIZONTAL_MASK) | FONT_ALIGN_LEFT;
    }
    uint8_t *alpha = font_alloc(width * height, &memory);
    if (!alpha) return -1;
    memset(alpha, 0, width * height);
    const float scale = stbtt_ScaleForPixelHeight(&font, size);
    const int inset = (width - fit_width) / 2;
    const int ink_width = fit.right - fit.left;
    int left = ((int)width - ink_width) / 2;
    if ((alignment & FONT_HORIZONTAL_MASK) == FONT_ALIGN_LEFT) left = inset;
    if ((alignment & FONT_HORIZONTAL_MASK) == FONT_ALIGN_RIGHT) left = (int)width - inset - ink_width;
    left -= fit.left;
    int top = block_top((int)height - (fit.bottom - fit.top),alignment) - fit.top;
    // Anchor exact rows to font metrics. Keep hinting and protect tight legacy boxes.
    if(fixed_baseline || (exact && fit.bottom-fit.top<=(int)height)) {
        int ascent;
        stbtt_GetFontVMetrics(&font,&ascent,NULL,NULL);
        const int space=(int)height-(int)size;
        top=block_top(space-(space<0 && space%2),alignment)+(int)(ascent*scale+0.5f);
        if(!fixed_baseline) {
            if(top+fit.top<0)top=-fit.top;
            if(top+fit.bottom>(int)height)top=(int)height-fit.bottom;
        }
    }
    font_tile *colors=NULL;
    font_rect ink = {0};
    float previous_error = 0;
    for (unsigned i = 0; i < (unsigned)count; ++i) {
        const uint8_t *record = fixed_baseline ? NULL : hinted_glyph(ttf, size, glyphs[i].index);
        const int origin = glyph_origin(&font, &glyphs[i], scale, record, &previous_error);
        if (i<16 && ((hidden_glyphs>>i)&1u))continue;
        const uint8_t *tile=NULL;
        if(glyphs[i].index<0) {
            if(left+origin>=(int)width || left+origin+(int)size<=0)continue;
            tile=emoji_lookup(-glyphs[i].index);
            if(tile) {
                font_tile *t=font_alloc(sizeof(*t),&memory);
                if(t) {
                    t->x=left+origin;
                    t->y=top-(int)(size*4/5);
                    t->edge=(int)size;
                    t->next=colors;
                    memcpy(t->bytes,tile,sizeof t->bytes);
                    colors=t;
                } else {
                    memory.failed=false;
                    tile=NULL;
                }
            }
            if(!tile)glyphs[i].index=stbtt_FindGlyphIndex(&font,'?');
        }
        if(!tile && stbtt_IsGlyphEmpty(&font,glyphs[i].index))continue;
        int w = 0, h = 0, x = 0, y = 0;
        uint8_t *bitmap = NULL;
        if(tile) {
            w=h=(int)size;
            y=-(int)(size*4/5);
        } else if (record) {
            x = (int8_t)record[0];
            y = (int8_t)record[1];
            w = record[2];
            h = record[3];
        } else {
            bitmap = stbtt_GetGlyphBitmap(&font, scale, scale, glyphs[i].index, &w, &h, &x, &y);
        }
        if (memory.failed) {
            font_free(bitmap, &memory);
            free_colors(colors);
            font_free(alpha, &memory);
            return -1;
        }
        if (!tile && !bitmap && !record) continue;
        x += left + origin;
        y += top;
        const int x0 = x < 0 ? 0 : x, y0 = y < 0 ? 0 : y;
        const int right = x + w;
        const int x1 = right < (int)width ? right : (int)width;
        const int y1 = y + h < (int)height ? y + h : (int)height;
        if (x0 < x1 && y0 < y1) {
            ink = font_rect_union(ink, (font_rect){x0, y0, x1, y1});
            for (int row = y0; row < y1; ++row) {
                uint8_t *dst = alpha + row * width + x0;
                for (int col = 0; col < x1 - x0; ++col) {
                    const int column = x0 - x + col;
                    if(tile) {
                        unsigned index=font_palette_index(tile,column,row-y,w);
                        if(tile[32+index]>dst[col])dst[col]=tile[32+index];
                        continue;
                    }
                    const unsigned pixel = (row - y) * w + column;
                    const uint8_t coverage = record ? hinted_coverage(record, pixel) * 17 : bitmap[pixel];
                    if (coverage > dst[col]) dst[col] = coverage;
                }
            }
        }
        font_free(bitmap, &memory);
    }
    *mask = (font_mask){width, height, size, alpha, memory.peak, ink,colors};
    return 0;
}

int font_fit_render(font_mask *mask, const unsigned char *ttf, const char *text,
                    unsigned width, unsigned height) {
    return render(mask, ttf, text, width, height, 0, FONT_ALIGN_CENTER, false, 0, false, false);
}

int font_fit_render_left(font_mask *mask, const unsigned char *ttf, const char *text,
                         unsigned width, unsigned height, unsigned max_size) {
    return render(mask, ttf, text, width, height, max_size, FONT_ALIGN_LEFT, false, 0, false, false);
}

int font_fit_render_size(font_mask *mask, const unsigned char *ttf, const char *text,
                         unsigned width, unsigned height, unsigned size) {
    return render(mask, ttf, text, width, height, size, FONT_ALIGN_CENTER, size != 0, 0, false, false);
}

int font_fit_render_size_left(font_mask *mask, const unsigned char *ttf, const char *text,
                              unsigned width, unsigned height, unsigned size) {
    return render(mask, ttf, text, width, height, size, FONT_ALIGN_LEFT, size != 0, 0, false, false);
}

int font_fit_render_size_aligned(font_mask *mask, const unsigned char *ttf, const char *text,
                                 unsigned width, unsigned height, unsigned size, font_alignment alignment) {
    return render(mask, ttf, text, width, height, size, alignment, size != 0, 0, false, false);
}

int font_fit_render_clock(font_mask *mask, const unsigned char *ttf, const char *text,
                          unsigned width, unsigned height, unsigned size, font_alignment alignment,
                          uint16_t hidden_glyphs) {
    return render(mask, ttf, text, width, height, size, alignment, size != 0, hidden_glyphs, false, false);
}

void font_mask_release(font_mask *mask) {
    free_colors(mask->colors);
    mask->colors=NULL;
    font_free(mask->alpha, NULL);
    mask->alpha = NULL;
}

int font_fit_render_scroll(font_mask *mask, const unsigned char *ttf, const char *text,
                           unsigned width, unsigned height, unsigned size, font_alignment alignment) {
    return render(mask, ttf, text, width, height, size, alignment, size != 0, 0, true, false);
}


static bool line_fits(const stbtt_fontinfo *font,const char *text,unsigned width,unsigned size) {
    glyph glyphs[MAX_TEXT_GLYPHS];
    const int count=collect_glyphs(font,text,glyphs);
    if(count<0)return false;
    const bounds ink=measure(font,glyphs,(unsigned)count,stbtt_ScaleForPixelHeight(font,size),size,false);
    return ink.right-ink.left<=(int)width;
}

static int render_one_label(font_mask *mask,const unsigned char *ttf,const char *text,unsigned width,
                            unsigned height,unsigned size,font_alignment alignment,unsigned single_line_height,bool fixed) {
    if(!single_line_height || single_line_height>=height)
        return render(mask,ttf,text,width,height,size,alignment,fixed,0,false,fixed);
    font_mask line={0};
    if(render(&line,ttf,text,width,single_line_height,size,alignment,fixed,0,false,fixed)!=0)return -1;
    font_memory memory={0};
    uint8_t *alpha=font_alloc(width*height,&memory);
    if(alpha) {
        memcpy(alpha,line.alpha,width*line.height);
        memset(alpha+width*line.height,0,width*(height-line.height));
        *mask=(font_mask){width,height,line.pixel_height,alpha,memory.peak+line.peak_bytes,line.ink,NULL};
        move_colors(mask,&line,0);
    }
    font_mask_release(&line);
    return alpha ? 0 : -1;
}

// Move to the first complete character or emoji ending at or after the target.
static size_t boundary_at(const char *text,size_t length,size_t target,bool before) {
    const uint8_t *base=(const uint8_t *)text,*p=base;
    while((size_t)(p-base)<target) {
        size_t last=p-base;
        if(!emoji_match(&p,base+length) && display_next(&p,base+length)<0)++p;
        if(before && (size_t)(p-base)>target)return last;
    }
    return p-base;
}

static void truncate_label(char out[MAX_TEXT_GLYPHS+sizeof("…")],const stbtt_fontinfo *font,
                           const char *text,unsigned width,unsigned size) {
    size_t end=strlen(text);
    while(end) {
        size_t word=end;
        while(word && text[word-1]!=' ')--word;
        if(!word)break;
        end=word-1;
        while(end && text[end-1]==' ')--end;
        memcpy(out,text,end);
        memcpy(out+end,"…",sizeof("…"));
        if(line_fits(font,out,width,size))return;
    }
    end=strlen(text);
    while(end) {
        end=boundary_at(text,end,end-1,true);
        memcpy(out,text,end);
        memcpy(out+end,"…",sizeof("…"));
        if(line_fits(font,out,width,size))return;
    }
    strcpy(out,"…");
}

static int render_two_lines(font_mask *mask,const unsigned char *ttf,const char *text,
                           unsigned width,unsigned height,unsigned size,font_alignment alignment,unsigned single_line_height,bool truncate,bool fixed) {
    *mask=(font_mask){0};
    if(width<8 || width>MAX_BOX_WIDTH || height<16 || height>MAX_BOX_HEIGHT || !size)return -1;
    stbtt_fontinfo font={0};
    if(!stbtt_InitFont(&font,ttf,0))return -1;
    const unsigned available=width-5;
    const size_t length=strlen(text);
    char first[MAX_TEXT_GLYPHS+1];
    // Keep a label intact if a small reduction is enough to fit it on one line.
    const unsigned single_line_size=!fixed&&size>3?size-3:size;
    if(length>=sizeof(first) || line_fits(&font,text,available,single_line_size))
        return render_one_label(mask,ttf,text,width,height,size,alignment,single_line_height,fixed);
    size_t split=0;
    const char *second=NULL;
    const unsigned minimum=!fixed&&size>4?size-4:size;
    for(;size>=minimum;--size) {
        size_t fitting=0,boundary=0;
        for(size_t end=1;end<length;++end) {
            end=boundary_at(text,length,end,false);
            if(end==length)break;
            memcpy(first,text,end);
            first[end]=0;
            if(!line_fits(&font,first,available,size))break;
            fitting=end;
            if(text[end]==' ' || text[end-1]=='-')boundary=end;
        }
        split=boundary?boundary:fitting;
        if(!split)continue;
        second=text+split;
        while(*second==' ')++second;
        if(line_fits(&font,second,available,size) || size==minimum)break;
    }
    if(!second || !split)return render_one_label(mask,ttf,text,width,height,minimum,alignment,single_line_height,fixed);
    memcpy(first,text,split);
    first[split]=0;
    font_mask top={0},bottom={0};
    char shortened[MAX_TEXT_GLYPHS+sizeof("…")];
    if(truncate && !line_fits(&font,second,available,size)) {
        truncate_label(shortened,&font,second,available,size);
        second=shortened;
    }
    const unsigned row=height/2;
    if(render(&top,ttf,first,width,row,size,alignment,fixed,0,false,fixed)!=0)return -1;
    if(render(&bottom,ttf,second,width,height-row,size,alignment,fixed,0,false,fixed)!=0) {
        font_mask_release(&top);
        return -1;
    }
    font_memory memory={0};
    uint8_t *alpha=font_alloc(width*height,&memory);
    if(alpha) {
        memcpy(alpha,top.alpha,width*row);
        memcpy(alpha+width*row,bottom.alpha,width*(height-row));
        font_rect ink=bottom.ink;
        if(ink.top!=ink.bottom) { ink.top+=row; ink.bottom+=row; }
        *mask=(font_mask){width,height,top.pixel_height,alpha,
                          memory.peak+top.peak_bytes+bottom.peak_bytes,font_rect_union(top.ink,ink),NULL};
        move_colors(mask,&top,0);
        move_colors(mask,&bottom,row);
    }
    font_mask_release(&top);
    font_mask_release(&bottom);
    return alpha ? 0 : -1;
}

int font_fit_render_two_lines(font_mask *mask,const unsigned char *ttf,const char *text,
                              unsigned width,unsigned height,unsigned size,font_alignment alignment) {
    return render_two_lines(mask,ttf,text,width,height,size,alignment,0,false,false);
}

int font_fit_render_button_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                 unsigned width,unsigned height,unsigned size,unsigned single_line_height,bool truncate) {
    return render_two_lines(mask,ttf,text,width,height,size,FONT_ALIGN_CENTER,
                            single_line_height?single_line_height:height/2,truncate,false);
}

// Fits a left-aligned overview label and marks any omitted text with an ellipsis.
int font_fit_render_overview_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                   unsigned width,unsigned height,unsigned size) {
    return render_two_lines(mask,ttf,text,width,height,size,FONT_ALIGN_LEFT,height/2,true,false);
}

// Fits an incident label in two fixed rows without reducing its size or moving its baseline.
int font_fit_render_incident_label(font_mask *mask,const unsigned char *ttf,const char *text,
                                   unsigned width,unsigned height,unsigned size,font_alignment alignment) {
    return render_two_lines(mask,ttf,text,width,height,size,alignment,height/2,true,true);
}

// Measure a candidate line with the same hints used for rasterization.
static bool fits_row(const stbtt_fontinfo *font,const char *line,unsigned width,unsigned size) {
    glyph glyphs[MAX_TEXT_GLYPHS];
    const int count=collect_glyphs(font,line,glyphs);
    if(count<0)return false;
    const bounds ink=measure(font,glyphs,count,stbtt_ScaleForPixelHeight(font,size),size,true);
    return ink.right-ink.left<=(int)width && ink.bottom-ink.top<=(int)size;
}

// Find the longest UTF-8 prefix that fits, optionally reserving the ellipsis.
static size_t fitting_prefix(const stbtt_fontinfo *font,const char *text,size_t length,
                             unsigned width,unsigned size,char *out,bool dots) {
    size_t low=0,high=length;
    while(low<high) {
        size_t mid=(low+high+1)/2;
        mid=boundary_at(text,length,mid,false);
        memcpy(out,text,mid);
        strcpy(out+mid,dots?"…":"");
        if(fits_row(font,out,width,size))low=mid;
        else high=mid-1;
        high=boundary_at(text,length,high,true);
    }
    return low;
}

// Store row boundaries only. All candidates share one bounded scratch buffer.
typedef struct {
    uint8_t start[MAX_TEXT_GLYPHS+1],length[MAX_TEXT_GLYPHS+1];
    unsigned count;
    bool dots;
} text_rows;

// Prefer spaces, then split an oversized word at a code point boundary.
static bool arrange_rows(const stbtt_fontinfo *font,const char *text,unsigned width,unsigned height,
                         unsigned size,unsigned limit,text_rows *rows,char *scratch) {
    unsigned capacity=height/size;
    if(!capacity)capacity=1;
    if(limit && capacity>limit)capacity=limit;
    rows->count=0;
    rows->dots=false;
    const char *p=text;
    for(;;) {
        const unsigned row=rows->count++;
        rows->start[row]=p-text;
        const size_t length=strcspn(p,"\n");
        size_t n=fitting_prefix(font,p,length,width,size,scratch,false);
        if(n==length && !p[n]) {
            rows->length[row]=n;
            return true;
        }
        if(rows->count==capacity || (!n && length)) {
            rows->dots=true;
            rows->length[row]=fitting_prefix(font,p,n,width,size,scratch,true);
            return false;
        }
        if(n<length && p[n]!=' ') {
            size_t boundary=n;
            while(boundary && p[boundary]!=' ')--boundary;
            if(boundary)n=boundary;
        }
        rows->length[row]=n;
        p+=n;
        if(n==length)++p;
        else while(*p==' ')++p;
        if(n<length && !*p)return true;
    }
}

// Use one size for all lines and rasterize only the winning layout.
int font_fit_layout(font_mask *mask,const unsigned char *ttf,const char *text,unsigned width,
                    unsigned height,unsigned size,font_alignment alignment,uint16_t fit) {
    *mask=(font_mask){0};
    if(!width || !height || width>MAX_BOX_WIDTH || height>MAX_BOX_HEIGHT ||
       !fit || strlen(text)>MAX_TEXT_GLYPHS)return -1;
    stbtt_fontinfo font={0};
    if(!stbtt_InitFont(&font,ttf,0))return -1;
    const unsigned mode=fit&3,limit=mode==1||mode==2?(fit>>2)&7:1;
    const unsigned available=width>4?width-4:width;
    if(!size)size=limit==1?height:(height>24?24:height);
    unsigned low=fit>>5;
    if(!low || low>size || mode==1 || mode==3)low=size;
    unsigned high=size<height?size:height;
    if(low>high)low=high;
    text_rows rows;
    char scratch[MAX_TEXT_GLYPHS+sizeof("…")];
    while(low<high) {
        const unsigned mid=(low+high+1)/2;
        if(arrange_rows(&font,text,available,height,mid,limit,&rows,scratch))low=mid;
        else high=mid-1;
    }
    size=low;
    arrange_rows(&font,text,available,height,size,limit,&rows,scratch);
    // Avoid a second mask for the common single-line case.
    if(rows.count==1) {
        memcpy(scratch,text,rows.length[0]);
        strcpy(scratch+rows.length[0],rows.dots?"…":"");
        return render(mask,ttf,scratch,width,height,size,alignment,true,0,false,false);
    }
    font_memory memory={0};
    uint8_t *alpha=font_alloc(width*height,&memory);
    if(!alpha)return -1;
    memset(alpha,0,width*height);
    *mask=(font_mask){width,height,size,alpha,memory.peak,{0},NULL};
    unsigned y=block_top((int)height-(int)(size*rows.count),alignment);
    for(unsigned i=0;i<rows.count;++i,y+=size) {
        const size_t n=rows.length[i];
        memcpy(scratch,text+rows.start[i],n);
        strcpy(scratch+n,rows.dots && i+1==rows.count?"…":"");
        if(!*scratch)continue;
        font_mask line={0};
        if(render(&line,ttf,scratch,width,size,size,alignment,true,0,false,false)!=0) {
            font_mask_release(mask);
            return -1;
        }
        memcpy(alpha+y*width,line.alpha,width*size);
        if(mask->peak_bytes<memory.live+line.peak_bytes)mask->peak_bytes=memory.live+line.peak_bytes;
        for(font_tile *t=line.colors;t;t=t->next)memory.live+=sizeof(*t)+sizeof(allocation_header);
        move_colors(mask,&line,y);
        if(line.ink.bottom>line.ink.top) {
            line.ink.top+=y;
            line.ink.bottom+=y;
            mask->ink=font_rect_union(mask->ink,line.ink);
        }
        font_mask_release(&line);
    }
    return 0;
}
