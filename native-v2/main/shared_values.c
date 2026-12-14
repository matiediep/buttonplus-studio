#include "panel_design.h"
#include "shared_values.h"
#include "button_assets.h"
#include "texture_cache.h"
#include "esp_heap_caps.h"
#include <string.h>
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <limits.h>

// Allocate a bank only when a controller sends a wide ID in that bank.
static char *values[256];
static char **wide_values[256];

enum { LOCAL_HEADER = 4, LOCAL_ENTRY = 3, LOCAL_TEMPERATURE = 1, LOCAL_LUX = 2 };
static const uint8_t *local_sensors;
static size_t local_count;
static int32_t local_temperature = INT32_MIN;
static int local_lux = -1;
static char temperature_text[20] = "—", lux_text[24] = "—";

static uint16_t local_u16(const uint8_t *p) {
    return p[0] | (uint16_t)p[1] << 8;
}

bool shared_value_local_valid(const uint8_t *wire, size_t size) {
    if (!wire || size <= LOCAL_HEADER || (size - LOCAL_HEADER) % LOCAL_ENTRY ||
            wire[0] != 1 || wire[1] > 1) return false;
    const int16_t correction = (int16_t)local_u16(wire + 2);
    if (correction < -300 || correction > 300) return false;
    uint16_t previous = 0;
    for (size_t offset = LOCAL_HEADER; offset < size; offset += LOCAL_ENTRY) {
        const uint16_t id = local_u16(wire + offset);
        const uint8_t kind = wire[offset + 2];
        if (id <= previous || (kind != LOCAL_TEMPERATURE && kind != LOCAL_LUX)) return false;
        previous = id;
    }
    return true;
}

void shared_value_local_configure(const uint8_t *wire, size_t size) {
    local_sensors = wire;
    local_count = wire ? (size - LOCAL_HEADER) / LOCAL_ENTRY : 0;
    local_temperature = INT32_MIN;
    local_lux = -1;
    strcpy(temperature_text, "—");
    strcpy(lux_text, "—");
}

static const char *local_text(uint16_t id) {
    size_t low = 0, high = local_count;
    while (low < high) {
        const size_t middle = low + (high - low) / 2;
        const uint8_t *entry = local_sensors + LOCAL_HEADER + middle * LOCAL_ENTRY;
        const uint16_t candidate = local_u16(entry);
        if (candidate == id) return entry[2] == LOCAL_TEMPERATURE ? temperature_text : lux_text;
        if (candidate < id) low = middle + 1;
        else high = middle;
    }
    return NULL;
}

void shared_value_local_sample(int32_t temperature, int lux, void (*notify)(uint16_t)) {
    if (!local_count) return;
    if (temperature != INT32_MIN) {
        temperature += (int16_t)local_u16(local_sensors + 2) * 10;
        temperature = (temperature + (temperature < 0 ? -5 : 5)) / 10;
    }
    const bool temperature_changed = temperature != local_temperature;
    const bool lux_changed = lux != local_lux;
    if (!temperature_changed && !lux_changed) return;
    if (temperature_changed) {
        local_temperature = temperature;
        if (temperature == INT32_MIN) strcpy(temperature_text, "—");
        else {
            const unsigned magnitude = temperature < 0 ? -temperature : temperature;
            snprintf(temperature_text, sizeof(temperature_text), "%s%u%c%u °C",
                temperature < 0 ? "-" : "", magnitude / 10, local_sensors[1] ? ',' : '.', magnitude % 10);
        }
    }
    if (lux_changed) {
        local_lux = lux;
        if (lux < 0) strcpy(lux_text, "—");
        else snprintf(lux_text, sizeof(lux_text), "%d lx", lux);
    }
    for (size_t index = 0; index < local_count; ++index) {
        const uint8_t *entry = local_sensors + LOCAL_HEADER + index * LOCAL_ENTRY;
        if (entry[2] == LOCAL_TEMPERATURE ? temperature_changed : lux_changed) notify(local_u16(entry));
    }
}

bool shared_value_read_id(const uint8_t **cursor,const uint8_t *end,uint16_t *id) {
    const uint8_t *p=*cursor;
    if (p==end) return false;
    if (*p) {
        *id=*p++;
    } else {
        if (end-p<3 || !p[2]) return false;
        *id=p[1] | (uint16_t)p[2]<<8;
        p+=3;
    }
    *cursor=p;
    return true;
}

static char **value_slot(uint16_t id,bool allocate) {
    if (id<=255) return &values[id];
    char **bank=wide_values[id>>8];
    if (!bank && allocate) {
        const size_t bytes=256*sizeof(*bank);
        bank=heap_caps_malloc_prefer(bytes,2,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT,MALLOC_CAP_8BIT);
        if (bank) memset(bank,0,bytes);
        wide_values[id>>8]=bank;
    }
    return bank?&bank[id&255]:NULL;
}

bool shared_value_read_text_icon(const uint8_t **cursor, const uint8_t *end, shared_text_icon *icon) {
    const uint8_t *p = *cursor;
    if (end - p < 5 || (p[0] != 1 && p[0] != 2) || !texture_icon_valid(p[1])) return false;
    *icon = (shared_text_icon){p[0], p[1], {p[2], p[3], p[4]}};
    *cursor = p + 5;
    return true;
}

const char *shared_value_get(uint16_t id) {
    const char *local = local_text(id);
    if (local) return local;
    char **slot=value_slot(id,false);
    return slot?*slot:NULL;
}

bool shared_value_clear(uint16_t id) {
    char **slot=value_slot(id,false);
    if (!slot || !*slot) return false;
    free(*slot);
    *slot=NULL;
    return true;
}

void shared_value_clear_wide(void) {
    for (unsigned bank=1;bank<256;++bank) {
        if (!wide_values[bank]) continue;
        for (unsigned index=0;index<256;++index) free(wide_values[bank][index]);
        free(wide_values[bank]);
        wide_values[bank]=NULL;
    }
}

static bool valid_text(const uint8_t *p, const uint8_t *end) {
    while (p < end) {
        const unsigned c = *p++;
        if (c >= 32 && c < 127) continue;
        if (c >= 0xc2 && c <= 0xdf && p < end && (*p & 0xc0) == 0x80) {
            ++p;
        } else if (c >= 0xe0 && c <= 0xef && end - p >= 2 &&
                   (p[0] & 0xc0) == 0x80 && (p[1] & 0xc0) == 0x80 &&
                   (c != 0xe0 || p[0] >= 0xa0) && (c != 0xed || p[0] < 0xa0)) {
            p += 2;
        } else return false;
    }
    return true;
}

esp_err_t shared_value_set(const uint8_t *wire, size_t size, bool *changed) {
    *changed = false;
    const uint8_t *p=wire,*end=wire+size;
    uint16_t id;
    if (!shared_value_read_id(&p,end,&id) || end-p<2 || p[0]!=end-p-1 || p[0]>SHARED_LIVE_TEXT_BYTES)
        return ESP_ERR_INVALID_ARG;
    const unsigned length=*p++;
    if (!valid_text(p,end)) return ESP_ERR_INVALID_ARG;
    if (local_text(id)) return ESP_OK;
    char **slot=value_slot(id,true);
    if (!slot) return ESP_ERR_NO_MEM;
    char *value=*slot;
    const size_t previous=value?strlen(value):0;
    if (previous==length && !memcmp(value,p,length)) return ESP_OK;
    if (length>previous) {
        char *next=heap_caps_malloc_prefer(length+1,2,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT,MALLOC_CAP_8BIT);
        if (!next) return ESP_ERR_NO_MEM;
        free(value);
        *slot=value=next;
    }
    memcpy(value,p,length);
    value[length]=0;
    *changed = true;
    return ESP_OK;
}

typedef struct {
    uint16_t id;
    char **slot;
    char *replacement;
} value_update;

esp_err_t shared_value_set_batch(const uint8_t *wire, size_t size, unsigned count,
    bool (*allow)(uint16_t, const void *), const void *context, void (*notify)(uint16_t, bool)) {
    if (!count || count > SHARED_VALUE_BATCH_MAX) return ESP_ERR_INVALID_ARG;
    value_update *updates = heap_caps_calloc_prefer(count, sizeof(*updates), 2,
        MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
    if (!updates) return ESP_ERR_NO_MEM;
    const uint8_t *p = wire, *end = wire + size;
    esp_err_t result = ESP_OK;
    for (unsigned i = 0; i < count; ++i) {
        value_update *update = &updates[i];
        if (!shared_value_read_id(&p, end, &update->id) || p == end) {
            result = ESP_ERR_INVALID_ARG;
            break;
        }
        const unsigned length = *p++;
        if (!length || length > SHARED_LIVE_TEXT_BYTES || (size_t)(end - p) < length || !valid_text(p, p + length)) {
            result = ESP_ERR_INVALID_ARG;
            break;
        }
        for (unsigned j = 0; j < i; ++j) {
            if (updates[j].id == update->id) result = ESP_ERR_INVALID_ARG;
        }
        if (result != ESP_OK) break;
        if (!allow(update->id, context)) {
            result = ESP_ERR_NOT_ALLOWED;
            break;
        }
        if (local_text(update->id)) {
            p += length;
            continue;
        }
        update->slot = value_slot(update->id, true);
        if (!update->slot) {
            result = ESP_ERR_NO_MEM;
            break;
        }
        const char *current = *update->slot;
        if (!current || strlen(current) != length || memcmp(current, p, length)) {
            update->replacement = heap_caps_malloc_prefer(length + 1, 2,
                MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
            if (!update->replacement) {
                result = ESP_ERR_NO_MEM;
                break;
            }
            memcpy(update->replacement, p, length);
            update->replacement[length] = 0;
        }
        p += length;
    }
    if (result == ESP_OK && p != end) result = ESP_ERR_INVALID_ARG;
    if (result == ESP_OK) {
        for (unsigned i = 0; i < count; ++i) {
            value_update *update = &updates[i];
            if (!update->replacement) continue;
            free(*update->slot);
            *update->slot = update->replacement;
        }
        for (unsigned i = 0; i < count; ++i) notify(updates[i].id, updates[i].replacement != NULL);
    } else {
        for (unsigned i = 0; i < count; ++i) free(updates[i].replacement);
    }
    free(updates);
    return result;
}

static int64_t scale_point(const uint8_t *p) {
    const uint32_t raw = (uint32_t)p[0] | ((uint32_t)p[1] << 8) |
                         ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
    return raw <= INT32_MAX ? raw : (int64_t)raw - INT64_C(4294967296);
}

static panel_rgb point_color(const uint8_t *p) {
    return (panel_rgb){p[4], p[5], p[6]};
}

static uint8_t blend_channel(uint8_t a, uint8_t b, double t) {
    return (uint8_t)(a + (b - a) * t + 0.5);
}

// A high count bit selects exact UTF-8 matches instead of numeric stops.
static bool read_color_matches(const uint8_t **cursor, const uint8_t *end,
                               unsigned count, const char *text, panel_rgb *color) {
    if (!count || count > SHARED_MEDIA_MAX) return false;
    const uint8_t *keys[SHARED_MEDIA_MAX];
    const size_t length = text ? strlen(text) : 0;
    const uint8_t *p = *cursor;
    panel_rgb result = *color;
    for (unsigned i = 0; i < count; ++i) {
        if (p == end || !p[0] || p[0] > SHARED_VALUE_BYTES || end - p < 4 + p[0]) return false;
        const unsigned n = p[0];
        if (!valid_text(p + 1, p + 1 + n)) return false;
        for (unsigned j = 0; j < i; ++j)
            if (keys[j][0] == n && !memcmp(keys[j] + 1, p + 1, n)) return false;
        keys[i] = p;
        if (length == n && !memcmp(text, p + 1, n))
            result = (panel_rgb){p[n + 1], p[n + 2], p[n + 3]};
        p += n + 4;
    }
    *cursor = p;
    *color = result;
    return true;
}

bool shared_value_read_scale(const uint8_t **cursor, const uint8_t *end,
                             uint16_t *value_id, panel_rgb *color, bool resolve) {
    const uint8_t *p = *cursor;
    uint16_t id;
    if (!shared_value_read_id(&p,end,&id) || p==end) return false;
    const unsigned count=*p++;
    if (count & SHARED_SCALE_FLAG) {
        if (!read_color_matches(&p, end, count & ~SHARED_SCALE_FLAG,
                               resolve ? shared_value_get(id) : NULL, color)) return false;
        *cursor = p;
        *value_id = id;
        return true;
    }
    if (count < 2 || count > SHARED_SCALE_MAX || end - p < 7 * count) return false;
    for (unsigned i = 1; i < count; ++i)
        if (scale_point(p + i * 7) <= scale_point(p + (i - 1) * 7)) return false;
    *cursor = p + count * 7;
    *value_id = id;
    if (!resolve) return true;

    const char *text = shared_value_get(*value_id);
    if (!text) return true;
    // The displayed value can start with a decimal point or comma number,
    // optionally followed by a space and unit, e.g. "21,6 °C".
    char number[SHARED_VALUE_BYTES + 1];
    strlcpy(number, text, sizeof(number));
    char *comma = strchr(number, ',');
    if (comma) *comma = '.';
    char *suffix;
    const double value = strtod(number, &suffix) * 1000.0;
    if (suffix == number || (*suffix && *suffix != ' ' && strcmp(suffix,"%")) || !isfinite(value)) return true;

    const uint8_t *right = p;
    while (right + 7 < *cursor && value > scale_point(right)) right += 7;
    if (right == p || value >= scale_point(right)) {
        *color = point_color(right);
    } else {
        const uint8_t *left = right - 7;
        const double t = (value - scale_point(left)) / (scale_point(right) - scale_point(left));
        const panel_rgb a = point_color(left), b = point_color(right);
        *color = (panel_rgb){blend_channel(a.red, b.red, t),
                                   blend_channel(a.green, b.green, t),
                                   blend_channel(a.blue, b.blue, t)};
    }
    return true;
}

bool shared_value_read_image(const uint8_t **cursor, const uint8_t *end, uint16_t *asset,
                             bool wide, uint32_t *uploaded_references) {
    const uint8_t *p = *cursor;
    if (p == end) return false;
    *asset = *p++;
    if (*asset == UINT8_MAX) {
        if (!wide || end - p < 2) return false;
        *asset = p[0] | (unsigned)p[1] << 8;
        size_t bytes;
        if (!panel_design_main_image(*asset, &bytes)) return false;
        p += 2;
    } else if (*asset >= VIEW_IMAGE_COUNT) {
        if (!uploaded_references || !button_asset_uploaded(*asset)) return false;
        *uploaded_references |= UINT32_C(1) << (*asset - BUTTON_ASSET_BASE);
    }
    *cursor = p;
    return true;
}

static bool read_media_choice(const uint8_t **cursor, const uint8_t *end,
                              bool extended, bool wide_images, uint32_t *uploaded_references) {
    const uint8_t *p = *cursor;
    if (p == end) return false;
    unsigned size;
    switch (*p) {
        case SHARED_MEDIA_HIDDEN:
            if (!extended) return false;
            size = 1;
            break;
        case SHARED_MEDIA_TEXT:
            if (!extended || end - p < 2 || p[1] > SHARED_VALUE_BYTES ||
                    end - p < 2 + p[1] || (p[1] && !valid_text(p + 2, p + 2 + p[1]))) return false;
            size = 2 + p[1];
            break;
        case SHARED_MEDIA_ICON:
            if (end - p < 2 || !texture_icon_valid(p[1])) return false;
            size = 2;
            break;
        case SHARED_MEDIA_IMAGE: {
            const uint8_t *next = p + 1;
            uint16_t id;
            if (!shared_value_read_image(&next, end, &id, wide_images, uploaded_references)) return false;
            size = next - p;
            break;
        }
        case SHARED_MEDIA_TINTED_ICON:
        case SHARED_MEDIA_LIVE_COLOR_ICON:
            if (!extended || end - p < 5 || !texture_icon_valid(p[1])) return false;
            size = 5;
            break;
        default:
            return false;
    }
    *cursor += size;
    return true;
}

bool shared_value_read_media(const uint8_t **cursor, const uint8_t *end,
                             uint16_t *value_id, uint8_t *type, uint16_t *asset,
                             panel_rgb *color, char *text, const char *(*read_value)(uint16_t),
                             bool wide_images, uint32_t *uploaded_references) {
    const uint8_t *p = *cursor;
    if (!shared_value_read_id(&p,end,value_id) || end-p<2) return false;
    const bool extended = (*p & 0x80) != 0;
    const unsigned count = *p++ & 0x7f;
    if ((!extended && !count) || count > SHARED_MEDIA_MAX) return false;
    const uint8_t *selected = p;
    if (!read_media_choice(&p, end, extended, wide_images, uploaded_references)) return false;
    const char *value = read_value ? read_value(*value_id) : NULL;
    const size_t length = value ? strlen(value) : 0;
    const uint8_t *keys[SHARED_MEDIA_MAX];
    for (unsigned i = 0; i < count; ++i) {
        if (p == end || !*p || *p > SHARED_VALUE_BYTES || end - p < 2 + *p)
            return false;
        const unsigned n = *p;
        const uint8_t *media = p + 1 + n;
        if (!valid_text(p + 1, media)) return false;
        for (unsigned j = 0; j < i; ++j)
            if (*keys[j] == n && !memcmp(keys[j] + 1, p + 1, n)) return false;
        keys[i] = p;
        if (length == n && !memcmp(value, p + 1, n)) selected = media;
        p = media;
        if (!read_media_choice(&p, end, extended, wide_images, uploaded_references)) return false;
    }
    *type = selected[0];
    if (*type == SHARED_MEDIA_TINTED_ICON || *type == SHARED_MEDIA_LIVE_COLOR_ICON) {
        *asset = selected[1];
        *color = (panel_rgb){selected[2], selected[3], selected[4]};
        if (*type == SHARED_MEDIA_LIVE_COLOR_ICON && length == 7 && value[0] == '#') {
            unsigned rgb = 0;
            bool valid = true;
            for (unsigned i = 1; i < 7; ++i) {
                const unsigned c = value[i] | 0x20;
                if (value[i] >= '0' && value[i] <= '9') rgb = rgb * 16 + value[i] - '0';
                else if (c >= 'a' && c <= 'f') rgb = rgb * 16 + c - 'a' + 10;
                else { valid = false; break; }
            }
            if (valid) *color = (panel_rgb){rgb >> 16, rgb >> 8, rgb};
        }
        *type = SHARED_MEDIA_TINTED_ICON;
    } else if (*type == SHARED_MEDIA_IMAGE && selected[1] == UINT8_MAX) {
        *asset = selected[2] | (unsigned)selected[3] << 8;
    } else if (*type == SHARED_MEDIA_ICON || *type == SHARED_MEDIA_IMAGE) {
        *asset = selected[1];
    } else if (*type == SHARED_MEDIA_TEXT && read_value) {
        const char *shown = selected[1] ? (const char *)selected + 2 : value;
        const unsigned n = selected[1] ? selected[1] : length;
        if (n) memcpy(text, shown, n);
        text[n] = 0;
    }
    *cursor = p;
    return true;
}
