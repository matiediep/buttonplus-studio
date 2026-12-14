#pragma once
#include <stdbool.h>

// Selects the adjacent effective ESP32-S3 bus rate, or zero on unsupported hardware.
static inline int display_spi_test_step_hz(unsigned current_khz, bool faster) {
    static const int rates_hz[] = {16000000, 20000000, 26666666, 40000000};
    const unsigned count = sizeof(rates_hz) / sizeof(rates_hz[0]);
    for (unsigned index = 0; index < count; ++index) {
        if (current_khz != (unsigned)(rates_hz[index] / 1000)) continue;
        if (faster && index + 1 < count) return rates_hz[index + 1];
        if (!faster && index > 0) return rates_hz[index - 1];
        return rates_hz[index];
    }
    return 0;
}
