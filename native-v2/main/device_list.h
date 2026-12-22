#pragma once
#include "panel_model.h"
#include "cover_gestures.h"
#include "lamp_gestures.h"
#include "media_controls.h"
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { DEVICE_LIST_MAX = 30, DEVICE_LIST_HEADER = 10, DEVICE_LIST_EVENT_BASE = 98, DEVICE_LIST_LAMP = 3, DEVICE_LIST_LAMP_MODES = 4, DEVICE_LIST_LAMP_COLOUR_PAIR = 5, DEVICE_LIST_MEDIA = 6, DEVICE_LIST_MEDIA_FAVORITES = 7, DEVICE_LIST_FAVORITE_EVENT = 64, DEVICE_LIST_FAVORITES_MAX = 128, DEVICE_LIST_MEDIA_ACTIONS = 7, DEVICE_LIST_ACTIONS = 5 };
enum { DEVICE_LIST_MEDIA_GROUPS = 8, DEVICE_LIST_FAVORITE_ART = 9, DEVICE_LIST_GROUP_STATUS = 30, DEVICE_LIST_GROUP_JOIN = 32, DEVICE_LIST_GROUP_LEAVE = 192, DEVICE_LIST_HEAT = 10, DEVICE_LIST_HEAT_LOCAL = 11, DEVICE_LIST_COVER = 12, DEVICE_LIST_MEDIA_CATEGORIES = 13, DEVICE_LIST_LAMP_SCENES = 14, DEVICE_LIST_ROOM_KEYS = 15, DEVICE_LIST_LAMP_LAYOUT = 16, DEVICE_LIST_SCENE_LAYOUT = 17, DEVICE_LIST_COVER_LAYOUT = 18 };
enum { DEVICE_LIST_MEDIA_TV = 1, DEVICE_LIST_MEDIA_VOLUME_HOLD = 2, DEVICE_LIST_MEDIA_CATEGORIZED = 4, DEVICE_LIST_MEDIA_FAVORITE_PLAYBACK = 8, DEVICE_LIST_MEDIA_FAVORITE_ALL = 16, DEVICE_LIST_MEDIA_VOLUME_STEP = 32, DEVICE_LIST_MEDIA_VOLUME_REPEAT = 31 };

enum { DEVICE_LIST_EXTENDED = 0x80, DEVICE_LIST_SHORTCUTS = 0x40, DEVICE_LIST_DIRECT = 0x20, DEVICE_LIST_LIVE_MEDIA = 0x10, DEVICE_LIST_MEDIA_GROUP_DETAIL = 0x08, DEVICE_LIST_MEDIA_CONTROLS = 1, DEVICE_LIST_LAMP_GESTURES = 2, DEVICE_LIST_LIVE_SCENES = 4, DEVICE_SCENE_READ = 228, DEVICE_LIST_MEDIA_SHELLS = 3, DEVICE_LIST_MEDIA_COLUMN_STEP = 144 };
enum { DEVICE_MEDIA_GROUP_CONTEXT = 0x8000 };
enum { DEVICE_OVERVIEW_PRIMARY = 224, DEVICE_OVERVIEW_CLOSE, DEVICE_OVERVIEW_LOWER, DEVICE_OVERVIEW_RAISE };

typedef struct {
    uint8_t event, actions, overview_actions;
    uint16_t status, level, color, temperature, hue, saturation;
    const char *name;
    const uint8_t *favorites;
    uint8_t favorite_count, volume_step;
    const uint8_t *room_keys;
    bool favorite_art, favorite_categories_wire, favorite_categories, favorite_all, favorite_playback, favorite_group_keys, media_volume_hold;
    const uint8_t *groups;
    uint8_t group_count;
    uint16_t group_value;
    uint16_t cover_gestures, tilt;
    uint8_t cover_tilt_key, cover_tilt_directions, cover_keys, cover_endpoints[2];
    bool cover_adjust_position, cover_adjust_tilt;
    uint16_t adjustment_step;
    int32_t adjustment_min, adjustment_max;
} device_list_entry;

typedef struct {
    const uint8_t *main, *buttons;
    size_t main_size, button_size;
} device_list_view;

typedef struct {
    const uint8_t *data, *end, *entries, *views, *lamp_gestures, *media_controls;
    unsigned count, sheets, room_views;
    bool wide, extended, shortcuts, direct, live_media, group_detail;
} device_list;

static inline bool device_list_has_lamp_modes(unsigned kind) {
    return kind==DEVICE_LIST_SCENE_LAYOUT || kind==DEVICE_LIST_LAMP_LAYOUT || kind==DEVICE_LIST_ROOM_KEYS || kind==DEVICE_LIST_LAMP_SCENES || kind==DEVICE_LIST_LAMP_MODES || kind==DEVICE_LIST_LAMP_COLOUR_PAIR;
}

// Both covering layouts keep the same overview and two detail views per device.
static inline bool device_list_is_cover(unsigned kind) {
    return kind==DEVICE_LIST_COVER || kind==DEVICE_LIST_COVER_LAYOUT;
}

static inline bool device_list_is_heat(unsigned kind) {
    return kind==DEVICE_LIST_HEAT || kind==DEVICE_LIST_HEAT_LOCAL;
}

static inline bool device_list_is_media(unsigned kind) {
    return (kind>=DEVICE_LIST_MEDIA && kind<=DEVICE_LIST_FAVORITE_ART) || kind==DEVICE_LIST_MEDIA_CATEGORIES;
}

static inline const char *device_list_read_name(const uint8_t **cursor, const uint8_t *end) {
    const uint8_t *p=*cursor;
    if (end-p<2 || !p[0] || p[0]>96 || end-p<p[0]+2 || p[p[0]+1]) return NULL;
    for (unsigned i=1;i<=p[0];++i) if (p[i]<32 || p[i]==127) return NULL;
    *cursor=p+p[0]+2;
    return (const char *)(p+1);
}

static inline const uint8_t *device_list_favorite_entry(const device_list_entry *entry, unsigned index) {
    if (index>=entry->favorite_count) return NULL;
    const uint8_t *p=entry->favorites;
    for (unsigned i=0;i<index;++i) p+=p[0]+2+entry->favorite_art+entry->favorite_categories_wire+2*entry->favorite_group_keys;
    return p;
}
static inline const char *device_list_favorite(const device_list_entry *entry, unsigned index) {
    const uint8_t *p=device_list_favorite_entry(entry,index);
    return p?(const char *)(p+1):NULL;
}
static inline unsigned device_list_favorite_image(const device_list_entry *entry, unsigned index) {
    if (!entry->favorite_art) return 0;
    const uint8_t *p=device_list_favorite_entry(entry,index);
    return p?p[p[0]+2]:0;
}
// Category zero selects the original, unfiltered list. Return an absolute event index.
static inline unsigned device_list_favorite_selection(const device_list_entry *entry, unsigned category,
        unsigned position, unsigned *count) {
    *count=0;
    unsigned selected=entry->favorite_count;
    const uint8_t *p=entry->favorites;
    for (unsigned i=0;i<entry->favorite_count;++i) {
        const unsigned size=p[0]+2+entry->favorite_art+entry->favorite_categories_wire+2*entry->favorite_group_keys;
        if (!category || (entry->favorite_categories_wire && p[p[0]+2+entry->favorite_art]==category)) {
            if (*count==position) selected=i;
            ++*count;
        }
        p+=size;
    }
    return selected;
}

static inline const char *device_list_group(const device_list_entry *entry, unsigned index) {
    if (index>=entry->group_count) return NULL;
    const uint8_t *p=entry->groups;
    for (unsigned i=0;i<index;++i) p+=p[0]+2;
    return (const char *)(p+1);
}

static inline unsigned device_list_u16(const uint8_t *bytes) {
    return bytes[0] | (unsigned)bytes[1] << 8;
}

// Returns the page-scoped identity used to deduplicate favorite labels.
static inline uint16_t device_list_favorite_group_key(const device_list_entry *entry,unsigned index) {
    const uint8_t *p=device_list_favorite_entry(entry,index);
    return p && entry->favorite_group_keys ?
        device_list_u16(p+p[0]+2+entry->favorite_art+entry->favorite_categories_wire) : 0;
}

static inline int32_t device_list_i32(const uint8_t *bytes) {
    return (int32_t)((uint32_t)device_list_u16(bytes) | (uint32_t)device_list_u16(bytes+2)<<16);
}

// Reads one entry, validating optional metadata before decoding its variable-length fields.
static inline bool device_list_read_entry(const uint8_t **cursor, const uint8_t *end, device_list_entry *entry, unsigned kind, bool wide, bool shortcuts, bool group_detail) {
    const uint8_t *p = *cursor;
    const bool media = device_list_is_media(kind);
    const bool heat = device_list_is_heat(kind);
    const bool heat_local = kind == DEVICE_LIST_HEAT_LOCAL;
    const bool cover = device_list_is_cover(kind);
    const bool mapped = kind==DEVICE_LIST_COVER_LAYOUT;
    const bool lamp = kind >= DEVICE_LIST_LAMP && !media && !heat && !cover;
    const unsigned width=wide?2:1;
    const unsigned references=cover?1:media?3:device_list_has_lamp_modes(kind)?4:lamp?2:0;
    const unsigned metadata=2+(2+references)*width;
    unsigned prefix=metadata+mapped+(heat_local?10:media||cover?1:0)+shortcuts;
    if (end-p<prefix+2 || (wide?p[0]!=0:(p[0]<DEVICE_LIST_EVENT_BASE || p[0]>=DEVICE_LIST_EVENT_BASE+DEVICE_LIST_MAX)))
        return false;
    const unsigned status=wide?device_list_u16(p+1):p[1];
    const unsigned level=wide?device_list_u16(p+3):p[2];
    const unsigned actions=p[1+2*width];
    const bool categories_wire=kind==DEVICE_LIST_MEDIA_CATEGORIES;
    const unsigned media_flags=DEVICE_LIST_MEDIA_TV|DEVICE_LIST_MEDIA_VOLUME_HOLD|DEVICE_LIST_MEDIA_VOLUME_STEP|
        (categories_wire?(DEVICE_LIST_MEDIA_CATEGORIZED|DEVICE_LIST_MEDIA_FAVORITE_PLAYBACK|DEVICE_LIST_MEDIA_FAVORITE_ALL):0);
    if (!status || (heat && !level) || actions>(cover&&wide?255:(media||heat||cover)?127:lamp?31:7) ||
            (media && (p[metadata]&~media_flags)))
        return false;
    unsigned volume_step=0;
    if (media && (p[metadata]&DEVICE_LIST_MEDIA_VOLUME_STEP)) {
        ++prefix;
        if (end-p<prefix+2 || !level || !(actions&96u)) return false;
        volume_step=p[metadata+1];
        if (!volume_step || volume_step>100) return false;
    }
    const unsigned mask=shortcuts?p[prefix-1]:0;
    uint16_t gestures=0;
    if (cover && (mask & COVER_CUSTOM)) {
        if (end-p<prefix+3 || !cover_gestures_valid(mask,p[prefix])) return false;
        gestures=device_list_u16(p+prefix-1);
        ++prefix;
    } else if (mask>15) return false;
    const uint8_t *refs=p+2+2*width;
    uint16_t ids[4]={0};
    for (unsigned i=0;i<references;++i) ids[i]=wide?device_list_u16(refs+i*width):refs[i];
    const uint8_t *next=p+prefix;
    const char *name=device_list_read_name(&next,end);
    if (!name) return false;
    *entry=(device_list_entry){.event=p[0],.status=status,.level=level,.actions=actions,.overview_actions=mask,.cover_gestures=gestures,.color=ids[0],
        .temperature=ids[1],.hue=ids[2],.saturation=media?(p[metadata]&DEVICE_LIST_MEDIA_TV):ids[3],
        .media_volume_hold=media && (p[metadata]&DEVICE_LIST_MEDIA_VOLUME_HOLD),.volume_step=volume_step,.name=name};
    if (cover) {
        const unsigned flags=p[metadata];
        // Bits 5 and 6 in actions remain side keys. The extension separately enables keys 6 and 7.
        if ((actions & 128) && (mapped || !(actions & 4))) return false;
        const unsigned layout=mapped?p[metadata+1]:0;
        entry->cover_keys=(actions & 31) | (mapped?(layout & 192)>>1:(actions & 128)?96:0);
        entry->cover_endpoints[0]=mapped?layout & 7:1;
        entry->cover_endpoints[1]=mapped?(layout>>3) & 7:2;
        entry->tilt=ids[0];
        entry->cover_tilt_key=flags & 15;
        entry->cover_adjust_position=(flags & 16) != 0;
        entry->cover_adjust_tilt=(flags & 32) != 0;
        entry->cover_tilt_directions=flags >> 6;
        if ((entry->cover_tilt_key && (entry->cover_tilt_key<3 || entry->cover_tilt_key>PANEL_BUTTON_COUNT || !entry->cover_tilt_directions))
                || (cover_hold_steps(gestures) && !entry->cover_adjust_position)
                || (entry->cover_adjust_position && !level)
                || (entry->cover_adjust_tilt && (!entry->tilt || entry->cover_tilt_directions!=3))) return false;
    }
    if (heat_local) {
        entry->adjustment_step=device_list_u16(p+metadata);
        entry->adjustment_min=device_list_i32(p+metadata+2);
        entry->adjustment_max=device_list_i32(p+metadata+6);
        if (entry->adjustment_step>10000 || entry->adjustment_min>entry->adjustment_max) return false;
    }
    if (kind==DEVICE_LIST_ROOM_KEYS) {
        if (end-next<1+DEVICE_LIST_ACTIONS) return false;
        if (*next) entry->room_keys=next;
        next+=1+DEVICE_LIST_ACTIONS;
    }
    if (kind==DEVICE_LIST_SCENE_LAYOUT || kind==DEVICE_LIST_ROOM_KEYS || kind==DEVICE_LIST_LAMP_SCENES || (media && kind>=DEVICE_LIST_MEDIA_FAVORITES)) {
        entry->favorite_group_keys=group_detail;
        entry->favorite_categories_wire=categories_wire;
        entry->favorite_categories=categories_wire && (p[metadata]&DEVICE_LIST_MEDIA_CATEGORIZED);
        entry->favorite_all=categories_wire && (p[metadata]&DEVICE_LIST_MEDIA_FAVORITE_ALL);
        if (entry->favorite_all && !entry->favorite_categories) return false;
        if (next==end || *next>DEVICE_LIST_FAVORITES_MAX ||
                (media && (!group_detail || actions&2u) && ((*next!=0 || entry->favorite_categories) != !!(actions&2u)))) return false;
        entry->favorite_count=*next++;
        entry->favorite_playback=categories_wire && (p[metadata]&DEVICE_LIST_MEDIA_FAVORITE_PLAYBACK);
        if (entry->favorite_playback && (!(actions&1u) || !entry->favorite_count)) return false;
        entry->favorite_art=kind==DEVICE_LIST_FAVORITE_ART || categories_wire;
        entry->favorites=next;
        for (unsigned i=0;i<entry->favorite_count;++i) {
            if (!device_list_read_name(&next,end)) return false;
            if (entry->favorite_art) {
                if (next==end) return false;
                ++next;
            }
            if (categories_wire && (next==end || *next++>3)) return false;
            if (group_detail) {
                if (end-next<2 || !device_list_u16(next)) return false;
                next+=2;
            }
        }
    }
    if (media && kind>=DEVICE_LIST_MEDIA_GROUPS) {
        if (end-next<width+1) return false;
        entry->group_value=wide?device_list_u16(next):next[0];
        next+=width;
        entry->group_count=*next++;
        if (entry->group_count>DEVICE_LIST_MAX || (!!entry->group_value != !!entry->group_count) ||
                ((actions&16u) && !entry->group_count)) return false;
        entry->groups=next;
        for (unsigned i=0;i<entry->group_count;++i)
            if (!device_list_read_name(&next,end)) return false;
    }
    *cursor=next;
    return true;
}

static inline bool device_list_read_view(const uint8_t **cursor, const uint8_t *end, device_list_view *view) {
    const uint8_t *p=*cursor;
    if (end-p<4) return false;
    const unsigned main=device_list_u16(p),buttons=device_list_u16(p+2);
    p+=4;
    if (main<6 || buttons<8 || (size_t)(end-p)<main+buttons) return false;
    *view=(device_list_view){p,p+main,main,buttons};
    *cursor=p+main+buttons;
    return true;
}

static inline unsigned device_list_slots(const device_list *list) {
    return list->data[7] ? 4 : list->data[5] ? 2 : 1;
}

// Overview keys beyond the first two pairs are appended after the wide counts.
static inline unsigned device_list_select_key(const device_list *list, unsigned slot) {
    return slot < 4 ? list->data[4 + slot] : list->data[DEVICE_LIST_HEADER + 4 + slot - 4];
}

static inline unsigned device_list_overview_slots(const device_list *list) {
    if (!list->extended) return device_list_slots(list);
    unsigned slots = device_list_slots(list);
    while (slots < 8 && device_list_select_key(list, slots)) ++slots;
    return slots;
}

// Spacing between rows in the compiled compact and expanded audio grids.
static inline unsigned device_list_media_row_step(unsigned slots) {
    if (slots<=4) return 90;
    const unsigned rows=(slots+1)/2;
    return (192-4*(rows-1))/rows+4;
}

// Kind 16 adds the physical keys by mode and a start policy just before the entries.
static inline const uint8_t *device_list_lamp_layout(const device_list *list) {
    if (list->data[0]==DEVICE_LIST_SCENE_LAYOUT) return list->entries-(DEVICE_LIST_ACTIONS+2);
    return list->data[0]==DEVICE_LIST_LAMP_LAYOUT ? list->entries-(DEVICE_LIST_ACTIONS+1) : NULL;
}

// Scene navigation is independent of the five adjustable mode bits.
static inline unsigned device_list_scene_key(const device_list *list) {
    return list->data[0]==DEVICE_LIST_SCENE_LAYOUT ? list->entries[-1] : 0;
}

// Only real module keys may be assigned, once each. Zero reserves an empty position.
static inline bool device_list_lamp_layout_valid(const device_list *list) {
    const uint8_t *map=device_list_lamp_layout(list);
    if (!map) return true;
    const unsigned scenes=list->data[0]==DEVICE_LIST_SCENE_LAYOUT;
    if (list->direct || map[DEVICE_LIST_ACTIONS]>DEVICE_LIST_ACTIONS+scenes ||
        (scenes && !device_list_scene_key(list) && (!list->lamp_gestures || !memchr(list->lamp_gestures,LAMP_SCENES,4) || map[5]==6))) return false;
    const unsigned slots=device_list_overview_slots(list);
    for (unsigned i=0;i<DEVICE_LIST_ACTIONS+scenes;++i) {
        const unsigned key=i==DEVICE_LIST_ACTIONS?device_list_scene_key(list):map[i];
        if (!key) continue;
        bool found=slots>1 && slots<=4 && key==list->data[8];
        for (unsigned j=0;j<slots && j<DEVICE_LIST_ACTIONS;++j)
            if (key==device_list_select_key(list,j)) found=true;
        if (!found) return false;
        for (unsigned j=0;j<i;++j) if (key==map[j]) return false;
    }
    return true;
}

static inline unsigned device_list_action_key(const device_list *list, unsigned slot) {
    const uint8_t *map=device_list_lamp_layout(list);
    if (map) return slot<DEVICE_LIST_ACTIONS ? map[slot] : 0;
    const unsigned fifth=device_list_overview_slots(list)>4 ? device_list_select_key(list,4) : list->data[8];
    if (device_list_is_heat(list->data[0]) || device_list_is_cover(list->data[0])) {
        const uint8_t *keys=list->data+4;
        if (slot==5 || slot==6) return slot-4;
        const unsigned slots=device_list_slots(list);
        return slot<slots ? keys[slot] : slot==slots && slots>1 ? fifth : 0;
    }
    if (device_list_is_media(list->data[0])) {
        const uint8_t *keys=list->data+4;
        const unsigned slots=device_list_slots(list);
        if (slot==0) return keys[0];
        if (slot==5 || slot==6) return slot-4;
        if (slots==4) return slot==4 ? fifth : keys[slot];
        if (slots==2) return slot==2 ? keys[1] : slot==3 ? keys[4] : 0;
        return 0;
    }
    if (slot < 2) return list->data[4 + slot];
    if (slot==2) return list->data[6] ? list->data[6] : list->data[5] ? list->data[8] : 0;
    if (list->data[0]<DEVICE_LIST_LAMP || !list->data[7]) return 0;
    // Keep mode IDs and events fixed; only the two physical key positions change.
    const bool paired=list->data[0]==DEVICE_LIST_LAMP_COLOUR_PAIR ||
        ((list->data[0]==DEVICE_LIST_LAMP_SCENES || list->data[0]==DEVICE_LIST_ROOM_KEYS) && list->data[7]);
    return (slot==3)!=paired ? list->data[7] : fifth;
}

// Resolve a lower control by physical order, including gaps between modules.
static inline unsigned device_list_cover_key(const device_list *list, unsigned slot) {
    if (slot<5) return device_list_action_key(list,slot);
    const unsigned count=device_list_overview_slots(list);
    if (count<6 || slot>6) return 0;
    return slot<count?device_list_select_key(list,slot):list->data[8];
}

// A mapped endpoint or tilt control must have its own visible, enabled key.
static inline bool device_list_cover_valid(const device_list *list, const device_list_entry *item) {
    unsigned used=0;
    for (unsigned i=0;i<7;++i) {
        if (!(item->cover_keys & (1u<<i))) continue;
        const unsigned key=device_list_cover_key(list,i);
        if (!key) return false;
        used|=1u<<key;
    }
    if (item->cover_tilt_key && !(used & (1u<<item->cover_tilt_key))) return false;
    for (unsigned i=0;i<2;++i) {
        const unsigned position=item->cover_endpoints[i];
        if (!position) continue;
        const unsigned key=device_list_cover_key(list,position-1);
        if (!key || !(used & (1u<<key)) || key==item->cover_tilt_key) return false;
        used&=~(1u<<key);
    }
    return true;
}

static inline bool device_list_keys_valid(const device_list *list) {
    const uint8_t *keys=list->data+4;
    const unsigned first=keys[0], next=keys[4], back=keys[5];
    if (first < 3 || !(first&1) || back < first+1 || back > PANEL_BUTTON_COUNT || (back&1)) return false;
    const unsigned slots = device_list_overview_slots(list);
    const unsigned capacity=list->extended ? 8 : 4;
    for (unsigned i=slots;i<capacity;++i)
        if (device_list_select_key(list,i)) return false;
    if (slots == 1) return next==2 && back==first+1;
    if ((slots&1) || next+1!=back) return false;
    unsigned previous = 1;
    for (unsigned i=0;i<slots;i+=2) {
        const unsigned left=device_list_select_key(list,i), right=device_list_select_key(list,i+1);
        if (!(left&1) || left<=previous || right!=left+1 || right>=next) return false;
        previous=right;
    }
    return true;
}

// More occupies the last available track key. Compact layouts open it by holding Play.
static inline unsigned device_list_media_more_key(const device_list *list) {
    return device_list_action_key(list,3);
}

// A high bit assigns a mode to the second button sheet. The display is shared.
static inline bool device_list_room_paged(const device_list_entry *item) {
    for (unsigned i=1;i<=DEVICE_LIST_ACTIONS;++i) if (item->room_keys[i]&128u) return true;
    return false;
}

// Validate the controller's physical bindings before accepting any room view.
static inline bool device_list_room_valid(device_list *list,const device_list_entry *item) {
    const uint8_t *map=item->room_keys;
    if (!map) return !item->favorite_count;
    if ((!item->favorite_count && !(list->wide && (list->data[3]&DEVICE_LIST_LIVE_SCENES))) || !list->data[5] || map[0]<6 || map[0]>37 || map[1]!=list->data[4]) return false;
    const bool paged=device_list_room_paged(item);
    unsigned used[2]={1u<<list->data[5],0};
    for (unsigned mode=0;mode<DEVICE_LIST_ACTIONS;++mode) {
        const unsigned value=map[mode+1], key=value&127u, sheet=value>>7;
        if (!value) {
            if (item->actions&(1u<<mode)) return false;
            continue;
        }
        bool valid=!paged && key==list->data[8];
        for (unsigned slot=0;slot<device_list_overview_slots(list);++slot)
            if (device_list_select_key(list,slot)==key) valid=true;
        if (!valid || !(item->actions&(1u<<mode)) || (used[sheet]&(1u<<key))) return false;
        used[sheet]|=1u<<key;
    }
    const unsigned views=map[0]+1u+paged;
    if (views>list->room_views) list->room_views=views;
    return true;
}

static inline unsigned device_list_detail_count(const device_list *list) {
    if (list->data[0]==DEVICE_LIST_SCENE_LAYOUT) return DEVICE_LIST_ACTIONS+2;
    if (list->data[0]==DEVICE_LIST_LAMP_LAYOUT) return DEVICE_LIST_ACTIONS+1; // Status only when no key applies.
    if (list->data[0]==DEVICE_LIST_ROOM_KEYS) return list->room_views;
    if (device_list_is_cover(list->data[0])) return list->count*2;
    if (device_list_is_heat(list->data[0])) return list->count;
    if (list->data[0]==DEVICE_LIST_MEDIA_CATEGORIES) return 7+2*list->group_detail;
    if (device_list_is_media(list->data[0])) return list->data[0]>=DEVICE_LIST_MEDIA_GROUPS?4+2*list->group_detail:list->data[0]-DEVICE_LIST_MEDIA+2;
    // One additional power view with the hold hint and one scene selector.
    if (list->data[0]==DEVICE_LIST_LAMP_SCENES) return DEVICE_LIST_ACTIONS+2;
    return device_list_has_lamp_modes(list->data[0]) ? DEVICE_LIST_ACTIONS : 1;
}

// Validates and indexes the list entries and their overview sections.
static inline bool device_list_open(device_list *list, const uint8_t *p, size_t size, unsigned page, unsigned pages) {
    if (!p || size<DEVICE_LIST_HEADER || p[0]<1 || p[0]>DEVICE_LIST_COVER_LAYOUT || (p[0]==DEVICE_LIST_COVER_LAYOUT && p[2]) || !p[1] || p[1]==page || p[1]>pages ||
        (p[0]==DEVICE_LIST_LAMP_COLOUR_PAIR && !p[7])) return false;
    const bool wide = p[2]==0 && !(p[3] & ~(DEVICE_LIST_EXTENDED|DEVICE_LIST_SHORTCUTS|DEVICE_LIST_DIRECT|DEVICE_LIST_LIVE_MEDIA|DEVICE_LIST_MEDIA_GROUP_DETAIL|DEVICE_LIST_LIVE_SCENES|DEVICE_LIST_LAMP_GESTURES|DEVICE_LIST_MEDIA_CONTROLS));
    if (wide && (p[3]&DEVICE_LIST_LIVE_SCENES) && p[0]!=14 && p[0]!=15 && p[0]!=17) return false;
    const bool extended = wide && (p[3] & DEVICE_LIST_EXTENDED);
    const bool shortcuts = wide && (p[3] & DEVICE_LIST_SHORTCUTS);
    const bool direct = wide && (p[3] & DEVICE_LIST_DIRECT);
    const bool live_media = wide && (p[3] & DEVICE_LIST_LIVE_MEDIA);
    const bool group_detail = wide && (p[3] & DEVICE_LIST_MEDIA_GROUP_DETAIL);
    const bool lamp = device_list_has_lamp_modes(p[0]);
    if ((group_detail && !live_media) || (live_media && (!device_list_is_media(p[0]) || p[0]<DEVICE_LIST_MEDIA_GROUPS)) ||
        (direct && (!shortcuts || !lamp)) ||
        (shortcuts && !lamp && !device_list_is_media(p[0]) && !device_list_is_cover(p[0]))) return false;
    const bool gestures=wide && (p[3]&DEVICE_LIST_LAMP_GESTURES);
    const bool controls=wide && (p[3]&DEVICE_LIST_MEDIA_CONTROLS);
    if (controls && (!shortcuts || !device_list_is_media(p[0]))) return false;
    if (gestures && (!lamp || direct || !shortcuts)) return false;
    const unsigned base=DEVICE_LIST_HEADER+(wide?4:0)+(extended?4:0);
    const unsigned header_size = base + (controls?MEDIA_CONTROL_BYTES:0) + (gestures?4:0) + (p[0]==DEVICE_LIST_SCENE_LAYOUT?DEVICE_LIST_ACTIONS+2:p[0]==DEVICE_LIST_LAMP_LAYOUT?DEVICE_LIST_ACTIONS+1:0);
    if (size<header_size || (controls && !media_controls_valid(p+base)) || (gestures && !lamp_gestures_valid(p+base))) return false;
    const unsigned count = wide?device_list_u16(p+DEVICE_LIST_HEADER):p[2];
    const unsigned sheets = wide?device_list_u16(p+DEVICE_LIST_HEADER+2):p[3];
    const uint8_t *entries=p+header_size,*cursor=entries,*end=p+size;
    device_list header={.media_controls=controls?p+base:NULL,.lamp_gestures=gestures?p+base:NULL,.data=p,.entries=entries,.end=end,.count=count,.sheets=sheets,.wide=wide,
        .extended=extended,.shortcuts=shortcuts,.direct=direct,.live_media=live_media,.group_detail=group_detail};
    if (!device_list_keys_valid(&header) || !device_list_lamp_layout_valid(&header)) return false;
    if (p[0]==DEVICE_LIST_MEDIA_CATEGORIES &&
            (!device_list_action_key(&header,1) || !device_list_action_key(&header,2) ||
             !device_list_action_key(&header,3))) return false;
    const unsigned slots=device_list_overview_slots(&header);
    if (!count || (group_detail && count>DEVICE_MEDIA_GROUP_CONTEXT) || (!wide && count>DEVICE_LIST_MAX) || (p[0]==2 && count!=1) ||
            sheets!=(live_media?DEVICE_LIST_MEDIA_SHELLS+count:(count+slots-1)/slots)) return false;
    device_list_entry entry;
    // Media selectors may open favourites or groups without a dedicated standard key.
    uint8_t allowed=controls?18:p[0]==DEVICE_LIST_COVER && slots>=6 ? 128 : 0;
    for (unsigned key=0;key<((device_list_is_media(p[0])||device_list_is_heat(p[0])||device_list_is_cover(p[0]))?DEVICE_LIST_MEDIA_ACTIONS:DEVICE_LIST_ACTIONS);++key)
        if (device_list_action_key(&header,key)) allowed|=1u<<key;
    for (unsigned i=0;i<count;++i)
        if (!device_list_read_entry(&cursor,end,&entry,p[0],wide,shortcuts,group_detail) || (entry.actions&~allowed) ||
                (p[0]==DEVICE_LIST_COVER_LAYOUT && !device_list_cover_valid(&header,&entry)) ||
                (p[0]==DEVICE_LIST_ROOM_KEYS && !device_list_room_valid(&header,&entry))) return false;
    if (p[0]==DEVICE_LIST_ROOM_KEYS && !header.room_views) return false;
    const uint8_t *views=cursor;
    device_list_view view;
    for (unsigned i=0;i<sheets+device_list_detail_count(&header);++i) if (!device_list_read_view(&cursor,end,&view)) return false;
    if (cursor!=end) return false;
    *list=header;
    list->views=views;
    return true;
}

static inline bool device_list_entry_at(const device_list *list, unsigned index, device_list_entry *entry) {
    if (!list->data || index>=list->count) return false;
    const uint8_t *p=list->entries;
    for (unsigned i=0;i<=index;++i) if (!device_list_read_entry(&p,list->views,entry,list->data[0],list->wide,list->shortcuts,list->group_detail)) return false;
    return true;
}

/* Shared detail layouts precede the overview sheets. */
static inline bool device_list_view_at(const device_list *list, unsigned index, device_list_view *view) {
    if (!list->data || index>=list->sheets+device_list_detail_count(list)) return false;
    const uint8_t *p=list->views;
    for (unsigned i=0;i<=index;++i) if (!device_list_read_view(&p,list->end,view)) return false;
    return true;
}
