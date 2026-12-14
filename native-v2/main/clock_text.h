#pragma once
#include <stdint.h>

enum { CLOCK_BLINK_PHASE_US = 2000000 };
static inline int64_t clock_blink_phase(int64_t now) { return now / CLOCK_BLINK_PHASE_US; }

static inline int clock_digit(char c) { return c >= '0' && c <= '9'; }

// Bit positions are ASCII glyph indices for H:mm or HH:mm, optionally with
// colon-separated seconds and an AM/PM suffix. A date or other text
// outside this clock syntax has no blinking glyphs.
static inline uint16_t clock_separator_mask(const char *text) {
    const char *p = text;
    if (!clock_digit(*p)) return 0;
    unsigned hour = *p++ - '0';
    if (clock_digit(*p)) hour = 10 * hour + (*p++ - '0');
    const char separator = *p;
    if (separator != ':' && separator != '.') return 0;
    uint16_t mask = 1u << (p++ - text);
    if (*p < '0' || *p > '5' || !clock_digit(p[1])) return 0;
    const unsigned minute = 10 * (p[0] - '0') + (p[1] - '0');
    p += 2;
    unsigned second = 0;
    if (separator == ':' && *p == separator) {
        mask |= 1u << (p++ - text);
        if (*p < '0' || *p > '5' || !clock_digit(p[1])) return 0;
        second = 10 * (p[0] - '0') + (p[1] - '0');
        p += 2;
    }
    if (!*p) return hour < 24 || (hour == 24 && !minute && !second) ? mask : 0;
    if (*p == ' ') ++p;
    else if ((uint8_t)p[0] == 0xc2 && (uint8_t)p[1] == 0xa0) p += 2;
    else if ((uint8_t)p[0] == 0xe2 && (uint8_t)p[1] == 0x80 && (uint8_t)p[2] == 0xaf) p += 3;
    const char period = *p++;
    if (period != 'a' && period != 'A' && period != 'p' && period != 'P') return 0;
    if ((*p != 'm' && *p != 'M') || p[1]) return 0;
    return hour >= 1 && hour <= 12 ? mask : 0;
}
