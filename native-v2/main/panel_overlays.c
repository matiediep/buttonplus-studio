#include "panel_overlays.h"

#include <stdio.h>
#include "ambient_light.h"
#include "esp_app_desc.h"
#include "esp_mac.h"
#include "esp_ota_ops.h"
#include "memory_status.h"
#include "mqtt_pair.h"
#include "panel_http.h"
#include "panel_temperature.h"
#include "wifi_setup.h"
#include "panel_ethernet.h"

// Formats memory figures for the on-panel diagnostics.
static void format_pool(char *label, size_t size, const char *name, memory_pool pool) {
    if (!pool.total) {
        snprintf(label, size, "%s ONBEKEND", name);
        return;
    }
    snprintf(label, size, "%s %u/%u  blok %u KiB", name, pool.free / 1024,
             pool.total / 1024, pool.largest / 1024);
}

// Formats a clock in its requested unit, showing a dash when unavailable.
static void format_clock(char *text, size_t size, unsigned rate, const char *unit) {
    if (rate) snprintf(text, size, "%u %s", rate, unit);
    else snprintf(text, size, "-");
}

// Reads the current diagnostic data and presents its rows.
esp_err_t panel_overlay_draw_diagnostics(int slot, diagnostic_rows rows) {
    const esp_partition_t *app = esp_ota_get_running_partition();
    const memory_status info = memory_status_read();
    const panel_eth_status ethernet = panel_ethernet_status();
    uint8_t mac[6] = {0};
    snprintf(rows[0], sizeof(rows[0]), "Diagnose  |  %.16s  %.8s", esp_app_get_description()->version, app->label);
    wifi_setup_status(rows[1], sizeof(rows[1]));
    if (ethernet.link)
        snprintf(rows[2], sizeof(rows[2]), "W5500 %u Mbit/s %s", ethernet.speed,
                 ethernet.full_duplex ? "full duplex" : "half duplex");
    else if (ethernet.present)
        snprintf(rows[2], sizeof(rows[2]), "W5500 - geen link");
    else if (esp_read_mac(mac, ESP_MAC_WIFI_STA) == ESP_OK)
        snprintf(rows[2], sizeof(rows[2]), "MAC " MACSTR, MAC2STR(mac));
    else
        snprintf(rows[2], sizeof(rows[2]), "MAC -");
    const int cpu0 = memory_status_cpu(0), cpu1 = memory_status_cpu(1);
    if (cpu0 < 0 || cpu1 < 0)
        snprintf(rows[3], sizeof(rows[3]), "CPU0:-   CPU1:-");
    else
        snprintf(rows[3], sizeof(rows[3]), "CPU0:%d%%   CPU1:%d%%", cpu0, cpu1);
    format_pool(rows[4], sizeof(rows[4]), "RAM vrij", info.internal);
    format_pool(rows[5], sizeof(rows[5]), "PSRAM vrij", info.psram);
    snprintf(rows[6], sizeof(rows[6]), "Flash oningedeeld  %u / %u KiB", info.flash_unassigned / 1024, info.flash_total / 1024);
    snprintf(rows[7], sizeof(rows[7]), "Slot vrij  %u / %u KiB", info.app.free / 1024, info.app.total / 1024);

    const int lux = ambient_light_lux();
    char lux_text[12] = "-";
    if (lux >= 0)
        snprintf(lux_text, sizeof(lux_text), "%d", lux);
    const int32_t temperature = panel_temperature_centidegrees();
    char temperature_text[16] = "-";
    if (temperature != PANEL_TEMPERATURE_UNAVAILABLE)
        snprintf(temperature_text, sizeof(temperature_text), "%.1f °C", temperature / 100.0);
    snprintf(rows[8], sizeof(rows[8]), "LUX %s   Temp:%s", lux_text, temperature_text);
    const hardware_clock_rates clocks = hardware_read_clocks();
    char cpu[12], psram[12], spi[16], i2c[12];
    format_clock(cpu, sizeof(cpu), clocks.cpu_mhz, "MHz");
    format_clock(psram, sizeof(psram), clocks.psram_mhz, "MHz");
    if (clocks.display_spi_khz % 1000)
        snprintf(spi, sizeof(spi), "%u.%03u MHz", clocks.display_spi_khz / 1000, clocks.display_spi_khz % 1000);
    else format_clock(spi, sizeof(spi), clocks.display_spi_khz / 1000, "MHz");
    format_clock(i2c, sizeof(i2c), clocks.module_i2c_khz, "kHz");
    snprintf(rows[9], sizeof(rows[9]), "CPU %s   PSRAM %s", cpu, psram);
    snprintf(rows[10], sizeof(rows[10]), "SPI %s   I2C-modules %s", spi, i2c);
    for (unsigned i = 0; i < 3; i++) panel_http_diagnostic_row(i, rows[8+i], sizeof(rows[8+i]));
    return hardware_draw_diagnostics(slot, rows);
}

// Presents Wi-Fi instructions or the current Studio pairing details.
esp_err_t panel_overlay_draw_setup(int slot, const char *setup_code, diagnostic_rows rows) {
    if (*setup_code) {
        snprintf(rows[0], sizeof(rows[0]), "Button+ Wi-Fi setup");
        snprintf(rows[2], sizeof(rows[2]), "%s", wifi_setup_ap_name());
        snprintf(rows[3], sizeof(rows[3]), "AP password: %s", setup_code);
        snprintf(rows[5], sizeof(rows[5]), "Setup address: 192.168.4.1");
        snprintf(rows[7], sizeof(rows[7]), "Join the hotspot on your phone");
        snprintf(rows[8], sizeof(rows[8]), "or computer to set up Wi-Fi.");
    } else {
        char ip[16];
        uint8_t mac[6];
        wifi_setup_ip(ip, sizeof(ip));
        snprintf(rows[0], sizeof(rows[0]), "Button+ Studio setup");
        snprintf(rows[1], sizeof(rows[1]), "%s", mqtt_pair_status_text());
        snprintf(rows[2], sizeof(rows[2]), "IP address: %s", *ip ? ip : "-");
        if (esp_read_mac(mac, ESP_MAC_WIFI_STA) == ESP_OK)
            snprintf(rows[3], sizeof(rows[3]), "MAC: " MACSTR, MAC2STR(mac));
        snprintf(rows[4], sizeof(rows[4]), "Firmware: %.16s", esp_app_get_description()->version);
        const char *code = mqtt_pair_code();
        // The panel can enter pairing before it knows which language Studio uses.
        snprintf(rows[5], sizeof(rows[5]), "Installatiecode");
        snprintf(rows[6], sizeof(rows[6]), "Installation code");
        snprintf(rows[7], sizeof(rows[7]), "Code d’installation");
        snprintf(rows[8], sizeof(rows[8]), "%s", code);
    }
    return hardware_draw_diagnostics(slot, rows);
}

// Presents the existing prompt for a CONFIG action.
esp_err_t panel_overlay_draw_confirmation(int slot, panel_config_action action, diagnostic_rows rows) {
    if (action == CONFIG_BUTTON_FACTORY_RESET) {
        snprintf(rows[0], sizeof(rows[0]), "Factory reset?");
        snprintf(rows[2], sizeof(rows[2]), "Erase Wi-Fi, MQTT pairing and");
        snprintf(rows[3], sizeof(rows[3]), "saved designs on this panel.");
        snprintf(rows[5], sizeof(rows[5]), "The panel will restart in Wi-Fi setup.");
        snprintf(rows[6], sizeof(rows[6]), "Release CONFIG before choosing.");
    } else {
        snprintf(rows[0], sizeof(rows[0]), "Open Wi-Fi setup?");
        snprintf(rows[2], sizeof(rows[2]), "Choose Yes to open the setup hotspot.");
        snprintf(rows[3], sizeof(rows[3]), "Your saved settings stay in place.");
        snprintf(rows[5], sizeof(rows[5]), "Keep holding CONFIG for 10 seconds");
        snprintf(rows[6], sizeof(rows[6]), "total to see the factory reset option.");
    }
    const uint16_t orange_rows = action == CONFIG_BUTTON_WIFI ? (1u << 5) | (1u << 6) : 0;
    return hardware_draw_confirmation(slot, rows, orange_rows);
}
