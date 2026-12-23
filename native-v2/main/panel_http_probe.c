#include "panel_http_probe.h"
#include "panel_http_probe_internal.h"

#include <stdlib.h>

#include "ambient_light.h"
#include "design_store.h"
#include "esp_app_desc.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_ota_ops.h"
#include "esp_timer.h"
#include "hardware.h"
#include "memory_status.h"
#include "panel_design.h"
#include "panel_ethernet.h"
#include "panel_http.h"
#include "wifi_setup.h"

enum { INFO_REPLY_BYTES = 1536 };

// Identifies the diagnosis command accepted on the paired owner's channel.
bool panel_http_probe_accepts(const char *path) {
    return strcmp(path, "probe/info/get") == 0;
}

// Samples the panel and sends the existing diagnosis event through the HTTP queue.
static void send_info(const char *request_id) {
    char ip[16];
    uint8_t mac[6] = {0};
    esp_read_mac(mac, ESP_MAC_WIFI_STA);
    wifi_setup_ip(ip, sizeof(ip));
    const panel_eth_status ethernet = panel_ethernet_status();
    const memory_status m = memory_status_read();
    const hardware_clock_rates clocks = hardware_read_clocks();
    char *body = heap_caps_malloc(INFO_REPLY_BYTES, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!body) return;
    uint8_t design[8];
    panel_design_status(design);
    const unsigned design_bytes = (unsigned)design[4] | (unsigned)design[5] << 8 |
        (unsigned)design[6] << 16 | (unsigned)design[7] << 24;
    char temperature[PANEL_HTTP_PROBE_TEMP_BYTES];
    panel_http_probe_temperature(temperature, sizeof(temperature), panel_temperature_centidegrees());
    const int written = snprintf(body, INFO_REPLY_BYTES,
            "{\"requestId\":\"%s\",\"ok\":true,\"firmware\":\"%s\",\"slot\":\"%s\","
            "\"ip\":\"%s\",\"mac\":\"" MACSTR "\",\"cpu0Percent\":%d,\"cpu1Percent\":%d,\"lux\":%d,\"temperatureC\":%s,"
            "\"uptimeSeconds\":%lld,\"freeInternalBytes\":%u,\"freePsramBytes\":%u,"
            "\"totalInternalBytes\":%u,\"largestInternalBlockBytes\":%u,"
            "\"totalPsramBytes\":%u,\"largestPsramBlockBytes\":%u,"
            "\"flashBytes\":%u,\"unassignedFlashBytes\":%u,"
            "\"app1Bytes\":%u,\"usedApp1Bytes\":%u,\"freeApp1Bytes\":%u,"
            "\"favoriteCache\":1,\"designFilesystem\":%s,\"designBytes\":%u,\"designMaxBytes\":%u,"
            "\"appBytes\":%u,\"usedAppBytes\":%u,\"freeAppBytes\":%u,"
            "\"instructionCacheBytes\":%u,\"dataCacheBytes\":%u,"
            "\"network\":\"%s\",\"ethernet\":{\"present\":%s,\"link\":%s,\"speed\":%u,"
            "\"fullDuplex\":%s,\"mode\":%u,\"testing\":%s,\"trialToken\":%lu},"
            "\"hardware\":{\"base\":\"v2\",\"chip\":\"ESP32-S3\",\"displaySpiKHz\":%u,"
            "\"cpuMHz\":%u,\"psramMHz\":%u,\"moduleI2cKHz\":%u,"
            "\"v1BarMask\":%u,\"mainDriver\":\"ST7789\",\"barDriver\":\"ST7735\"}}",
            request_id, esp_app_get_description()->version, esp_ota_get_running_partition()->label,
            ip, MAC2STR(mac), memory_status_cpu(0), memory_status_cpu(1), ambient_light_lux(), temperature,
            (long long)(esp_timer_get_time() / 1000000),
            m.internal.free, m.psram.free, m.internal.total, m.internal.largest,
            m.psram.total, m.psram.largest, m.flash_total, m.flash_unassigned,
            m.app.total, m.app.total - m.app.free, m.app.free,
            design_store_ready() ? "true" : "false", design_bytes,
            (unsigned)(design_store_ready() ? DESIGN_MAX_BYTES : DESIGN_LEGACY_MAX_BYTES),
            m.app.total, m.app.total - m.app.free, m.app.free,
            MEMORY_ICACHE_BYTES, MEMORY_DCACHE_BYTES,
            panel_ethernet_ip() ? "ethernet" : wifi_setup_connected() ? "wifi" : "offline",
            ethernet.present ? "true" : "false", ethernet.link ? "true" : "false", ethernet.speed,
            ethernet.full_duplex ? "true" : "false", (unsigned)ethernet.mode,
            ethernet.testing ? "true" : "false", (unsigned long)panel_ethernet_trial(),
            clocks.display_spi_khz, clocks.cpu_mhz, clocks.psram_mhz, clocks.module_i2c_khz,
            (unsigned)hardware_v1_bar_mask());
    if (written < 0 || written >= INFO_REPLY_BYTES || !panel_http_send("probe/info/result", body, (size_t)written))
        ESP_LOGW("mqtt-probe", "Response was not queued");
    free(body);
}

// Handles matching commands even when the JSON request must be silently dropped.
bool panel_http_probe_dispatch(const char *path, char *data, size_t size) {
    if (!panel_http_probe_accepts(path)) return false;
    if (!size || size > PANEL_HTTP_PROBE_JSON_LIMIT) return true;
    data[size] = 0;
    cJSON *document = cJSON_ParseWithOpts(data, NULL, true);
    const cJSON *id = cJSON_GetObjectItemCaseSensitive(document, "requestId");
    if (panel_http_probe_valid_id(id)) send_info(id->valuestring);
    cJSON_Delete(document);
    return true;
}
