#include "wifi_setup.h"
#include "wifi_diagnostics.h"
#include "panel_clock.h"
#include "wifi_maintenance.h"
#include "panel_design.h"
#include "firmware_update.h"
#include "wifi_portal.h"
#include "panel_http.h"
#include "panel_ethernet.h"

#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_event.h"
#include "esp_heap_caps.h"
#include "http_server_memory.h"
#include "esp_netif.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "esp_wifi_default.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "lwip/sockets.h"
#include "mbedtls/platform_util.h"
#include "nvs.h"
#include "nvs_flash.h"

#define WIFI_STORE_OFFSET 0x614000
#define WIFI_STORE_SIZE   0x3000
#define WIFI_STORE_LABEL  "bp_wifi"
#define WIFI_STORE_NS     "network"
#define WIFI_STORE_KEY    "station"
#define WIFI_RESET_KEY    "reset_pending"

enum {
    BOOT_FALLBACK_US = 30000000,
    OUTAGE_FALLBACK_US = 120000000,
    TRIAL_TIMEOUT_US = 20000000,
    REMOTE_TRIAL_TIMEOUT_US = 45000000,
    FORM_RETRY_WINDOW_US = 120000000,
    RETRY_US = 3000000,
    SWITCH_US = 300000,
};

typedef struct {
    char ssid[WIFI_SETUP_SSID_MAX_BYTES + 1];
    char password[65];
} credentials;
typedef struct {
    credentials value;
    uint32_t token;
} wifi_submission;

static const char *TAG = "wifi-setup";
static bool ready, storage_ready, forced, trying, switch_pending, ever_online, reset_pending;
static atomic_bool radio_on, wifi_trial_access;
static esp_netif_t *station;
static int64_t ethernet_boot_until;
static atomic_bool accept_input, scanning;
static atomic_uint station_ipv4;
static atomic_int feedback;
static int64_t offline_since, next_retry, trial_deadline, switch_at;
static credentials saved, trial;
static uint32_t last_survey;
static atomic_uint remote_offer, remote_confirmed;
static uint32_t remote_trial, remote_result;
static uint8_t remote_result_phase;
static int64_t remote_announce_at, remote_result_until;
static QueueHandle_t submissions;
static bool valid_credentials(const credentials *value) {
    const size_t ssid_len = strnlen(value->ssid, sizeof(value->ssid));
    const size_t pass_len = strnlen(value->password, sizeof(value->password));
    if (!ssid_len || ssid_len > WIFI_SETUP_SSID_MAX_BYTES || pass_len > 64) return false;
    if (pass_len == 64) return strspn(value->password, "0123456789abcdefABCDEF") == 64;
    return pass_len == 0 || pass_len >= 8;
}

// Load the station and last reserved survey date from the existing Wi-Fi store.
static esp_err_t init_store(void) {
    const esp_partition_t *partition = NULL;
    esp_err_t error = esp_partition_register_external(NULL, WIFI_STORE_OFFSET, WIFI_STORE_SIZE,
            WIFI_STORE_LABEL, ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &partition);
    if (error == ESP_OK) error = nvs_flash_init_partition_ptr(partition);
    if (error != ESP_OK) return error;
    storage_ready = true;
    nvs_handle_t handle;
    error = nvs_open_from_partition(WIFI_STORE_LABEL, WIFI_STORE_NS, NVS_READONLY, &handle);
    if (error == ESP_ERR_NVS_NOT_FOUND) return ESP_OK;
    if (error != ESP_OK) return error;
    error = nvs_get_u32(handle,"survey_date",&last_survey);
    if (error != ESP_OK && error != ESP_ERR_NVS_NOT_FOUND) last_survey = UINT32_MAX;
    uint8_t resetting = 0;
    reset_pending = nvs_get_u8(handle, WIFI_RESET_KEY, &resetting) == ESP_OK && resetting == 1;
    size_t length = sizeof(saved);
    error = nvs_get_blob(handle, WIFI_STORE_KEY, &saved, &length);
    nvs_close(handle);
    if (error != ESP_OK || length != sizeof(saved) || !valid_credentials(&saved))
        memset(&saved, 0, sizeof(saved));
    return ESP_OK;
}

// Save verified credentials and drop the previous network survey.
static esp_err_t save_trial(void) {
    if (!storage_ready) return ESP_ERR_INVALID_STATE;
    if (strcmp(saved.ssid, trial.ssid) == 0 && strcmp(saved.password, trial.password) == 0)
        return ESP_OK;
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(WIFI_STORE_LABEL, WIFI_STORE_NS, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_blob(handle, WIFI_STORE_KEY, &trial, sizeof(trial));
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK) {
        saved = trial;
        wifi_publish_survey(&(wifi_survey){0});
    }
    return error;
}

// Scans once through the shared acceptance and radio guards.
char *wifi_setup_scan_json(void) {
    if (!atomic_load(&accept_input) || atomic_exchange(&scanning, true)) return NULL;
    if (!atomic_load(&accept_input)) {
        atomic_store(&scanning, false);
        return NULL;
    }
    const bool temporary_radio = !atomic_load(&radio_on);
    const esp_err_t radio_result = temporary_radio ? esp_wifi_start() : ESP_OK;
    const esp_err_t result = radio_result == ESP_OK ? esp_wifi_scan_start(NULL, true) : radio_result;
    if (result != ESP_OK) {
        if (temporary_radio && radio_result == ESP_OK) esp_wifi_stop();
        atomic_store(&scanning, false);
        return NULL;
    }

    uint16_t count = 0;
    wifi_ap_record_t *records = NULL;
    cJSON *names = cJSON_CreateArray();
    bool ok = names && esp_wifi_scan_get_ap_num(&count) == ESP_OK;
    if (ok && count) {
        records = heap_caps_malloc_prefer(count * sizeof(*records), 2,
            MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
        ok = records && esp_wifi_scan_get_ap_records(&count, records) == ESP_OK;
    }
    esp_wifi_clear_ap_list();
    if (temporary_radio) esp_wifi_stop();
    atomic_store(&scanning, false);
    for (uint16_t i = 0, added = 0; ok && i < count && added < 40; ++i) {
        const char *ssid = (const char *)records[i].ssid;
        if (!*ssid || strcmp(ssid, wifi_portal_name()) == 0) continue;
        bool duplicate = false;
        cJSON *name;
        cJSON_ArrayForEach(name, names) {
            if (strcmp(name->valuestring, ssid) == 0) {
                duplicate = true;
                break;
            }
        }
        if (!duplicate) {
            name = cJSON_CreateString(ssid);
            ok = name && cJSON_AddItemToArray(names, name);
            if (!ok) cJSON_Delete(name);
            else ++added;
        }
    }
    free(records);
    char *json = ok ? cJSON_PrintUnformatted(names) : NULL;
    cJSON_Delete(names);
    return json;
}

static esp_err_t queue_credentials(const credentials *value, uint32_t token) {
    if (atomic_load(&scanning) || !atomic_exchange(&accept_input, false)) return ESP_ERR_INVALID_STATE;
    atomic_store(&feedback, FORM_CONNECTING);
    wifi_submission submission = {.value = *value, .token = token};
    xQueueOverwrite(submissions, &submission);
    mbedtls_platform_zeroize(&submission, sizeof(submission));
    return ESP_OK;
}

static esp_err_t submit_credentials(const char *ssid, const char *password, uint32_t token) {
    if (!ready || !storage_ready || reset_pending || atomic_load(&scanning)) return ESP_ERR_INVALID_STATE;
    credentials value = {0};
    esp_err_t error = ESP_ERR_INVALID_ARG;
    if (strlen(ssid) < sizeof(value.ssid) && strlen(password) < sizeof(value.password)) {
        strcpy(value.ssid, ssid);
        strcpy(value.password, password);
        if (valid_credentials(&value)) error = queue_credentials(&value, token);
    }
    mbedtls_platform_zeroize(&value, sizeof(value));
    return error;
}

esp_err_t wifi_setup_submit_usb(const char *ssid, const char *password) {
    return submit_credentials(ssid, password, 0);
}

// Queues an owner-authorized remote trial when setup AP is inactive.
esp_err_t wifi_setup_submit_remote(const char *ssid, const char *password, uint32_t token) {
    if (!token || !wifi_setup_connected() || wifi_portal_has_ap()) return ESP_ERR_INVALID_STATE;
    return submit_credentials(ssid, password, token);
}

bool wifi_setup_confirm_remote(uint32_t token) {
    if (!token || atomic_load(&remote_offer) != token) return false;
    atomic_store(&remote_confirmed, token);
    return true;
}

const char *wifi_setup_usb_status(void) {
    switch (atomic_load(&feedback)) {
        case FORM_CONNECTING: return "connecting";
        case FORM_FAILED: return "wifi-failed";
        case FORM_STORAGE_FAILED: return "storage-failed";
        default: return "ready";
    }
}

// Keeps the existing private-network check on either usable panel interface.
static bool local_client(esp_netif_t *netif, const struct sockaddr_in *local, const struct sockaddr_in *peer) {
    esp_netif_ip_info_t ip;
    if (!netif || !esp_netif_is_netif_up(netif) || esp_netif_get_ip_info(netif, &ip) != ESP_OK ||
        !ip.ip.addr || local->sin_addr.s_addr != ip.ip.addr) return false;
    const uint32_t source = ntohl(peer->sin_addr.s_addr);
    const bool private_source = (source >> 24) == 10 || (source >> 20) == 0xac1 ||
        (source >> 16) == 0xc0a8;
    const bool same_subnet = (peer->sin_addr.s_addr & ip.netmask.addr) == (ip.ip.addr & ip.netmask.addr);
    return private_source || same_subnet;
}

esp_err_t wifi_setup_station_client(int fd) {
    const bool wired = panel_ethernet_ip() != 0;
    struct sockaddr_in local = {0}, peer = {0};
    socklen_t local_size = sizeof(local), peer_size = sizeof(peer);
    if (getsockname(fd, (struct sockaddr *)&local, &local_size) != 0 ||
            getpeername(fd, (struct sockaddr *)&peer, &peer_size) != 0 ||
            local.sin_family != AF_INET || peer.sin_family != AF_INET) return ESP_FAIL;
    if (wired && local_client(panel_ethernet_netif(), &local, &peer)) return ESP_OK;
    return (!wired || atomic_load(&wifi_trial_access)) && atomic_load(&station_ipv4) &&
        local_client(station, &local, &peer) ? ESP_OK : ESP_FAIL;
}

bool wifi_setup_reset_pending(void) { return reset_pending; }

// Stops the setup portal before disconnecting for the existing reset sequence.
esp_err_t wifi_setup_prepare_reset(void) {
    if (!storage_ready) return ESP_ERR_INVALID_STATE;
    if (!reset_pending) {
        nvs_handle_t handle;
        esp_err_t error = nvs_open_from_partition(WIFI_STORE_LABEL, WIFI_STORE_NS, NVS_READWRITE, &handle);
        if (error != ESP_OK) return error;
        error = nvs_set_u8(handle, WIFI_RESET_KEY, 1);
        if (error == ESP_OK) error = nvs_commit(handle);
        nvs_close(handle);
        if (error != ESP_OK) return error;
        reset_pending = true;
    }
    if (wifi_portal_active() || wifi_portal_has_ap()) wifi_portal_stop();
    if (wifi_portal_active() || wifi_portal_has_ap()) return ESP_ERR_INVALID_STATE;
    esp_wifi_disconnect();
    return ESP_OK;
}

// Direct a roaming attempt to the measured radio without changing saved credentials.
static void set_station(const credentials *value, const uint8_t *bssid) {
    wifi_config_t config = {0};
    if (bssid) {
        config.sta.bssid_set = true;
        memcpy(config.sta.bssid,bssid,6);
    }
    memcpy(config.sta.ssid, value->ssid, strlen(value->ssid));
    memcpy(config.sta.password, value->password, strlen(value->password));
    config.sta.threshold.authmode = value->password[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    esp_err_t error = esp_wifi_set_config(WIFI_IF_STA, &config);
    if (error == ESP_OK) error = esp_wifi_connect();
    if (error != ESP_OK) ESP_LOGW(TAG, "Start station connection: %s", esp_err_to_name(error));
}

// Reserve the local date before scanning, including across a reboot at 05:00.
static bool reserve_night(uint32_t date) {
    nvs_handle_t handle;
    if (nvs_open_from_partition(WIFI_STORE_LABEL, WIFI_STORE_NS, NVS_READWRITE, &handle) != ESP_OK)
        return false;
    esp_err_t error = nvs_set_u32(handle, "survey_date", date);
    if (!error) error = nvs_commit(handle);
    nvs_close(handle);
    return error == ESP_OK;
}

static atomic_int scan_result;
static uint8_t original[6];
static int64_t roam_deadline;
static bool restoring;

// Limit BSSID pinning to a single connection. Try the old AP before normal recovery.
static void recover_station(int64_t now, bool connected) {
    if (!roam_deadline) return;
    if (trying || switch_pending || !atomic_load(&radio_on) || panel_ethernet_ip()) {
        roam_deadline = 0;
    } else if (connected) {
        roam_deadline = -1;
    } else {
        enum wifi_recovery step = wifi_recovery_step(now,roam_deadline,restoring);
        if (step == WIFI_WAIT) return;
        restoring = step == WIFI_RESTORE_ORIGINAL;
        if (roam_deadline > 0) esp_wifi_disconnect();
        set_station(&saved, restoring ? original : NULL);
        roam_deadline = restoring ? now + TRIAL_TIMEOUT_US : 0;
        next_retry = now + RETRY_US;
    }
}

// Read the strongest matching radios from the driver, without holding the entire scan in RAM.
static void finish_survey(int64_t now, uint32_t date, int strongest, bool eligible) {
    wifi_ap_record_t current;
    uint16_t count = 0;
    if (esp_wifi_sta_get_ap_info(&current) != ESP_OK || memcmp(current.bssid,original,6) ||
        esp_wifi_scan_get_ap_num(&count) != ESP_OK) return;
    wifi_survey survey = {.date=date};
    for (unsigned i=0; i<count && survey.count<WIFI_ALTERNATIVES; ++i) {
        wifi_ap_record_t ap;
        if (esp_wifi_scan_get_ap_record(&ap) != ESP_OK) return;
        if (wifi_matching_alternative(saved.ssid,original,(char *)ap.ssid,ap.bssid,
                                      ap.authmode == current.authmode,ap.rssi))
            survey.points[survey.count++] = wifi_point_from_ap(&ap);
    }
    wifi_publish_survey(&survey);
    if (current.rssi < -127 || !atomic_load(&station_ipv4)) return;
    if (current.rssi > strongest) strongest = current.rssi;
    if (!eligible || !survey.count || !wifi_better_signal(strongest,survey.points[0].signal) ||
        panel_clock_minute()!=300 || panel_clock_date()!=date || esp_wifi_disconnect()!=ESP_OK) return;
    if (atomic_exchange(&station_ipv4,0)) wifi_record_loss(WIFI_REASON_ASSOC_LEAVE);
    restoring = false;
    roam_deadline = now + TRIAL_TIMEOUT_US;
    set_station(&saved,survey.points[0].mac);
    next_retry = now + RETRY_US;
}

// Sample three times within 05:00, then scan asynchronously so buttons remain responsive.
static void check_station_signal(int64_t now, bool connected) {
    static int64_t scan_until, next_sample;
    static int strongest;
    static unsigned samples;
    static uint32_t sample_date;
    recover_station(now,connected);
    const uint32_t date = panel_clock_date();
    if (!scan_until && !wifi_check_due(panel_clock_minute(),date,last_survey)) {
        samples = 0;
        return;
    }
    if (!scan_until && now < next_sample) return;
    if (!scan_until) next_sample = now + 2000000;
    size_t size;
    const uint8_t *setting = panel_design_record(DESIGN_WIFI_AUTO_RECONNECT,0,0,&size);
    const bool eligible = connected && !forced && !trying && !switch_pending &&
        now >= remote_result_until && !wifi_portal_active() && !wifi_portal_has_ap() &&
        !firmware_update_trial() && !wifi_transfer_recent() && atomic_load(&accept_input) &&
        (!setting || (size==1 && setting[0]));
    if (scan_until) {
        int result = atomic_load(&scan_result);
        if (!result && now < scan_until) return;
        if (!result) esp_wifi_scan_stop();
        if (result > 0 && connected) finish_survey(now,last_survey,strongest,eligible);
        esp_wifi_clear_ap_list();
        scan_until = 0;
        atomic_store(&scanning,false);
        return;
    }
    if (!eligible || sample_date!=date || atomic_load(&scanning)) samples = 0;
    if (!eligible || atomic_exchange(&scanning,true)) return;
    wifi_ap_record_t ap;
    if (atomic_load(&accept_input) && esp_wifi_sta_get_ap_info(&ap)==ESP_OK &&
        !strncmp((char *)ap.ssid,saved.ssid,sizeof(ap.ssid)) && ap.rssi<0 && ap.rssi>=-127) {
        if (!samples || memcmp(original,ap.bssid,6)) {
            samples = 0;
            sample_date = date;
            strongest = ap.rssi;
            memcpy(original,ap.bssid,6);
        }
        if (ap.rssi>strongest) strongest = ap.rssi;
        if (++samples==3) {
            last_survey = date;
            wifi_scan_config_t request = {.ssid=(uint8_t *)saved.ssid, .show_hidden=true};
            atomic_store(&scan_result,0);
            if (reserve_night(date) && esp_wifi_scan_start(&request,false)==ESP_OK) {
                scan_until = now + 12000000;
                return;
            }
        }
    } else samples = 0;
    atomic_store(&scanning,false);
}

// Forward scan completion to the supervisor and count only established link losses.
static void wifi_event(void *arg, esp_event_base_t base, int32_t id, void *data) {
    if (base == WIFI_EVENT && id == WIFI_EVENT_SCAN_DONE) {
        atomic_store(&scan_result, ((wifi_event_sta_scan_done_t *)data)->status ? -1 : 1);
        return;
    }
    if ((base == WIFI_EVENT && id == WIFI_EVENT_STA_DISCONNECTED) ||
        (base == IP_EVENT && id == IP_EVENT_STA_LOST_IP)) {
        if (atomic_exchange(&station_ipv4, 0) && base == WIFI_EVENT)
            wifi_record_loss(((wifi_event_sta_disconnected_t *)data)->reason);
    } else if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP && atomic_load(&radio_on)) {
        ip_event_got_ip_t *event = data;
        atomic_store(&station_ipv4, event->ip_info.ip.addr);
        ESP_LOGI(TAG, "Station IP " IPSTR, IP2STR(&event->ip_info.ip));
    }
}

esp_err_t wifi_setup_init(void) {
    esp_err_t error = init_store();
    if (error != ESP_OK) ESP_LOGE(TAG, "Dedicated wifi storage: %s", esp_err_to_name(error));
    if ((error = esp_netif_init()) != ESP_OK) return error;
    if ((error = esp_event_loop_create_default()) != ESP_OK) return error;
    station = esp_netif_create_default_wifi_sta();
    if (!station) return ESP_ERR_NO_MEM;
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    init.nvs_enable = 0;
    if ((error = esp_wifi_init(&init)) != ESP_OK) return error;
    if ((error = esp_wifi_set_storage(WIFI_STORAGE_RAM)) != ESP_OK) return error;
    if ((error = esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_SCAN_DONE, wifi_event, NULL)) != ESP_OK) return error;
    if ((error = esp_event_handler_register(WIFI_EVENT, WIFI_EVENT_STA_DISCONNECTED, wifi_event, NULL)) != ESP_OK) return error;
    if ((error = esp_event_handler_register(IP_EVENT, ESP_EVENT_ANY_ID, wifi_event, NULL)) != ESP_OK) return error;
    if ((error = esp_wifi_set_mode(WIFI_MODE_STA)) != ESP_OK) return error;
    if (!reset_pending) {
        const esp_err_t ethernet_error = panel_ethernet_init();
        if (ethernet_error != ESP_OK)
            ESP_LOGW(TAG, "Ethernet unavailable: %s", esp_err_to_name(ethernet_error));
        if (panel_ethernet_status().present) ethernet_boot_until = esp_timer_get_time() + 4000000;
    }

    submissions = xQueueCreateWithCaps(1, sizeof(wifi_submission), http_server_memory_caps());
    if (!submissions) return ESP_ERR_NO_MEM;
    atomic_store(&accept_input, true);
    ready = true;
    if (reset_pending || ethernet_boot_until) return ESP_OK;
    if ((error = esp_wifi_start()) != ESP_OK) return error;
    atomic_store(&radio_on, true);
    if (saved.ssid[0]) {
        ESP_LOGI(TAG, "Stored network found; trying station before starting setup");
        set_station(&saved, NULL);
        offline_since = esp_timer_get_time();
        next_retry = offline_since + RETRY_US;
    } else {
        ESP_LOGI(TAG, "No stored network");
    }
    return ESP_OK;
}

// Supplies the current acceptance gate to a portal request.
static bool portal_accepting(void) { return atomic_load(&accept_input); }

// Supplies the existing availability of the dedicated credential store.
static bool portal_storage_ready(void) { return storage_ready; }

// Supplies the current connection result to the portal and its polling route.
static wifi_form_feedback portal_feedback(void) { return atomic_load(&feedback); }

// Queues the local form submission through the same gate as the other inputs.
static esp_err_t portal_submit(const char *ssid, const char *password) {
    return submit_credentials(ssid, password, 0);
}

// The portal result describes the tested Wi-Fi, even while Ethernet is active.
static void portal_station_ip(char *label, size_t size) {
    const esp_ip4_addr_t ip = {.addr = atomic_load(&station_ipv4)};
    if (ip.addr) snprintf(label, size, IPSTR, IP2STR(&ip));
    else if (size) label[0] = 0;
}

static const wifi_portal_backend portal_backend = {
    .accepting = portal_accepting,
    .storage_ready = portal_storage_ready,
    .feedback = portal_feedback,
    .scan_json = wifi_setup_scan_json,
    .submit = portal_submit,
    .ip = portal_station_ip,
};

// Runs connection trials, recovery and portal timing on the supervisor.
void wifi_setup_tick(bool requested) {
    if (!ready || reset_pending) return;
    panel_ethernet_tick();
    wifi_portal_poll();
    const int64_t now = esp_timer_get_time();
    static int64_t next_portal, close_at;
    if (requested && !wifi_portal_active()) {
        forced = true;
        if (atomic_load(&accept_input)) atomic_store(&feedback, FORM_READY);
    }

    wifi_submission submission;
    if (submissions && xQueueReceive(submissions, &submission, 0) == pdPASS) {
        trial = submission.value;
        remote_trial = submission.token;
        remote_result = 0;
        atomic_store(&remote_offer, 0);
        atomic_store(&remote_confirmed, 0);
        remote_announce_at = now;
        mbedtls_platform_zeroize(&submission, sizeof(submission));
        trying = true;
        atomic_store(&wifi_trial_access, remote_trial != 0);
        switch_pending = true;
        switch_at = now + SWITCH_US;
        trial_deadline = now + (remote_trial ? REMOTE_TRIAL_TIMEOUT_US : TRIAL_TIMEOUT_US);
        if (!remote_trial) {
            atomic_store(&station_ipv4, 0);
            esp_wifi_disconnect();
        }
    }
    const bool wired = panel_ethernet_ip() != 0;
    static bool preferred_ethernet;
    if (wired != preferred_ethernet) {
        if (esp_netif_set_default_netif(wired ? panel_ethernet_netif() : station) == ESP_OK)
            preferred_ethernet = wired;
    }
    const bool needs_radio = forced || trying || (!wired && now >= ethernet_boot_until) ||
        ((wifi_portal_active() || wifi_portal_has_ap()) && now < close_at);
    if (!atomic_load(&scanning) && needs_radio != atomic_load(&radio_on)) {
        if (needs_radio) {
            if (esp_wifi_start() == ESP_OK) {
                atomic_store(&radio_on, true);
                if (!switch_pending && saved.ssid[0]) set_station(&saved, NULL);
            }
        } else {
            if (wifi_portal_active() || wifi_portal_has_ap()) wifi_portal_stop();
            if (!wifi_portal_has_ap() && esp_wifi_stop() == ESP_OK) {
                atomic_store(&radio_on, false);
                atomic_store(&station_ipv4, 0);
            }
        }
    }
    if (switch_pending && now >= switch_at && atomic_load(&radio_on)) {
        atomic_store(&station_ipv4, 0);
        if (remote_trial) esp_wifi_disconnect();
        const credentials *target = trying ? &trial : &saved;
        if (target->ssid[0]) set_station(target, NULL);
        switch_pending = false;
        next_retry = now + RETRY_US;
    }
    const credentials *target = trying ? &trial : &saved;
    bool online = !switch_pending && atomic_load(&station_ipv4) != 0;
    if (online && trying) {
        wifi_ap_record_t ap;
        online = esp_wifi_sta_get_ap_info(&ap) == ESP_OK &&
                 strncmp((const char *)ap.ssid, target->ssid, sizeof(ap.ssid)) == 0;
    }
    if (remote_trial && online && now < trial_deadline) {
        atomic_store(&remote_offer, remote_trial);
        if (now >= remote_announce_at) {
            uint8_t message[21] = {0};
            memcpy(message, &remote_trial, sizeof(remote_trial));
            message[4] = 1;
            const esp_ip4_addr_t trial_ip = {.addr = atomic_load(&station_ipv4)};
            snprintf((char *)message + 5, sizeof(message) - 5, IPSTR, IP2STR(&trial_ip));
            if (panel_http_send("core/wifi/status", message, sizeof(message))) remote_announce_at = now + 1000000;
        }
    } else atomic_store(&remote_offer, 0);
    if (trying && online && (!remote_trial || (now < trial_deadline && atomic_load(&remote_confirmed) == remote_trial))) {
        esp_err_t error = save_trial();
        trying = false;
        atomic_store(&wifi_trial_access, false);
        forced = error != ESP_OK;
        if (error == ESP_OK) {
            atomic_store(&feedback, FORM_DONE);
            atomic_store(&accept_input, true);
            close_at = now + 1200000;
            ESP_LOGI(TAG, "Verified wifi credentials stored");
        } else {
            atomic_store(&feedback, FORM_STORAGE_FAILED);
            atomic_store(&accept_input, true);
            ESP_LOGE(TAG, "Store wifi credentials: %s", esp_err_to_name(error));
            if (remote_trial) {
                forced = false;
                online = false;
                atomic_store(&station_ipv4, 0);
                esp_wifi_disconnect();
                switch_pending = true;
                switch_at = now + SWITCH_US;
            }
        }
        remote_result = remote_trial;
        remote_result_phase = error == ESP_OK ? 2 : 3;
        remote_trial = 0;
        remote_announce_at = now;
        remote_result_until = now + REMOTE_TRIAL_TIMEOUT_US;
        atomic_store(&remote_offer, 0);
        memset(&trial, 0, sizeof(trial));
    } else if (trying && now >= trial_deadline) {
        trying = false;
        atomic_store(&wifi_trial_access, false);
        forced = false;
        // The former network may recover while the user is correcting the form.
        close_at = now + FORM_RETRY_WINDOW_US;
        atomic_store(&feedback, FORM_FAILED);
        atomic_store(&accept_input, true);
        memset(&trial, 0, sizeof(trial));
        atomic_store(&station_ipv4, 0);
        esp_wifi_disconnect();
        switch_pending = true;
        switch_at = now + SWITCH_US;
        remote_result = remote_trial;
        remote_result_phase = 3;
        remote_trial = 0;
        remote_announce_at = now;
        remote_result_until = now + REMOTE_TRIAL_TIMEOUT_US;
        ESP_LOGW(TAG, "Submitted wifi did not connect; setup remains available");
    }

    if (remote_result && (online || wired) && now < remote_result_until && now >= remote_announce_at) {
        uint8_t message[21] = {0};
        memcpy(message, &remote_result, sizeof(remote_result));
        message[4] = remote_result_phase;
        wifi_setup_ip((char *)message + 5, sizeof(message) - 5);
        if (panel_http_send("core/wifi/status", message, sizeof(message))) remote_announce_at = now + 3000000;
    }

    check_station_signal(now, online && !wired && saved.ssid[0] && atomic_load(&radio_on));
    if ((online || wired) && !trying) {
        ever_online = true;
        offline_since = 0;
        if (!forced && (wifi_portal_active() || wifi_portal_has_ap()) && now >= close_at) wifi_portal_stop();
    } else if (!offline_since) {
        offline_since = now;
    }

    if (atomic_load(&radio_on) && !online && !switch_pending && !atomic_load(&scanning) && now >= next_retry) {
        if (target->ssid[0]) esp_wifi_connect();
        next_retry = now + RETRY_US;
    }

    const int64_t fallback_delay = ever_online ? OUTAGE_FALLBACK_US : BOOT_FALLBACK_US;
    if (atomic_load(&radio_on) && !wifi_portal_active() && now >= next_portal &&
            (forced || (!wired && !trying && !online &&
             ((!saved.ssid[0] && (!panel_ethernet_status().link || now - offline_since >= 12000000)) ||
              now - offline_since >= fallback_delay)))) {
        esp_err_t error = wifi_portal_start(&portal_backend);
        if (error != ESP_OK) ESP_LOGW(TAG, "Start portal: %s", esp_err_to_name(error));
        next_portal = now + RETRY_US;
    }
}

// Returns the code of the active setup portal for the display.
const char *wifi_setup_code(void) {
    return wifi_portal_code();
}

// Returns the setup SSID for the display.
const char *wifi_setup_ap_name(void) { return wifi_portal_name(); }

// Formats the current transport and address for the local diagnosis page.
void wifi_setup_status(char *label, size_t size) {
    const uint32_t wired = panel_ethernet_ip();
    const esp_ip4_addr_t ip = {.addr = wired ? wired : atomic_load(&station_ipv4)};
    if (ip.addr) snprintf(label, size, "%s " IPSTR, wired ? "ETH" : "WIFI", IP2STR(&ip));
    else snprintf(label, size, "NETWERK GEEN IP");
}

bool wifi_setup_connected(void) {
    return panel_ethernet_ip() || atomic_load(&station_ipv4);
}

// Reports the active address, with the setup address as the existing fallback.
void wifi_setup_ip(char *label, size_t size) {
    esp_ip4_addr_t ip = {.addr = panel_ethernet_ip()};
    if (!ip.addr) ip.addr = atomic_load(&station_ipv4);
    if (!ip.addr) ip = wifi_portal_ip();
    if (ip.addr) snprintf(label, size, IPSTR, IP2STR(&ip));
    else if (size) label[0] = '\0';
}
