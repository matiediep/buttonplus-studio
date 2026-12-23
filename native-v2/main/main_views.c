#include "media_art.h"
#include "favorite_cache.h"
#include "main_views.h"
#include "main_view_format.h"
#include "media_group_display.h"
#include "panel_media_overview.h"
#include "shared_values.h"
#include "panel_design.h"
#include "panel_clock.h"
#include "esp_heap_caps.h"
#include "esp_partition.h"
#include "nvs_flash.h"
#include "nvs.h"
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <ctype.h>

// Outside all vendor partitions and the existing private stores.
#define STORE "bp_main"
#define STORE_OFFSET 0x660000
#define STORE_SIZE 0x30000
// Placed layouts borrow immutable bytes until design_changed. Only legacy edits own storage.
static const uint8_t *cache[PANEL_MAX_PAGES + 1];
static uint8_t *legacy_layout[PANEL_MAX_PAGES + 1];
static size_t lengths[PANEL_MAX_PAGES + 1];
static uint8_t selected, alternate_id;
static const uint8_t *alternate_view;
static size_t alternate_length;
static const char *context_name;
static device_list_view media_cards[MEDIA_OVERVIEW_SLOTS];
static uint16_t media_group_values[MEDIA_OVERVIEW_SLOTS];
static unsigned media_overview_slots;
static char media_sheet_counter[16];
static const char *member_overview_name;
static unsigned media_group_anchor;
static uint16_t context_values[6];
static bool media_context, media_adjustable;
static uint16_t heat_target;
static device_list_entry media_player;
static bool group_context;
static unsigned favorite_image, requested_image;
static bool favorite_view;
static char favorite_position[12];
static uint8_t group_index;
static unsigned context_last_value;
static bool contextual;

static uint16_t visible_shared[MAIN_VIEW_MAX];
static unsigned visible_shared_count;
static unsigned generation, view_generation;
static bool ready;

// Keep the newest local adjustment visible while the controller catches up.
#define ADJUSTMENT_SETTLE_MS 3000u
#define LIGHT_FEEDBACK_HOLD_MS 10000u
#define HEAT_FEEDBACK_HOLD_MS 30000u
#define MEDIA_GROUP_FEEDBACK_MS 2000u
static char media_group_prediction[6];
static uint32_t media_group_prediction_deadline;
typedef struct {
    uint32_t deadline, settle_at;
    uint16_t id;
    bool temperature, switch_state, confirmed;
    char text[24];
} numeric_prediction;
static numeric_prediction adjustments[DEVICE_LIST_MAX];
static uint32_t adjustment_now;

typedef struct {
    int32_t milli;
    const char *suffix;
    unsigned decimals;
    char separator;
} numeric_reading;

static bool adjustment_read(const char *value,bool temperature,numeric_reading *out) {
    if (!value) return false;
    const bool negative=*value=='-';
    if (negative) ++value;
    if (!isdigit((unsigned char)*value)) return false;
    int64_t magnitude=0;
    while (isdigit((unsigned char)*value)) {
        magnitude=magnitude*10+(*value++-'0');
        if (magnitude>INT32_MAX/1000) return false;
    }
    magnitude*=1000;
    unsigned decimals=0;
    char separator='.';
    if (*value==',' || *value=='.') {
        separator=*value++;
        for (unsigned place=100;place && isdigit((unsigned char)*value);place/=10) {
            magnitude+=(*value++-'0')*place;
            ++decimals;
        }
        if (!decimals) return false;
    }
    if (magnitude>INT32_MAX) return false;
    if (temperature) {
        if (strcmp(value," °C") && strcmp(value," °F") && strcmp(value," K")) return false;
    } else if (negative || decimals ||
            (strcmp(value,"%") && strcmp(value,"°") && strcmp(value," K"))) return false;
    *out=(numeric_reading){negative?-(int32_t)magnitude:(int32_t)magnitude,value,decimals,separator};
    return true;
}

static numeric_prediction *adjustment_for(uint16_t id,bool allocate) {
    if (!id) return NULL;
    numeric_prediction *free=NULL;
    for (unsigned i=0;i<DEVICE_LIST_MAX;++i) {
        if (adjustments[i].id==id) return &adjustments[i];
        if (!adjustments[i].id && !free) free=&adjustments[i];
    }
    return allocate?free:NULL;
}

static const char *adjusted_value(uint16_t id) {
    const numeric_prediction *pending=adjustment_for(id,false);
    return pending?pending->text:shared_value_get(id);
}

static void predict_adjustment(uint16_t id,int32_t step,int32_t min,int32_t max,bool temperature,
        const char *initial,uint32_t now,uint32_t hold_ms) {
    numeric_reading current;
    if (!step || !adjustment_read(initial?initial:adjusted_value(id),temperature,&current)) return;
    const int64_t next=(int64_t)current.milli+step;
    const int32_t target=!strcmp(current.suffix,"°")?(next+360000)%360000:
        next<min?min:next>max?max:(int32_t)next;
    numeric_prediction *pending=adjustment_for(id,true);
    if (!pending || (target==current.milli && !pending->id)) return;
    adjustment_now=now;
    pending->id=id;
    pending->temperature=temperature;
    pending->switch_state=false;
    pending->confirmed=false;
    pending->deadline=now+hold_ms;
    const unsigned magnitude=target<0?(unsigned)(-(int64_t)target):(unsigned)target;
    const unsigned fraction=magnitude%1000;
    const unsigned required=fraction%10?3:fraction%100?2:fraction?1:0;
    const unsigned digits=current.decimals>required?current.decimals:required;
    char suffix[8];
    snprintf(suffix,sizeof(suffix),"%s",current.suffix);
    if (digits) {
        const unsigned divisor=digits==1?100:digits==2?10:1;
        snprintf(pending->text,sizeof(pending->text),"%s%u%c%0*u%s",target<0?"-":"",
            magnitude/1000,current.separator,(int)digits,fraction/divisor,suffix);
    } else snprintf(pending->text,sizeof(pending->text),"%s%u%s",target<0?"-":"",magnitude/1000,suffix);
    ++generation;
}

void main_views_predict_cover(uint16_t id,int direction,uint32_t now) {
    predict_adjustment(id,direction*5000,0,100000,false,NULL,now,LIGHT_FEEDBACK_HOLD_MS);
}

// Projects the placed volume step while the controller applies the command.
void main_views_predict_media_volume(int direction,uint32_t now) {
    if (!contextual || !media_context || !media_adjustable || !media_player.volume_step) return;
    if (!media_group_anchor) {
        predict_adjustment(context_values[1],direction*media_player.volume_step*1000,0,100000,false,NULL,now,20000u);
        return;
    }
    const char *level=media_group_prediction[0]?media_group_prediction:
        panel_media_overview_group_volume(media_group_anchor);
    numeric_reading reading;
    if (!adjustment_read(level,false,&reading)) return;
    const int next=reading.milli/1000+direction*media_player.volume_step;
    const unsigned bounded=next<0?0:next>100?100:(unsigned)next;
    snprintf(media_group_prediction,sizeof(media_group_prediction),"%u%%",bounded);
    media_group_prediction_deadline=now+MEDIA_GROUP_FEEDBACK_MS;
    ++generation;
}

void main_views_predict_heat(const device_list_entry *item,int direction,uint32_t now) {
    if (contextual && heat_target==item->level)
        predict_adjustment(item->level,direction*item->adjustment_step,item->adjustment_min,item->adjustment_max,true,NULL,now,HEAT_FEEDBACK_HOLD_MS);
}

static void clear_adjustment(numeric_prediction *pending) {
    pending->id=0;
    ++generation;
}

void main_views_confirm_adjustment(uint16_t id) {
    numeric_prediction *pending=adjustment_for(id,false);
    if (!pending || pending->temperature) return;
    if (pending->switch_state) {
        clear_adjustment(pending);
        return;
    }
    const char *reported=shared_value_get(id);
    // A report for another target can still be in flight after an apparent confirmation.
    if (!pending->confirmed && reported && !strcmp(reported,pending->text)) {
        pending->confirmed=true;
        pending->settle_at=adjustment_now+ADJUSTMENT_SETTLE_MS;
    }
}

// Restores reported readings once the time for local feedback has elapsed.
void main_views_expire_adjustments(uint32_t now) {
    adjustment_now=now;
    if (media_group_prediction[0] && (int32_t)(now-media_group_prediction_deadline)>=0) {
        media_group_prediction[0]=0;
        ++generation;
    }
    for (unsigned i=0;i<DEVICE_LIST_MAX;++i) {
        numeric_prediction *pending=&adjustments[i];
        if (!pending->id) continue;
        if ((int32_t)(now-pending->deadline)>=0) clear_adjustment(pending);
        else if (pending->confirmed && (int32_t)(now-pending->settle_at)>=0) {
            const char *reported=shared_value_get(pending->id);
            if (reported && !strcmp(reported,pending->text)) clear_adjustment(pending);
        }
    }
}

static const struct { const char *on, *off; } lamp_states[]={
    {"On","Off"}, {"Aan","Uit"}, {"Marche","Arrêt"}
};

static bool lamp_status(const char *value, unsigned *language, bool *on) {
    if (!value) return false;
    for (unsigned i=0;i<sizeof(lamp_states)/sizeof(lamp_states[0]);++i) {
        const bool lit=!strcmp(value,lamp_states[i].on);
        if (lit || !strcmp(value,lamp_states[i].off)) {
            *language=i;
            *on=lit;
            return true;
        }
    }
    return false;
}

void main_views_predict_lamp(unsigned mode,int direction,bool fine,uint32_t now) {
    static const struct { unsigned index; int max,step; } modes[]={
        {0,0,0},{1,100,5},{4,359,15},{3,6500,100},{5,100,10},
    };
    if (context_last_value!=7 || mode>=sizeof(modes)/sizeof(*modes)) return;
    const uint16_t id=context_values[modes[mode].index];
    if (!id) return;
    if (!mode) {
        bool on;
        unsigned language;
        if (!lamp_status(adjusted_value(id),&language,&on)) return;
        numeric_prediction *pending=adjustment_for(id,true);
        if (!pending) return;
        *pending=(numeric_prediction){.id=id,.switch_state=true,.deadline=now+LIGHT_FEEDBACK_HOLD_MS};
        snprintf(pending->text,sizeof(pending->text),"%s",
            (direction==0?!on:direction>0)?lamp_states[language].on:lamp_states[language].off);
        ++generation;
        return;
    }
    const char *initial=NULL;
    bool on;
    unsigned language;
    if (mode==1 && !adjustment_for(id,false) &&
            lamp_status(adjusted_value(context_values[0]),&language,&on) && !on) initial="0%";
    predict_adjustment(id,direction*modes[mode].step*1000/(fine?5:1),
        mode==3?2200000:0,modes[mode].max*1000,false,initial,now,LIGHT_FEEDBACK_HOLD_MS);
}

static const char *predicted_lamp_color(void) {
    const uint16_t hue_id=context_values[4], saturation_id=context_values[5];
    if (!adjustment_for(hue_id,false) && !adjustment_for(saturation_id,false)) return NULL;
    numeric_reading hue,saturation;
    if (!adjustment_read(adjusted_value(hue_id),false,&hue) || strcmp(hue.suffix,"°")) return NULL;
    unsigned strength=100;
    if (adjustment_read(adjusted_value(saturation_id),false,&saturation) && !strcmp(saturation.suffix,"%"))
        strength=saturation.milli>100000?100:saturation.milli/1000;
    const unsigned offsets[]={300,180,60};
    unsigned rgb[3];
    for (unsigned i=0;i<3;++i) {
        const int phase=(offsets[i]+hue.milli/1000)%360;
        const int slope=phase<240-phase?phase:240-phase;
        const unsigned component=slope<0?0:slope>60?60:slope;
        rgb[i]=(255*(6000-strength*component)+3000)/6000;
    }
    static char color[8];
    snprintf(color,sizeof(color),"#%02X%02X%02X",rgb[0],rgb[1],rgb[2]);
    return color;
}

static const char *context_text(uint16_t value) {
    // An empty favorite category has no context name but still owns its local IDs.
    if (contextual && favorite_view) {
        if (value==1) return context_name;
        return value==2 && favorite_position[0] ? favorite_position : NULL;
    }
    if (media_group_anchor && value==3) return media_group_prediction[0]?media_group_prediction:
        panel_media_overview_group_volume(media_group_anchor);
    if (context_name) {
        if (value==1) return context_name;
        if (value>=2 && value<=context_last_value) {
            if (group_context && value==2) {
                const char *members=shared_value_get(context_values[0]);
                if (members && strlen(members)>group_index) {
                    if (members[group_index]=='1') return "1";
                    if (members[group_index]=='0') return "0";
                }
                return NULL;
            }
            if (context_last_value!=7) return adjusted_value(context_values[value-2]);
            if (value==3 && !adjustment_for(context_values[1],false)) {
                bool on; unsigned language;
                if (lamp_status(adjusted_value(context_values[0]),&language,&on) && !on) return "0%";
            }
            if (value==4) {
                const char *color=predicted_lamp_color();
                if (color) return color;
            }
            return adjusted_value(context_values[value-2]);
        }
    }
    return adjusted_value(value);
}

static const char *context_media_text(uint16_t value) {
    const char *text=context_text(value);
    if (!contextual || !heat_target || value!=heat_target) return text;
    numeric_reading reading;
    if (!adjustment_read(text,true,&reading)) return NULL;
    const bool fahrenheit=!strcmp(reading.suffix," °F");
    const int32_t low=fahrenheit?59000:!strcmp(reading.suffix," K")?288150:15000;
    const int32_t span=fahrenheit?18000:10000;
    const unsigned level=reading.milli<=low?0:reading.milli>=low+span?10:
        (unsigned)((reading.milli-low)*10+span/2)/span;
    static const char *const levels[]={"0","1","2","3","4","5","6","7","8","9","10"};
    return levels[level];
}

typedef struct {
    unsigned image;
    uint8_t label;
} playing_art;

static bool name_character(unsigned char byte) {
    return byte>=128 || isalnum(byte);
}

static unsigned favorite_match(const char *label,const char *favorite,size_t bytes) {
    if (!label) return 0;
    if (!strcasecmp(label,favorite)) return MAIN_TEXT_MAX+1u+(unsigned)bytes;
    // A station may publish its slogan and name together in a playback label.
    // Keep the name bounded by whole words so "Radio 1" cannot match "Radio 10".
    if (bytes<5) return 0;
    for (const char *p=label;*p;++p)
        if ((p==label || !name_character(p[-1])) && !strncasecmp(p,favorite,bytes) &&
            !name_character(p[bytes])) return (unsigned)bytes;
    return 0;
}

static playing_art media_artwork(void) {
    playing_art result={0};
#ifdef ESP_PLATFORM
    if (media_context && media_art_target(selected,0)) return (playing_art){.image=1,.label=4};
#endif
    if (!media_context || !media_player.favorite_art) return result;
    const char *status=context_text(2);
    if (!status || (strcmp(status,"Playing") && strcmp(status,"Speelt") && strcmp(status,"En cours"))) return result;

    const char *labels[]={context_text(4),context_text(5),context_text(6)};
    unsigned best=0;
    const uint8_t *entry=media_player.favorites;
    for (unsigned i=0;i<media_player.favorite_count;++i) {
        const unsigned bytes=*entry;
        const char *name=(const char *)(entry+1);
        unsigned score=0;
        uint8_t label=0;
        for (unsigned j=0;j<sizeof(labels)/sizeof(*labels);++j) {
            const unsigned match=favorite_match(labels[j],name,bytes);
            if (match>score) {
                score=match;
                label=4+j;
            }
        }
        if (score>best) {
            best=score;
            result=(playing_art){.image=entry[bytes+2],.label=label};
        } else if (score && score==best) result=(playing_art){0};
        entry+=bytes+3+media_player.favorite_categories_wire+2*media_player.favorite_group_keys;
    }
    return result;
}

static bool media_detail_label(main_object *o) {
    const playing_art art=media_artwork();
    if (!art.image) return false;
    const char *title=context_text(art.label);
    const char *subtitle=context_text(art.label==4?5:4);
    if (o->value_id==6) {
        o->type=SHARED_MEDIA_HIDDEN;
        return true;
    }
    const bool secondary=o->value_id==5;
    o->y=secondary?164:126;
    o->height=secondary?22:36;
    o->size=secondary?0:27;
    o->audio_title=secondary?0:1;
    // Fit the programme description into one line, leaving the station's name above it.
    const char *label=secondary?subtitle:title;
    if (!label || !strcmp(label,"—")) label="";
    if (secondary && strlen(label)>52) {
        unsigned end=52;
        while (((unsigned char)label[end]&0xc0)==0x80) --end;
        while (end && label[end-1]==' ') --end;
        snprintf(o->text,sizeof(o->text),"%.*s…",(int)end,label);
    } else snprintf(o->text,sizeof(o->text),"%s",label);
    return true;
}

enum { MEDIA_GROUP_BADGE_VALUE = 7, MEDIA_HEADING_LEFT = 43, MEDIA_GROUPED_HEADING_LEFT = 84 };

// Resolves a group badge against the selected player's current group value.
static void resolve_group_badge(main_object *object) {
    if (media_context && object->value_id == MEDIA_GROUP_BADGE_VALUE)
        object->value_id = media_player.group_value;
    const char *number = media_group_number(object->value_id);
    if (number && !member_overview_name) {
        snprintf(object->text, sizeof(object->text), "%s", number);
        object->type = SHARED_MEDIA_TEXT;
    } else object->type = SHARED_MEDIA_HIDDEN;
}

// Resolves text and numeric chart values through the current view context.
static void resolve_object_text(main_object *object) {
    const char *value = context_text(object->value_id);
    if (object->type == MAIN_RAIN_CHART_TYPE) {
        if (value) snprintf(object->text, sizeof(object->text), "%s", value);
    } else if ((contextual || object->value_id > 255 ||
            !panel_clock_text(object->value_id, object->text, sizeof(object->text))) && value) {
        snprintf(object->text, sizeof(object->text), "%s", value);
    }
}

// Applies the active device and media view's geometry, values and visibility.
static void apply_context(main_object *o) {
    if (context_name) {
        if (o->value_id==1) {
            o->value_id=0;
            if (media_context && o->x==MEDIA_GROUPED_HEADING_LEFT && !media_group_number(media_player.group_value)) {
                o->width+=MEDIA_GROUPED_HEADING_LEFT-MEDIA_HEADING_LEFT;
                o->x=MEDIA_HEADING_LEFT;
            }
            if (favorite_image && favorite_position[0]) {
                o->y=133;
                o->height=52;
                o->text_alignment=2;
            }
        }
        else if (o->value_id>=2&&o->value_id<=context_last_value) {
            const bool media_label=media_context && o->type==SHARED_MEDIA_TEXT && o->value_id>=4 && o->value_id<=6;
            if (media_label) o->audio_title=o->value_id-3;
            const bool with_art=media_label && media_detail_label(o);
            o->value_id=context_values[o->value_id-2];
            if (context_last_value>3 && !o->value_id && !with_art) o->type=SHARED_MEDIA_HIDDEN;
            if (media_context && !with_art && ((o->id==3 && context_values[4] && context_values[2] &&
                shared_value_get(context_values[2]) && !strcmp(shared_value_get(context_values[2]),"—")) ||
                (o->id==9 && context_values[2] && shared_value_get(context_values[2]) &&
                strcmp(shared_value_get(context_values[2]),"—")))) o->type=SHARED_MEDIA_HIDDEN;
        }
        if (media_context && ((o->id==6 && !context_values[1]) ||
            ((o->id==7 || o->id==8) && !media_adjustable))) o->type=SHARED_MEDIA_HIDDEN;
        if (context_last_value==3 && !context_values[1] && (o->id==3 || o->id==4)) o->type=SHARED_MEDIA_HIDDEN;
    }
    if (contextual && favorite_view && !favorite_position[0] && (o->value_id==2 || o->value_id==3))
        o->type=SHARED_MEDIA_HIDDEN;
}

static const main_view_value_resolver live_values = {
    .text = resolve_object_text,
    .group_badge = resolve_group_badge,
    .media_text = context_media_text,
    .context = apply_context,
};

static uint8_t *allocate(void) {
    return heap_caps_malloc_prefer(MAIN_WIRE_MAX, 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}
static void key_for(char key[8], uint8_t page) { snprintf(key, 8, "p%u", page); }
esp_err_t main_views_init(void) {
    const esp_partition_t *part = NULL;
    esp_err_t e = esp_partition_register_external(NULL, STORE_OFFSET, STORE_SIZE, STORE,
        ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &part);
    if (e == ESP_OK) e = nvs_flash_init_partition_ptr(part);
    ready = e == ESP_OK;
    return e;
}
// Reads a placed or legacy layout into the caller’s existing buffer.
size_t main_views_read(uint8_t page, uint8_t *wire) {
    if (page > PANEL_MAX_PAGES) return 0;
    if (panel_design_active()) {
        size_t size;
        const uint8_t *data = panel_design_record(DESIGN_MAIN, page, 0, &size);
        if (data) memcpy(wire, data, size);
        return size;
    }
    if (!ready) return 0;
    nvs_handle_t h;
    if (nvs_open_from_partition(STORE, "views", NVS_READONLY, &h) != ESP_OK) return 0;
    char key[8]; key_for(key, page);
    size_t size = MAIN_WIRE_MAX;
    esp_err_t e = nvs_get_blob(h, key, wire, &size);
    nvs_close(h);
    return e == ESP_OK && main_view_format_valid(wire, size, PANEL_MAX_PAGES, NULL) && main_view_format_page(wire) == page ? size : 0;
}
// Page 0 is a stored layer, never a selectable page. Index its visible
// records once per page change so rendering does not rescan the masks.
static void select_shared(void) {
    visible_shared_count = 0;
    if (!selected || !lengths[0]) return;
    const uint64_t page_bit = UINT64_C(1) << (selected - 1);
    const uint8_t *p = main_view_format_objects(cache[0]), *end = cache[0] + lengths[0];
    for (unsigned i = 0; i < main_view_format_count(cache[0]); ++i) {
        const uint64_t mask = main_view_format_read_mask(cache[0], &p);
        const uint16_t offset = p - cache[0];
        uint32_t refs = 0;
        if (!main_view_format_read_object(&p, end, NULL, NULL, panel_design_active() ? &refs : NULL)) break;
        if (mask & page_bit) visible_shared[visible_shared_count++] = offset;
    }
}

// Bind directly to the validated record, or load a mutable legacy layout from NVS.
static bool load_page(uint8_t page) {
    if (cache[page]) return false;
    if (panel_design_active()) {
        cache[page] = panel_design_record(DESIGN_MAIN, page, 0, &lengths[page]);
        return cache[page] != NULL;
    }
    uint8_t *wire = allocate();
    if (!wire) return false;
    lengths[page] = main_views_read(page, wire);
    cache[page] = legacy_layout[page] = wire;
    return true;
}

// Validates and stores a legacy layout before updating its cached copy.
esp_err_t main_views_save(const uint8_t *wire, size_t size, uint8_t pages) {
    if (panel_design_active()) return ESP_ERR_INVALID_STATE;
    if (!main_view_format_valid(wire, size, pages, NULL)) return ESP_ERR_INVALID_ARG;
    if (!ready) return ESP_ERR_INVALID_STATE;
    // Reserve RAM before committing so a successful save is immediately usable.
    uint8_t *copy = allocate();
    if (!copy) return ESP_ERR_NO_MEM;
    memcpy(copy, wire, size);
    nvs_handle_t h;
    esp_err_t e = nvs_open_from_partition(STORE, "views", NVS_READWRITE, &h);
    if (e == ESP_OK) {
        char key[8]; key_for(key, main_view_format_page(wire));
        e = nvs_set_blob(h, key, wire, size);
        if (e == ESP_OK) e = nvs_commit(h);
        nvs_close(h);
    }
    if (e == ESP_OK) {
        unsigned i = main_view_format_page(wire);
        free(legacy_layout[i]); cache[i] = legacy_layout[i] = copy; lengths[i] = size;
        if (i == 0) select_shared();
        ++generation;
    } else free(copy);
    return e;
}
unsigned main_views_select(uint8_t page) {
    if (!page || page > PANEL_MAX_PAGES) return generation;
    const bool shared_loaded = load_page(0);
    const bool page_loaded = load_page(page);
    if (selected != page || shared_loaded || page_loaded) {
        selected = page;
        select_shared();
        ++generation;
    }
    return generation;
}
unsigned main_views_view_generation(void) { return view_generation; }
uint8_t main_views_alternate(void) { return alternate_id; }

// Selects the base or alternate view and leaves the device context.
void main_views_show(uint8_t alternate) {
    if (alternate == alternate_id && !contextual) return;
    size_t size = 0;
    const uint8_t *view = alternate ? panel_design_record(DESIGN_ALTERNATE_MAIN, 0, alternate, &size) : NULL;
    if (alternate && !view) return;
    requested_image=0;
    contextual=false;
    media_overview_slots=media_group_anchor=0;
    media_group_prediction[0]=0;
    member_overview_name=NULL;
    heat_target=0;
    context_last_value=0;
    context_name=NULL;
    alternate_id = alternate;
    alternate_view = view;
    alternate_length = size;
    ++generation;
    ++view_generation;
}

// Selects a device view and configures its local value bindings.
void main_views_show_context(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level) {
    // Selecting another item in the same view can update its content incrementally.
    if (!contextual || media_overview_slots || view != alternate_view || status != context_values[0] || level != context_values[1])
        ++view_generation;
    contextual=true;
    media_overview_slots=media_group_anchor=0;
    media_group_prediction[0]=0;
    member_overview_name=NULL;
    heat_target=0;
    media_context=false;
    group_context=false;
    favorite_view=false;
    favorite_image=requested_image=0;
    favorite_position[0]=0;
    context_last_value=3;
    alternate_id=0;
    alternate_view=view;
    alternate_length=size;
    context_name=name;
    context_values[0]=status;
    context_values[1]=level;
    ++generation;
}
void main_views_show_heat(const uint8_t *view,size_t size,const device_list_entry *item) {
    main_views_show_context(view,size,NULL,item->status,item->level);
    heat_target=item->level;
}

// Combines the validated fixed header and visible player cards without copying their objects.
void main_views_show_media_overview(const device_list_view *shell,const device_list_view *cards,
    const uint16_t *group_values,unsigned slots,unsigned sheet,unsigned sheets,const char *name) {
    main_views_show_context(shell->main,shell->main_size,NULL,0,0);
    memcpy(media_cards,cards,slots*sizeof(*cards));
    memcpy(media_group_values,group_values,slots*sizeof(*group_values));
    media_overview_slots=slots;
    member_overview_name=name;
    snprintf(media_sheet_counter,sizeof(media_sheet_counter),"%u / %u",sheet,sheets);
}

// Keep only the numeric reference between frames, never a borrowed PSRAM pointer.
unsigned main_views_favorite_request(void) { return contextual ? requested_image : 0; }

// Resolve the browser or playback cover from the active design or its transient cache.
const uint8_t *main_views_artwork(unsigned *edge, unsigned *top) {
    requested_image=0;
    if (!contextual) return NULL;
    const bool browsing=favorite_position[0]!=0;
#ifdef ESP_PLATFORM
    if(!browsing && media_context && media_art_target(selected,0))return NULL;
#endif
    const unsigned image=browsing?favorite_image:media_artwork().image;
    if(!image)return NULL;
    *top=browsing?50:43;
#ifdef ESP_PLATFORM
    size_t size;
    const uint8_t *descriptor=panel_design_record(DESIGN_FAVORITE_ART,0,0,&size);
    if(size==2 && descriptor && image<=descriptor[1]) {
        requested_image=image;
        *edge=descriptor[0];
        return favorite_cache_pixels(image);
    }
#endif
    return panel_design_favorite_art(image,edge);
}
void main_views_show_favorite(const uint8_t *view,size_t size,const char *name,unsigned image,uint8_t index,uint8_t count) {
    main_views_show_context(view,size,name,0,0);
    context_last_value=2;
    favorite_view=true;
    if (count) snprintf(favorite_position,sizeof(favorite_position),"%u/%u",index+1u,(unsigned)count);
    favorite_image=image;
}
void main_views_show_group(const uint8_t *view,size_t size,const char *name,uint16_t status,uint8_t index) {
    main_views_show_context(view,size,name,status,0);
    group_context=true;
    group_index=index;
    context_last_value=2;
}

// Switches the standard audio volume readout to the group projection.
void main_views_set_media_group(unsigned anchor) { media_group_anchor=anchor; }

// Checks whether a level update affects the active group.
bool main_views_group_level_changed(uint16_t id) {
    return media_group_anchor && panel_media_overview_group_level(media_group_anchor,id);
}

void main_views_show_media(const uint8_t *view,size_t size,const device_list_entry *item) {
    main_views_show_context(view,size,item->name,item->status,item->level);
    media_context=true;
    media_adjustable=(item->actions & 96u)!=0;
    media_player=*item;
    context_last_value=6;
    context_values[2]=item->color;
    context_values[3]=item->temperature;
    context_values[4]=item->hue;
}

void main_views_show_lamp(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,uint16_t color,uint16_t temperature) {
    main_views_show_context(view,size,name,status,level);
    context_last_value=5;
    context_values[2]=color;
    context_values[3]=temperature;
}

void main_views_show_lamp_mode(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,
                               uint16_t color,uint16_t temperature,uint16_t hue,uint16_t saturation) {
    main_views_show_lamp(view,size,name,status,level,color,temperature);
    context_values[4]=hue;
    context_values[5]=saturation;
    context_last_value=7;
}

static const uint8_t *local_view(void) {
    if (alternate_view) return alternate_view;
    return selected && lengths[selected] ? cache[selected] : NULL;
}

// Identify the selected media detail without exposing other contextual screens.
unsigned main_media_status(void) {
    return contextual && media_context ? context_values[0] : 0;
}

uint8_t main_views_base_page(void) {
    return contextual || alternate_view ? 0 : selected;
}

bool main_views_active(void) {
    return local_view() || visible_shared_count;
}
// Returns the active local view’s background.
panel_rgb main_views_background(void) {
    const uint8_t *p = local_view();
    return p ? main_view_format_background(p) : (panel_rgb){0};
}
// Counts objects in the active local or alternate view.
static unsigned local_count(void) {
    const uint8_t *p = local_view();
    return p ? main_view_format_count(p) : 0;
}
// Includes the objects in each occupied audio cell.
unsigned main_views_count(void) {
    unsigned count=local_count() + (contextual ? 0 : visible_shared_count);
    for (unsigned slot=0;slot<media_overview_slots;++slot)
        if (media_cards[slot].main) count+=main_view_format_count(media_cards[slot].main);
    return count;
}

// Decodes one object's local binding before placing the card in the destination cell.
static bool read_media_card_object(unsigned index, main_object *out, uint32_t *images) {
    for (unsigned slot=0;slot<media_overview_slots;++slot) {
        const device_list_view *card=&media_cards[slot];
        if (!card->main) continue;
        const unsigned count=main_view_format_count(card->main);
        if (index>=count) { index-=count; continue; }
        const uint8_t *p=main_view_format_objects(card->main), *end=card->main+card->main_size;
        for (unsigned i=0;i<=index;++i)
            if (!main_view_format_read_object(&p,end,out,i==index?&live_values:NULL,images)) return false;
        const uint16_t group_value=media_group_values[slot];
        if (!index && media_group_color(media_group_index(group_value),&out->color)) {
            out->type=MAIN_OVERLAY_RECT;
            out->size=5;
            out->value_id=group_value;
        }
        const unsigned dx=(slot%2)*DEVICE_LIST_MEDIA_COLUMN_STEP;
        const unsigned dy=(slot/2)*device_list_media_row_step(media_overview_slots);
        out->x+=dx;
        out->y+=dy;
        if (out->underline) {
            out->underline_x+=dx;
            out->underline_y+=dy;
        }
        return true;
    }
    return false;
}
// Reads a visible object and resolves its live values for the active view.
bool main_views_object(unsigned index, main_object *out) {
    uint32_t refs = 0;
    uint32_t *images = panel_design_active() ? &refs : NULL;
    const unsigned local = local_count();
    if (index < local) {
        const uint8_t *view = local_view();
        const uint8_t *p = main_view_format_objects(view), *end = view + (alternate_view ? alternate_length : lengths[selected]);
        for (unsigned i = 0; i <= index; ++i)
            if (!main_view_format_read_object(&p, end, out, i == index ? &live_values : NULL, images)) return false;
        if (media_overview_slots && index==1)
            strlcpy(out->text,media_sheet_counter,sizeof(out->text));
        if (member_overview_name && !index)
            strlcpy(out->text,member_overview_name,sizeof(out->text));
    } else if (media_overview_slots) {
        if (!read_media_card_object(index-local,out,images)) return false;
        out->id=index+1;
    } else {
        const unsigned shared = index - local;
        if (shared >= visible_shared_count) return false;
        const uint8_t *p = cache[0] + visible_shared[shared];
        if (!main_view_format_read_object(&p, cache[0] + lengths[0], out, &live_values, images)) return false;
    }
    return true;
}
// Replaces one object in a legacy cached view and invalidates the render when it changes.
esp_err_t main_views_update(const uint8_t *wire, size_t size, uint8_t pages) {
    if (panel_design_active()) return ESP_ERR_INVALID_STATE;
    const uint8_t *record;
    uint8_t i;
    main_object replacement;
    if (!main_view_format_update(wire, size, pages, &replacement, &i, &record)) return ESP_ERR_INVALID_ARG;
    const size_t record_size = size - (record - wire);
    if (!cache[i] && !load_page(i)) return ESP_ERR_NO_MEM;
    esp_err_t e = ESP_ERR_INVALID_ARG;
    if (lengths[i]) {
        const uint8_t *begin = main_view_format_objects(cache[i]), *end = cache[i]+lengths[i];
        for (unsigned n=0; n<main_view_format_count(cache[i]); ++n) {
            const uint8_t *p = begin;
            main_object o;
            if (!main_view_format_read_object(&p, end, &o, NULL, NULL)) break;
            if (o.id == replacement.id) {
                if ((size_t)(p-begin)==record_size && !memcmp(begin,record,record_size)) { e=ESP_OK; break; }
                size_t next = lengths[i] - (p-begin) + record_size;
                if (next <= MAIN_WIRE_MAX) {
                    size_t offset = begin-cache[i];
                    memmove(legacy_layout[i]+offset+record_size, p, end-p);
                    memcpy(legacy_layout[i]+offset, record, record_size);
                    lengths[i] = next; ++generation; e = ESP_OK;
                }
                break;
            }
            begin = p;
        }
    }
    return e;
}

// Validates the binary layout for its address in the design.
bool main_views_validate_design(const uint8_t *wire, size_t size, uint8_t page,
                                uint8_t page_count, uint32_t *references) {
    return main_view_format_valid(wire, size, page_count, references) && main_view_format_page(wire) == page;
}

void main_views_design_changed(void) {
    memset(adjustments,0,sizeof(adjustments));
    main_views_show(0);
    shared_value_clear_wide();
    for (unsigned i = 0; i <= PANEL_MAX_PAGES; ++i) {
        free(legacy_layout[i]);
        legacy_layout[i] = NULL;
        cache[i] = NULL;
        lengths[i] = 0;
    }
    visible_shared_count = 0;
    ++generation;
}
