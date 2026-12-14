#include "ambient_light.h"
#include "esp_log.h"

enum {
    ADDRESS = 0x29, CONTROL = 0x80, MEAS_RATE = 0x85, PART_ID = 0x86,
    ALS_DATA = 0x88, STATUS = 0x8c, POLL_MS = 1000, STALE_MS = 5000,
    DARK_LUX = 5, BRIGHT_LUX = 500, DARK_PERCENT = 20,
};

static i2c_master_dev_handle_t sensor;
static uint32_t next_poll, last_sample;
static int lux = -1;
static unsigned filtered_x16;

static esp_err_t read_register(uint8_t address, uint8_t *data, size_t count) {
    return i2c_master_transmit_receive(sensor, &address, 1, data, count, 20);
}

static esp_err_t write_register(uint8_t address, uint8_t value) {
    const uint8_t data[] = {address, value};
    return i2c_master_transmit(sensor, data, sizeof(data), 20);
}

esp_err_t ambient_light_init(i2c_master_bus_handle_t bus) {
    const i2c_device_config_t config = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = ADDRESS, .scl_speed_hz = 100000,
    };
    esp_err_t error = i2c_master_bus_add_device(bus, &config, &sensor);
    if (error != ESP_OK) return error;
    uint8_t identity[2];
    error = read_register(PART_ID, identity, sizeof(identity));
    if (error == ESP_OK && ((identity[0] & 0xf0) != 0xa0 || identity[1] != 0x05))
        error = ESP_ERR_NOT_FOUND;
    // 100 ms integration, a new sample every 500 ms, gain 1×.
    if (error == ESP_OK) error = write_register(MEAS_RATE, 0x03);
    if (error == ESP_OK) error = write_register(CONTROL, 0x01);
    if (error == ESP_OK) {
        ESP_LOGI("ambient", "LTR-303 detected, part=0x%02x manufacturer=0x%02x", identity[0], identity[1]);
    } else {
        i2c_master_bus_rm_device(sensor);
        sensor = NULL;
    }
    return error;
}

static int channel_lux(uint16_t visible, uint16_t infrared) {
    const unsigned sum = visible + infrared;
    const unsigned ir = 100u * infrared;
    // Lite-On's three conversion bands, with gain and integration both at 1.
    int64_t scaled = 0;
    if (ir < 45u * sum) scaled = 17743LL * visible + 11059LL * infrared;
    else if (ir < 64u * sum) scaled = 42785LL * visible - 19548LL * infrared;
    else if (ir < 85u * sum) scaled = 5926LL * visible + 1185LL * infrared;
    return (scaled + 5000) / 10000;
}

void ambient_light_tick(uint32_t now_ms) {
    if (!sensor || (int32_t)(now_ms - next_poll) < 0) return;
    next_poll = now_ms + POLL_MS;
    uint8_t status, data[4];
    if (read_register(STATUS, &status, 1) == ESP_OK && (status & 0x84) == 0x04 &&
            read_register(ALS_DATA, data, sizeof(data)) == ESP_OK) {
        const int sample = channel_lux(data[2] | (data[3] << 8), data[0] | (data[1] << 8));
        filtered_x16 = lux < 0 ? 16u * sample : (filtered_x16 + 16u * sample + 1) / 2;
        lux = sample;
        last_sample = now_ms;
    } else if (now_ms - last_sample >= STALE_MS) {
        lux = -1;
    }
}

int ambient_light_lux(void) {
    return lux;
}

unsigned ambient_light_scale(void) {
    const unsigned filtered = (filtered_x16 + 8) / 16;
    if (lux < 0 || filtered >= BRIGHT_LUX) return 100;
    if (filtered <= DARK_LUX) return DARK_PERCENT;
    return DARK_PERCENT + (filtered - DARK_LUX) * (100 - DARK_PERCENT) / (BRIGHT_LUX - DARK_LUX);
}
