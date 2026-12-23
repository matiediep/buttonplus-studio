#include <assert.h>
#include "panel_sleep.h"
#include "panel_clock.h"

int panel_clock_minute(void) { return -1; }

#define SECOND INT64_C(1000000)

// Exercise the supervisor's sleep and return checks with recurring controller commands.
static void check_independent_timers(void) {
    uint8_t status[4];
    panel_sleep_configure(NULL);
    const unsigned commands[] = {3, 4, 2, 0};
    for (unsigned i = 0; i < sizeof(commands) / sizeof(commands[0]); ++i) {
        const unsigned command = commands[i];
        assert(panel_sleep_control(3, 0));
        assert(!panel_sleep_tick(0, true, false));
        panel_home_timer_configure(30, 0);
        for (int second = 1; second <= 30; ++second) {
            const int64_t now = second * SECOND;
            if (second % 10 == 0) assert(panel_sleep_control(command, now));
            assert(!panel_sleep_tick(now, true, false));
            assert(panel_home_timer_due(now, true) == (second == 30));
        }
        panel_sleep_status(status);
        assert(!status[1] && status[3] == (command == 4 ? 3 : command));
    }

    // A real key restarts both timers. A remote wake extends only the sleep deadline.
    assert(panel_sleep_control(2, 40 * SECOND));
    assert(!panel_sleep_press(60 * SECOND));
    assert(panel_sleep_control(4, 80 * SECOND));
    assert(!panel_home_timer_due(90 * SECOND - 1, true));
    assert(panel_home_timer_due(90 * SECOND, true));
    assert(!panel_sleep_tick(380 * SECOND - 1, true, false));
    assert(panel_sleep_tick(380 * SECOND, true, false));
    assert(panel_sleep_press(381 * SECOND));
    assert(!panel_home_timer_due(410 * SECOND, true));
    assert(panel_home_timer_due(411 * SECOND, true));
}

int main(void) {
    const uint8_t night[] = {1, 0x28, 0x05, 0xa4, 0x01}; // 22:00–07:00
    const uint8_t both[] = {3, 0x28, 0x05, 0xa4, 0x01};
    const uint8_t idle[] = {2, 0, 0, 0, 0};
    const uint8_t invalid[] = {1, 0, 0, 0, 0};
    assert(panel_sleep_valid(night, sizeof(night)));
    assert(!panel_sleep_valid(night, sizeof(night) - 1));
    assert(!panel_sleep_valid(invalid, sizeof(invalid)));

    panel_sleep_configure(night);
    panel_sleep_clock(22 * 3600 - 1, 100 * SECOND);
    assert(!panel_sleep_tick(99 * SECOND, false, false)); // Startup or update trial.
    assert(!panel_sleep_tick(100 * SECOND, true, false));
    assert(!panel_sleep_tick(220 * SECOND - 1, true, false));
    assert(panel_sleep_tick(220 * SECOND, true, false));
    assert(panel_sleep_press(221 * SECOND));
    assert(!panel_sleep_tick(221 * SECOND, true, true));
    panel_sleep_configure(night); // Republish an unchanged design.
    assert(!panel_sleep_tick(341 * SECOND, true, false));
    panel_sleep_activity(400 * SECOND);
    assert(!panel_sleep_tick(700 * SECOND - 1, true, false));
    assert(panel_sleep_tick(700 * SECOND, true, false));
    assert(panel_sleep_control(4, 701 * SECOND));
    assert(!panel_sleep_tick(1001 * SECOND - 1, true, false));
    assert(panel_sleep_tick(1001 * SECOND, true, false));
    panel_sleep_clock(7 * 3600 - 1, 1010 * SECOND);
    assert(panel_sleep_tick(1010 * SECOND, true, false));
    assert(!panel_sleep_tick(1011 * SECOND, true, false));

    panel_sleep_configure(both);
    panel_sleep_clock(22 * 3600, 1020 * SECOND);
    assert(panel_sleep_tick(1020 * SECOND, true, false));
    assert(panel_sleep_press(1021 * SECOND));
    assert(!panel_sleep_tick(1100 * SECOND, true, true));
    assert(!panel_sleep_tick(1400 * SECOND - 1, true, false));
    assert(panel_sleep_tick(1400 * SECOND, true, false));
    assert(panel_sleep_press(1401 * SECOND));
    assert(!panel_sleep_press(1402 * SECOND));
    assert(panel_sleep_control(1, 1403 * SECOND)); // Explicit sleep takes precedence.
    assert(panel_sleep_tick(1403 * SECOND, true, false));
    assert(panel_sleep_control(0, 1404 * SECOND));

    panel_sleep_configure(idle);
    assert(!panel_sleep_tick(1550 * SECOND, true, false));
    panel_sleep_activity(1600 * SECOND);
    assert(!panel_sleep_tick(1900 * SECOND - 1, true, false));
    assert(panel_sleep_tick(1900 * SECOND, true, false));
    panel_sleep_configure(NULL);
    assert(!panel_sleep_tick(1901 * SECOND, true, false));

    uint8_t status[4];
    panel_sleep_configure(both);
    panel_sleep_clock(22 * 3600, 2000 * SECOND);
    assert(panel_sleep_control(1, 2000 * SECOND));
    assert(panel_sleep_tick(2000 * SECOND, true, false));
    panel_sleep_status(status);
    assert(status[1] == 1 && status[2] == 0 && status[3] == 1);
    assert(panel_sleep_press(2001 * SECOND));
    assert(!panel_sleep_tick(3000 * SECOND, true, false)); // Once never re-arms.
    assert(panel_sleep_control(2, 3000 * SECOND));
    assert(!panel_sleep_tick(3299 * SECOND, true, false));
    assert(panel_sleep_tick(3300 * SECOND, true, false));
    assert(panel_sleep_press(3301 * SECOND));
    assert(!panel_sleep_tick(3601 * SECOND - 1, true, false));
    assert(panel_sleep_tick(3601 * SECOND, true, false));
    assert(panel_sleep_control(4, 3602 * SECOND)); // Wake retains auto.
    panel_sleep_status(status);
    assert(status[1] == 0 && status[2] == 1 && status[3] == 2);
    assert(!panel_sleep_tick(3902 * SECOND - 1, true, false));
    assert(panel_sleep_tick(3902 * SECOND, true, false));
    assert(panel_sleep_control(3, 3903 * SECOND));
    panel_sleep_configure(night); // Design changes cannot cancel a Flow override.
    assert(!panel_sleep_tick(6000 * SECOND, true, false));
    panel_sleep_status(status);
    assert(status[1] == 0 && status[2] == 0 && status[3] == 3);
    assert(!panel_sleep_control(5, 6001 * SECOND));
    assert(!panel_sleep_control(255, 6002 * SECOND));
    panel_sleep_status(status);
    assert(status[2] == 0 && status[3] == 3);
    assert(panel_sleep_control(0, 6002 * SECOND));
    assert(panel_sleep_tick(6002 * SECOND, true, false));
    assert(panel_sleep_control(1, 6003 * SECOND));
    assert(!panel_sleep_tick(6003 * SECOND, false, false));
    assert(panel_sleep_tick(6004 * SECOND, true, false));

    panel_home_timer_configure(5, 7000 * SECOND);
    assert(!panel_home_timer_due(7005 * SECOND - 1, true));
    assert(panel_home_timer_due(7005 * SECOND, true));
    panel_sleep_activity(7010 * SECOND);
    assert(!panel_home_timer_due(7014 * SECOND, true));
    assert(!panel_home_timer_due(7016 * SECOND, false));
    assert(!panel_home_timer_due(7020 * SECOND, true));
    assert(panel_home_timer_due(7021 * SECOND, true));
    panel_home_timer_configure(PANEL_HOME_RETURN_MAX_SECONDS, 0);
    assert(!panel_home_timer_due(86400 * SECOND - 1, true));
    assert(panel_home_timer_due(86400 * SECOND, true));
    panel_home_timer_configure(0, 0);
    assert(!panel_home_timer_due(86400 * SECOND, true));

    // A wake just before the end of the schedule does not cause daytime sleep.
    assert(panel_sleep_control(0, 87000 * SECOND));
    panel_sleep_clock(7 * 3600 - 10, 90000 * SECOND);
    assert(panel_sleep_tick(90000 * SECOND, true, false));
    assert(panel_sleep_press(90001 * SECOND));
    assert(!panel_sleep_tick(90010 * SECOND, true, false));
    assert(!panel_sleep_tick(90301 * SECOND, true, false));
    assert(panel_sleep_tick(144010 * SECOND, true, false)); // Next 22:00.

    check_independent_timers();
    // A popup wakes a one-shot sleep and postpones home return while it covers the page.
    assert(panel_sleep_control(1, 500 * SECOND));
    assert(panel_sleep_tick(500 * SECOND, true, false));
    assert(panel_sleep_press(501 * SECOND));
    assert(!panel_sleep_tick(501 * SECOND, true, true));
    assert(!panel_home_timer_due(600 * SECOND, false));
    assert(!panel_sleep_tick(601 * SECOND, true, false));
    assert(!panel_home_timer_due(601 * SECOND, true));
    for (unsigned minute = 0; minute < 1440; ++minute) {
        const unsigned position = panel_sleep_position(minute);
        assert(position < 9);
        if (minute % 5 == 0) assert(position != panel_sleep_position((minute + 1439) % 1440));
        else assert(position == panel_sleep_position(minute - 1));
    }
}
