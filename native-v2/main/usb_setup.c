#include <stdbool.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

#include "driver/usb_serial_jtag.h"
#include "driver/usb_serial_jtag_vfs.h"
#include "esp_app_desc.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_timer.h"
#include "mbedtls/platform_util.h"
#include "mqtt_pair.h"
#include "panel_http.h"
#include "usb_setup.h"
#include "wifi_setup.h"

#define PREFIX "BPUSB1"
#define SETUP_WINDOW_US (5LL * 60 * 1000000)

static int fd = -1;
static bool usb_initialized;
static char mac[18], line[256];
static size_t used;

static int hex_digit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    return -1;
}

static bool decode(const char *hex, char *out, size_t capacity) {
    const size_t length = strlen(hex);
    if (length % 2 || length / 2 >= capacity) return false;
    for (size_t i = 0; i < length; i += 2) {
        const int hi = hex_digit(hex[i]), lo = hex_digit(hex[i + 1]);
        if (hi < 0 || lo < 0 || (hi == 0 && lo == 0)) return false;
        out[i / 2] = (char)(hi * 16 + lo);
    }
    return true;
}

static void reply(const char *nonce, const char *status, const char *value) {
    char message[128];
    int length = snprintf(message, sizeof(message), "\n" PREFIX " %s %s %s\n", nonce, status, value);
    if (length > 0 && length < sizeof(message)) (void)write(fd, message, length);
    mbedtls_platform_zeroize(message, sizeof(message));
}

static bool handle(bool wifi_ready, bool pairing_allowed) {
    char *rest = NULL;
    const char *prefix = strtok_r(line, " ", &rest);
    const char *nonce = strtok_r(NULL, " ", &rest);
    const char *target = strtok_r(NULL, " ", &rest);
    const char *command = strtok_r(NULL, " ", &rest);
    if (!prefix || strcmp(prefix, PREFIX) || !nonce || strlen(nonce) != 16 ||
        strspn(nonce, "0123456789abcdef") != 16 || !target || strcmp(target, mac) || !command)
        return false;

    if (!strcmp(command, "INFO")) {
        reply(nonce, "version", esp_app_get_description()->version);
    } else if (!strcmp(command, "WIFI")) {
        char ssid[33] = {0}, pass[65] = {0};
        const char *ssid_hex = strtok_r(NULL, " ", &rest);
        const char *pass_hex = strtok_r(NULL, " ", &rest);
        esp_err_t error = ESP_ERR_INVALID_ARG;
        if (ssid_hex && pass_hex && !strtok_r(NULL, " ", &rest) &&
            decode(ssid_hex, ssid, sizeof(ssid)) &&
            (!strcmp(pass_hex, "-") || decode(pass_hex, pass, sizeof(pass))))
            error = wifi_setup_submit_usb(ssid, pass);
        mbedtls_platform_zeroize(pass, sizeof(pass));
        reply(nonce, error == ESP_OK ? "connecting" :
              error == ESP_ERR_INVALID_ARG ? "invalid-wifi" : "busy", "-");
    } else if (!strcmp(command, "STATUS")) {
        const char *status = wifi_setup_usb_status();
        if (wifi_setup_connected() && !strcmp(status, "ready")) {
            char ip[16];
            wifi_setup_ip(ip, sizeof(ip));
            reply(nonce, "online", ip);
        } else {
            reply(nonce, status, "-");
        }
    } else if (!strcmp(command, "PAIR")) {
        if (!pairing_allowed || !wifi_ready) {
            reply(nonce, "wait", "-");
        } else {
            const char *code = mqtt_pair_ready_code();
            if (*code) reply(nonce, panel_http_selected() ? "code" : "unpaired-code", code);
            else {
                reply(nonce, "wait", "-");
                return true;
            }
        }
    }
    return false;
}

bool usb_setup_tick(bool wifi_ready, bool pairing_allowed) {
    if (esp_timer_get_time() >= SETUP_WINDOW_US) {
        if (fd >= 0) {
            close(fd);
            fd = -1;
            mbedtls_platform_zeroize(line, sizeof(line));
        }
        return false;
    }
    if (fd < 0) {
        uint8_t bytes[6];
        if (esp_read_mac(bytes, ESP_MAC_EFUSE_FACTORY) != ESP_OK) return false;
        snprintf(mac, sizeof(mac), MACSTR, MAC2STR(bytes));
        if (!usb_initialized) {
            usb_initialized = true;
            usb_serial_jtag_driver_config_t config = USB_SERIAL_JTAG_DRIVER_CONFIG_DEFAULT();
            config.rx_buffer_size = 512;
            const esp_err_t error = usb_serial_jtag_driver_install(&config);
            if (error != ESP_OK) {
                ESP_LOGW("usb-setup", "USB driver: %s", esp_err_to_name(error));
                return false;
            }
            usb_serial_jtag_vfs_use_driver();
        }
        if (!usb_serial_jtag_is_driver_installed()) return false;
        fd = open("/dev/usbserjtag", O_RDWR | O_NONBLOCK);
        if (fd < 0) return false;
    }

    bool pair = false;
    char chunk[64];
    const ssize_t length = read(fd, chunk, sizeof(chunk));
    for (ssize_t i = 0; i < length; ++i) {
        const char c = chunk[i];
        if (c == '\n') {
            if (used < sizeof(line)) {
                line[used] = '\0';
                pair |= handle(wifi_ready, pairing_allowed);
            }
            mbedtls_platform_zeroize(line, sizeof(line));
            used = 0;
        } else if (c != '\r' && used < sizeof(line)) {
            line[used++] = c;
        }
    }
    mbedtls_platform_zeroize(chunk, sizeof(chunk));
    return pair;
}
