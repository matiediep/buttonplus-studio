#pragma once

// Interpolate brightness smoothly from zero to 1000 without floating point.
static inline unsigned light_ease(unsigned value, unsigned duration) {
    if (value >= duration) return 1000;
    const unsigned t = value * 1000 / duration;
    return t * t / 1000 * (3000 - 2 * t) / 1000;
}

enum { LIGHT_RISE_MS = 300, LIGHT_FALL_MS = 600, LIGHT_GLOW_MS = LIGHT_RISE_MS + LIGHT_FALL_MS };

// Share the startup glow between individual intro LEDs and paired PIN rows.
static inline unsigned light_glow(int local_ms) {
    if (local_ms < 0 || local_ms >= LIGHT_GLOW_MS) return 0;
    if (local_ms < LIGHT_RISE_MS) return light_ease(local_ms, LIGHT_RISE_MS);
    return 1000 - light_ease(local_ms - LIGHT_RISE_MS, LIGHT_FALL_MS);
}
