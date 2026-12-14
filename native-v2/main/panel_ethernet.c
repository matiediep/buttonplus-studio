#include "panel_ethernet.h"

#include <stdatomic.h>

#include "driver/gpio.h"
#include "driver/spi_master.h"
#include "esp_eth.h"
#include "esp_eth_mac_spi.h"
#include "esp_eth_netif_glue.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs.h"

enum {
    ETH_MOSI = GPIO_NUM_11, ETH_MISO = GPIO_NUM_12, ETH_CLK = GPIO_NUM_13, ETH_CS = GPIO_NUM_14,
    W5500_VERSION = 0x0039,
    W5500_PHY = 0x002e << 16, // ESP-IDF W5500 MAC uses the register address followed by the SPI control byte.
    W5500_PHY_SOFTWARE = 0x40, W5500_PHY_RESET_N = 0x80,
    PHY_LINK = 1, PHY_SPEED_100 = 2, PHY_FULL = 4,
    AUTO_TIMEOUT_US = 4500000, FIXED_TIMEOUT_US = 3300000,
    TRIAL_TIMEOUT_US = 32000000, RETRY_AUTO_US = 60000000,
};

static const char *TAG = "panel-ethernet";
static esp_eth_handle_t driver;
static esp_eth_mac_t *mac;
static esp_netif_t *netif;
static bool running, present;
static atomic_bool link;
static atomic_uint ipv4, link_details;
static atomic_uint applied_mode, requested_mode, request_token, offered_token, confirmed_token;
static uint32_t trial_token;
static panel_eth_mode current_mode;
static int64_t next_mode_at, trial_deadline, switch_at;
static bool tried_link;

// Probes the common VERSIONR register at a low clock before allocating the driver.
// Pulling MISO high makes an unpopulated connector read 0xff.
static bool detect_w5500(void) {
    spi_device_handle_t probe;
    const spi_device_interface_config_t config = {
        .command_bits = 16, .address_bits = 8, .clock_speed_hz = 1000000,
        .spics_io_num = ETH_CS, .queue_size = 1,
    };
    if (spi_bus_add_device(SPI3_HOST, &config, &probe) != ESP_OK) return false;
    spi_transaction_t read = {
        .cmd = W5500_VERSION, .length = 8, .flags = SPI_TRANS_USE_RXDATA | SPI_TRANS_USE_TXDATA,
    };
    const bool found = spi_device_polling_transmit(probe, &read) == ESP_OK && read.rx_data[0] == 4;
    spi_bus_remove_device(probe);
    return found;
}

// Resets the PHY once with the complete mode, so speed and duplex take effect together.
static esp_err_t set_phy_mode(panel_eth_mode mode) {
    static const uint8_t opmodes[PANEL_ETH_MODE_COUNT] = {7, 3, 2, 1, 0};
    const uint32_t config = W5500_PHY_SOFTWARE | (opmodes[mode] << 3);
    esp_err_t error = mac->write_phy_reg(mac, 0, W5500_PHY, config);
    if (error != ESP_OK) return error;
    vTaskDelay(pdMS_TO_TICKS(12) + 1);
    return mac->write_phy_reg(mac, 0, W5500_PHY, config | W5500_PHY_RESET_N);
}

// Restarts the driver so the netif invalidates its old address and runs DHCP again.
static esp_err_t start_mode(panel_eth_mode mode) {
    if (running) {
        const esp_err_t error = esp_eth_stop(driver);
        running = false;
        if (error != ESP_OK) return error;
    }
    atomic_store(&ipv4, 0);
    atomic_store(&link, false);
    atomic_store(&link_details, 0);

    // Keep the driver's state in sync with the PHY so it only restarts
    // autonegotiation when the selected mode supports it.
    bool autonegotiation = mode == PANEL_ETH_AUTO;
    esp_err_t error = esp_eth_ioctl(driver, ETH_CMD_S_AUTONEGO, &autonegotiation);
    if (error == ESP_OK && !autonegotiation) error = set_phy_mode(mode);
    if (error == ESP_OK) {
        error = esp_eth_start(driver);
        // IDF changes its state before it attempts to start the link timer.
        if (error != ESP_OK) esp_eth_stop(driver);
    }
    if (error == ESP_OK) {
        running = true;
        current_mode = mode;
        ESP_LOGI(TAG, "Started Ethernet mode %u", (unsigned)mode);
    }
    return error;
}

// Publishes link and DHCP events from the selected Ethernet netif only.
static void ethernet_event(void *arg, esp_event_base_t base, int32_t event, void *data) {
    if (base == ETH_EVENT && *(esp_eth_handle_t *)data == driver) {
        if (event == ETHERNET_EVENT_CONNECTED) {
            eth_speed_t speed;
            eth_duplex_t duplex;
            if (esp_eth_ioctl(driver, ETH_CMD_G_SPEED, &speed) == ESP_OK &&
                esp_eth_ioctl(driver, ETH_CMD_G_DUPLEX_MODE, &duplex) == ESP_OK)
                atomic_store(&link_details, PHY_LINK |
                    (speed == ETH_SPEED_100M ? PHY_SPEED_100 : 0) | (duplex == ETH_DUPLEX_FULL ? PHY_FULL : 0));
            atomic_store(&link, true);
        } else if (event == ETHERNET_EVENT_DISCONNECTED || event == ETHERNET_EVENT_STOP) {
            atomic_store(&ipv4, 0);
            atomic_store(&link, false);
            atomic_store(&link_details, 0);
        }
    } else if (base == IP_EVENT && event == IP_EVENT_ETH_GOT_IP) {
        const ip_event_got_ip_t *ip = data;
        if (ip->esp_netif != netif || !atomic_load(&link)) return;
        atomic_store(&ipv4, ip->ip_info.ip.addr);
        ESP_LOGI(TAG, "Ethernet IP " IPSTR, IP2STR(&ip->ip_info.ip));
    } else if (base == IP_EVENT && event == IP_EVENT_ETH_LOST_IP) {
        atomic_store(&ipv4, 0);
    }
}

// Shares the Wi-Fi settings partition so the existing factory reset erases both.
static panel_eth_mode saved_mode(void) {
    uint8_t mode = PANEL_ETH_AUTO;
    nvs_handle_t handle;
    if (nvs_open_from_partition("bp_wifi", "network", NVS_READONLY, &handle) == ESP_OK) {
        nvs_get_u8(handle, "eth_mode", &mode);
        nvs_close(handle);
    }
    return mode < PANEL_ETH_MODE_COUNT ? mode : PANEL_ETH_AUTO;
}

// Commits only a reachability-confirmed mode. Unconfirmed trials live in RAM.
static esp_err_t save_mode(panel_eth_mode mode) {
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition("bp_wifi", "network", NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_u8(handle, "eth_mode", mode);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    return error;
}

esp_err_t panel_ethernet_init(void) {
    const spi_bus_config_t bus = {
        .mosi_io_num = ETH_MOSI, .miso_io_num = ETH_MISO, .sclk_io_num = ETH_CLK,
        .quadwp_io_num = -1, .quadhd_io_num = -1, .max_transfer_sz = 1600,
    };
    esp_err_t error = spi_bus_initialize(SPI3_HOST, &bus, SPI_DMA_CH_AUTO);
    if (error != ESP_OK) return error;
    gpio_pullup_en(ETH_MISO);
    if (!detect_w5500()) {
        spi_bus_free(SPI3_HOST);
        ESP_LOGI(TAG, "No W5500 on the V2 connector");
        return ESP_OK;
    }

    spi_device_interface_config_t spi = {
        .command_bits = 16, .address_bits = 8, .clock_speed_hz = 16000000,
        .spics_io_num = ETH_CS, .queue_size = 8,
    };
    eth_w5500_config_t chip = ETH_W5500_DEFAULT_CONFIG(SPI3_HOST, &spi);
    // GPIO45 is a strapping pin. Poll the W5500 instead of changing its pull state.
    chip.int_gpio_num = -1;
    chip.poll_period_ms = 10;
    eth_mac_config_t mac_config = ETH_MAC_DEFAULT_CONFIG();
    const eth_phy_config_t phy_config = {
        .phy_addr = 0, .reset_gpio_num = -1, .reset_timeout_ms = 100,
    };
    mac = esp_eth_mac_new_w5500(&chip, &mac_config);
    esp_eth_phy_t *phy = esp_eth_phy_new_w5500(&phy_config);
    if (!mac || !phy) {
        error = ESP_ERR_NO_MEM;
        goto cleanup;
    }
    esp_eth_config_t config = ETH_DEFAULT_CONFIG(mac, phy);
    config.check_link_period_ms = 400;
    if ((error = esp_eth_driver_install(&config, &driver)) != ESP_OK) goto cleanup;
    uint8_t address[6];
    if ((error = esp_read_mac(address, ESP_MAC_ETH)) != ESP_OK ||
        (error = esp_eth_ioctl(driver, ETH_CMD_S_MAC_ADDR, address)) != ESP_OK) goto cleanup;

    esp_netif_inherent_config_t base = ESP_NETIF_INHERENT_DEFAULT_ETH();
    base.route_prio = 60; // Wi-Fi can route until DHCP makes Ethernet usable.
    const esp_netif_config_t netif_config = {.base = &base, .stack = ESP_NETIF_NETSTACK_DEFAULT_ETH};
    netif = esp_netif_new(&netif_config);
    esp_eth_netif_glue_handle_t glue = esp_eth_new_netif_glue(driver);
    esp_event_handler_instance_t link_handler = NULL, got_handler = NULL, lost_handler = NULL;
    if (!netif || !glue) error = ESP_ERR_NO_MEM;
    else if ((error = esp_netif_attach(netif, glue)) == ESP_OK &&
        (error = esp_event_handler_instance_register(ETH_EVENT, ESP_EVENT_ANY_ID, ethernet_event, NULL, &link_handler)) == ESP_OK &&
        (error = esp_event_handler_instance_register(IP_EVENT, IP_EVENT_ETH_GOT_IP, ethernet_event, NULL, &got_handler)) == ESP_OK)
        error = esp_event_handler_instance_register(IP_EVENT, IP_EVENT_ETH_LOST_IP, ethernet_event, NULL, &lost_handler);

    const panel_eth_mode mode = saved_mode();
    if (error == ESP_OK) error = start_mode(mode);
    if (error == ESP_OK) {
        atomic_store(&applied_mode, mode);
        present = true;
        next_mode_at = esp_timer_get_time() + AUTO_TIMEOUT_US;
        return ESP_OK;
    }
    if (lost_handler) esp_event_handler_instance_unregister(IP_EVENT, IP_EVENT_ETH_LOST_IP, lost_handler);
    if (got_handler) esp_event_handler_instance_unregister(IP_EVENT, IP_EVENT_ETH_GOT_IP, got_handler);
    if (link_handler) esp_event_handler_instance_unregister(ETH_EVENT, ESP_EVENT_ANY_ID, link_handler);
    if (glue) esp_eth_del_netif_glue(glue);
    if (netif) esp_netif_destroy(netif);
    netif = NULL;

cleanup:
    if (driver) esp_eth_driver_uninstall(driver);
    driver = NULL;
    if (mac) mac->del(mac);
    if (phy) phy->del(phy);
    spi_bus_free(SPI3_HOST);
    return error;
}

uint32_t panel_ethernet_ip(void) {
    return atomic_load(&link) ? atomic_load(&ipv4) : 0;
}

esp_netif_t *panel_ethernet_netif(void) {
    return netif;
}

panel_eth_status panel_ethernet_status(void) {
    const unsigned details = atomic_load(&link_details);
    return (panel_eth_status) {
        .present = present, .link = atomic_load(&link),
        .speed = details & PHY_LINK ? (details & PHY_SPEED_100 ? 100 : 10) : 0,
        .full_duplex = (details & PHY_FULL) != 0,
        .testing = atomic_load(&request_token) != 0,
        .mode = atomic_load(&applied_mode),
    };
}

bool panel_ethernet_request(uint8_t mode, uint32_t token) {
    if (mode >= PANEL_ETH_MODE_COUNT || !token || !panel_ethernet_ip() ||
        atomic_load(&request_token)) return false;
    switch_at = esp_timer_get_time() + 350000;
    atomic_store(&requested_mode, mode);
    atomic_store(&request_token, token);
    return true;
}

bool panel_ethernet_confirm(uint32_t token) {
    if (!token || atomic_load(&offered_token) != token || !panel_ethernet_ip()) return false;
    atomic_store(&confirmed_token, token);
    return true;
}

uint32_t panel_ethernet_trial(void) {
    return atomic_load(&offered_token);
}

// Gives auto-negotiation first choice, then walks the four forced modes.
static void negotiate(int64_t now, bool linked) {
    if (linked) {
        tried_link = true;
        return;
    }
    if (tried_link) {
        tried_link = false;
        next_mode_at = now + AUTO_TIMEOUT_US;
    }
    if (now < next_mode_at) return;

    panel_eth_mode mode = atomic_load(&applied_mode);
    int64_t wait = RETRY_AUTO_US;
    if (mode == PANEL_ETH_AUTO && running) {
        mode = current_mode == PANEL_ETH_10_HALF ? PANEL_ETH_AUTO : current_mode + 1;
        if (mode != PANEL_ETH_AUTO) wait = FIXED_TIMEOUT_US;
    }
    if (start_mode(mode) != ESP_OK) ESP_LOGW(TAG, "Could not restart Ethernet");
    next_mode_at = now + wait;
}

void panel_ethernet_tick(void) {
    if (!present) return;
    const int64_t now = esp_timer_get_time();
    if (!trial_token) {
        const uint32_t queued = atomic_load(&request_token);
        if (queued && now < switch_at) return;
        trial_token = queued;
        if (trial_token) {
            const panel_eth_mode mode = atomic_load(&requested_mode);
            trial_deadline = now + TRIAL_TIMEOUT_US;
            if (mode != current_mode && start_mode(mode) != ESP_OK) trial_deadline = now;
            ESP_LOGI(TAG, "Testing Ethernet mode %u", (unsigned)mode);
        }
    }
    if (!trial_token) {
        negotiate(now, atomic_load(&link));
        return;
    }

    const bool online = panel_ethernet_ip() != 0;
    atomic_store(&offered_token, online && now < trial_deadline ? trial_token : 0);
    const bool confirmed = online && now < trial_deadline && atomic_load(&confirmed_token) == trial_token;
    if (!confirmed && now < trial_deadline) return;

    const panel_eth_mode old = atomic_load(&applied_mode);
    const panel_eth_mode requested = atomic_load(&requested_mode);
    if (confirmed && (old == requested || save_mode(requested) == ESP_OK)) {
        atomic_store(&applied_mode, requested);
        ESP_LOGI(TAG, "Ethernet mode %u saved", (unsigned)requested);
    } else {
        ESP_LOGW(TAG, "Ethernet trial failed; restoring mode %u", (unsigned)old);
        if (start_mode(old) != ESP_OK) ESP_LOGW(TAG, "Could not immediately restore Ethernet");
    }
    next_mode_at = now + AUTO_TIMEOUT_US;
    tried_link = false;
    atomic_store(&offered_token, 0);
    atomic_store(&confirmed_token, 0);
    atomic_store(&request_token, 0);
    trial_token = 0;
}
