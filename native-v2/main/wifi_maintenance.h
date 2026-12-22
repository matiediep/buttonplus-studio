#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// Internal coordination between the HTTP receiver and the station supervisor.
bool wifi_transfer_recent(void);

// A scheduled check never catches up outside the local 05:00 minute.
static inline bool wifi_check_due(int minute, uint32_t date, uint32_t previous) {
    return minute == 300 && date > previous;
}

// Require all samples to be weak and at least 10 dB gain over the strongest.
static inline bool wifi_better_signal(int strongest, int alternative) {
    return strongest >= -127 && strongest <= -75 && alternative < 0 && alternative >= strongest + 10;
}

// Compare identifiers before considering the strength of a different radio.
static inline bool wifi_matching_alternative(const char *ssid, const uint8_t *current,
        const char *name, const uint8_t *candidate, bool same_auth, int signal) {
    return same_auth && signal >= -127 && signal < 0 && memcmp(current,candidate,6) != 0 &&
           strncmp(name,ssid,33) == 0;
}

// A successful association releases its temporary pin on the next outage.
enum wifi_recovery { WIFI_WAIT, WIFI_RESTORE_ORIGINAL, WIFI_RESUME_NORMAL };
static inline enum wifi_recovery wifi_recovery_step(int64_t now, int64_t deadline, bool restoring) {
    if (!deadline || now < deadline) return WIFI_WAIT;
    return deadline < 0 || restoring ? WIFI_RESUME_NORMAL : WIFI_RESTORE_ORIGINAL;
}
