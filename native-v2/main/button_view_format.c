#include "button_view_format.h"
#include "texture_cache.h"
#include "font_fit.h"
#include <string.h>

enum { VIEW_SCHEMA = 1, VIEW_LABEL_BYTES = 24, VIEW_LIVE_FRONT = 3 };

static const uint16_t upper_pairs[][2] = {
#include "view_uppercase.inc"
};

// Looks up the existing uppercase mapping for a label code point.
static unsigned upper_codepoint(unsigned cp) {
    if (cp >= 'a' && cp <= 'z') return cp - ('a' - 'A');
    unsigned left = 0, right = sizeof(upper_pairs) / sizeof(upper_pairs[0]);
    while (left < right) {
        const unsigned mid = left + (right - left) / 2;
        if (upper_pairs[mid][0] < cp) left = mid + 1;
        else if (upper_pairs[mid][0] > cp) right = mid;
        else return upper_pairs[mid][1];
    }
    return cp;
}

// Decodes one length-prefixed text field and optionally uppercases a label.
static bool read_text(const uint8_t **data, const uint8_t *end, char *out, bool upper, uint16_t *fit) {
    const uint8_t *p = *data;
    const unsigned length=shared_text_length(&p,end,fit);
    if(!length || length>(upper?VIEW_LABEL_BYTES:VIEW_TEXT_BYTES) || end-p<length)return false;
    const uint8_t *limit=p+length;
    while (p < limit) {
        unsigned cp = *p++;
        if (cp >= 0xc2 && cp <= 0xdf && p < limit && (*p & 0xc0) == 0x80) {
            cp = ((cp & 31) << 6) | (*p++ & 63);
        } else if (cp >= 0xe0 && cp <= 0xef && limit - p >= 2 &&
                   (p[0] & 0xc0) == 0x80 && (p[1] & 0xc0) == 0x80) {
            cp = ((cp & 15) << 12) | ((p[0] & 63) << 6) | (p[1] & 63);
            p += 2;
            if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) return false;
        } else if ((cp < 32 && !(fit && *fit && cp==10)) || cp >= 127) {
            return false;
        }

        if (!out) continue;
        if (upper) cp = upper_codepoint(cp);
        if (cp >= 0x800) *out++ = 0xe0 | (cp >> 12);
        if (cp >= 0x80) *out++ = (cp < 0x800 ? 0xc0 : 0x80) | ((cp >> 6) & (cp < 0x800 ? 31 : 63));
        *out++ = cp < 0x80 ? cp : 0x80 | (cp & 63);
    }
    if (out) *out = 0;
    *data = limit;
    return true;
}

// Decodes precisely one text field from a direct live-value command.
bool button_view_format_live_text(const uint8_t *wire, size_t size, char out[VIEW_TEXT_BYTES + 1]) {
    const uint8_t *p = wire, *end = wire + size;
    return read_text(&p, end, out, false,NULL) && p == end;
}

// Decodes one free-layout object and resolves values only for the active view.
bool button_view_format_read_object(const uint8_t **cursor, const uint8_t *end, view_object *object,
    const button_view_value_resolver *values, uint32_t *references) {
    const uint8_t *p = *cursor;
    if (end - p < 9) return false;
    *object = (view_object){
        .type = p[0] & ~(SHARED_SCALE_FLAG | SHARED_TEXT_ALIGN_MASK | SHARED_TEXT_ICON_FLAG | 0x10), .x = p[1], .y = p[2], .width = p[3], .height = p[4], .size = p[5],
        .color = {p[6], p[7], p[8]},
    };
    object->text_alignment = (p[0] & SHARED_TEXT_ALIGN_MASK) >> SHARED_TEXT_ALIGN_SHIFT;
    const bool inline_icon = (p[0] & SHARED_TEXT_ICON_FLAG) != 0;
    if (inline_icon && object->type != VIEW_OBJECT_TEXT) return false;
    if (object->text_alignment && object->type != VIEW_OBJECT_BOUND_TEXT && object->type != VIEW_OBJECT_TEXT) return false;
    if (!object->width || !object->height || object->x + object->width > VIEW_SCREEN_WIDTH ||
            object->y + object->height > VIEW_SCREEN_HEIGHT || object->size > VIEW_SCREEN_WIDTH)
        return false;
    const bool scaled = p[0] & SHARED_SCALE_FLAG;
    const bool custom_font = p[0] & 0x10;
    const bool horizontal = object->text_alignment != 0;
    p += 9;
    if (custom_font) {
        if (p == end || *p < 1 || *p > 11 ||
            (object->type != VIEW_OBJECT_TEXT && object->type != VIEW_OBJECT_BOUND_TEXT && object->type != VIEW_OBJECT_MEDIA_MAP)) return false;
        // The optional font byte carries vertical placement above its two family bits.
        const unsigned vertical = *p & ~3u;
        if (vertical && object->type == VIEW_OBJECT_MEDIA_MAP) return false;
        object->font_family = *p++ & 3;
        if (vertical) object->text_alignment = vertical | (object->text_alignment ? object->text_alignment : FONT_ALIGN_CENTER);
    }
    uint32_t unused_references = 0;
    switch (object->type) {
        case VIEW_OBJECT_MEDIA_MAP:
            if (!shared_value_read_media(&p, end, &object->value_id, &object->type,
                    &object->asset, &object->color, object->text, values ? values->media_value : NULL, false, references ? references : &unused_references)) return false;
            if (values) object->value_id = values->media_id(object->value_id);
            break;
        case VIEW_OBJECT_BOUND_TEXT:
            if (!shared_value_read_id(&p,end,&object->value_id)) return false;
            object->type = VIEW_OBJECT_TEXT;
            // Fall through to read the default text.
            __attribute__((fallthrough));
        case VIEW_OBJECT_TEXT:
            if (!read_text(&p, end, object->text, false,&object->text_fit)) return false;
            if (horizontal && !object->value_id && !inline_icon && !object->text_fit) return false;
            if (values && shared_value_get(object->value_id))
                strlcpy(object->text, shared_value_get(object->value_id), sizeof(object->text));
            break;
        case VIEW_OBJECT_ICON:
            if (p == end || !texture_icon_valid(*p)) return false;
            object->asset = *p++;
            break;
        case VIEW_OBJECT_IMAGE:
            if (p == end || (*p >= VIEW_IMAGE_COUNT && !button_asset_uploaded(*p))) return false;
            object->asset = *p++;
            break;
        default:
            return false;
    }
    if (inline_icon && !shared_value_read_text_icon(&p, end, &object->text_icon)) return false;
    const bool tinted = object->type == SHARED_MEDIA_TINTED_ICON;
    if (scaled && !shared_value_read_scale(&p, end, &object->color_value_id, &object->color, values && !tinted)) return false;
    if (tinted) object->type = VIEW_OBJECT_ICON;
    *cursor = p;
    return true;
}

_Static_assert((unsigned)VIEW_IMAGE_COUNT <= (unsigned)BUTTON_ASSET_BASE, "Built-in image IDs");

// Reads a fixed or free button face and records any referenced assets.
static bool read_view(const uint8_t **cursor, const uint8_t *end,
                      button_view *out, bool *has_objects, uint32_t *references) {
    const uint8_t *p = *cursor;
    if (p == end) return false;
    button_view view = {.type = *p++};
    if (view.type == VIEW_FREE) {
        if (p == end || !*p) return false;
        view.object_count = *p++;
        view.objects = p;
        view.objects_end = end;
        for (unsigned j = 0; j < view.object_count; ++j) {
            view_object object;
            if (!button_view_format_read_object(&p, end, &object, NULL, references)) return false;
            if (references && object.type == VIEW_OBJECT_IMAGE && button_asset_uploaded(object.asset))
                *references |= UINT32_C(1) << (object.asset - BUTTON_ASSET_BASE);
        }
        if (has_objects) *has_objects = true;
    } else if (view.type) {
        if (view.type > VIEW_TEXT_LABEL || end - p < 4) return false;
        const bool labeled = view.type >= VIEW_ICON_LABEL;
        const bool icon = view.type == VIEW_ICON || view.type == VIEW_ICON_LABEL;
        view.size = *p++;
        if (labeled && (view.size & 0x80)) {
            view.label_bottom = true;
            view.size &= 0x7f;
        }
        if (view.size > (labeled ? VIEW_LABELED_HEIGHT : VIEW_HEIGHT)) return false;
        view.color = (panel_rgb){p[0], p[1], p[2]};
        p += 3;
        if (icon) {
            if (p == end || !texture_icon_valid(*p)) return false;
            view.icon = *p++;
        } else if (!read_text(&p, end, out ? view.text : NULL, false,NULL)) return false;
        if (labeled) {
            if (end - p < 3) return false;
            view.label_color = (panel_rgb){p[0], p[1], p[2]};
            p += 3;
            if (!read_text(&p, end, out ? view.label : NULL, true,NULL)) return false;
        }
    }
    if (out) *out = view;
    *cursor = p;
    return true;
}

// Decodes the supported layout schemas with the supplied volatile page states.
bool button_view_format_decode(const uint8_t *wire, size_t size, button_view *views, uint16_t *text_mask,
    bool *has_objects, uint32_t *references, button_view_toggle_meta *meta,
    uint64_t initialized, const uint16_t *states) {
    if (size < 2 + VIEW_LEGACY_COUNT || size > VIEW_WIRE_MAX) return false;
    const unsigned schema = wire[0] & 0x7f;
    const unsigned count = wire[0] & 0x80 ? VIEW_COUNT : VIEW_LEGACY_COUNT;
    const uint8_t page = button_view_format_page(wire);
    if ((schema < VIEW_SCHEMA || schema > VIEW_LIVE_FRONT) ||
            (count == VIEW_LEGACY_COUNT && size > VIEW_LEGACY_WIRE_MAX) ||
            !page || page > PANEL_MAX_PAGES) return false;
    const uint8_t *p = wire + 2, *end = wire + size;
    button_view_toggle_meta result = {0};
    if (views) memset(views, 0, VIEW_COUNT * sizeof(*views));
    for (unsigned i = 0; i < count; ++i) {
        bool dual = false, on = false;
        live_front_rule *rule = &result.live_front[i];
        if (schema == VIEW_LIVE_FRONT) {
            if (p == end || *p > 1) return false;
            if (*p++) {
                if (!shared_value_read_id(&p, end, &rule->value_id) ||
                        !read_text(&p, end, meta ? rule->value : NULL, false,NULL) || end - p < 3)
                    return false;
                rule->color = (panel_rgb){p[0], p[1], p[2]};
                p += 3;
            }
        } else if (schema == 2) {
            if (p == end || *p > 1) return false;
            dual = *p++;
            if (dual) {
                if (p == end || *p > 1) return false;
                on = *p++;
                if (initialized & (UINT64_C(1) << (page - 1)))
                    on = (states[page - 1] & (1u << i)) != 0;
                result.mask |= 1u << i;
                if (on) result.on |= 1u << i;
            }
        }
        for (unsigned state = 0; state < (dual ? 2u : 1u); ++state) {
            const bool selected = !dual || state == on;
            panel_rgb front = {0}, rear = {0};
            if (dual) {
                if (end - p < 6) return false;
                front = (panel_rgb){p[0], p[1], p[2]};
                rear = (panel_rgb){p[3], p[4], p[5]};
                p += 6;
            }
            button_view view;
            if (!read_view(&p, end, &view, has_objects, references) ||
                    ((dual || rule->value_id) && !view.type)) return false;
            if (selected) {
                if (views) views[i] = view;
                result.front[i] = front;
                result.rear[i] = rear;
                if (text_mask && !dual && (view.type == VIEW_TEXT || view.type == VIEW_TEXT_LABEL))
                    *text_mask |= 1u << i;
            }
        }
    }
    if (meta) *meta = result;
    return p == end;
}


// Encodes the same empty legacy layout returned when a saved layout is unavailable.
size_t button_view_format_empty(uint8_t page, uint8_t wire[VIEW_WIRE_MAX]) {
    memset(wire, 0, 2 + VIEW_LEGACY_COUNT);
    wire[0] = VIEW_SCHEMA;
    wire[1] = page;
    return 2 + VIEW_LEGACY_COUNT;
}
