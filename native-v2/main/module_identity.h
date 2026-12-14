#pragma once
#include <stdbool.h>
#include <stdint.h>

typedef enum { BP_UNKNOWN, BP_BAR, BP_DISPLAY_V2, BP_DISPLAY_LEGACY } bp_module_type;

static inline bool bp_is_main_display(bp_module_type type) {
    return type == BP_DISPLAY_V2 || type == BP_DISPLAY_LEGACY;
}

static inline unsigned bp_rgb_count(bp_module_type type) {
    return type == BP_DISPLAY_V2 ? 8 : type == BP_BAR ? 4 : 0;
}

// GP7 is pulled up on the original bars, whose LEDs expect RGB byte order.
static inline bool bp_bar_uses_rgb_order(bp_module_type type, uint8_t signature) {
    return type == BP_BAR && (signature & 0x80);
}

// Recovered branch order from original 3.1.8-V2 image, not a bus device-ID.
static inline bp_module_type bp_classify(uint8_t signature, bool stable) {
    if (!stable) return BP_UNKNOWN;
    if (signature & 0x02) return BP_BAR;
    return (signature & 0x01) ? BP_DISPLAY_V2 : BP_DISPLAY_LEGACY;
}

static inline uint8_t bp_cs_outputs(bp_module_type type) {
    return type == BP_BAR ? 0x22 :
           bp_is_main_display(type) ? 0x20 : 0;
}

static inline const char *bp_type_name(bp_module_type type) {
    switch (type) {
        case BP_BAR: return "bar";
        case BP_DISPLAY_V2: return "display_v2";
        case BP_DISPLAY_LEGACY: return "display_legacy";
        default: return "unknown";
    }
}
