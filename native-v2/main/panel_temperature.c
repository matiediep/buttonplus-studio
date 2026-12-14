#include "panel_temperature.h"

#include <stdatomic.h>
#include "esp_log.h"

enum { ADDRESS = 0x4a, POLL_MS = 5000, CONVERSION_MS = 20, STALE_MS = 15000 };
static i2c_master_dev_handle_t sensor;
static uint32_t next_poll, read_at, last_sample;
static bool measuring;
static atomic_int sample = PANEL_TEMPERATURE_UNAVAILABLE;

esp_err_t panel_temperature_init(i2c_master_bus_handle_t bus) {
    const esp_err_t error = i2c_master_probe(bus, ADDRESS, 20);
    if (error != ESP_OK) return error;
    const i2c_device_config_t config = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = ADDRESS, .scl_speed_hz = 100000,
    };
    return i2c_master_bus_add_device(bus, &config, &sensor);
}

static uint8_t checksum(const uint8_t data[2]) {
    uint8_t crc = 0xff;
    for (int i = 0; i < 2; ++i) {
        crc ^= data[i];
        for (int bit = 0; bit < 8; ++bit)
            crc = (uint8_t)((crc << 1) ^ ((crc & 0x80) ? 0x31 : 0));
    }
    return crc;
}

void panel_temperature_tick(uint32_t now_ms) {
    if (!sensor) return;
    if (measuring && (int32_t)(now_ms - read_at) >= 0) {
        uint8_t data[3];
        measuring = false;
        if (i2c_master_receive(sensor, data, sizeof(data), 20) == ESP_OK && checksum(data) == data[2]) {
            const int raw = (data[0] << 8) | data[1];
            const int temperature = -4500 + (17500 * raw + 32767) / 65535;
            if (atomic_exchange(&sample, temperature) == PANEL_TEMPERATURE_UNAVAILABLE)
                ESP_LOGI("temperature", "STS3x CRC-valid sample: %d centidegrees Celsius", temperature);
            last_sample = now_ms;
        }
    }
    if (now_ms - last_sample >= STALE_MS)
        atomic_store(&sample, PANEL_TEMPERATURE_UNAVAILABLE);
    if (!measuring && (int32_t)(now_ms - next_poll) >= 0) {
        // High repeatability, single shot, without clock stretching.
        const uint8_t command[] = {0x24, 0x00};
        next_poll = now_ms + POLL_MS;
        measuring = i2c_master_transmit(sensor, command, sizeof(command), 20) == ESP_OK;
        read_at = now_ms + CONVERSION_MS;
    }
}

int32_t panel_temperature_centidegrees(void) {
    return atomic_load(&sample);
}
