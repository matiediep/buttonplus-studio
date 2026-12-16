#pragma once
#include <stdbool.h>
#include <stdint.h>

// Internal coordination between the HTTP receiver and the station supervisor.
bool wifi_transfer_recent(void);

#define WIFI_CHECK_INTERVAL_US INT64_C(3600000000)

// Start a fresh interval after losing the station. Busy work defers a due check.
static inline bool wifi_check_due(int64_t now, int64_t *deadline, bool connected) {
    if (!connected) *deadline = 0;
    else if (!*deadline) *deadline = now + WIFI_CHECK_INTERVAL_US;
    return connected && now >= *deadline;
}

// Ignore invalid RSSI readings and preserve a usable connection.
static inline bool wifi_signal_weak(int rssi) {
    return rssi >= -127 && rssi <= -75;
}
