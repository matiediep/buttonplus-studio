#pragma once
#include <stdbool.h>
#include <stdint.h>

// Consume one Unicode scalar, rejecting overlong, truncated and surrogate encodings.
static inline int display_next(const uint8_t **cursor, const uint8_t *end) {
    const uint8_t *p = *cursor;
    if (p >= end) return -1;
    unsigned first = *p++;
    if (first < 128) {
        *cursor = p;
        return (int)first;
    }
    if (first < 0xc2 || first > 0xf4) return -1;
    const unsigned rest = first < 0xe0 ? 1 : first < 0xf0 ? 2 : 3;
    if (end - p < (int)rest) return -1;
    unsigned cp = first & (0x3f >> rest);
    for (unsigned i = 0; i < rest; ++i) {
        if ((*p & 0xc0) != 0x80) return -1;
        cp = (cp << 6) | (*p++ & 63);
    }
    if ((rest == 2 && cp < 0x800) || (rest == 3 && cp < 0x10000) ||
        (cp >= 0xd800 && cp <= 0xdfff) || cp > 0x10ffff) return -1;
    *cursor = p;
    return (int)cp;
}

// Only fitted fields permit explicit line breaks.
static inline bool display_valid(const uint8_t *p, const uint8_t *end, bool multiline) {
    while (p < end) {
        int cp = display_next(&p, end);
        if ((cp < 32 && !(multiline && cp == 10)) || cp == 127) return false;
    }
    return true;
}
