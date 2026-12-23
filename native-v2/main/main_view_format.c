#include "main_view_format.h"
#include "texture_cache.h"
#include "font_fit.h"
#include <string.h>

enum { MEDIA_GROUP_BADGE_TYPE = 0 };

// Decodes one object and uses the supplied live resolvers at the original decoding stages.
bool main_view_format_read_object(const uint8_t **cursor, const uint8_t *end, main_object *out,
    const main_view_value_resolver *values, uint32_t *references) {
    const uint8_t *p = *cursor;
    if (end - p < 16) return false;
    const bool inline_icon = (p[1] & SHARED_TEXT_ICON_FLAG) != 0;
    const unsigned size_word = main_view_format_u16(p+10);
    main_object o = {.id=p[0], .type=main_view_format_kind(p), .x=main_view_format_u16(p+2), .y=main_view_format_u16(p+4),
        .width=main_view_format_u16(p+6), .height=main_view_format_u16(p+8), .size=size_word & (0x3fff & ~(MAIN_UNDERLINE_COLOR_FLAG | MAIN_UNDERLINE_SPAN_FLAG)),
        .font_family=size_word >> 14, .color={p[12],p[13],p[14]}};
    if (o.font_family && o.type != 1 && o.type != 3 && o.type != 4) return false;
    o.clock_blink = o.type == MAIN_CLOCK_VALUE_TYPE;
    if (o.clock_blink) o.type = 3;
    o.text_alignment = (p[1] & SHARED_TEXT_ALIGN_MASK) >> SHARED_TEXT_ALIGN_SHIFT;
    // Size bits 10–11 extend text placement without growing the record.
    const unsigned vertical = (size_word >> 10) & 3;
    if (vertical) {
        if (vertical == 3 || (o.type != 1 && o.type != 3)) return false;
        o.size &= 0x3ff;
        o.text_alignment = (o.text_alignment ? o.text_alignment : FONT_ALIGN_LEFT) | (vertical << 2);
    }
    o.underline = (p[1] & MAIN_TEXT_UNDERLINE_FLAG) != 0;
    if ((o.text_alignment || o.underline) && o.type != 1 && o.type != 3) return false;
    o.has_underline_color = (size_word & MAIN_UNDERLINE_COLOR_FLAG) != 0;
    const bool underline_span = (size_word & MAIN_UNDERLINE_SPAN_FLAG) != 0;
    if ((o.has_underline_color || underline_span) && !o.underline) return false;
    if (inline_icon && o.type != 1 && o.type != MEDIA_GROUP_BADGE_TYPE) return false;
    if (!o.id || !o.width || !o.height || o.x + o.width > 320 || o.y + o.height > 240 || o.size > 320)
        return false;
    const bool scaled = p[1] & SHARED_SCALE_FLAG;
    p += 15;
    // The group live value is a membership bitmap followed by an optional :number.
    if (o.type == MEDIA_GROUP_BADGE_TYPE) {
        if (!inline_icon || scaled || !shared_value_read_id(&p,end,&o.value_id)) return false;
        if (!shared_value_read_text_icon(&p,end,&o.text_icon)) return false;
        if (values) values->group_badge(&o);
        else o.type = SHARED_MEDIA_HIDDEN;
        if (out) *out=o;
        *cursor=p;
        return true;
    }
    if (o.type == 3) {
        if (!shared_value_read_id(&p,end,&o.value_id)) return false;
        o.type = 1;
    }
    if (o.type == 1) {
        if (p==end) return false;
        const unsigned n = shared_text_length(&p,end,o.clock_blink?NULL:&o.text_fit);
        if (!n || n > MAIN_TEXT_MAX || end - p < n) return false;
        // Match the existing European-text renderer: valid BMP UTF-8, LF only for fitted text.
        const uint8_t *q = p, *limit = p + n;
        while (q < limit) {
            unsigned cp = *q++;
            if (cp >= 0xc2 && cp <= 0xdf && q < limit && (*q & 0xc0) == 0x80)
                cp = ((cp & 31) << 6) | (*q++ & 63);
            else if (cp >= 0xe0 && cp <= 0xef && limit - q >= 2 &&
                     (q[0] & 0xc0) == 0x80 && (q[1] & 0xc0) == 0x80) {
                cp = ((cp & 15) << 12) | ((q[0] & 63) << 6) | (q[1] & 63); q += 2;
                if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return false;
            } else if ((cp < 32 && !(o.text_fit && cp==10)) || cp >= 127) return false;
        }
        memcpy(o.text, p, n); o.text[n] = 0; p += n;
        if (values) values->text(&o);
    } else if (o.type == MAIN_RAIN_CHART_TYPE) {
        if (o.size>MAIN_CHART_GOAL_RING || (scaled && o.size!=MAIN_CHART_LEVEL_FILL)) return false;
        if (o.size==MAIN_CHART_VOLUME_WAVES && (o.width>96 || o.height>64)) return false;
        if (o.size!=MAIN_CHART_POSITION && (o.width<24 || o.height<8)) return false;
        if (!shared_value_read_id(&p,end,&o.value_id)) return false;
        if (o.size==MAIN_CHART_RING || o.size==MAIN_CHART_GOAL_RING) {
            if (end-p<10) return false;
            o.ring=(ring_style){.start=main_view_format_u16(p),.sweep=main_view_format_u16(p+2),
                .duration_ms=main_view_format_u16(p+4),.thickness=p[6],
                .track=((p[7]>>3)<<11)|((p[8]>>2)<<5)|(p[9]>>3)};
            if (o.ring.start>=360 || !o.ring.sweep || o.ring.sweep>360 || o.ring.duration_ms>2000 ||
                !o.ring.thickness || 2*o.ring.thickness+6>o.width || 2*o.ring.thickness+6>o.height) return false;
            p+=10;
            if (o.size==MAIN_CHART_GOAL_RING) {
                if (end-p<2) return false;
                o.size=MAIN_CHART_RING;
                o.ring.gradient=true;
                const uint16_t goal_id=main_view_format_u16(p);
                p+=2;
                if (goal_id && values) {
                    const uint16_t source=o.value_id;
                    o.value_id=goal_id;
                    values->text(&o);
                    const int goal=ring_position(o.text);
                    if (goal>0) o.ring.goal=goal;
                    o.value_id=source;
                    o.text[0]=0;
                }
            }
        }
        if (values) values->text(&o);
    } else if (o.type == 4) {
        if (!shared_value_read_media(&p, end, &o.value_id, &o.type, &o.icon, &o.color, o.text, values ? values->media_text : NULL, true, references))
            return false;
    } else if (o.type == 5) {
        if (!shared_value_read_image(&p, end, &o.icon, true, references)) return false;
        o.type = SHARED_MEDIA_IMAGE;
    } else if (o.type == 2) {
        o.icon = *p++;
        if (!texture_icon_valid(o.icon)) return false;
    } else return false;
    if (inline_icon && !shared_value_read_text_icon(&p, end, &o.text_icon)) return false;
    if (o.has_underline_color) {
        if (end - p < 3) return false;
        o.underline_color = (panel_rgb){p[0],p[1],p[2]};
        p += 3;
    }
    if (o.underline) {
        o.underline_x = o.x;
        o.underline_y = o.y + o.height - 1;
        o.underline_width = o.width;
        if (underline_span) {
            if (end - p < 6) return false;
            const unsigned x = main_view_format_u16(p), y = main_view_format_u16(p+2), width = main_view_format_u16(p+4);
            if (x > o.x || x + width < o.x + o.width || x + width > 320 ||
                    y < o.underline_y || y >= 240) return false;
            o.underline_x = x;
            o.underline_y = y;
            o.underline_width = width;
            p += 6;
        }
    }
    const bool tinted = o.type == SHARED_MEDIA_TINTED_ICON;
    if (scaled && !shared_value_read_scale(&p, end, &o.color_value_id, &o.color, values && !tinted)) return false;
    if (tinted) o.type = SHARED_MEDIA_ICON;
    if (values) values->context(&o);
    if (out) *out = o;
    *cursor = p;
    return true;
}

// Validates the layout, including the furthest destination of a movable card.
bool main_view_format_valid_translated(const uint8_t *wire, size_t size, uint8_t pages, uint32_t *references,
    unsigned dx,unsigned dy) {
    if (size < MAIN_VIEW_HEADER_SIZE || size > MAIN_WIRE_MAX || (wire[0] != 1 && !(wire[0] == 2 && !wire[1])) || !pages || pages > PANEL_MAX_PAGES ||
            main_view_format_page(wire) > pages || main_view_format_count(wire) > MAIN_VIEW_MAX)
        return false;
    const bool shared = main_view_format_page(wire) == 0;
    if (shared && (wire[2] || wire[3] || wire[4])) return false;
    const uint64_t allowed = UINT64_MAX >> (64 - pages);
    bool ids[256] = {0};
    const uint8_t *p = main_view_format_objects(wire), *end = wire + size;
    for (unsigned i = 0; i < main_view_format_count(wire); ++i) {
        if (shared) {
            if ((size_t)(end - p) < main_mask_bytes(wire) ||
                    (main_view_format_read_mask(wire, &p) & ~allowed)) return false;
        }
        main_object o;
        if (!main_view_format_read_object(&p, end, &o, NULL, references) || ids[o.id] ||
            o.x+o.width+dx>320 || o.y+o.height+dy>240 ||
            (o.underline && (o.underline_x+o.underline_width+dx>320 || o.underline_y+dy>=240))) return false;
        ids[o.id] = true;
    }
    return p == end;
}

// Validates a view that uses its recorded coordinates.
bool main_view_format_valid(const uint8_t *wire,size_t size,uint8_t pages,uint32_t *references) {
    return main_view_format_valid_translated(wire,size,pages,references,0,0);
}

// Checks a single-object update and returns the addressed page and decoded object.
bool main_view_format_update(const uint8_t *wire, size_t size, uint8_t pages, main_object *object,
    uint8_t *page, const uint8_t **record) {
    if (size < 17 || !wire[0] || wire[0] > pages) return false;
    const uint8_t *p = wire + 1;
    if (!main_view_format_read_object(&p, wire + size, object, NULL, NULL) || p != wire + size) return false;
    *page = wire[0];
    *record = wire + 1;
    return true;
}
