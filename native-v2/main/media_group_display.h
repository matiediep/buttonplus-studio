#pragma once

#include "shared_values.h"
#include <string.h>

enum { MEDIA_GROUP_NUMBER_MAX = 99 };

// Reads the optional group number following the existing room bitmap.
static inline const char *media_group_number(uint16_t value_id) {
    const char *value = value_id ? shared_value_get(value_id) : NULL;
    const char *suffix = value ? strchr(value, ':') : NULL;
    if (!suffix || suffix[1]<'1' || suffix[1]>'9') return NULL;
    if (suffix[2] && (suffix[2]<'0' || suffix[2]>'9' || suffix[3])) return NULL;
    return suffix+1;
}

// Reads one confirmed room membership from the bitmap before the group number.
static inline char media_group_member_state(uint16_t value_id,unsigned index) {
    const char *value=value_id?shared_value_get(value_id):NULL;
    if (!value) return 0;
    for (unsigned i=0;i<index;++i) if (!value[i] || value[i]==':') return 0;
    return value[index]=='0'||value[index]=='1'?value[index]:0;
}

// Returns the group identity used to position a player within its page.
static inline uint8_t media_group_index(uint16_t value_id) {
    const char *number = media_group_number(value_id);
    if (!number) return 0;
    return number[1] ? 10*(number[0]-'0')+number[1]-'0' : number[0]-'0';
}

// Matches the five numbered tile backgrounds used by the Studio overview.
static inline bool media_group_color(unsigned group, panel_rgb *out) {
    const panel_rgb palette[] = {{166,66,47}, {40,112,69}, {121,64,120}, {139,100,25}, {151,52,92}};
    if (!group || group>sizeof(palette)/sizeof(*palette)) return false;
    *out = palette[group-1];
    return true;
}
