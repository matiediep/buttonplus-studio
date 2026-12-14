#include "startup_lights.h"

static unsigned ease(unsigned value, unsigned duration) {
    if (value >= duration) return 1000;
    const unsigned t = value * 1000 / duration;
    return t * t / 1000 * (3000 - 2 * t) / 1000;
}

static panel_rgb mix(panel_rgb from, panel_rgb to, unsigned amount) {
    return (panel_rgb){
        (from.red * (1000 - amount) + to.red * amount) / 1000,
        (from.green * (1000 - amount) + to.green * amount) / 1000,
        (from.blue * (1000 - amount) + to.blue * amount) / 1000,
    };
}

static panel_rgb rainbow(unsigned hue) {
    const unsigned sector = hue / 256 % 6, ramp = hue % 256;
    switch (sector) {
        case 0: return (panel_rgb){255, ramp, 0};
        case 1: return (panel_rgb){255 - ramp, 255, 0};
        case 2: return (panel_rgb){0, 255, ramp};
        case 3: return (panel_rgb){0, 255 - ramp, 255};
        case 4: return (panel_rgb){ramp, 0, 255};
        default: return (panel_rgb){255, 0, 255 - ramp};
    }
}

bool startup_lights_frame(const panel_page *target, uint16_t connected, uint32_t elapsed, panel_page *frame) {
    enum { WAVE_MS = 2000, HALO_MS = 1020, MAX_STEP_MS = 140 };
    const unsigned count = __builtin_popcount(connected);
    if (!count || elapsed >= STARTUP_LIGHTS_MS) return false;
    *frame = *target;
    const unsigned front_cap = target->front_percent < 30 ? target->front_percent : 30;
    const unsigned rear_cap = target->rear_percent < 22 ? target->rear_percent : 22;
    frame->front_percent = front_cap;
    frame->rear_percent = rear_cap;

    const panel_rgb black = {0}, warm = {255, 185, 100};
    if (elapsed < WAVE_MS) {
        // Preserve the original spacing where it fits. On larger panels, the
        // last connected button must finish its halo before the warm transition.
        const unsigned available_step = count > 1 ? (WAVE_MS - HALO_MS) / (count - 1) : MAX_STEP_MS;
        const unsigned step = available_step < MAX_STEP_MS ? available_step : MAX_STEP_MS;
        unsigned position = 0;
        for (unsigned row = 0; row < PANEL_SLOT_COUNT; ++row) {
            for (unsigned side = 0; side < 2; ++side) {
                const unsigned button = 2 * row + (row % 2 ? 1 - side : side);
                if (!(connected & (1u << button))) continue;
                const int local = (int)elapsed - (int)(position * step);
                unsigned glow = 0, halo = 0;
                if (local >= 0 && local < 900)
                    glow = local < 300 ? ease(local, 300) : 1000 - ease(local - 300, 600);
                if (local >= 80 && local < HALO_MS)
                    halo = local < 420 ? ease(local - 80, 340) : 1000 - ease(local - 420, 600);
                const panel_rgb color = rainbow(position * 1536 / count);
                frame->buttons[button].front = mix(black, color, glow);
                frame->buttons[button].rear = mix(black, color, halo);
                ++position;
            }
        }
        return true;
    }

    const unsigned time = elapsed - WAVE_MS;
    const panel_rgb color = mix(black, warm, ease(time, 400));
    const unsigned blend = time < 400 ? 0 : ease(time - 400, 600);
    frame->front_percent = (front_cap * (1000 - blend) + target->front_percent * blend) / 1000;
    frame->rear_percent = (rear_cap * (1000 - blend) + target->rear_percent * blend) / 1000;
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        if (!(connected & (1u << b))) continue;
        frame->buttons[b].front = mix(color, target->buttons[b].front, blend);
        frame->buttons[b].rear = mix(color, target->buttons[b].rear, blend);
    }
    return true;
}
