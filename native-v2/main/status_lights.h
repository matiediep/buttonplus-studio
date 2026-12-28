#pragma once
#include "shared_values.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

enum { LIGHT_ORDERED=128, LIGHT_NUMERIC=64, LIGHT_COUNT=63 };
enum { LIGHT_EQ, LIGHT_NE, LIGHT_LT, LIGHT_LE, LIGHT_GT, LIGHT_GE, LIGHT_BETWEEN };

// The page index points into the validated, immutable design blob.
static inline unsigned status_light_offset(const uint8_t *table, unsigned button) {
    return table[2*button] | ((unsigned)table[2*button+1] << 8);
}

// Read an unaligned little-endian binary64 operand on the ESP32.
static inline double light_operand(const uint8_t *p) {
    double value;
    memcpy(&value, p, sizeof value);
    return value;
}

// Accept only contiguous rules in button order, without aliases or trailing bytes.
static inline bool status_lights_valid(const uint8_t *table, size_t size) {
    size_t pos = 2*PANEL_BUTTON_COUNT;
    if (size <= pos) return false;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        const unsigned offset = status_light_offset(table, b);
        if (!offset) continue;
        if (offset != pos || size-pos < 2 || !table[pos++]) return false;
        const unsigned header = table[pos++], count = header & LIGHT_COUNT;
        const bool numeric = header & LIGHT_NUMERIC, ordered = header & LIGHT_ORDERED;
        if (!count || count > SHARED_MEDIA_MAX || (numeric && !ordered)) return false;
        if (ordered) {
            if (size-pos < 3) return false;
            pos += 3;
        }
        for (unsigned i = 0; i < count; ++i) {
            if (pos == size) return false;
            const unsigned op = ordered ? table[pos++] : LIGHT_EQ;
            if (op > (numeric ? LIGHT_BETWEEN : LIGHT_NE) || pos == size) return false;
            const unsigned n = numeric ? (op == LIGHT_BETWEEN ? 16 : 8) : table[pos++];
            if (!n || n > SHARED_VALUE_BYTES || size-pos < n+3) return false;
            if (numeric && (!isfinite(light_operand(table+pos)) ||
                (n == 16 && (!isfinite(light_operand(table+pos+8)) ||
                 light_operand(table+pos) >= light_operand(table+pos+8))))) return false;
            pos += n+3;
        }
    }
    return pos == size;
}

// Parse only finite decimal readings. Reuse the last conversion for unchanged frames.
static inline bool light_reading(const char *text, double *out) {
    static char last[SHARED_VALUE_BYTES+1];
    static double number;
    if (strcmp(last,text)) {
        const size_t n = strlen(text);
        if (n > SHARED_VALUE_BYTES) return false;
        memcpy(last,text,n+1);
        char buffer[SHARED_VALUE_BYTES+1];
        memcpy(buffer,text,n+1);
        char *comma = strchr(buffer,',');
        if (comma) *comma = '.';
        char *end;
        number = strtod(buffer,&end);
        if (*end || strspn(buffer,"0123456789.+-eE") != n) number = NAN;
    }
    *out = number;
    return isfinite(number);
}

// Numeric intervals include the lower bound and exclude the upper bound.
static inline bool light_matches(unsigned op, double x, const uint8_t *p) {
    const double a = light_operand(p);
    switch (op) {
        case LIGHT_EQ: return x == a;
        case LIGHT_NE: return x != a;
        case LIGHT_LT: return x < a;
        case LIGHT_LE: return x <= a;
        case LIGHT_GT: return x > a;
        case LIGHT_GE: return x >= a;
        default: return x >= a && x < light_operand(p+8);
    }
}

// Invalid readings stay dark, even with a fallback or inequality rule.
static inline panel_rgb status_light_color(const uint8_t *rule, const char *value) {
    if (!value || !*value || !strcmp(value,"—")) return (panel_rgb){0};
    const size_t length = strlen(value);
    const bool ordered = rule[1] & LIGHT_ORDERED, numeric = rule[1] & LIGHT_NUMERIC;
    double x = 0;
    if (numeric && !light_reading(value,&x)) return (panel_rgb){0};
    const uint8_t *p = rule+2;
    panel_rgb fallback = {0};
    if (ordered) {
        fallback = (panel_rgb){p[0],p[1],p[2]};
        p += 3;
    }
    for (unsigned i = 0; i < (rule[1]&LIGHT_COUNT); ++i) {
        const unsigned op = ordered ? *p++ : LIGHT_EQ;
        const unsigned n = numeric ? (op == LIGHT_BETWEEN ? 16 : 8) : *p++;
        const bool hit = numeric ? light_matches(op,x,p) :
            ((n == length && !memcmp(p,value,n)) != (op == LIGHT_NE));
        if (hit) return (panel_rgb){p[n],p[n+1],p[n+2]};
        p += n+3;
    }
    return fallback;
}
