#pragma once

#include <string.h>

#include "emoji_cache.h"
#include "button_assets.h"
#include "main_views.h"
#include "panel_design.h"
#include "panel_incidents.h"

enum { MAIN_SCENE_OBJECTS = 2 * MAIN_VIEW_MAX + INCIDENT_FRAME_OBJECTS };

// Stores the resolved drawing inputs of an ordinary, fully presented main scene.
typedef struct {
    uint32_t token, display_revision;
    int slot;
    uint16_t background;
    bool clock_hidden, sync_icon;
    unsigned count;
    uint8_t source_index[MAIN_SCENE_OBJECTS];
    main_object objects[MAIN_SCENE_OBJECTS];
} main_scene;

// Compares RGB fields without relying on the representation of the surrounding object.
static inline bool main_scene_color_equal(panel_rgb a, panel_rgb b) {
    return a.red == b.red && a.green == b.green && a.blue == b.blue;
}

// Keep downloadable glyphs out of reusable scenes and baked layers so a reply can repaint them.
static inline bool main_scene_has_emoji(const char *text) {
    const uint8_t *p=(const uint8_t *)text,*end=p+strlen(text);
    while(p<end) {
        if(emoji_match(&p,end))return true;
        ++p;
    }
    return false;
}

// Limits reuse to objects whose appearance is determined by their resolved fields.
static inline bool main_scene_object_supported(const main_object *object) {
    switch (object->type) {
        case SHARED_MEDIA_HIDDEN:
        case MAIN_OVERLAY_RECT:
        case MAIN_RAIN_CHART_TYPE:
            return true;
        case SHARED_MEDIA_TEXT:
            return !object->audio_title && !main_scene_has_emoji(object->text) &&
                   (!object->text_icon.position || object->text_icon.asset < CUSTOM_ICON_BASE);
        case SHARED_MEDIA_ICON:
            return object->icon < CUSTOM_ICON_BASE;
        case SHARED_MEDIA_IMAGE:
            return object->icon < VIEW_IMAGE_COUNT;
        default:
            return false;
    }
}

// Compares only drawing inputs, independent of design object IDs and value bindings.
static inline bool main_scene_object_equal(const main_object *a, const main_object *b) {
    if (a->type != b->type || a->x != b->x || a->y != b->y ||
        a->width != b->width || a->height != b->height || a->size != b->size ||
        !main_scene_color_equal(a->color, b->color)) return false;
    switch (a->type) {
        case SHARED_MEDIA_ICON:
        case SHARED_MEDIA_IMAGE:
            return a->icon == b->icon;
        case MAIN_OVERLAY_RECT:
            return true;
        case MAIN_RAIN_CHART_TYPE:
            if (a->size==MAIN_CHART_RING && (a->ring.start!=b->ring.start || a->ring.sweep!=b->ring.sweep ||
                a->ring.thickness!=b->ring.thickness || a->ring.track!=b->ring.track ||
                a->ring.goal!=b->ring.goal || a->ring.gradient!=b->ring.gradient ||
                a->ring.duration_ms!=b->ring.duration_ms)) return false;
            return strcmp(a->text, b->text) == 0;
        case SHARED_MEDIA_TEXT:
            if (a->font_family != b->font_family || a->text_alignment != b->text_alignment ||
                a->clock_blink != b->clock_blink || a->underline != b->underline ||
                a->text_icon.position != b->text_icon.position || strcmp(a->text, b->text))
                return false;
            if (a->underline && (a->underline_x != b->underline_x ||
                a->underline_y != b->underline_y || a->underline_width != b->underline_width ||
                a->has_underline_color != b->has_underline_color ||
                (a->has_underline_color && !main_scene_color_equal(a->underline_color, b->underline_color))))
                return false;
            return !a->text_icon.position || (a->text_icon.asset == b->text_icon.asset &&
                   main_scene_color_equal(a->text_icon.color, b->text_icon.color));
        default:
            return false;
    }
}

// Proves scene equivalence only against the current physical display baseline.
static inline bool main_scene_equal(const main_scene *a, const main_scene *b) {
    if (!a->token || a->token != b->token || a->slot != b->slot ||
        a->display_revision != b->display_revision || a->background != b->background ||
        a->clock_hidden != b->clock_hidden || a->sync_icon != b->sync_icon || a->count != b->count) return false;
    for (unsigned index = 0; index < a->count; ++index)
        if (!main_scene_object_equal(&a->objects[index], &b->objects[index])) return false;
    return true;
}
