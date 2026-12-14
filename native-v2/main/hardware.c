#include "media_art.h"
#include "main_view_format.h"
#include "panel_notifications.h"
#include "panel_incidents.h"
#include "panel_pin.h"
#include "panel_auth.h"
#include "hardware.h"
#include "esp_clk_tree.h"
#include "esp_psram.h"
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
#include "display_spi_test.h"
#endif
#include "ambient_light.h"
#include "panel_temperature.h"
#include "font_fit.h"
#include "pixel_geometry.h"
#include "clock_text.h"
#include "miniz.h"
#include "button_views.h"
#include "main_views.h"
#include "shared_values.h"
#include "panel_design.h"
#include "panel_core.h"
#include "panel_media_overview.h"

#include "display_render_internal.h"
#include "button_assets.h"
#include "rgb565.h"
#include "texture_cache.h"
#include "esp_timer.h"
#include "esp_heap_caps.h"
#include <stdlib.h>
#include "driver/i2c_master.h"
#include "driver/spi_master.h"
#include "driver/gpio.h"
#include "driver/ledc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/semphr.h"
#include "esp_log.h"
#include "esp_attr.h"
#include "esp_task_wdt.h"
#include "freertos/queue.h"
#include <string.h>

// V2 pin map and expander topology documented by mkarnebeek/esphome-button-plus.
// Identity straps inferred from the original 3.1.8-V2 binary; hardware validation pending.
static const char *TAG = "hardware";
extern const unsigned char probe_ttf[] asm("_binary_inter_text_semibold_ttf_start");
extern const uint8_t small_font_hints[] asm("_binary_inter_text_small_hints_start");
extern const uint8_t small_font_hints_end[] asm("_binary_inter_text_small_hints_end");
extern const unsigned char roboto_ttf[] asm("_binary_roboto_semibold_ttf_start");
extern const unsigned char condensed_ttf[] asm("_binary_roboto_condensed_semibold_ttf_start");
extern const uint8_t roboto_hints[] asm("_binary_roboto_small_hints_z_start");
extern const uint8_t roboto_hints_end[] asm("_binary_roboto_small_hints_z_end");
extern const uint8_t condensed_hints[] asm("_binary_roboto_condensed_small_hints_z_start");
extern const uint8_t condensed_hints_end[] asm("_binary_roboto_condensed_small_hints_z_end");
static void start_font_worker(void);
static i2c_master_bus_handle_t modules_bus, sensors_bus;
static i2c_master_dev_handle_t modules[HARDWARE_SLOT_COUNT];
static spi_device_handle_t spi;
static unsigned display_spi_khz;
static SemaphoreHandle_t lock;
static uint8_t inputs[HARDWARE_SLOT_COUNT];
static QueueHandle_t button_presses;
enum { LEFT_BUTTON_MASK = 0x40, RIGHT_BUTTON_MASK = 0x04 };
enum { MODULE_I2C_COMPAT_HZ = 100000, MODULE_I2C_FAST_HZ = 400000 };
static unsigned module_i2c_khz;
static uint32_t main_write_revision;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
static display_transfer_timing wire_timing;
#endif
static bool present[HARDWARE_SLOT_COUNT], ready;
static uint8_t output_masks[HARDWARE_SLOT_COUNT], initialized_displays, rgb_order_slots;
static bp_module_type module_types[HARDWARE_SLOT_COUNT];

static esp_err_t init_backlights(void) {
    const ledc_timer_config_t timer = {
        .speed_mode = LEDC_LOW_SPEED_MODE, .timer_num = LEDC_TIMER_0,
        .duty_resolution = LEDC_TIMER_8_BIT, .freq_hz = 500, .clk_cfg = LEDC_AUTO_CLK,
    };
    esp_err_t error = ledc_timer_config(&timer);
    if (error != ESP_OK) return error;
    ledc_channel_config_t channel = {
        .gpio_num = GPIO_NUM_3, .speed_mode = LEDC_LOW_SPEED_MODE,
        .channel = LEDC_CHANNEL_0, .timer_sel = LEDC_TIMER_0,
        .duty = 0, .flags.output_invert = 1,
    };
    error = ledc_channel_config(&channel);
    if (error != ESP_OK) return error;
    channel.gpio_num = GPIO_NUM_46;
    channel.channel = LEDC_CHANNEL_1;
    return ledc_channel_config(&channel);
}

esp_err_t hardware_set_backlight(bool main, unsigned percent) {
    if (!ready) return ESP_ERR_INVALID_STATE;
    if (percent > 100) return ESP_ERR_INVALID_ARG;
    const ledc_channel_t channel = main ? LEDC_CHANNEL_0 : LEDC_CHANNEL_1;
    const unsigned duty = (percent * 256 + 50) / 100;
    esp_err_t error = ledc_set_duty(LEDC_LOW_SPEED_MODE, channel, duty);
    if (error == ESP_OK) error = ledc_update_duty(LEDC_LOW_SPEED_MODE, channel);
    if (error == ESP_OK)
        ESP_LOGI(TAG, "%s backlight: %u%% PWM (duty %u/256)",
                 main ? "Main" : "Mini", percent, duty);
    return error;
}

static esp_err_t reg_write(int slot, uint8_t reg, uint8_t value) {
    uint8_t data[] = {reg, value};
    return i2c_master_transmit(modules[slot], data, sizeof(data), 100);
}

bool hardware_receive_button(hardware_button_edge *edge) {
    return button_presses && xQueueReceive(button_presses, edge, 0) == pdPASS;
}

static void report_button(unsigned slot, bool right, bool down, uint32_t ms) {
    const hardware_button_edge edge = {
        .ms = ms, .number = 2 * slot + (right ? 2 : 1), .down = down,
    };
    if (xQueueSend(button_presses, &edge, 0) != pdPASS)
        ESP_LOGW(TAG, "Button event queue full");
}

// Debounces module inputs and logs aggregate I2C polling health in test firmware.
static void poll_buttons(void *arg) {
    uint8_t previous[HARDWARE_SLOT_COUNT];
    memset(previous, 0xff, sizeof(previous));
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    int64_t next_report = esp_timer_get_time() + 5000000;
    unsigned reads = 0, errors = 0;
#endif
    while (true) {
        if (xSemaphoreTake(lock, pdMS_TO_TICKS(20))) {
            for (int s = 0; s < HARDWARE_SLOT_COUNT; s++) {
                if (!present[s]) continue;
                uint8_t reg = 0x09, value;
                const esp_err_t read = i2c_master_transmit_receive(modules[s], &reg, 1, &value, 1, 50);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
                ++reads;
                if (read != ESP_OK) ++errors;
#endif
                if (read != ESP_OK) {
                    previous[s] = inputs[s];
                    continue;
                }
                // Update each input only after two matching samples.
                uint8_t stable = ~(value ^ previous[s]);
                uint8_t changed = (inputs[s] ^ value) & stable;
                inputs[s] = (inputs[s] & ~stable) | (value & stable);
                previous[s] = value;
                if (changed & (LEFT_BUTTON_MASK | RIGHT_BUTTON_MASK)) {
                    const uint32_t ms = esp_timer_get_time() / 1000;
                    if (changed & LEFT_BUTTON_MASK)
                        report_button(s, false, !(value & LEFT_BUTTON_MASK), ms);
                    if (changed & RIGHT_BUTTON_MASK)
                        report_button(s, true, !(value & RIGHT_BUTTON_MASK), ms);
                }
            }
            xSemaphoreGive(lock);
        }
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const int64_t now = esp_timer_get_time();
        if (now >= next_report) {
            ESP_LOGI(TAG, "Button I2C reads=%u errors=%u", reads, errors);
            next_report = now + 5000000;
            reads = errors = 0;
        }
#endif
        vTaskDelay(pdMS_TO_TICKS(20));
    }
}

static esp_err_t new_bus(int port, int sda, int scl, i2c_master_bus_handle_t *bus) {
    i2c_master_bus_config_t cfg = {
        .i2c_port = port, .sda_io_num = sda, .scl_io_num = scl,
        .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7,
        .flags.enable_internal_pullup = true,
    };
    return i2c_new_master_bus(&cfg, bus);
}

// Attaches a module using the requested bus timing.
static esp_err_t attach_module(unsigned slot, unsigned hz) {
    const i2c_device_config_t config = {
        .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = 0x20 + slot, .scl_speed_hz = hz,
    };
    return i2c_master_bus_add_device(modules_bus, &config, &modules[slot]);
}

// Changes the module driver handles before the button-polling task starts.
static esp_err_t set_module_i2c_rate(unsigned hz) {
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        if (!present[slot]) continue;
        if (modules[slot]) {
            const esp_err_t remove = i2c_master_bus_rm_device(modules[slot]);
            if (remove != ESP_OK) return remove;
            modules[slot] = NULL;
        }
        const esp_err_t attach = attach_module(slot, hz);
        if (attach != ESP_OK) return attach;
        const uint8_t gpio = 0x09;
        uint8_t sample;
        const esp_err_t read = i2c_master_transmit_receive(modules[slot], &gpio, 1, &sample, 1, 100);
        if (read != ESP_OK) return read;
    }
    module_i2c_khz = hz / 1000;
    return ESP_OK;
}

// Brings up the separate I2C buses, discovers modules and configures the display bus.
esp_err_t hardware_init(void) {
    font_fit_use_hints(probe_ttf, small_font_hints,
                       (uintptr_t)small_font_hints_end - (uintptr_t)small_font_hints);
    lock = xSemaphoreCreateMutex();
    if (!lock || !texture_cache_init()) return ESP_ERR_NO_MEM;
    esp_err_t err = new_bus(0, 1, 2, &modules_bus);
    if (err != ESP_OK) return err;
    if ((err = new_bus(1, 47, 48, &sensors_bus)) != ESP_OK) return err;
    bool bus_recovery_attempted = false;
    bool legacy_display_timing = false;
    bool unknown_module = false;
    for (int s = 0; s < HARDWARE_SLOT_COUNT; s++) {
        inputs[s] = 0xff;
        err = i2c_master_probe(modules_bus, 0x20 + s, 50);
        if (err != ESP_OK && !bus_recovery_attempted) {
            bus_recovery_attempted = true;
            const esp_err_t recovered = i2c_master_bus_reset(modules_bus);
            ESP_LOGD(TAG, "Recover module I2C bus after startup probe: %s", esp_err_to_name(recovered));
        }
        if (err != ESP_OK) {
            vTaskDelay(pdMS_TO_TICKS(30));
            err = i2c_master_probe(modules_bus, 0x20 + s, 50);
        }
        if (err != ESP_OK) continue;
        if ((err = attach_module(s, MODULE_I2C_COMPAT_HZ)) != ESP_OK) return err;
        // The original firmware probes inputs with pull-ups BEFORE configuring CS.
        // In particular GP1 can be an identity strap on a main display: never
        // blindly drive it high as if every module had a second screen.
        if ((err = reg_write(s, 0x00, 0xff)) != ESP_OK) return err;
        if ((err = reg_write(s, 0x06, 0xff)) != ESP_OK) return err;
        vTaskDelay(pdMS_TO_TICKS(10));
        uint8_t gpio_reg=0x09, first=0, sample=0;
        if ((err=i2c_master_transmit_receive(modules[s],&gpio_reg,1,&first,1,100))!=ESP_OK) return err;
        bool stable=true;
        for(int retry=0;retry<3;retry++) {
            vTaskDelay(pdMS_TO_TICKS(10));
            if ((err=i2c_master_transmit_receive(modules[s],&gpio_reg,1,&sample,1,100))!=ESP_OK) return err;
            if((sample&0x83)!=(first&0x83))stable=false;
        }
        bp_module_type type=bp_classify(first,stable);
        module_types[s]=type;
        if (type != BP_DISPLAY_V2 && type != BP_BAR && type != BP_DISPLAY_LEGACY) unknown_module = true;
        const bool legacy_bar = bp_bar_uses_rgb_order(type, first);
        if (legacy_bar) rgb_order_slots |= 1u << s;
        if (legacy_bar || type == BP_DISPLAY_LEGACY) legacy_display_timing = true;
        output_masks[s]=bp_cs_outputs(type);
        // Only identified chip-select pins become outputs; other pins remain inputs.
        if ((err = reg_write(s, 0x0a, output_masks[s])) != ESP_OK) return err;
        if ((err = reg_write(s, 0x00, (uint8_t)~output_masks[s])) != ESP_OK) return err;
        if ((err = reg_write(s, 0x06, 0x44)) != ESP_OK) return err;
        present[s] = true;
        module_i2c_khz = MODULE_I2C_COMPAT_HZ / 1000;
        ESP_LOGI(TAG, "J%d: 0x%02x signature=0x%02x inferred=%s stable=%d",
                 s,0x20+s,first,bp_type_name(type),stable);
    }
    if (!legacy_display_timing && !unknown_module && module_i2c_khz &&
        set_module_i2c_rate(MODULE_I2C_FAST_HZ) != ESP_OK) {
        ESP_LOGW(TAG, "V2 module bus check failed at 400 kHz; restoring 100 kHz");
        if ((err = set_module_i2c_rate(MODULE_I2C_COMPAT_HZ)) != ESP_OK) return err;
    }
    if (module_i2c_khz) ESP_LOGI(TAG, "Module I2C %u kHz", module_i2c_khz);
    for (int addr = 0x08; addr <= 0x77; addr++) {
        if (i2c_master_probe(sensors_bus, addr, 20) == ESP_OK)
            ESP_LOGI(TAG, "Sensor bus ACK: 0x%02x (identity not verified)", addr);
    }
    const esp_err_t sensor_error = ambient_light_init(sensors_bus);
    if (sensor_error != ESP_OK) ESP_LOGW(TAG, "Ambient light sensor: %s", esp_err_to_name(sensor_error));
    const esp_err_t temperature_error = panel_temperature_init(sensors_bus);
    if (temperature_error != ESP_OK) ESP_LOGW(TAG, "Temperature sensor: %s", esp_err_to_name(temperature_error));
    gpio_config_t outputs = {.pin_bit_mask = (1ULL<<3)|(1ULL<<46)|(1ULL<<7),
                             .mode = GPIO_MODE_OUTPUT};
    if ((err = gpio_config(&outputs)) != ESP_OK) return err;
    gpio_set_level(3, 1); gpio_set_level(46, 1); // Backlights off until explicit test.
    spi_bus_config_t bus = {.mosi_io_num = 5, .miso_io_num = -1, .sclk_io_num = 6,
        .quadwp_io_num = -1, .quadhd_io_num = -1, .data4_io_num = -1,
        .data5_io_num = -1, .data6_io_num = -1, .data7_io_num = -1,
        .max_transfer_sz = 4096};
    if ((err = spi_bus_initialize(SPI2_HOST, &bus, SPI_DMA_CH_AUTO)) != ESP_OK) return err;
    // One host device with manual I2C chip selection avoids seven SPI device slots.
    // Older ST7789V/ST7735S modules specify a minimum write clock period of 66 ns.
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    const int v2_display_spi_hz = BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ;
#else
    const int v2_display_spi_hz = SPI_MASTER_FREQ_40M;
#endif
    const int display_spi_hz = legacy_display_timing ? SPI_MASTER_FREQ_10M : v2_display_spi_hz;
    spi_device_interface_config_t dev = {.clock_speed_hz = display_spi_hz,
        .mode = 0, .spics_io_num = -1, .queue_size = 1};
    if ((err = spi_bus_add_device(SPI2_HOST, &dev, &spi)) != ESP_OK) return err;
    int spi_khz;
    if (spi_device_get_actual_freq(spi, &spi_khz) == ESP_OK) {
        display_spi_khz = (unsigned)spi_khz;
        ESP_LOGI(TAG, "Display SPI %d kHz", spi_khz);
    }
    if ((err = init_backlights()) != ESP_OK) return err;
    button_presses = xQueueCreate(32, sizeof(hardware_button_edge));
    if (!button_presses) return ESP_ERR_NO_MEM;
    ready = true;
    if (xTaskCreate(poll_buttons, "buttons", 3072, NULL, 3, NULL) != pdPASS) {
        ready = false;
        vQueueDelete(button_presses);
        button_presses = NULL;
        return ESP_ERR_NO_MEM;
    }
    start_font_worker();
    return ESP_OK;
}

bp_module_type hardware_module_type(unsigned slot) {
    return module_types[slot];
}

bool hardware_module_uses_rgb_order(unsigned slot) {
    return rgb_order_slots & (1u << slot);
}

unsigned hardware_display_spi_khz(void) { return display_spi_khz; }

// Reads the running CPU and SPI clocks and the initialized memory/module timing.
hardware_clock_rates hardware_read_clocks(void) {
    uint32_t cpu_hz = 0;
    esp_clk_tree_src_get_freq_hz(SOC_MOD_CLK_CPU, ESP_CLK_TREE_SRC_FREQ_PRECISION_EXACT, &cpu_hz);
    return (hardware_clock_rates){
        .cpu_mhz = cpu_hz / 1000000,
        .psram_mhz = esp_psram_is_initialized() ? CONFIG_SPIRAM_SPEED : 0,
        .display_spi_khz = hardware_display_spi_khz(),
        .module_i2c_khz = module_i2c_khz,
    };
}

uint8_t hardware_v1_bar_mask(void) { return rgb_order_slots; }

void hardware_inventory(uint8_t info[HARDWARE_INFO_BYTES]) {
    info[0] = ready;
    info[1] = initialized_displays;
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        bp_module_type type = module_types[slot];
        info[2 + slot] = type != BP_UNKNOWN ? type : present[slot] ? 4 : 0;
    }
}

// Sets the display's D/C line before clocking command or data bytes.
static esp_err_t transfer(bool data, const void *bytes, size_t len) {
    const esp_err_t error = gpio_set_level(7, data);
    if (error != ESP_OK) return error;
    spi_transaction_t t = {.length = len * 8};
    if (len <= sizeof(t.tx_data)) {
        t.flags = SPI_TRANS_USE_TXDATA;
        memcpy(t.tx_data, bytes, len);
    } else {
        t.tx_buffer = bytes;
    }
    return spi_device_polling_transmit(spi, &t);
}

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Changes the bus clock between draws and reports the driver's effective frequency.
bool hardware_step_display_spi(bool faster) {
    const int next_hz = display_spi_test_step_hz(display_spi_khz, faster);
    if (!next_hz) return false;
    if ((unsigned)(next_hz / 1000) == display_spi_khz) return true;
    if (!display_bus_acquire()) {
        ESP_LOGW(TAG, "Display SPI step timed out");
        return true;
    }

    // Clock one NOP byte between draws, when all display chip selects are inactive.
    spi_transaction_t transaction = {
        .flags = SPI_TRANS_USE_TXDATA, .length = 8, .override_freq_hz = next_hz,
    };
    esp_err_t error = gpio_set_level(7, 0);
    if (error == ESP_OK) error = spi_device_polling_transmit(spi, &transaction);
    int actual_khz;
    if (error == ESP_OK) error = spi_device_get_actual_freq(spi, &actual_khz);
    if (error == ESP_OK) {
        display_spi_khz = (unsigned)actual_khz;
        ESP_LOGI(TAG, "Display SPI %u kHz", display_spi_khz);
    } else {
        ESP_LOGW(TAG, "Display SPI step failed: %s", esp_err_to_name(error));
    }
    display_bus_release();
    return true;
}
#endif

static esp_err_t command(uint8_t cmd, const uint8_t *data, size_t len) {
    esp_err_t e = transfer(false, &cmd, 1);
    return e == ESP_OK && len ? transfer(true, data, len) : e;
}

// Writes the main display's chip-select pin through its module expander.
static esp_err_t main_chip_select(int slot, bool selected) {
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    ++wire_timing.main_cs_writes;
#endif
    const uint8_t outputs = output_masks[slot];
    return reg_write(slot, 0x0a, selected ? outputs & ~0x20 : outputs);
}

// Sends one portion of a command with its own selection on the original path.
static esp_err_t main_transfer(int slot, bool data, const void *bytes, size_t len) {
    // Match ESPHome's single-line transport: select separately for the
    // command and its arguments, and leave CS high between commands.
    esp_err_t error = gpio_set_level(7, data);
    if (error == ESP_OK) error = main_chip_select(slot, true);
    if (error == ESP_OK) error = transfer(data, bytes, len);
    esp_err_t deselect = main_chip_select(slot, false);
    return error == ESP_OK ? deselect : error;
}

static esp_err_t panel_command(int main_slot, uint8_t cmd, const uint8_t *args, size_t len) {
    if (main_slot < 0) return command(cmd, args, len);
    esp_err_t error = main_transfer(main_slot, false, &cmd, 1);
    return error == ESP_OK && len ? main_transfer(main_slot, true, args, len) : error;
}

// Small native test driver, no ESPHome or graphics framework dependency.
// Register setup follows the common ST7789V/ST7735 controller command sets.
static esp_err_t init_panel(int main_slot) {
    esp_err_t e;
#define CMD(c, ...) do { const uint8_t d[] = {__VA_ARGS__}; \
    if ((e=panel_command(main_slot,c,d,sizeof(d)))!=ESP_OK) return e; } while(0)
    CMD(0x01);
    vTaskDelay(pdMS_TO_TICKS(150));
    if (main_slot >= 0 && module_types[main_slot] == BP_DISPLAY_LEGACY) {
        // Select the V1 main display's RGB order without changing scan direction.
        CMD(0x11);
        vTaskDelay(pdMS_TO_TICKS(150));
        CMD(0x36, 0x00);
        CMD(0x3a, 0x55);
        CMD(0x20);
    } else if (main_slot >= 0) {
        // ST7789V power, scan and gamma values from the ESPHome V2 profile.
        CMD(0xb6, 0x0a,0x82);
        CMD(0xb2, 0x0c,0x0c,0x00,0x33,0x33);
        CMD(0xb7, 0x35); CMD(0xbb, 0x28); CMD(0xc0, 0x0c);
        CMD(0xc2, 0x01,0xff); CMD(0xc3, 0x10); CMD(0xc4, 0x20);
        CMD(0xc6, 0x0f); CMD(0xd0, 0xa4,0xa1);
        CMD(0xe0, 0xd0,0x00,0x02,0x07,0x0a,0x28,0x32,0x44,0x42,0x06,0x0e,0x12,0x14,0x17);
        CMD(0xe1, 0xd0,0x00,0x02,0x07,0x0a,0x28,0x31,0x54,0x47,0x0e,0x1c,0x17,0x1b,0x1e);
        CMD(0x36, 0x08); // BGR and the native 240x320 scan.
        CMD(0x3a, 0x55); // RGB565.
        CMD(0x21);
        CMD(0x11);
        vTaskDelay(pdMS_TO_TICKS(150));
    } else {
        CMD(0x11);
        vTaskDelay(pdMS_TO_TICKS(150));
        CMD(0x3a, 0x05); // ST7735S serial RGB565 uses the three low bits.
        CMD(0x36, 0x08);
        CMD(0xb1, 0x01,0x2c,0x2d); CMD(0xb2, 0x01,0x2c,0x2d);
        CMD(0xb3, 0x01,0x2c,0x2d,0x01,0x2c,0x2d); CMD(0xb4, 0x07);
        CMD(0xc0, 0xa2,0x02,0x84); CMD(0xc1, 0xc5); CMD(0xc2, 0x0a,0x00);
        CMD(0xc3, 0x8a,0x2a); CMD(0xc4, 0x8a,0xee); CMD(0xc5, 0x0e);
        CMD(0x20);
    }
    CMD(0x13); CMD(0x29);
    vTaskDelay(pdMS_TO_TICKS(20));
#undef CMD
    return ESP_OK;
}

enum { STARTUP_LOGO_WIDTH = 176, STARTUP_LOGO_HEIGHT = 38 };
extern const uint8_t startup_logo[] asm("_binary_startup_logo_rgb565_start");
extern const uint8_t startup_logo_end[] asm("_binary_startup_logo_rgb565_end");

typedef void (*main_pixel_source)(uint8_t *target, unsigned row, unsigned rows, const void *context);

// Shared DMA buffer. Button scans and display writes use the same bus lock.
static DMA_ATTR uint8_t pixels[MAIN_HEIGHT * 2 * 8];
static unsigned wire_pixel_bytes, wire_windows;

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
// Returns a snapshot while the caller owns the SPI bus.
display_transfer_timing display_wire_timing(void) { return wire_timing; }
#endif

// Reads the cumulative pixel count while the caller owns the transition's SPI path.
unsigned display_wire_pixel_bytes(void) { return wire_pixel_bytes; }

// Identifies the current main-screen baseline, including attempted partial writes.
uint32_t display_main_write_revision(void) { return main_write_revision; }

// Streams one addressed window in aligned chunks through the internal DMA buffer.
static esp_err_t send_pixels(int main_slot, unsigned column, unsigned row,
                             unsigned width, unsigned height,
                             main_pixel_source fill, const void *context) {
    const unsigned last_row = row + height - 1;
    const unsigned last_column = column + width - 1;
    const uint8_t rows[] = {row >> 8, row, last_row >> 8, last_row};
    const uint8_t columns[] = {column >> 8, column, last_column >> 8, last_column};
    const size_t row_bytes = width * 2;
    size_t chunk_rows = sizeof(pixels) / row_bytes;
    if (row_bytes % 4) chunk_rows &= ~(size_t)1;
    const size_t chunk_bytes = chunk_rows * row_bytes;
    const size_t total = row_bytes * height;
    int command_slot = main_slot;
    esp_err_t error = ESP_OK;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    const int64_t address_start = esp_timer_get_time();
#endif
    if (main_slot >= 0) ++main_write_revision;
    if (main_slot >= 0 && module_types[main_slot] == BP_DISPLAY_V2) {
        // With CS held low, D/C distinguishes commands, their arguments and RGB565 pixels.
        error = main_chip_select(main_slot, true);
        command_slot = -1;
    }
    if (error == ESP_OK) error = panel_command(command_slot, 0x2b, rows, sizeof(rows));
    if (error == ESP_OK) error = panel_command(command_slot, 0x2a, columns, sizeof(columns));
    if (error == ESP_OK) error = panel_command(command_slot, 0x2c, NULL, 0);
    if (error == ESP_OK) error = gpio_set_level(7, 1);
    if (error == ESP_OK && command_slot >= 0)
        error = main_chip_select(command_slot, true);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    wire_timing.window_us += esp_timer_get_time() - address_start;
#endif
    size_t sent = 0;
    while (sent < total && error == ESP_OK) {
        size_t bytes = total - sent;
        if (bytes > chunk_bytes) bytes = chunk_bytes;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const int64_t fill_start = esp_timer_get_time();
#endif
        fill(pixels, sent / row_bytes, bytes / row_bytes, context);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const int64_t spi_start = esp_timer_get_time();
        wire_timing.fill_us += spi_start - fill_start;
#endif
        // Keep DMA bursts word-aligned. Send an odd final pixel inline
        // while the same display window remains selected.
        const size_t aligned = bytes & ~(size_t)3;
        if (aligned) error = transfer(true, pixels, aligned);
        if (error == ESP_OK && bytes != aligned)
            error = transfer(true, pixels + aligned, bytes - aligned);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        wire_timing.spi_us += esp_timer_get_time() - spi_start;
#endif
        if (error == ESP_OK) sent += bytes;
    }
    if (main_slot >= 0) {
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        const int64_t deselect_start = esp_timer_get_time();
#endif
        const esp_err_t deselect = main_chip_select(main_slot, false);
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
        wire_timing.window_us += esp_timer_get_time() - deselect_start;
#endif
        if (error == ESP_OK) error = deselect;
    }
    if (error == ESP_OK) { wire_pixel_bytes += total; ++wire_windows; }
    return error;
}

typedef struct {
    const font_mask *mask;
    uint16_t foreground, background;
    bool clockwise;
    font_rect region;
    const uint16_t *texture;
} region_pixels;

static void fill_region_pixels(uint8_t *target, unsigned first, unsigned rows, const void *context) {
    const region_pixels *image = context;
    const font_mask *mask = image->mask;
    const font_rect area = image->region;
    const unsigned height = area.bottom - area.top;
    for (unsigned row = first; row < first + rows; ++row) {
        const unsigned x = image->clockwise ? area.left + row : area.right - 1 - row;
        for (unsigned col = 0; col < height; ++col) {
            const unsigned y = image->clockwise ? area.bottom - 1 - col : area.top + col;
            const unsigned index = y * mask->width + x;
            const uint16_t color = image->texture ? image->texture[index] :
                blend_rgb565(image->foreground, image->background, mask->alpha ? mask->alpha[index] : 0);
            *target++ = color >> 8;
            *target++ = color;
        }
    }
}

// Maps a changed window to controller coordinates and streams it under the bus lock.
int display_write_window(void *context, font_rect window) {
    const diff_patch *p=context;
    const bool main=p->side<0, clockwise=main || p->side==1;
    const unsigned height=main ? MAIN_HEIGHT : MINI_HEIGHT;
    const unsigned width=main ? MAIN_WIDTH : MINI_WIDTH;
    const unsigned offset=main ? 0 : p->side==0 ? 24 : 28;
    const unsigned column=offset+(clockwise ? height-window.bottom : window.top);
    const unsigned row=clockwise ? window.left : width-window.right;
    const font_rect relative={window.left-p->box->x,window.top-p->box->y,
                              window.right-p->box->x,window.bottom-p->box->y};
    const region_pixels image={p->mask,p->box->foreground,p->box->background,clockwise,relative,p->texture};
    return send_pixels(main ? p->slot : -1,column,row,window.bottom-window.top,window.right-window.left,
                       fill_region_pixels,&image);
}

// Presents a region and reports its transfer statistics.
static esp_err_t show_region_mode(int slot, int side, const text_box *box, const font_mask *mask,
                                  font_rect area, const uint16_t *texture, bool full_frame) {
    return display_region_update(slot, side, box, mask, area, texture, full_frame, true);
}

// Presents a region using the existing differential update path.
static esp_err_t show_region(int slot, int side, const text_box *box, const font_mask *mask,
                             font_rect area, const uint16_t *texture) {
    return show_region_mode(slot,side,box,mask,area,texture,false);
}

// Transfers one text mask under the bus lock, selecting the button display when needed.
esp_err_t display_send_text_mask(int slot, int side, const text_box *box, const font_mask *mask,
                                font_rect area) {
    if (!display_bus_acquire()) return ESP_ERR_TIMEOUT;
    esp_err_t error = side < 0 ? ESP_OK : display_select_mini(slot, side);
    if (error == ESP_OK) error = show_region(slot, side, box, mask, area, NULL);
    if (side >= 0) {
        const esp_err_t deselect = display_deselect_mini(slot);
        if (error == ESP_OK) error = deselect;
    }
    display_bus_release();
    return error;
}

// Selects one ST7735 button display under the common bus lock.
esp_err_t display_select_mini(int slot, int side) {
    // GP5 selects the left display, GP1 the right.
    return reg_write(slot, 0x0a, output_masks[slot] & ~(side ? 0x02 : 0x20));
}

// Restores this module's output mask to deselect its button displays.
esp_err_t display_deselect_mini(int slot) {
    return reg_write(slot, 0x0a, output_masks[slot]);
}

// Reports whether the initialized hardware slot has two button displays.
bool display_mini_ready(unsigned slot) {
    return slot < HARDWARE_SLOT_COUNT && (initialized_displays & (1u << slot)) &&
        module_types[slot] == BP_BAR;
}

// Only the display caller submits jobs. The worker finishes one mask while
// that caller sends the preceding one. SPI and its DMA buffer stay on CPU 0.
static TaskHandle_t font_worker;
static SemaphoreHandle_t font_done;
static SemaphoreHandle_t font_access;
static const text_job *pending_text;
static text_result completed_text;

// Expand each new font atlas once in PSRAM; keep all 8–22 px hinted glyphs.
static uint8_t *expanded_font_hints[2];
static bool font_hints_attempted[2];
static const uint8_t *select_font_hints(unsigned family, size_t *bytes) {
    if (!family) {
        *bytes=(uintptr_t)small_font_hints_end-(uintptr_t)small_font_hints;
        return small_font_hints;
    }
    const unsigned index=family-1;
    const uint8_t *data=index ? condensed_hints : roboto_hints;
    const uint8_t *end=index ? condensed_hints_end : roboto_hints_end;
    const size_t size=data[0] | (size_t)data[1]<<8 | (size_t)data[2]<<16 | (size_t)data[3]<<24;
    if (!font_hints_attempted[index]) {
        font_hints_attempted[index]=true;
        uint8_t *atlas=heap_caps_malloc(size,MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        // The ROM mem-to-mem helper places the large inflater on the caller's
        // stack. The font worker has 4 KiB; keep that state in PSRAM instead.
        tinfl_decompressor *decoder=heap_caps_malloc(sizeof(*decoder),MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        size_t input_bytes=end-data-4,output_bytes=size;
        tinfl_status status=TINFL_STATUS_FAILED;
        if (atlas && decoder) {
            tinfl_init(decoder);
            status=tinfl_decompress(decoder,data+4,&input_bytes,atlas,atlas,&output_bytes,
                TINFL_FLAG_PARSE_ZLIB_HEADER | TINFL_FLAG_USING_NON_WRAPPING_OUTPUT_BUF);
        }
        free(decoder);
        if (status==TINFL_STATUS_DONE && output_bytes==size && input_bytes==(size_t)(end-data-4))
            expanded_font_hints[index]=atlas;
        else free(atlas); // TrueType rastering remains available when PSRAM is exhausted.
    }
    *bytes=expanded_font_hints[index] ? size : 0;
    return expanded_font_hints[index];
}

static text_result rasterize(const text_job *job) {
    text_result result = {0};
    const text_box *box = &job->box;
    if (!box->text) return result;
    const unsigned char *ttf = job->font_family == 1 ? roboto_ttf : job->font_family == 2 ? condensed_ttf : probe_ttf;
    size_t hint_bytes;
    const uint8_t *hints=select_font_hints(job->font_family,&hint_bytes);
    font_fit_use_hints(ttf,hints,hint_bytes);
    int error;
    if (job->text_fit)
        error = font_fit_layout(&result.mask,ttf,box->text,box->width,box->height,job->size,job->alignment,job->text_fit);
    else if (job->incident_label)
        error = font_fit_render_incident_label(&result.mask,ttf,box->text,box->width,box->height,job->size,job->alignment);
    else if (job->wrap)
        error = font_fit_render_two_lines(&result.mask,ttf,box->text,box->width,box->height,job->size,job->alignment);
    else if (job->scroll)
        error = font_fit_render_scroll(&result.mask, ttf, box->text, box->width, box->height,
                                      job->size, job->alignment);
    else if (job->hidden_glyphs)
        error = font_fit_render_clock(&result.mask, ttf, box->text, box->width, box->height,
                                      job->size, job->alignment, job->hidden_glyphs);
    else
        error = font_fit_render_size_aligned(&result.mask, ttf, box->text, box->width, box->height,
                                             job->size, job->alignment);
    result.error = error == 0 ? ESP_OK : ESP_ERR_NO_MEM;
    return result;
}

static void font_worker_loop(void *arg) {
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        completed_text = rasterize(pending_text);
        xSemaphoreGive(font_done);
    }
}

static void start_font_worker(void) {
    font_done = xSemaphoreCreateBinary();
    font_access = xSemaphoreCreateMutex();
    if (font_done && font_access &&
        xTaskCreatePinnedToCore(font_worker_loop, "font", 5120, NULL, 4,
                                           &font_worker, 1) == pdPASS) return;
    if (font_done) vSemaphoreDelete(font_done);
    font_done = NULL;
    if (font_access) vSemaphoreDelete(font_access);
    font_access = NULL;
    ESP_LOGW(TAG, "Font worker unavailable. Rendering on the display task");
}

// Reserves the worker's single result slot before queuing a mask.
void display_font_submit(const text_job *job) {
    xSemaphoreTake(font_access, portMAX_DELAY);
    pending_text = job;
    xTaskNotifyGive(font_worker);
}

// Takes ownership of the completed mask and releases the worker for another producer.
text_result display_font_collect(void) {
    xSemaphoreTake(font_done, portMAX_DELAY);
    const text_result result = completed_text;
    xSemaphoreGive(font_access);
    return result;
}

// Returns one rasterized mask through the existing worker or its synchronous fallback.
text_result display_render_text(const text_job *job) {
    if (!font_worker) return rasterize(job);
    display_font_submit(job);
    return display_font_collect();
}

// Reports whether the button renderer can pipeline mask generation and transfer.
bool display_font_worker_available(void) { return font_worker != NULL; }

// Shares the current display and graphics-cache lock with the renderers.
bool display_bus_acquire(void) { return xSemaphoreTake(lock, pdMS_TO_TICKS(100)) == pdPASS; }

// Releases the lock held by a renderer.
void display_bus_release(void) { xSemaphoreGive(lock); }

static void fill_startup_pixels(uint8_t *target, unsigned first, unsigned rows, const void *context) {
    const uint8_t *logo = context;
    const unsigned x = (MAIN_WIDTH - STARTUP_LOGO_WIDTH) / 2;
    const unsigned column = (MAIN_HEIGHT - STARTUP_LOGO_HEIGHT) / 2;
    memset(target, 0, rows * MAIN_HEIGHT * 2);
    if (!logo) return;
    for (unsigned row = first; row < first + rows; ++row) {
        if (row >= x && row < x + STARTUP_LOGO_WIDTH)
            memcpy(target + ((row - first) * MAIN_HEIGHT + column) * 2,
                   logo + (row - x) * STARTUP_LOGO_HEIGHT * 2, STARTUP_LOGO_HEIGHT * 2);
    }
}

static esp_err_t draw_startup_logo(int slot) {
    const bool valid = (uintptr_t)startup_logo_end - (uintptr_t)startup_logo ==
                       STARTUP_LOGO_WIDTH * STARTUP_LOGO_HEIGHT * 2;
    const esp_err_t error = send_pixels(slot, 0, 0, MAIN_HEIGHT, MAIN_WIDTH,
                                        fill_startup_pixels, valid ? startup_logo : NULL);
    ESP_LOGI(TAG, "J%d startup logo %ux%u: %s", slot, STARTUP_LOGO_WIDTH, STARTUP_LOGO_HEIGHT,
             esp_err_to_name(error));
    return error;
}

static esp_err_t clear_mini(int side) {
    // Clear the extra rows on the right module as well as its visible band.
    const unsigned clear_height = MINI_HEIGHT + (side == 1 ? 4 : 0);
    const font_mask clear = {.width = MINI_WIDTH, .height = clear_height};
    const region_pixels background = {&clear, 0, 0, side == 1, {0, 0, MINI_WIDTH, clear_height}, NULL};
    return send_pixels(-1, 24, 0, clear_height, MINI_WIDTH, fill_region_pixels, &background);
}

// Composes a shared text mask into a logical RGB565 region.
void display_compose_text(uint16_t *pixels, font_rect window, const text_box *box,
                         const font_mask *mask, uint16_t background) {
    const font_rect area = text_bounds(box, mask->ink, background);
    const unsigned stride = window.right - window.left;
    for (unsigned y = area.top; y < area.bottom; ++y) {
        uint16_t *out = pixels + (y - window.top) * stride + area.left - window.left;
        const unsigned input = (y - box->y) * mask->width + area.left - box->x;
        for (unsigned x = 0; x < area.right - area.left; ++x)
            out[x] = blend_rgb565(box->foreground, box->background, mask->alpha ? mask->alpha[input + x] : 0);
    }
}

#define BUTTON_IMAGE(name, width, height) \
    extern const uint8_t image_##name[] asm("_binary_" #name "_rgb565_start");
#include "button_images.inc"
#undef BUTTON_IMAGE

static const button_image button_images[] = {
#define BUTTON_IMAGE(name, width, height) {image_##name, width, height},
#include "button_images.inc"
#undef BUTTON_IMAGE
};

// Samples and optionally tints a pixel from a rotated RGB565 asset.
uint16_t display_image_pixel(const button_image *image, unsigned x, unsigned y, panel_rgb tint) {
    // Image assets are stored clockwise in native display byte order.
    const uint8_t *pixel = image->pixels + 2 * (x * image->height + image->height - 1 - y);
    const uint16_t rgb = (pixel[0] << 8) | pixel[1];
    if (tint.red == 255 && tint.green == 255 && tint.blue == 255) return rgb;
    return ((((rgb >> 11) * tint.red + 127) / 255) << 11) |
           (((((rgb >> 5) & 63) * tint.green + 127) / 255) << 5) |
           (((rgb & 31) * tint.blue + 127) / 255);
}

// Composes a shared image or icon into a logical pixel region.
esp_err_t display_compose_media(uint16_t *pixels, font_rect window, const view_object *object, uint8_t page) {
    const bool icon = object->type == VIEW_OBJECT_ICON;
    uint8_t *uploaded = NULL;
    button_image disk;
    const button_image *image = NULL;
    if (!icon) {
        const bool wide = !page && object->asset >= DESIGN_MAIN_IMAGE_FIRST;
        if (wide || button_asset_uploaded(object->asset)) {
            if (wide || panel_design_active()) {
                size_t bytes;
                const uint8_t *asset = wide ? panel_design_main_image(object->asset, &bytes) :
                    panel_design_record(DESIGN_IMAGE, page, object->asset, &bytes);
                if (!asset || bytes < 4) return ESP_ERR_INVALID_STATE;
                disk = (button_image){asset + 4, asset[0] | asset[1] << 8, asset[2] | asset[3] << 8};
            } else {
                const esp_err_t error = button_assets_load(page, object->asset, &uploaded);
                if (error != ESP_OK) return error;
                disk = (button_image){uploaded + 2, uploaded[0], uploaded[1]};
            }
            image = &disk;
        } else {
            image = &button_images[object->asset];
        }
    }
    const unsigned source_width = icon ? 1 : image->width;
    const unsigned source_height = icon ? 1 : image->height;
    unsigned width = object->size ? object->size : object->width;
    unsigned height = object->size ? object->size : object->height;
    if (width * source_height <= height * source_width)
        height = pixel_scaled_dimension(width,source_height,source_width);
    else
        width = pixel_scaled_dimension(height,source_width,source_height);
    if (!width) width = 1;
    if (!height) height = 1;

    const font_rect box = object_box(object);
    const int left = (int)box.left + pixel_center_offset(object->width,width);
    const int top = (int)box.top + pixel_center_offset(object->height,height);
    const int right = left + (int)width, bottom = top + (int)height;
    const int x0 = left > box.left ? left : box.left, x1 = right < box.right ? right : box.right;
    const int y0 = top > box.top ? top : box.top, y1 = bottom < box.bottom ? bottom : box.bottom;
    const unsigned stride = window.right - window.left;
    if (icon) {
        if (x0 >= x1 || y0 >= y1) return ESP_OK;
        uint16_t *out = pixels + (y0 - window.top) * stride + x0 - window.left;
        return (object->highlighted ? texture_draw_icon_highlight : texture_draw_icon)(object->asset, width, view_color(object->color), out, stride,
                                 x0 - left, y0 - top, x1 - x0, y1 - y0) ? ESP_OK : ESP_ERR_NO_MEM;
    }
    for (int y = y0; y < y1; ++y) {
        uint16_t *out = pixels + (y - window.top) * stride + x0 - window.left;
        const unsigned source_y=pixel_sample(y-top,source_height,height);
        for (int x = x0; x < x1; ++x, ++out) {
            *out = display_image_pixel(image,pixel_sample(x-left,source_width,width),source_y,object->color);
        }
    }
    free(uploaded);
    return ESP_OK;
}

// Composes text and its inline icon using the shared font and asset routines.
esp_err_t display_compose_text_with_icon(uint16_t *pixels, font_rect window, text_job job,
                                        shared_text_icon icon) {
    const text_box original = job.box;
    const unsigned side = original.height < original.width ? original.height : original.width;
    const bool before = icon.position == 1;
    const unsigned gap = 2;
    const unsigned stride = window.right - window.left;
    unsigned icon_x = original.x;
    if (job.alignment == FONT_ALIGN_CENTER) icon_x += (original.width - side) / 2;
    if (job.alignment == FONT_ALIGN_RIGHT) icon_x += original.width - side;
    if (original.width > side + gap) {
        job.box.width -= side + gap;
        if (before) job.box.x += side + gap;
        if (font_worker) display_font_submit(&job);
        text_result result = font_worker ? display_font_collect() : rasterize(&job);
        if (result.error != ESP_OK) {
            font_mask_release(&result.mask);
            return result.error;
        }
        const font_mask *m = &result.mask;
        const font_rect ink = absolute_rect(&job.box, m->ink);
        if (ink.left < ink.right && ink.top < ink.bottom) {
            icon_x = before ? ink.left - side - gap : ink.right + gap;
            for (unsigned y = ink.top; y < ink.bottom; ++y) {
                uint16_t *out = pixels + (y - window.top) * stride + ink.left - window.left;
                const uint8_t *alpha = m->alpha + (y - job.box.y) * m->width + ink.left - job.box.x;
                for (unsigned x = ink.left; x < ink.right; ++x, ++out, ++alpha)
                    *out = blend_rgb565(job.box.foreground, *out, *alpha);
            }
        }
        font_mask_release(&result.mask);
    }
    const view_object media = {
        .type = VIEW_OBJECT_ICON, .asset = icon.asset, .x = icon_x,
        .y = original.y + (original.height - side) / 2, .width = side, .height = side, .color = icon.color, .highlighted = job.highlighted,
    };
    return display_compose_media(pixels, window, &media, 0);
}

// Draws the synchronization icon into an existing pixel region.
bool display_compose_sync_icon(uint16_t *pixels, unsigned stride) {
    for (unsigned row = 0; row < MAIN_ICON_SIZE; ++row)
        memset(pixels + row * stride, 0, MAIN_ICON_SIZE * sizeof(*pixels));
    return texture_draw_icon(texture_find_icon("sync"), MAIN_ICON_SIZE, view_color((panel_rgb){222, 96, 12}),
                             pixels, stride, 0, 0, MAIN_ICON_SIZE, MAIN_ICON_SIZE);
}

esp_err_t hardware_draw_sync_icon(int slot, bool visible) {
    if (!xSemaphoreTake(lock,pdMS_TO_TICKS(100))) return ESP_ERR_TIMEOUT;
    uint16_t *texture = visible ? heap_caps_malloc(MAIN_ICON_SIZE * MAIN_ICON_SIZE * sizeof(*texture),
                                                   MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT) : NULL;
    const text_box box = {.x=SYNC_ICON_X,.y=SYNC_ICON_Y,.width=MAIN_ICON_SIZE,.height=MAIN_ICON_SIZE};
    const font_mask size = {.width=MAIN_ICON_SIZE,.height=MAIN_ICON_SIZE};
    const esp_err_t error = visible && (!texture || !display_compose_sync_icon(texture, MAIN_ICON_SIZE)) ? ESP_ERR_NO_MEM :
        show_region(slot,-1,&box,&size,full_box(&box),texture);
    free(texture);
    xSemaphoreGive(lock);
    return error;
}

static bool shared_dirty;

// Invalidates the active presentation when a shared binding changes.
void hardware_shared_value_changed(uint16_t id) {
    panel_media_overview_value_changed(id);
    if (main_views_group_level_changed(id)) shared_dirty=true;
    button_views_shared_value_changed(id);
    for (unsigned i = 0; i < main_views_count(); ++i) {
        main_object object;
        if (main_views_object(i, &object) && (object.value_id == id || object.color_value_id == id)) {
            shared_dirty = true;
            return;
        }
    }
    for (unsigned button = VIEW_FIRST_BUTTON; button < VIEW_FIRST_BUTTON + VIEW_COUNT; ++button) {
        const button_view *view = button_views_get(button);
        if (view->type != VIEW_FREE) continue;
        const uint8_t *cursor = button_views_objects(view);
        for (unsigned i = 0; i < view->object_count; ++i) {
            view_object object;
            if (!button_views_next_object(view, &cursor, &object)) break;
            if (object.value_id == id || object.color_value_id == id) {
                shared_dirty = true;
                return;
            }
        }
    }
}

bool hardware_shared_values_dirty(void) {
    return shared_dirty;
}

// Presents the active main layout on each initialized main display in slot order.
static esp_err_t draw_main_views(bool show_sync, bool full_frame) {
    for (int slot=0; slot<HARDWARE_SLOT_COUNT; ++slot) {
        if (!(initialized_displays & (1u<<slot)) || !bp_is_main_display(module_types[slot])) continue;
        const esp_err_t error=main_display_render(slot,show_sync,full_frame);
        if(error!=ESP_OK)return error;
    }
    return ESP_OK;
}

esp_err_t hardware_draw_main_screen(bool show_sync, bool full_frame) {
    return draw_main_views(show_sync, full_frame);
}

static esp_err_t draw_main_placeholder(bool show_sync);

// Requires one main screen and a button bar before starting the parallel test pipeline.
static int parallel_main_slot(void) {
    int main_slot = -1;
    bool has_buttons = false;
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        if (!(initialized_displays & (1u << slot))) continue;
        if (display_mini_ready(slot)) has_buttons = true;
        if (!bp_is_main_display(module_types[slot])) continue;
        if (main_slot >= 0) return -1;
        main_slot = (int)slot;
    }
    return has_buttons ? main_slot : -1;
}

// Presents ready page frames through the SPI queue, with a serial fallback.
esp_err_t hardware_draw_page(unsigned page, bool draw_main, bool show_sync, bool main_transition) {
    button_display_set_painted_page(0);
    const int64_t start = esp_timer_get_time();
    const unsigned before_bytes = wire_pixel_bytes, before_windows = wire_windows;
    const bool custom_main = draw_main && (media_art_target(main_views_base_page(),0) || main_views_active() || panel_incidents_active(page) || panel_notifications_visible() || panel_pin_active());
    if (draw_main && !custom_main) main_display_clear_audio_titles();
    const bool main_first = main_transition && custom_main;
    esp_err_t error = ESP_ERR_NOT_SUPPORTED;
    const int main_slot = main_first ? parallel_main_slot() : -1;
    if (main_slot >= 0) error = display_parallel_transition(main_slot, page, show_sync);
    if (error == ESP_ERR_NOT_SUPPORTED) {
        if (main_first) {
            error = draw_main_views(show_sync, false);
            if (error != ESP_OK) return error;
            ESP_LOGI("font","P%02u main-first frame_us=%lld pixel_bytes=%u windows=%u",page,
                (long long)(esp_timer_get_time()-start),wire_pixel_bytes-before_bytes,wire_windows-before_windows);
        }
        error = button_display_render_page(page);
        if (error == ESP_OK && draw_main && !main_first)
            error = custom_main ? draw_main_views(show_sync, false) : draw_main_placeholder(show_sync);
    }
    if (error == ESP_OK) {
        button_display_set_painted_page(page);
        shared_dirty = false;
    }
    ESP_LOGI("font", "P%02u redraw_us=%lld result=%s pixel_bytes=%u windows=%u", page,
             (long long)(esp_timer_get_time() - start), esp_err_to_name(error),
             wire_pixel_bytes - before_bytes, wire_windows - before_windows);
    return error;
}

esp_err_t hardware_display_init(int slot, bool main) {
    if (!ready || slot<0 || slot>=HARDWARE_SLOT_COUNT || !present[slot]) return ESP_ERR_INVALID_ARG;
    if (main ? !bp_is_main_display(module_types[slot]) : module_types[slot] != BP_BAR)
        return ESP_ERR_NOT_SUPPORTED;
    if (!xSemaphoreTake(lock,pdMS_TO_TICKS(1000))) return ESP_ERR_TIMEOUT;
    esp_err_t e = ESP_OK;
    for (int s=0;s<HARDWARE_SLOT_COUNT;s++) {
        if(present[s] && (e=reg_write(s,0x0a,output_masks[s]))!=ESP_OK) {
            xSemaphoreGive(lock);return e;
        }
    }
    if (main) {
        e = init_panel(slot);
        if (e == ESP_OK) e = draw_startup_logo(slot);
        if (e == ESP_OK) initialized_displays |= 1u << slot;
        xSemaphoreGive(lock);
        return e;
    }
    for (int side=0; side<2; side++) {
        e=display_select_mini(slot,side);
        if (e==ESP_OK) e=init_panel(-1);
        if (e == ESP_OK) e = clear_mini(side);
        esp_err_t deselect=reg_write(slot,0x0a,output_masks[slot]);
        if (e==ESP_OK) e=deselect;
        if (e!=ESP_OK) break;
    }
    if (e == ESP_OK) initialized_displays |= 1u << slot;
    xSemaphoreGive(lock);
    return e;
}

int hardware_main_display_slot(void) {
    if (!ready) return -1;
    for (int slot = 0; slot < HARDWARE_SLOT_COUNT; slot++) {
        if (bp_is_main_display(module_types[slot]) && (initialized_displays & (1u << slot))) return slot;
    }
    return -1;
}

// Presents a composed main frame through the existing region cache under the bus lock.
esp_err_t main_display_present(int slot, const uint16_t *frame, bool full_frame) {
    const text_box box = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    const font_mask size = {.width = MAIN_WIDTH, .height = MAIN_HEIGHT};
    if (!xSemaphoreTake(lock, pdMS_TO_TICKS(100))) return ESP_ERR_TIMEOUT;
    const esp_err_t error = show_region_mode(slot, -1, &box, &size, full_box(&box), frame, full_frame);
    xSemaphoreGive(lock);
    return error;
}

// Sends an overlay frame through the differential presentation path.
esp_err_t display_send_main_frame(int slot, const uint16_t *frame) {
    return main_display_present(slot, frame, false);
}

static esp_err_t draw_main_placeholder(bool show_sync) {
    if (hardware_main_display_slot() < 0) return ESP_OK;
    uint16_t *frame = heap_caps_calloc(MAIN_WIDTH * MAIN_HEIGHT, sizeof(*frame), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!frame) return ESP_ERR_NO_MEM;
    esp_err_t error = ESP_OK;
    if (!panel_design_active()) {
        enum { ICON_SIZE = 64, ICON_X = (MAIN_WIDTH - ICON_SIZE) / 2, ICON_Y = 55 };
        extern const uint8_t icon[] asm("_binary_welcome_icon_rgb565_start");
        // The asset uses RGB565 in big-endian byte order, with rows in screen order.
        for (unsigned y = 0; y < ICON_SIZE; ++y) {
            uint16_t *destination = frame + (ICON_Y + y) * MAIN_WIDTH + ICON_X;
            for (unsigned x = 0; x < ICON_SIZE; ++x) {
                const unsigned offset = (y * ICON_SIZE + x) * 2;
                destination[x] = (uint16_t)icon[offset] << 8 | icon[offset + 1];
            }
        }
        const char *const lines[] = {"Create your first config", "in Button+ Studio"};
        const font_rect window = {0, 0, MAIN_WIDTH, MAIN_HEIGHT};
        for (unsigned line = 0; line < sizeof(lines) / sizeof(lines[0]) && error == ESP_OK; ++line) {
            const text_job job = {.size = 22, .alignment = FONT_ALIGN_CENTER,
                .box = {10, 134 + line * 26, MAIN_WIDTH - 20, 32, lines[line], 0xffff, 0}};
            if (font_worker) display_font_submit(&job);
            text_result result = font_worker ? display_font_collect() : rasterize(&job);
            error = result.error;
            if (error == ESP_OK) display_compose_text(frame, window, &job.box, &result.mask, 0);
            font_mask_release(&result.mask);
        }
    }
    if (error == ESP_OK && show_sync &&
            !display_compose_sync_icon(frame + SYNC_ICON_Y * MAIN_WIDTH + SYNC_ICON_X, MAIN_WIDTH))
        error = ESP_ERR_NO_MEM;
    for (int slot = 0; slot < HARDWARE_SLOT_COUNT && error == ESP_OK; ++slot)
        if ((initialized_displays & (1u << slot)) && bp_is_main_display(module_types[slot]))
            error = display_send_main_frame(slot, frame);
    free(frame);
    return error;
}

esp_err_t hardware_draw_sleep_clock(int slot, unsigned minute, unsigned position,
                                    bool hide_separator, bool clear_screen) {
    enum { MARGIN = 12, BOX_WIDTH = 128, BOX_HEIGHT = 44 };
    const unsigned x = MARGIN + (position % 3) * (MAIN_WIDTH - 2 * MARGIN - BOX_WIDTH) / 2;
    const unsigned y = MARGIN + (position / 3) * (MAIN_HEIGHT - 2 * MARGIN - BOX_HEIGHT) / 2;
    char time[6];
    snprintf(time, sizeof(time), "%02u:%02u", minute / 60 % 24, minute % 60);
    button_display_set_painted_page(0);
    const text_job job = {.size = 32, .alignment = FONT_ALIGN_CENTER,
        .hidden_glyphs = hide_separator ? display_clock_separator_mask(time) : 0,
        .box = {x, y, BOX_WIDTH, BOX_HEIGHT, time, 0xffff, 0}};
    if (font_worker) display_font_submit(&job);
    text_result result = font_worker ? display_font_collect() : rasterize(&job);
    esp_err_t error = result.error;
    if (error == ESP_OK && clear_screen) {
        uint16_t *frame = heap_caps_calloc(MAIN_WIDTH * MAIN_HEIGHT, sizeof(*frame), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (frame) {
            display_compose_text(frame, (font_rect){0, 0, MAIN_WIDTH, MAIN_HEIGHT}, &job.box, &result.mask, 0);
            error = display_send_main_frame(slot, frame);
            free(frame);
        } else error = ESP_ERR_NO_MEM;
    } else if (error == ESP_OK) {
        // On a blink the clock stays in place. Compare just its box.
        error = display_send_text_mask(slot, -1, &job.box, &result.mask, full_box(&job.box));
    }
    font_mask_release(&result.mask);
    return error;
}
