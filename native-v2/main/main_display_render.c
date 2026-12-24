#include "emoji_cache.h"
#include "media_art.h"
#include "panel_notifications.h"
#include "display_render_internal.h"

#include <ctype.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "clock_text.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "main_views.h"
#include "esp_log.h"
#include "main_scene.h"
#include "main_static_layer.h"
#include "panel_core.h"
#include "panel_design.h"
#include "panel_incidents.h"
#include "panel_pin.h"
#include "pixel_geometry.h"
#include "position_marker.h"
#include "rain_chart.h"
#include "range_chart.h"
#include "rgb565.h"
#include "text_scroll.h"
#include "texture_cache.h"

// Parses the existing clock format, including its optional seconds and suffix.
uint16_t display_clock_separator_mask(const char *text) { return clock_separator_mask(text); }

static bool main_clock_active;
static int64_t main_clock_last_phase;

// Interpolates between palette colors for the lighting view.
static panel_rgb lamp_mix(panel_rgb first, panel_rgb last, unsigned position, unsigned width) {
    return (panel_rgb){
        (first.red*(width-position)+last.red*position)/width,
        (first.green*(width-position)+last.green*position)/width,
        (first.blue*(width-position)+last.blue*position)/width,
    };
}

// Reads an optional RGB swatch from the active lamp value.
static panel_rgb lamp_hex_color(const char *value, panel_rgb fallback) {
    if (value[0]!='#' || strlen(value)!=7) return fallback;
    for (unsigned i=1;i<7;++i) if (!isxdigit((unsigned char)value[i])) return fallback;
    const unsigned rgb=strtoul(value+1,NULL,16);
    return (panel_rgb){rgb>>16,rgb>>8,rgb};
}

// Draws the lamp detail background into the current frame.
static void lamp_background_draw(uint16_t *frame, const main_object *o, panel_rgb tint) {
    const panel_rgb dark={9,18,23};
    const panel_rgb centre=lamp_mix(dark,tint,13,100);
    const int radius_x=o->width/2, radius_y=o->height*3/5;
    uint16_t shades[65];
    for (unsigned i=0;i<=64;++i) shades[i]=view_color(lamp_mix(centre,dark,i,64));
    uint16_t x_distance[MAIN_WIDTH];
    for (unsigned x=0;x<o->width;++x) {
        const int dx=(int)x-radius_x;
        x_distance[x]=dx*dx*64/(radius_x*radius_x);
    }
    for (unsigned y=0;y<o->height;++y) {
        const int dy=(int)y-radius_y;
        const unsigned y_distance=dy*dy*64/(radius_y*radius_y);
        for (unsigned x=0;x<o->width;++x) {
            const unsigned distance=y_distance+x_distance[x];
            frame[(o->y+y)*MAIN_WIDTH+o->x+x]=shades[distance<64?distance:64];
        }
    }
}

// Draws the configured lamp value or chart.
static void lamp_chart_draw(uint16_t *frame, const main_object *o) {
    const panel_rgb warm={255,179,105}, cool={170,213,255};
    if (o->size==MAIN_CHART_LAMP_BACKGROUND) {
        lamp_background_draw(frame,o,lamp_hex_color(o->text,warm));
        return;
    }
    const panel_rgb hues[]={{255,105,105},{255,255,114},{107,255,107},{107,255,255},
                           {105,105,255},{255,107,255},{255,105,105}};
    const bool swatch=o->size==MAIN_CHART_LAMP_SWATCH;
    const bool kelvin=o->size==MAIN_CHART_LAMP_TINT || (swatch && o->text[0]!='#');
    const long low=kelvin?2200:0, high=kelvin?6500:o->size==MAIN_CHART_LAMP_HUE?359:100;
    char *end;
    long value=strtol(o->text,&end,10);
    if (value<low) value=low;
    if (value>high) value=high;
    const unsigned position=(value-low)*(o->width-1)/(high-low);
    const unsigned mid=o->height/2;
    panel_rgb fill=kelvin?lamp_mix(warm,cool,value-low,high-low):o->color;
    if (swatch && !kelvin) fill=lamp_hex_color(o->text,fill);
    for (unsigned x=0;x<o->width;++x) {
        panel_rgb column=fill;
        if (o->size==MAIN_CHART_LAMP_HUE) {
            const unsigned phase=x*600/o->width;
            column=lamp_mix(hues[phase/100],hues[phase/100+1],phase%100,100);
        } else if (o->size==MAIN_CHART_LAMP_TINT) {
            column=lamp_mix(warm,cool,x,o->width-1);
        } else if (o->size==MAIN_CHART_LAMP_SATURATION) {
            column=lamp_mix((panel_rgb){184,184,184},fill,x,o->width-1);
        } else if (!swatch && x>position) column=(panel_rgb){51,69,78};
        for (unsigned y=0;y<o->height;++y) {
            const int dx=(int)x-(int)(swatch?o->width/2:position), dy=(int)y-(int)mid;
            if (!swatch && end!=o->text && dx*dx+dy*dy<=36)
                frame[(o->y+y)*MAIN_WIDTH+o->x+x]=0xffff;
            else if (swatch ? dx*dx+dy*dy<=(int)(mid*mid) : (dy>=-3 && dy<=3))
                frame[(o->y+y)*MAIN_WIDTH+o->x+x]=view_color(column);
        }
    }
}

// Fills a bar according to its percentage text.
static void draw_level_fill(uint16_t *frame,const main_object *o,uint16_t color) {
    if (o->text[0]<'0' || o->text[0]>'9') return;
    char *suffix;
    const unsigned long level=strtoul(o->text,&suffix,10);
    if (level>100 || strcmp(suffix,"%")) return;
    const unsigned width=(o->width*level+50)/100;
    for (unsigned y=0; y<o->height; ++y)
        for (unsigned x=0; x<width; ++x)
            frame[(o->y+y)*MAIN_WIDTH+o->x+x]=color;
}

// Draws the five volume arcs for the current level.
static void draw_volume_waves(uint16_t *frame,const main_object *o) {
    char *suffix;
    const long percent=strtol(o->text,&suffix,10);
    const unsigned lit=(suffix!=o->text && !strcmp(suffix,"%") && percent>=0 && percent<=100) ?
                       (unsigned)(percent+19)/20 : 0;
    const float step=fminf(o->width,o->height)/11.0f, half_stroke=step*.285f;
    const uint16_t on=view_color(o->color), off=view_color((panel_rgb){52,67,77});
    for (unsigned wave=0;wave<5;++wave) {
        // Same quadratic arcs and spacing as the Luidsprekergolven layout in Studio.
        const float start=o->width*.5f+((int)wave-2)*step*1.8f;
        const float reach=(wave+2)*step*.65f;
        const uint16_t color=wave<lit?on:off;
        for (unsigned y=0;y<o->height;++y) {
            const float delta=fabsf(y+.5f-o->height*.5f);
            const float t=fminf(delta/reach,1.0f);
            const float curve=start+reach*.5f*(1-t*t);
            const float dy=delta>reach?delta-reach:0;
            const float spread=half_stroke+.5f;
            const int first=(int)floorf(curve-spread), last=(int)ceilf(curve+spread);
            for (int x=first;x<=last;++x) {
                if (x<0 || x>=o->width) continue;
                const float dx=x+.5f-curve;
                const float distance=dy>0?sqrtf(dx*dx+dy*dy):fabsf(dx)/sqrtf(1+t*t);
                const float alpha=fminf(1,fmaxf(0,spread-distance));
                uint16_t *pixel=frame+(o->y+y)*MAIN_WIDTH+o->x+x;
                *pixel=blend_rgb565(color,*pixel,(uint8_t)(alpha*255+.5f));
            }
        }
    }
}

// Audio context IDs 4 through 6 are title, artist and the alternate source label.
static struct {
    main_object object;
    font_mask mask;
    int64_t started;
    unsigned drawn_offset;
} audio_titles[3];
static uint16_t *audio_title_pixels;
static size_t audio_title_capacity;

// Releases title masks and scratch pixels no longer used.
static void keep_audio_titles(unsigned active) {
    for (unsigned i=0; i<3; ++i)
        if (!(active & (1u<<i))) font_mask_release(&audio_titles[i].mask);
    if (!active) {
        free(audio_title_pixels);
        audio_title_pixels=NULL;
        audio_title_capacity=0;
    }
}

// Keep downloadable glyphs out of baked layers so a reply can repaint them.
static bool has_emoji(const char *text) {
    const uint8_t *p=(const uint8_t *)text,*end=p+strlen(text);
    while(p<end) {
        if(emoji_match(&p,end))return true;
        ++p;
    }
    return false;
}

// Preserve scroll position while repainting a newly arrived tile.
static const font_mask *audio_title_mask(const main_object *object, text_job *job, int64_t now) {
    const unsigned i=object->audio_title-1;
    const main_object *old=&audio_titles[i].object;
    const bool same=audio_titles[i].mask.alpha && old->value_id==object->value_id &&
        old->x==object->x && old->y==object->y && old->width==object->width && old->height==object->height &&
        old->font_family==object->font_family && old->size==object->size &&
        old->text_alignment==object->text_alignment && !strcmp(old->text,object->text);
    if (same && !has_emoji(object->text)) {
        audio_titles[i].object.color=object->color;
        return &audio_titles[i].mask;
    }
    font_mask_release(&audio_titles[i].mask);
    job->scroll=true;
    const text_result result=display_render_text(job);
    job->scroll=false;
    if (result.error!=ESP_OK) return NULL;
    audio_titles[i].object=*object;
    audio_titles[i].mask=result.mask;
    if(!same)audio_titles[i].started=now;
    return &audio_titles[i].mask;
}

// Presents only changed portions of scrolling audio labels.
static void tick_audio_titles(int slot) {
    if (slot<0 || !main_views_active()) return;
    const int64_t now=esp_timer_get_time();
    const uint16_t background=view_color(main_views_background());
    for (unsigned i=0; i<3; ++i) {
        const main_object *o=&audio_titles[i].object;
        const font_mask *mask=&audio_titles[i].mask;
        if (!mask->alpha || mask->width<=o->width || mask->ink.top>=mask->ink.bottom) continue;
        const unsigned offset=text_scroll_offset(mask->width,o->width,now-audio_titles[i].started);
        if (offset==audio_titles[i].drawn_offset) continue;
        const unsigned height=mask->ink.bottom-mask->ink.top;
        const size_t needed=o->width*height;
        if (needed>audio_title_capacity) {
            uint16_t *buffer=heap_caps_malloc(needed*sizeof(*buffer),MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
            if (!buffer) return;
            free(audio_title_pixels);
            audio_title_pixels=buffer;
            audio_title_capacity=needed;
        }
        const uint16_t foreground=view_color(o->color);
        for (unsigned y=0; y<height; ++y)
            for (unsigned x=0; x<o->width; ++x)
                audio_title_pixels[y*o->width+x]=blend_rgb565(scroll_color(mask,x,y+mask->ink.top,offset,foreground),background,
                    text_scroll_alpha(mask,x,y+mask->ink.top,offset));
        const text_box box={.x=o->x,.y=o->y+mask->ink.top,.width=o->width,.height=height};
        const font_mask dimensions={.width=o->width,.height=height};
        if (!display_bus_acquire()) return;
        const esp_err_t error=display_region_update(slot,-1,&box,&dimensions,full_box(&box),audio_title_pixels,false,false);
        display_bus_release();
        if (error==ESP_OK) audio_titles[i].drawn_offset=offset;
    }
}

// Draws the optional underline with its configured color.
static void draw_main_underline(uint16_t *frame, const main_object *object, uint16_t text_color) {
    if (!object->underline) return;
    const uint16_t color = object->has_underline_color ? view_color(object->underline_color) : text_color;
    uint16_t *line = frame + object->underline_y * MAIN_WIDTH + object->underline_x;
    for (unsigned x = 0; x < object->underline_width; ++x) line[x] = color;
}

// Builds the normal text job for a main-screen object.
static text_job main_text_job(const main_object *object, uint16_t color, uint16_t hidden_glyphs, bool wrap) {
    return (text_job){
        .box = {object->x, object->y, object->width, object->height, object->text, color, 0},
        .text_fit=object->text_fit, .size = object->size, .font_family = object->font_family,
        .alignment = object->text_alignment ? object->text_alignment : FONT_ALIGN_LEFT,
        .hidden_glyphs = hidden_glyphs, .wrap = wrap,
        .incident_label = object->type == INCIDENT_TILE_NAME || object->type == INCIDENT_DEVICE_NAME,
    };
}

// Draws a non-scrolling label, including its inline icon and underline.
static esp_err_t draw_main_text(uint16_t *frame, const main_object *object, const text_job *job) {
    esp_err_t error = ESP_OK;
    if (object->text_icon.position) {
        error = display_compose_text_with_icon(frame, (font_rect){0, 0, MAIN_WIDTH, MAIN_HEIGHT}, *job, object->text_icon);
    } else if (object->text[0]) {
        text_result result = display_render_text(job);
        error = result.error;
        if (error == ESP_OK) {
            const font_mask *mask = &result.mask;
            for (unsigned y = mask->ink.top; y < mask->ink.bottom; ++y)
                for (unsigned x = mask->ink.left; x < mask->ink.right; ++x) {
                    uint16_t *pixel = frame + (object->y + y) * MAIN_WIDTH + object->x + x;
                    *pixel = blend_rgb565(font_color(mask,y*mask->width+x,job->box.foreground), *pixel, mask->alpha[y * mask->width + x]);
                }
        }
        font_mask_release(&result.mask);
    }
    if (error == ESP_OK) draw_main_underline(frame, object, job->box.foreground);
    return error;
}

// Composes a main-screen image or icon using the normal asset and clipping rules.
static esp_err_t draw_main_media(uint16_t *frame, const main_object *object) {
    const view_object media = {
        .type = object->type == SHARED_MEDIA_ICON ? VIEW_OBJECT_ICON : VIEW_OBJECT_IMAGE,
        .asset = object->icon, .size = object->size, .x = object->x, .y = object->y,
        .width = object->width, .height = object->height, .color = object->color,
    };
    return display_compose_media(frame, (font_rect){0, 0, MAIN_WIDTH, MAIN_HEIGHT}, &media, 0);
}

enum { MAIN_STATIC_SLOTS = 8, MAIN_STATIC_MIN_OBJECTS = 2 };

typedef struct {
    uint16_t *pixels;
    main_static_mask baked;
    uint8_t page;
    unsigned count;
    uint16_t background;
} main_static_layer;

typedef struct {
    const uint8_t *start, *end;
} main_static_record_span;

static struct {
    uint32_t token;
    unsigned next_page, cached, planned, drawn;
    int64_t build_us;
    main_static_layer layers[MAIN_STATIC_SLOTS];
    main_static_plan plan;
    main_static_record_span records[MAIN_STATIC_OBJECTS];
} static_pages;

// Invalidates completed layers and any borrowed records after a design change.
static void reset_static_pages(uint32_t token) {
    for (unsigned i = 0; i < MAIN_STATIC_SLOTS; ++i) free(static_pages.layers[i].pixels);
    memset(&static_pages, 0, sizeof(static_pages));
    static_pages.token = token;
    static_pages.next_page = 1;
}

// Plans local records first and then the visible part of the shared layer.
static bool plan_static_records(const uint8_t *wire, size_t size, uint8_t page, bool shared) {
    if (!wire) return true;
    const uint8_t *cursor = main_view_format_objects(wire), *end = wire + size;
    for (unsigned i = 0; i < main_view_format_count(wire); ++i) {
        const bool visible = !shared || (main_view_format_read_mask(wire, &cursor) & (UINT64_C(1) << (page - 1)));
        const uint8_t *start = cursor;
        main_object object;
        uint32_t image_refs = 0;
        if (!main_view_format_read_object(&cursor, end, &object, NULL, &image_refs)) return false;
        if (visible && main_static_add(&static_pages.plan, main_static_record(start) && !has_emoji(object.text), main_static_bounds(&object)))
            static_pages.records[static_pages.planned++] = (main_static_record_span){start, cursor};
    }
    return true;
}

// Caches ordinary placed pages in bounded PSRAM, one object per idle supervisor iteration.
void main_display_prepare_static_tick(void) {
    const uint32_t token = panel_design_token();
    if (!token && !static_pages.token) return;
    if (static_pages.token != token) reset_static_pages(token);
    if (!token || static_pages.cached == MAIN_STATIC_SLOTS) return;

    main_static_layer *layer = &static_pages.layers[static_pages.cached];
    const int64_t started = esp_timer_get_time();
    if (!layer->pixels) {
        if (static_pages.next_page > panel_core_config()->count) return;
        const uint8_t page = static_pages.next_page++;
        size_t local_size = 0, shared_size = 0;
        const uint8_t *local = panel_design_record(DESIGN_MAIN, page, 0, &local_size);
        const uint8_t *shared = panel_design_record(DESIGN_MAIN, 0, 0, &shared_size);
        static_pages.plan = (main_static_plan){0};
        static_pages.planned = static_pages.drawn = 0;
        if (!plan_static_records(local, local_size, page, false) ||
            !plan_static_records(shared, shared_size, page, true) ||
            static_pages.planned < MAIN_STATIC_MIN_OBJECTS) return;
        layer->pixels = heap_caps_malloc(MAIN_WIDTH * MAIN_HEIGHT * sizeof(*layer->pixels),
                                        MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (!layer->pixels) {
            static_pages.next_page = PANEL_MAX_PAGES + 1;
            return;
        }
        layer->page = page;
        layer->background = local ? view_color(main_view_format_background(local)) : 0;
        for (unsigned i = 0; i < MAIN_WIDTH * MAIN_HEIGHT; ++i) layer->pixels[i] = layer->background;
        static_pages.build_us = esp_timer_get_time() - started;
        return;
    }

    main_static_record_span record = static_pages.records[static_pages.drawn];
    main_object object;
    uint32_t image_refs = 0;
    esp_err_t error = ESP_ERR_INVALID_STATE;
    if (main_view_format_read_object(&record.start, record.end, &object, NULL, &image_refs)) {
        if (object.type == SHARED_MEDIA_TEXT) {
            const text_job job = main_text_job(&object, view_color(object.color), 0, false);
            error = draw_main_text(layer->pixels, &object, &job);
        } else error = draw_main_media(layer->pixels, &object);
    }
    if (error != ESP_OK) {
        free(layer->pixels);
        layer->pixels = NULL;
        return;
    }
    static_pages.build_us += esp_timer_get_time() - started;
    if (++static_pages.drawn == static_pages.planned) {
        layer->baked = static_pages.plan.baked;
        layer->count = static_pages.planned;
        ++static_pages.cached;
        ESP_LOGI("display", "P%02u static ready objects=%u bytes=%u build_us=%lld", layer->page,
                 layer->count, (unsigned)(MAIN_WIDTH * MAIN_HEIGHT * sizeof(*layer->pixels)),
                 (long long)static_pages.build_us);
    }
}

// Borrows a complete static layer for the exact active base view and background.
static const main_static_layer *find_static_layer(uint16_t background) {
    const uint8_t page = main_views_base_page();
    if (!page || static_pages.token != panel_design_token()) return NULL;
    for (unsigned i = 0; i < static_pages.cached; ++i) {
        const main_static_layer *layer = &static_pages.layers[i];
        if (layer->page == page && layer->background == background) return layer;
    }
    return NULL;
}

static main_scene *scene_buffers;
static unsigned presented_scene;
static bool scene_presented;

// Resolves drawing inputs once, reusing them also for composition on a cache miss.
static main_scene *prepare_main_scene(int slot, unsigned ordinary_count, uint16_t background,
    bool hide_clock, bool show_sync, const main_object *incident_objects, unsigned incident_count,
    const char **reason) {
    const unsigned object_count = ordinary_count + incident_count;
    const uint32_t token = panel_design_token();
    *reason = "baseline";
    if (!token || object_count > MAIN_SCENE_OBJECTS) return NULL;
    if (!scene_buffers)
        scene_buffers = heap_caps_malloc(2 * sizeof(*scene_buffers), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    *reason = "memory";
    if (!scene_buffers) return NULL;

    main_scene *scene = &scene_buffers[presented_scene ^ 1u];
    scene->token = token;
    scene->display_revision = display_main_write_revision();
    scene->slot = slot;
    scene->background = background;
    scene->clock_hidden = false;
    scene->sync_icon = show_sync;
    scene->count = 0;
    for (unsigned i = 0; i < object_count; ++i) {
        main_object *object = &scene->objects[scene->count];
        *reason = "object";
        if (i >= ordinary_count) *object = incident_objects[i - ordinary_count];
        else if (!main_views_object(i, object)) return NULL;
        if (!main_scene_object_supported(object)) return NULL;
        if (object->type == SHARED_MEDIA_HIDDEN ||
            (object->type == SHARED_MEDIA_TEXT && !object->text[0] && !object->underline))
            continue;
        if (hide_clock && object->clock_blink && display_clock_separator_mask(object->text))
            scene->clock_hidden = true;
        scene->source_index[scene->count++] = i;
    }
    *reason = "first-frame";
    return scene;
}

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Reports a cache miss without exposing displayed text or other live values.
static const char *main_scene_miss(const main_scene *before, const main_scene *after) {
    if (before->token != after->token || before->slot != after->slot ||
        before->display_revision != after->display_revision) return "display";
    if (before->background != after->background || before->count != after->count) return "layout";
    if (before->clock_hidden != after->clock_hidden) return "clock";
    if (before->sync_icon != after->sync_icon) return "sync";
    return "content";
}

#endif

// Only the visible view needs animation state. Source indices include local and shared objects.
static struct {
    struct { ring_motion fill, goal; } *motion;
    unsigned page, view, frames;
    uint32_t token, started;
    bool moving, visible, entering;
} rings;

// Reset progress on entry or design replacement. Never replay a completed animation on a value refresh.
static void reset_rings(void) {
    if (rings.motion) memset(rings.motion,0,MAIN_STATIC_OBJECTS*sizeof(*rings.motion));
    rings.moving=false;
    rings.entering=false;
    rings.frames=0;
}

// Keep the final reading visible even when the optional animation state cannot be allocated.
static void draw_ring(uint16_t *frame,const main_object *o,unsigned index,uint32_t now,bool *moving) {
    const int target=ring_position(o->text);
    if (!rings.motion && o->ring.duration_ms)
        rings.motion=heap_caps_calloc(MAIN_STATIC_OBJECTS,sizeof(*rings.motion),MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    ring_style style=o->ring;
    unsigned position=target<0?0:target;
    if (rings.motion && index<MAIN_STATIC_OBJECTS) {
        if (rings.entering)
            rings.motion[index].fill.started=ring_entry_start(rings.started,now);
        position=ring_step(&rings.motion[index].fill,style.duration_ms,now,target,moving);
        style.goal=ring_goal(&rings.motion[index].goal,style.duration_ms,now,style.goal,moving);
    }
    ring_draw(frame+o->y*MAIN_WIDTH+o->x,MAIN_WIDTH,o->width,o->height,style,position,view_color(o->color));
}

// Composes the active layout unless the same resolved scene is already on the display.
esp_err_t main_display_render_to(int slot, bool show_sync, bool full_frame, main_display_sink present) {
    const int64_t now=esp_timer_get_time();
    const int64_t phase = clock_blink_phase(now);
    bool has_clock = false;
    unsigned active_titles=0;
    const unsigned page=panel_core_page();
    const bool pin_active=panel_pin_active();
    const bool popup = !pin_active && panel_notifications_popup_order() != 0;
    const bool incident_page=!popup && panel_incidents_active(page);
    const bool exclusive = popup || pin_active || incident_page;
    static main_object incident_objects[INCIDENT_FRAME_OBJECTS];
    panel_rgb shade=main_views_background();
    const unsigned overlay_count = pin_active ? panel_pin_objects(incident_objects, &shade) :
        incident_page ? panel_incidents_objects(page, incident_objects, &shade) :
        panel_notifications_objects(incident_objects);
    const unsigned ordinary_count=exclusive?0:main_views_count();
    const uint16_t background = view_color(shade);
    unsigned art_edge, art_top;
    const uint8_t *art=exclusive ? NULL : main_views_artwork(&art_edge,&art_top);
    unsigned object_count = ordinary_count + overlay_count;
    main_scene *scene = NULL;
    const char *miss = "special-view";
    const unsigned art_page=main_media_status()?page:main_views_base_page();
    const bool live_art=!exclusive && media_art_target(art_page,0);
    if (!live_art && !full_frame && !pin_active && !incident_page && !art)
        scene = prepare_main_scene(slot, ordinary_count, background, phase % 2 != 0,
            show_sync, incident_objects, overlay_count, &miss);
    const unsigned view=main_views_view_generation();
    const uint32_t token=panel_design_token();
    const bool entered=rings.page!=page || rings.view!=view || rings.token!=token;
    if (entered && rings.visible) reset_rings();
    if (!rings.moving && !(entered && rings.visible) && scene && scene_presented && main_scene_equal(&scene_buffers[presented_scene], scene)) {
        main_clock_last_phase = phase;
        return ESP_OK;
    }
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    if (present != main_display_present) {
        if (scene && scene_presented) miss = main_scene_miss(&scene_buffers[presented_scene], scene);
        ESP_LOGI("display", "P%02u scene miss=%s", page, miss);
    }
#endif
    bool moving=false, ring_visible=false, marker_visible=false;
    if (scene) object_count = scene->count;
    scene_presented = false;

    uint16_t *frame = heap_caps_malloc(MAIN_WIDTH * MAIN_HEIGHT * sizeof(*frame),
                                      MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!frame) return ESP_ERR_NO_MEM;
    const main_static_layer *layer = (!art && !exclusive) ? find_static_layer(background) : NULL;
    if (layer) {
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const bool trace = present != main_display_present;
        const int64_t copy_start = trace ? esp_timer_get_time() : 0;
#endif
        memcpy(frame, layer->pixels, MAIN_WIDTH * MAIN_HEIGHT * sizeof(*frame));
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        if (trace)
            ESP_LOGI("display", "P%02u static hit source=P%02u objects=%u copy_us=%lld", page, layer->page,
                     layer->count, (long long)(esp_timer_get_time() - copy_start));
#endif
    } else
    for (unsigned i=0; i<MAIN_WIDTH*MAIN_HEIGHT; ++i) frame[i] = background;
    if (art && !incident_page && !pin_active) {
        const button_image image={art,art_edge,art_edge};
        const unsigned edge=FAVORITE_LARGE_ART_EDGE, left=pixel_center_offset(MAIN_WIDTH,edge);
        for (unsigned y=0;y<edge;++y)
            for (unsigned x=0;x<edge;++x)
                frame[(art_top+y)*MAIN_WIDTH+left+x]=display_image_pixel(&image,pixel_sample(x,art_edge,edge),pixel_sample(y,art_edge,edge),(panel_rgb){255,255,255});
    }
    esp_err_t error = ESP_OK;
    for (unsigned i=0; i<object_count && error==ESP_OK; ++i) {
        main_object o;
        const unsigned source_index = scene ? scene->source_index[i] : i;
        if (layer && source_index < ordinary_count && main_static_contains(&layer->baked, source_index)) continue;
        if (scene) o = scene->objects[i];
        else
        if(i>=ordinary_count)o=incident_objects[i-ordinary_count];
        else if (!main_views_object(i, &o)) { error = ESP_ERR_INVALID_STATE; break; }
        if (o.type == SHARED_MEDIA_HIDDEN || (o.type == SHARED_MEDIA_TEXT && !o.text[0] && !o.underline)) continue;
        const uint16_t color = view_color(o.color);
        if (pin_active && o.type == PANEL_PIN_SLOT) {
            const unsigned stroke = o.size == 1 ? 2 : 1, radius = 5;
            const uint16_t fill = o.size == 3 ? color : o.size == 2 ? blend_rgb565(color,background,42) : background;
            for (unsigned y=0;y<o.height;++y) for (unsigned x=0;x<o.width;++x) {
                const unsigned dx=x<o.width/2?x:o.width-1-x, dy=y<o.height/2?y:o.height-1-y;
                const int cx=(int)x-(int)o.width/2, cy=(int)y-(int)o.height/2;
                if (dx<radius && dy<radius && (radius-dx)*(radius-dx)+(radius-dy)*(radius-dy)>radius*radius) continue;
                const bool edge=dx<stroke || dy<stroke ||
                    (dx<radius && dy<radius && (radius-dx)*(radius-dx)+(radius-dy)*(radius-dy)>(radius-stroke)*(radius-stroke));
                frame[(o.y+y)*MAIN_WIDTH+o.x+x] = edge || (o.size==2 && cx*cx+cy*cy<=25) ? color : fill;
            }
            continue;
        }
        if(o.type==MAIN_OVERLAY_RECT) {
            for(unsigned y=0;y<o.height;++y) {
                const unsigned edge=y<o.height/2?y:o.height-1-y;
                const unsigned inset=edge<o.size?(o.size-edge+1)/2:0;
                for(unsigned x=inset;x<o.width-inset;++x)
                    frame[(o.y+y)*MAIN_WIDTH+o.x+x]=color;
            }
            continue;
        }
        if (o.type == 1 || o.type == INCIDENT_NAME || o.type == INCIDENT_TILE_NAME || o.type == INCIDENT_DEVICE_NAME) {
            const uint16_t separators = o.clock_blink ? display_clock_separator_mask(o.text) : 0;
            has_clock |= separators != 0;
            text_job job = main_text_job(&o, color, phase % 2 ? separators : 0,
                                               o.type == INCIDENT_NAME || (pin_active && i == 0));
            if (o.text_icon.position || !o.text[0]) {
                error = draw_main_text(frame, &o, &job);
                continue;
            }
            if (o.audio_title && !o.text_fit) {
                const font_mask *mask=audio_title_mask(&o,&job,now);
                if (mask) {
                    const unsigned i=o.audio_title-1;
                    active_titles|=1u<<i;
                    const unsigned offset=text_scroll_offset(mask->width,o.width,now-audio_titles[i].started);
                    audio_titles[i].drawn_offset=offset;
                    for (unsigned y=mask->ink.top; y<mask->ink.bottom; ++y)
                        for (unsigned x=0; x<o.width; ++x) {
                            uint16_t *pixel=frame+(o.y+y)*MAIN_WIDTH+o.x+x;
                            *pixel=blend_rgb565(scroll_color(mask,x,y,offset,color),*pixel,text_scroll_alpha(mask,x,y,offset));
                        }
                    draw_main_underline(frame, &o, color);
                    continue;
                }
            }
            error = draw_main_text(frame, &o, &job);
        } else if (o.type == MAIN_RAIN_CHART_TYPE) {
            if (o.size == MAIN_CHART_RING) {
                ring_visible=true;
                marker_visible |= o.ring.goal>0;
                draw_ring(frame,&o,source_index,(uint32_t)(now/1000),&moving);
            } else if (o.size == MAIN_CHART_LEVEL_FILL)
                draw_level_fill(frame,&o,color);
            else if (o.size == MAIN_CHART_DAY_MARKER)
                day_marker_draw(frame,MAIN_WIDTH,o.x,o.y,o.width,o.height,o.text,color);
            else if (o.size == MAIN_CHART_DAY_BARS)
                day_chart_draw(frame,MAIN_WIDTH,o.x,o.y,o.width,o.height,o.text,color,
                    view_color((panel_rgb){255,179,137}),view_color((panel_rgb){44,66,82}),
                    view_color((panel_rgb){130,151,165}));
            else if (o.size == MAIN_CHART_VOLUME_WAVES)
                draw_volume_waves(frame,&o);
            else if (o.size >= MAIN_CHART_LAMP_DIM)
                lamp_chart_draw(frame,&o);
            else if (o.size == MAIN_CHART_POSITION)
                position_marker_draw(frame,MAIN_WIDTH,o.x,o.y,o.width,o.height,o.text,color);
            else if (o.size == MAIN_CHART_RANGE)
                range_chart_draw(frame,MAIN_WIDTH,o.x,o.y,o.width,o.height,o.text,
                    view_color((panel_rgb){139,188,223}),color,view_color((panel_rgb){43,61,73}));
            else
                rain_chart_draw(frame,MAIN_WIDTH,o.x,o.y,o.width,o.height,o.text,color,
                    view_color((panel_rgb){44,66,82}),view_color((panel_rgb){138,156,170}));
        } else {
            error = draw_main_media(frame, &o);
        }
    }
    if (error == ESP_OK) {
        if(live_art && !overlay_count) media_art_draw(art_page,0,frame,MAIN_WIDTH);
        if (show_sync) {
            const bool sync_icon_drawn = display_compose_sync_icon(
                frame + SYNC_ICON_Y * MAIN_WIDTH + SYNC_ICON_X, MAIN_WIDTH);
            if (!sync_icon_drawn) scene = NULL;
        }
        error = present(slot, frame, full_frame);
    }
    free(frame);
    keep_audio_titles(active_titles);
    if (error == ESP_OK) {
        rings.page=page;
        rings.view=view;
        rings.token=token;
        if (rings.entering) rings.started=ring_entry_start(rings.started,(uint32_t)(now/1000));
        rings.entering=moving && (entered || !rings.visible);
        if (moving && !rings.moving) {
            // The first frame contains the empty track. Its transfer is not animation time.
            rings.started=(uint32_t)((rings.entering?esp_timer_get_time():now)/1000);
            rings.frames=0;
        }
        if (moving) ++rings.frames;
        else if (rings.moving && ring_visible)
            ESP_LOGI("ring","frames=%u elapsed_ms=%u marker=%d",rings.frames+1,(unsigned)((uint32_t)(now/1000)-rings.started),marker_visible);
        if (!ring_visible && rings.visible && !entered) reset_rings();
        rings.visible=ring_visible;
        rings.moving=moving;
        main_clock_active = has_clock;
        main_clock_last_phase = phase;
        if (scene) {
            scene->display_revision = display_main_write_revision();
            presented_scene ^= 1u;
            scene_presented = true;
        }
    }
    return error;
}

// Composes and synchronously presents the active main layout.
esp_err_t main_display_render(int slot, bool show_sync, bool full_frame) {
    return main_display_render_to(slot, show_sync, full_frame, main_display_present);
}

// Tick visible transitions without blocking input or requesting more controller readings.
void hardware_tick_main_clock(int slot, bool show_sync) {
    tick_audio_titles(slot);
    if (slot < 0 || !main_views_active()) return;
    if (rings.moving) {
        main_display_render(slot,show_sync,false);
        return;
    }
    if (!main_clock_active) return;
    const int64_t phase = clock_blink_phase(esp_timer_get_time());
    if (phase == main_clock_last_phase) return;
    // A failed transfer is retried on the next phase, not on every UI tick.
    main_clock_last_phase = phase;
    main_display_render(slot, show_sync, false);
}

// Stop live effects when the main layout is no longer visible.
void main_display_clear_audio_titles(void) { keep_audio_titles(0); if (rings.visible) reset_rings(); rings.visible=false; rings.page=0; }
