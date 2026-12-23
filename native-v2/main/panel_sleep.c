#include "panel_sleep.h"
#include "panel_clock.h"

enum { SCHEDULE = 1, IDLE = 2, MINUTES_PER_DAY = 1440,
    IDLE_US = 300000000, MIN_AWAKE_US = 120000000 };

static uint8_t flags, control_mode;
static bool forced_sleep, schedule_wake_active;
static unsigned start_minute, end_minute;
static uint32_t clock_seconds;
static int64_t clock_at, last_activity;
static bool clock_set, available_before, ready_once, asleep;
static int64_t automatic_sleep_at;
static uint32_t home_return_seconds;
static int64_t home_activity;

static unsigned minute_field(const uint8_t *wire) {
    return wire[0] | (unsigned)wire[1] << 8;
}

bool panel_sleep_valid(const uint8_t *wire, size_t size) {
    if (size != 5 || (wire[0] & ~(SCHEDULE | IDLE))) return false;
    const unsigned start = minute_field(wire + 1), end = minute_field(wire + 3);
    return start < MINUTES_PER_DAY && end < MINUTES_PER_DAY &&
        (!(wire[0] & SCHEDULE) || start != end);
}

// Load the saved sleep settings and discard the wake delay if its schedule changes.
void panel_sleep_configure(const uint8_t *wire) {
    const uint8_t next = wire ? wire[0] : 0;
    const unsigned start = wire ? minute_field(wire + 1) : 0;
    const unsigned end = wire ? minute_field(wire + 3) : 0;
    if (flags == next && start_minute == start && end_minute == end) return;
    if ((flags & SCHEDULE) != (next & SCHEDULE) || start_minute != start || end_minute != end)
        schedule_wake_active = false;
    flags = next;
    start_minute = start;
    end_minute = end;
    available_before = false;
}

void panel_sleep_clock(uint32_t seconds, int64_t now) {
    if (seconds >= MINUTES_PER_DAY * 60) return;
    clock_seconds = seconds;
    clock_at = now;
    clock_set = true;
}

unsigned panel_sleep_minute(int64_t now) {
    const int local = panel_clock_minute();
    if (local >= 0) return local;
    const int64_t elapsed = now > clock_at ? (now - clock_at) / 1000000 : 0;
    return ((clock_seconds + elapsed) / 60) % MINUTES_PER_DAY;
}

unsigned panel_sleep_position(unsigned minute) {
    static const uint8_t positions[] = {0, 4, 8, 2, 6, 1, 7, 3, 5};
    return positions[(minute / 5) % sizeof(positions)];
}

static bool within_schedule(int64_t now) {
    if ((!clock_set && panel_clock_minute()<0) || !(flags & SCHEDULE)) return false;
    const unsigned minute = panel_sleep_minute(now);
    return start_minute < end_minute ? minute >= start_minute && minute < end_minute :
        minute >= start_minute || minute < end_minute;
}

// Sleep policy and controller events only extend the standby deadline.
static void record_sleep_activity(int64_t now) {
    last_activity = now;
}

// Physical button activity starts a new interval for each independent timer.
void panel_sleep_activity(int64_t now) {
    record_sleep_activity(now);
    panel_home_timer_activity(now);
}

void panel_home_timer_configure(uint32_t seconds, int64_t now) {
    home_return_seconds = seconds;
    panel_home_timer_activity(now);
}

void panel_home_timer_activity(int64_t now) {
    home_activity = now;
}

bool panel_home_timer_due(int64_t now, bool available) {
    if (!available) panel_home_timer_activity(now);
    return available && home_return_seconds &&
        now - home_activity >= home_return_seconds * INT64_C(1000000);
}

// Wake on a physical press and defer scheduled sleep until the panel is idle.
bool panel_sleep_press(int64_t now) {
    panel_sleep_activity(now);
    if (!asleep) return false;
    asleep = false;
    forced_sleep = false;
    schedule_wake_active = control_mode == 0 && within_schedule(now);
    automatic_sleep_at = now + MIN_AWAKE_US;
    return true;
}

// Apply the active sleep policy and clear a scheduled wake at the end of its window.
bool panel_sleep_tick(int64_t now, bool available, bool held) {
    if (available && !available_before) {
        record_sleep_activity(now);
        if (!ready_once) {
            ready_once = true;
            automatic_sleep_at = now + MIN_AWAKE_US;
        }
    }
    available_before = available;
    if (held) record_sleep_activity(now);
    const bool idle_expired = now - last_activity >= IDLE_US;
    bool wants_sleep = false;
    if (control_mode == 0) {
        const bool scheduled = within_schedule(now);
        const bool schedule_wants_sleep = scheduled && (!schedule_wake_active || idle_expired);
        if (!scheduled) schedule_wake_active = false;
        wants_sleep = schedule_wants_sleep || ((flags & IDLE) && idle_expired &&
            (clock_set || panel_clock_minute() >= 0));
    } else if (control_mode == 1) wants_sleep = forced_sleep;
    else if (control_mode == 2) wants_sleep = idle_expired;
    if (control_mode != 1 && now < automatic_sleep_at) wants_sleep = false;
    asleep = available && !held && wants_sleep;
    return asleep;
}

// Apply a runtime command and honor the inactivity delay when waking within the schedule.
bool panel_sleep_control(unsigned command, int64_t now) {
    if (command > 4) return false;
    if (command != 4) control_mode = command;
    forced_sleep = command == 1;
    schedule_wake_active = command == 4 && control_mode == 0 && within_schedule(now);
    if (command != 1) {
        if (asleep || command == 4) automatic_sleep_at = now + MIN_AWAKE_US;
        asleep = false;
        record_sleep_activity(now);
    }
    return true;
}

void panel_sleep_status(uint8_t state[4]) {
    state[0] = 1;
    state[1] = asleep;
    state[2] = control_mode == 2 || (control_mode == 0 && (flags & (SCHEDULE | IDLE)));
    state[3] = control_mode;
}
