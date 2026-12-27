#include "panel_notifications.h"
#include "panel_control.h"
#include "mqtt_probe.h"
#include "panel_http.h"
#include "panel_http_design.h"
#include "panel_http_probe.h"
#include "panel_http_probe_internal.h"
#include "panel_http_incidents.h"
#include "panel_pin.h"
#include "panel_actions.h"
#include "firmware_update.h"
#include "panel_design.h"
#include "mqtt_sources.h"
#include "mqtt_pair.h"
#include "shared_values.h"
#include "hardware.h"
#include "panel_core.h"
#include "panel_sleep.h"
#include "button_views.h"
#include "main_views.h"
#include "button_assets.h"
#include "ambient_light.h"
#include "panel_temperature.h"
#include "wifi_setup.h"
#include "panel_ethernet.h"

#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cJSON.h"
#include "esp_log.h"
#include "esp_heap_caps.h"
#include "esp_mac.h"
#include "esp_random.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "nvs.h"
#include "nvs_flash.h"

#define MQTT_STORE_OFFSET 0x617000
#define MQTT_STORE_SIZE   0x3000
#define MQTT_STORE_LABEL  "bp_mqtt"
#define MQTT_STORE_NS     "probe"
#define LED_SETTING_KEY   "button_led"

enum {
    CONFIG_GET, CONFIG_SET, PANEL_GET, PANEL_SET, PAGE_SET, HARDWARE_GET, REAR_SET, VIEWS_SET, VIEWS_GET, VALUE_SET,
    IMAGE_SET, IMAGE_GET, BUTTON_SET, BUTTON_GET, BUTTONS_GET,
    MAIN_SET, MAIN_GET, MAIN_OBJECT_SET, SHARED_SET, AUTO_DIM_SET, BRIGHTNESS_MAIN_SET, BRIGHTNESS_MINI_SET, SOURCES_SET, SHARED_GET, PAGE_GET, BRIGHTNESS_LED_SET,
    FIRMWARE_REQUEST, SWITCH_SYNC_GET, SWITCH_SYNC_SET, REAR_LIGHTING_GET, REAR_LIGHTING_SET, SLEEP_CLOCK_SET, SLEEP_GET, SLEEP_SET, PAIR_OPEN, LIVE_SET, REQUEST_TOPICS,
    CONFIG_RESULT = REQUEST_TOPICS,
    PANEL_STATE, PANEL_ACK, PAGE_STATE, HARDWARE_RESULT, BUTTON_EVENT, VIEWS_ACK, VIEWS_STATE, VALUE_ACK,
    IMAGE_ACK, IMAGE_STATE, BUTTON_ACK, BUTTON_STATE, BUTTON_ACTION, BUTTON_STATES, MAIN_ACK, MAIN_STATE, MAIN_OBJECT_ACK, SHARED_ACK,
    AUTO_DIM_ACK, AUTO_DIM_STATE, ILLUMINANCE_STATE, BRIGHTNESS_MAIN_ACK, BRIGHTNESS_MINI_ACK, BRIGHTNESS_STATE,
    SOURCES_ACK, SOURCES_STATE, SHARED_STATE, INPUT_EVENT, BRIGHTNESS_LED_ACK, FIRMWARE_REPLY,
    SWITCH_SYNC_STATE, SWITCH_SYNC_ACK, REAR_LIGHTING_STATE, REAR_LIGHTING_ACK, SLEEP_STATE, SLEEP_ACK, TEMPERATURE_STATE, PAIR_CODE, TOPIC_COUNT,
};

typedef struct {
    uint16_t size;
    uint8_t kind;
    union {
        panel_config config;
        char data[MAIN_WIRE_MAX + 1];
    };
} request;

static const char *TAG = "mqtt-probe";
static const char *const paths[TOPIC_COUNT] = {
        "probe/config/get", "probe/config/set",
        "core/config/get", "core/config/set", "core/page/set", "core/hardware/get", "core/led/rear/set", "core/views/set", "core/views/get", "core/value/set",
        "core/image/set", "core/image/get", "core/button/set", "core/button/get", "core/button/states/get",
        "core/main/set", "core/main/get", "core/main/object/set", "core/values/set", "core/auto-dim/set",
        "core/brightness/main/set", "core/brightness/mini/set", "core/sources/set", "core/values/get",
        "core/page/get", "core/brightness/led/set", "firmware/request",
        "core/switch-sync/get", "core/switch-sync/set", "core/rear-light/get", "core/rear-light/set", "core/sleep/clock", "core/sleep/get", "core/sleep/set", "core/pairing/open", "core/live/value",
        "probe/config/result",
        "core/config/state", "core/config/ack", "core/page/state", "core/hardware/state", "core/button/event", "core/views/ack", "core/views/state", "core/value/ack",
        "core/image/ack", "core/image/state", "core/button/ack", "core/button/state", "core/button/action", "core/button/states",
        "core/main/ack", "core/main/state", "core/main/object/ack", "core/values/ack",
        "core/auto-dim/ack", "core/auto-dim/state", "core/illuminance/state",
        "core/brightness/main/ack", "core/brightness/mini/ack", "core/brightness/state",
        "core/sources/ack", "core/sources/state", "core/values/state",
        "core/button/input", "core/brightness/led/ack", "firmware/reply",
        "core/switch-sync/state", "core/switch-sync/ack", "core/rear-light/state", "core/rear-light/ack", "core/sleep/state", "core/sleep/ack", "core/temperature/state", "core/pairing/code",
    };
// Recognizes owner command paths, including the placement and diagnosis adapters.
bool mqtt_probe_accepts_http_path(const char *path) {
    if (!strcmp(path, PANEL_RESTART_COMMAND)) return true;
    if (panel_http_design_accepts(path) || panel_http_probe_accepts(path)) return true;
    for (int kind = 0; kind < REQUEST_TOPICS; ++kind) {
        if (!strcmp(paths[kind], path)) return true;
    }
    return false;
}

static request *inbox;
static atomic_bool announce_page;
static atomic_uint switch_sync_session;
static uint8_t switch_sync_applied[12], switch_sync_sent[12];
static bool switch_sync_pending;
static atomic_bool announce_light;
static uint8_t sent_page[2];
static int persisted_percent = -1;

static esp_err_t load_store(unsigned *button_led_percent) {
    const esp_partition_t *partition = NULL;
    esp_err_t error = esp_partition_register_external(NULL, MQTT_STORE_OFFSET, MQTT_STORE_SIZE,
            MQTT_STORE_LABEL, ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &partition);
    if (error != ESP_OK) return error;
    error = nvs_flash_init_partition_ptr(partition);
    if (error != ESP_OK) return error;
    nvs_handle_t handle;
    error = nvs_open_from_partition(MQTT_STORE_LABEL, MQTT_STORE_NS, NVS_READONLY, &handle);
    if (error == ESP_ERR_NVS_NOT_FOUND) return ESP_OK;
    if (error != ESP_OK) return error;
    uint8_t saved;
    if (nvs_get_u8(handle, LED_SETTING_KEY, &saved) == ESP_OK && saved <= 100) {
        *button_led_percent = saved;
        persisted_percent = saved;
    }
    nvs_close(handle);
    return ESP_OK;
}

static esp_err_t save_percent(unsigned percent) {
    if ((int)percent == persisted_percent) return ESP_OK;
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(MQTT_STORE_LABEL, MQTT_STORE_NS, NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    error = nvs_set_u8(handle, LED_SETTING_KEY, percent);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK) persisted_percent = percent;
    return error;
}

esp_err_t mqtt_probe_init(void) {
    unsigned button_led_percent = 35;
    const esp_err_t store_error = load_store(&button_led_percent);
    esp_err_t error = panel_core_init(MQTT_STORE_LABEL, button_led_percent);
    if (error != ESP_OK) return error;
    mqtt_sources_init(MQTT_STORE_LABEL);
    uint8_t mac[6];
    error = esp_read_mac(mac, ESP_MAC_WIFI_STA);
    if (error != ESP_OK) return error;
    char id[7];
    snprintf(id, sizeof(id), "%02x%02x%02x", mac[3], mac[4], mac[5]);
    panel_http_init(MQTT_STORE_LABEL, id);
    return store_error;
}

static bool send_bytes(int topic, const void *data, size_t size, bool retain);

static void respond(int topic, const char *payload) {
    if (!send_bytes(topic, payload, strlen(payload), false))
        ESP_LOGW(TAG, "Response was not queued");
}

// Applies or reads the existing legacy probe configuration.
static void handle_probe_config(const request *packet) {
    unsigned active = panel_core_front();
    cJSON *document = cJSON_ParseWithOpts(packet->data, NULL, true);
    const cJSON *id = cJSON_GetObjectItemCaseSensitive(document, "requestId");
    if (!panel_http_probe_valid_id(id)) {
        cJSON_Delete(document);
        return;
    }

    char body[180];
    const char *failure = NULL;
    if (packet->kind == CONFIG_SET) {
        const cJSON *config = cJSON_GetObjectItemCaseSensitive(document, "config");
        const cJSON *schema = cJSON_GetObjectItemCaseSensitive(config, "schema");
        const cJSON *percent = cJSON_GetObjectItemCaseSensitive(config, "buttonLedPercent");
        if (!cJSON_IsNumber(schema) || schema->valuedouble != 1 ||
                !cJSON_IsNumber(percent) || percent->valuedouble != percent->valueint ||
                percent->valueint < 0 || percent->valueint > 100) {
            failure = "invalid_config";
        } else {
            const unsigned next = percent->valueint;
            esp_err_t error = next == active ? ESP_OK : panel_core_legacy_front(next);
            if (error != ESP_OK) {
                failure = "use_panel_config";
            } else if (save_percent(next) != ESP_OK) {
                if (next != active && panel_core_legacy_front(active) != ESP_OK)
                    ESP_LOGE(TAG, "Restore previous LED level failed");
                failure = "save_failed";
            } else {
                active = next;
                ESP_LOGI(TAG, "Config applied and saved: button LEDs %u%%", active);
            }
        }
    }

    if (failure)
        snprintf(body, sizeof(body), "{\"requestId\":\"%s\",\"ok\":false,\"error\":\"%s\"}",
                 id->valuestring, failure);
    else
        snprintf(body, sizeof(body),
                 "{\"requestId\":\"%s\",\"ok\":true,\"config\":{\"schema\":1,\"buttonLedPercent\":%u}}",
                 id->valuestring, active);
    respond(CONFIG_RESULT, body);
    cJSON_Delete(document);
}

static bool link_connected(void) {
    return panel_http_ready();
}

static bool send_bytes(int topic, const void *data, size_t size, bool retain) {
    (void)retain;
    return panel_http_send(paths[topic], data, size);
}

static struct {
    uint8_t nonce[16];
    bool pending;
} pairing_request;

void mqtt_probe_pairing_tick(bool online, bool local_requested, bool remote_allowed) {
    const bool remote = pairing_request.pending && remote_allowed && online &&
        panel_http_ready() && !firmware_update_trial();
    mqtt_pair_tick(online, local_requested || remote);
    if (!pairing_request.pending) return;
    pairing_request.pending = false;
    uint8_t reply[sizeof(pairing_request.nonce) + 5];
    memcpy(reply, pairing_request.nonce, sizeof(pairing_request.nonce));
    const char *code = remote ? mqtt_pair_ready_code() : "";
    size_t size = sizeof(pairing_request.nonce);
    if (strlen(code) == 5) {
        memcpy(reply + size, code, 5);
        size += 5;
    }
    send_bytes(PAIR_CODE, reply, size, false);
}

static void send_input(uint8_t page,uint8_t button,uint8_t kind,uint8_t context,const uint16_t *device) {
    static uint32_t session, sequence;
    if (!session) session = esp_random() | 1;
    if (++sequence == 0) session = esp_random() | 1;
    const uint32_t number = sequence;
    uint8_t input[26] = {page, button, kind};
    for (unsigned i = 0; i < 4; ++i) {
        input[3 + i] = session >> (8 * i);
        input[7 + i] = number >> (8 * i);
    }
    size_t size=device?(panel_core_scene_stamp(kind,input+13)?25:13):11;
    if (device) {
        input[11]=*device;
        input[12]=*device >> 8;
    }
    // Extended frames append context so the session, sequence and scene stay at fixed offsets.
    if (page > 16) input[size++] = context;
    else {
        input[0] |= (context >> 4) << 5;
        input[1] |= context << 4;
    }
    if (panel_http_has_action_channel()) {
        panel_actions_send(input,size);
        return;
    }
    send_bytes(INPUT_EVENT,input,size,false);
    if (device) return;
    if (kind == PANEL_OFF || kind == PANEL_ON) {
        const uint8_t state[] = {input[0], input[1], kind == PANEL_ON};
        send_bytes(BUTTON_ACTION, state, sizeof(state), false);
        send_bytes(BUTTON_STATE, state, sizeof(state), false);
        return;
    }
    const uint8_t event[] = {input[0], input[1], kind};
    send_bytes(BUTTON_EVENT, event, sizeof(event), false);
}

void mqtt_probe_button(uint8_t page,uint8_t button,uint8_t kind,uint8_t context) {
    send_input(page,button,kind,context,NULL);
}

void mqtt_probe_device_button(uint8_t page,uint8_t button,uint8_t kind,uint16_t index) {
    if (!panel_design_hue_input(page,index,kind)) send_input(page,button,kind,0,&index);
}

static void publish_button_states(void) {
    uint16_t masks[PANEL_MAX_PAGES], values[PANEL_MAX_PAGES];
    const unsigned pages = panel_core_config()->count;
    bool extended = false;
    for (unsigned i = 0; i < pages; ++i) {
        if (!button_views_states(i + 1, &masks[i], &values[i])) return;
        extended |= masks[i] > 255;
    }
    uint8_t snapshot[2 + 5 * PANEL_MAX_PAGES] = {extended ? 2 : 1, pages};
    unsigned at = 2;
    for (unsigned i = 0; i < pages; ++i) {
        snapshot[at++] = i + 1;
        snapshot[at++] = masks[i];
        if (extended) snapshot[at++] = masks[i] >> 8;
        snapshot[at++] = values[i];
        if (extended) snapshot[at++] = values[i] >> 8;
    }
    send_bytes(BUTTON_STATES, snapshot, at, false);
}

// The optional final byte carries the high bits of the mask (or on-mask in a write).
static size_t switch_sync_snapshot(uint8_t state[12]) {
    if (!panel_design_active()) return 0;
    const uint32_t session = atomic_load(&switch_sync_session);
    uint8_t design[8];
    uint16_t mask, current;
    panel_design_status(design);
    for (unsigned i=0; i<4; ++i) state[i] = session >> (8 * i);
    memcpy(state+4, design, 4);
    state[8] = panel_core_page();
    if (!button_views_states(state[8], &mask, &current)) return 0;
    state[9] = mask;
    state[10] = !session || memcmp(state, switch_sync_applied, 8) != 0;
    state[11] = mask >> 8;
    return state[11] ? 12 : 11;
}

bool mqtt_probe_switch_sync_pending(void) { return switch_sync_pending; }

static void apply_switch_sync(const uint8_t *data, size_t size) {
    uint8_t state[12], reply[13];
    if (size != 11 && size != 12) return;
    memcpy(reply, data, size);
    reply[size] = 1;
    if (atomic_load(&switch_sync_session) && switch_sync_snapshot(state) == size &&
            !memcmp(state, data, 10)) {
        const unsigned mask = state[9] | (unsigned)state[11] << 8;
        const unsigned on = data[10] | (size == 12 ? (unsigned)data[11] << 8 : 0);
        if (!state[10]) reply[size] = memcmp(data, switch_sync_applied, size) != 0;
        else if (button_views_sync_states(data[8], mask, on)) reply[size] = 0;
    }
    if (send_bytes(SWITCH_SYNC_ACK, reply, size + 1, false) && !reply[size])
        memcpy(switch_sync_applied, data, size);
}

static int parse_percent(const uint8_t *data, size_t size) {
    if (!size || size > 3) return -1;
    int percent = 0;
    for (size_t i = 0; i < size; ++i) {
        if (data[i] < '0' || data[i] > '9') return -1;
        percent = 10 * percent + data[i] - '0';
    }
    return percent <= 100 ? percent : -1;
}



static void handle_core_request(const request *packet) {
    const uint8_t *data = (const uint8_t *)packet->data;
    switch (packet->kind) {
        case SLEEP_GET:
            if (packet->size == 4) {
                uint8_t state[8];
                memcpy(state, data, 4);
                panel_sleep_status(state + 4);
                send_bytes(SLEEP_STATE, state, sizeof(state), false);
            }
            break;
        case SLEEP_SET:
            if (packet->size == 5) {
                uint8_t ack[6];
                memcpy(ack, data, 5);
                static uint8_t previous[6];
                static bool have_previous;
                if (have_previous && !memcmp(previous, data, 5)) ack[5] = previous[5];
                else {
                    ack[5] = panel_sleep_control(data[4], esp_timer_get_time()) ? 0 : 1;
                    memcpy(previous, ack, sizeof(ack));
                    have_previous = true;
                }
                send_bytes(SLEEP_ACK, ack, sizeof(ack), false);
            }
            break;
        case SLEEP_CLOCK_SET:
            if (packet->size == 4)
                panel_sleep_clock((uint32_t)data[0] | (uint32_t)data[1] << 8 |
                    (uint32_t)data[2] << 16 | (uint32_t)data[3] << 24, esp_timer_get_time());
            break;
        case SWITCH_SYNC_GET: {
            uint8_t state[12];
            const size_t size = switch_sync_snapshot(state);
            if (size) send_bytes(SWITCH_SYNC_STATE, state, size, false);
            break;
        }
        case SWITCH_SYNC_SET:
            apply_switch_sync(data, packet->size);
            break;
        case PANEL_GET: {
            const panel_config *config = panel_core_config();
            bool extended = false;
            for (unsigned slot = PANEL_LEGACY_SLOTS; slot < HARDWARE_SLOT_COUNT; ++slot)
                extended |= hardware_module_type(slot) != BP_UNKNOWN;
            if (extended) {
                send_bytes(PANEL_STATE, config, panel_config_size(config), false);
            } else {
                enum { HEADER = offsetof(panel_config, pages), PAGE = offsetof(panel_page, buttons)
                    + PANEL_LEGACY_BUTTONS * sizeof(panel_button_config) };
                uint8_t *legacy = heap_caps_malloc(HEADER + config->count * PAGE, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
                if (!legacy) break;
                memcpy(legacy, config, HEADER);
                legacy[0] = 1;
                for (unsigned i = 0; i < config->count; ++i)
                    memcpy(legacy + HEADER + i * PAGE, &config->pages[i], PAGE);
                send_bytes(PANEL_STATE, legacy, HEADER + config->count * PAGE, false);
                free(legacy);
            }
            break;
        }
        case PANEL_SET: {
            const esp_err_t result = panel_core_save(&packet->config, packet->size);
            const uint8_t ack = result == ESP_OK ? 0 : result == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(PANEL_ACK, &ack, sizeof(ack), false);
            break;
        }
        case PAGE_GET: {
            const uint8_t state[] = {panel_core_page(), panel_core_config()->count};
            send_bytes(PAGE_STATE, state, sizeof(state), false);
            break;
        }
        case PAGE_SET:
            if (packet->size == 1) {
                panel_core_select(data[0]);
                atomic_store(&announce_page, true);
            }
            break;
        case HARDWARE_GET: {
            uint8_t info[HARDWARE_INFO_BYTES];
            hardware_inventory(info);
            size_t size = 2 + PANEL_LEGACY_SLOTS;
            for (unsigned slot = PANEL_LEGACY_SLOTS; slot < HARDWARE_SLOT_COUNT; ++slot)
                if (info[2 + slot]) size = sizeof(info);
            send_bytes(HARDWARE_RESULT, info, size, false);
            break;
        }
        case MAIN_SET: {
            const esp_err_t e = main_views_save(data, packet->size, panel_core_config()->count);
            const uint8_t ack[] = {packet->size > 1 ? data[1] : 0,
                e == ESP_OK ? 0 : e == ESP_ERR_INVALID_ARG ? 1 : 2};
            send_bytes(MAIN_ACK, ack, sizeof(ack), false);
            break;
        }
        case MAIN_GET:
            if (packet->size == 1 && data[0] <= panel_core_config()->count) {
                uint8_t *wire = heap_caps_malloc_prefer(MAIN_WIRE_MAX, 2,
                    MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
                if (wire) {
                    size_t size = main_views_read(data[0], wire);
                    if (!size) { wire[0]=0; wire[1]=data[0]; size=2; }
                    send_bytes(MAIN_STATE, wire, size, false);
                    free(wire);
                }
            }
            break;
        case MAIN_OBJECT_SET: {
            const esp_err_t e = main_views_update(data, packet->size, panel_core_config()->count);
            const uint8_t ack[] = {data[0], packet->size>1 ? data[1] : 0,
                e == ESP_OK ? 0 : e == ESP_ERR_INVALID_ARG ? 1 : 2};
            send_bytes(MAIN_OBJECT_ACK, ack, sizeof(ack), false);
            break;
        }
        case VIEWS_SET: {
            const esp_err_t error = button_views_save(data, packet->size, panel_core_config()->count);
            const uint8_t ack[] = {packet->size > 1 ? data[1] : 0,
                                    error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2};
            send_bytes(VIEWS_ACK, ack, sizeof(ack), false);
            if (error == ESP_OK) publish_button_states();
            break;
        }
        case VIEWS_GET:
            if (packet->size == 1 && data[0] && data[0] <= panel_core_config()->count) {
                uint8_t *wire = heap_caps_malloc_prefer(VIEW_WIRE_MAX, 2,
                    MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
                if (wire) {
                    const size_t size = button_views_read(data[0], wire);
                    send_bytes(VIEWS_STATE, wire, size, false);
                    free(wire);
                }
            }
            break;
        case LIVE_SET:
        case SHARED_SET: {
            const bool acknowledge = packet->kind == SHARED_SET;
            const uint8_t *cursor=data;
            uint16_t id;
            if (!shared_value_read_id(&cursor,data+packet->size,&id)) {
                const uint8_t ack[]={0,1};
                if (acknowledge) send_bytes(SHARED_ACK,ack,sizeof(ack),false);
                break;
            }
            bool changed;
            const esp_err_t error = shared_value_set(data, packet->size, &changed);
            if (error==ESP_OK) {
                main_views_confirm_adjustment(id);
                button_views_confirm_playback(id);
                if (changed) hardware_shared_value_changed(id);
            }
            const size_t id_size=cursor-data;
            uint8_t ack[4];
            memcpy(ack,data,id_size);
            ack[id_size]=error==ESP_OK?0:error==ESP_ERR_INVALID_ARG?1:2;
            if (acknowledge) send_bytes(SHARED_ACK,ack,id_size+1,false);
            break;
        }
        case SHARED_GET: {
            const uint8_t *cursor=data;
            uint16_t id;
            if (shared_value_read_id(&cursor,data+packet->size,&id) && cursor==data+packet->size) {
                const char *text=shared_value_get(id);
                const size_t length=text?strlen(text):0;
                uint8_t state[4+SHARED_LIVE_TEXT_BYTES];
                memcpy(state,data,packet->size);
                state[packet->size]=length;
                if (length) memcpy(state+packet->size+1,text,length);
                send_bytes(SHARED_STATE,state,packet->size+1+length,false);
            }
            break;
        }
        case VALUE_SET: {
            const uint8_t page = data[0], button = packet->size > 1 ? data[1] : 0;
            esp_err_t error = ESP_ERR_INVALID_ARG;
            if (packet->size >= 3 && page && page <= panel_core_config()->count)
                error = button_views_live_value(page, button, data + 2, packet->size - 2);
            const uint8_t ack[] = {page, button, error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2};
            send_bytes(VALUE_ACK, ack, sizeof(ack), false);
            break;
        }
        case IMAGE_SET: {
            uint16_t received = 0;
            const esp_err_t error = button_assets_receive(data, packet->size, panel_core_config()->count, &received);
            uint8_t reply[] = {data[0], packet->size > 1 ? data[1] : 0,
                error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2,
                0, 0, 0, 0, received & 255, received >> 8};
            if (packet->size >= 8) memcpy(reply + 3, data + 4, 4);
            send_bytes(IMAGE_ACK, reply, sizeof(reply), false);
            break;
        }
        case IMAGE_GET: {
            if (packet->size != 2 || !data[0] || data[0] > panel_core_config()->count ||
                    !button_asset_uploaded(data[1])) break;
            size_t size = 0;
            const esp_err_t error = button_assets_size(data[0], data[1], &size);
            const uint8_t state[] = {data[0], data[1],
                error == ESP_OK ? 0 : error == ESP_ERR_NVS_NOT_FOUND ? 1 : 2,
                size & 255, size >> 8};
            send_bytes(IMAGE_STATE, state, sizeof(state), false);
            break;
        }
        case BUTTON_SET:
        case BUTTON_GET: {
            const uint8_t page = data[0], button = packet->size > 1 ? data[1] : 0;
            bool on = false;
            esp_err_t error = ESP_ERR_INVALID_ARG;
            if (page && page <= panel_core_config()->count) {
                if (packet->kind == BUTTON_SET && packet->size == 3 && data[2] <= 1)
                    error = button_views_set_state(page, button, data[2]);
                else if (packet->kind == BUTTON_GET && packet->size == 2)
                    error = button_views_state(page, button, &on);
            }
            const uint8_t ack[] = {page, button, error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2};
            send_bytes(BUTTON_ACK, ack, sizeof(ack), false);
            if (error == ESP_OK) {
                const uint8_t state[] = {page, button, packet->kind == BUTTON_SET ? data[2] : on};
                send_bytes(BUTTON_STATE, state, sizeof(state), false);
            }
            break;
        }
        case BUTTONS_GET:
            if (packet->size == 1 && data[0] == 0) publish_button_states();
            break;
        case SOURCES_SET: {
            const esp_err_t error = mqtt_sources_set(data, packet->size);
            const uint8_t status = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(SOURCES_ACK, &status, sizeof(status), false);
            break;
        }
        case AUTO_DIM_SET: {
            esp_err_t error = ESP_ERR_INVALID_ARG;
            if (packet->size == 1 && (data[0] <= 1 || data[0] == '0' || data[0] == '1'))
                error = panel_core_set_auto_dim(data[0] == 1 || data[0] == '1');
            const uint8_t status = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(AUTO_DIM_ACK, &status, sizeof(status), false);
            break;
        }
        case BRIGHTNESS_LED_SET: {
            const int percent = parse_percent(data, packet->size);
            const esp_err_t error = percent < 0 ? ESP_ERR_INVALID_ARG : panel_core_set_led_brightness(percent);
            const uint8_t status = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(BRIGHTNESS_LED_ACK, &status, sizeof(status), false);
            break;
        }
        case BRIGHTNESS_MAIN_SET:
        case BRIGHTNESS_MINI_SET: {
            const bool main_screen = packet->kind == BRIGHTNESS_MAIN_SET;
            const int percent = parse_percent(data, packet->size);
            const esp_err_t error = percent < 0 ? ESP_ERR_INVALID_ARG : panel_core_set_brightness(main_screen, percent);
            const uint8_t status = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(main_screen ? BRIGHTNESS_MAIN_ACK : BRIGHTNESS_MINI_ACK, &status, sizeof(status), false);
            break;
        }
        case REAR_LIGHTING_GET: {
            uint8_t state[6];
            panel_core_rear_lighting_state(state);
            send_bytes(REAR_LIGHTING_STATE, state, sizeof(state), false);
            break;
        }
        case REAR_LIGHTING_SET: {
            panel_rear_lighting next;
            esp_err_t error = ESP_ERR_INVALID_ARG;
            uint8_t ack[1 + sizeof(next)] = {0};
            if (packet->size == sizeof(next)) {
                memcpy(&next, data, sizeof(next));
                memcpy(ack + 1, data, sizeof(next));
                error = panel_core_set_rear_lighting(&next);
            }
            ack[0] = error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
            send_bytes(REAR_LIGHTING_ACK, ack, sizeof(ack), false);
            break;
        }
        case REAR_SET:
            if (packet->size == sizeof(panel_rgb))
                panel_core_rear((panel_rgb){data[0], data[1], data[2]});
            break;
    }
}

void mqtt_probe_light(uint32_t now_ms) {
    static int sent_lux = INT32_MIN;
    static uint32_t last_lux_ms;
    static int sent_temperature = PANEL_TEMPERATURE_UNAVAILABLE;
    static uint8_t sent_dim[3], sent_rear[6];
    static uint8_t sent_brightness[3];
    if (!link_connected()) return;
    const bool announce = atomic_exchange(&announce_light, false);
    bool send_failed = false;
    const uint8_t page = panel_core_page();
    const panel_page *settings = &panel_core_config()->pages[page - 1];
    const uint8_t brightness[] = {page, settings->main_percent, settings->mini_percent};
    if (announce || memcmp(sent_brightness, brightness, sizeof(brightness))) {
        char json[48];
        const int size = snprintf(json, sizeof(json), "{\"page\":%u,\"main\":%u,\"mini\":%u}",
                                  brightness[0], brightness[1], brightness[2]);
        if (send_bytes(BRIGHTNESS_STATE, json, size, true))
            memcpy(sent_brightness, brightness, sizeof(brightness));
        else send_failed = true;
    }
    uint8_t dim[3];
    panel_core_dim_state(dim);
    if (announce || memcmp(sent_dim, dim, sizeof(dim))) {
        char json[48];
        const int size = snprintf(json, sizeof(json), "{\"enabled\":%s,\"main\":%u,\"mini\":%u}",
                                  dim[0] ? "true" : "false", dim[1], dim[2]);
        if (send_bytes(AUTO_DIM_STATE, json, size, true)) memcpy(sent_dim, dim, sizeof(dim));
        else send_failed = true;
    }
    uint8_t rear[6];
    panel_core_rear_lighting_state(rear);
    if (announce || memcmp(rear, sent_rear, sizeof(rear))) {
        if (send_bytes(REAR_LIGHTING_STATE, rear, sizeof(rear), true))
            memcpy(sent_rear, rear, sizeof(rear));
        else send_failed = true;
    }
    const int lux = ambient_light_lux();
    if (announce || (lux != sent_lux &&
                     (lux < 0 || sent_lux < 0 || now_ms - last_lux_ms >= 5000))) {
        char number[12];
        const int size = lux < 0 ? snprintf(number, sizeof(number), "null") :
                                  snprintf(number, sizeof(number), "%d", lux);
        if (send_bytes(ILLUMINANCE_STATE, number, size, true)) {
            sent_lux = lux;
            last_lux_ms = now_ms;
        } else send_failed = true;
    }
    const int temperature = panel_temperature_centidegrees();
    if (announce || temperature != sent_temperature) {
        char number[PANEL_HTTP_PROBE_TEMP_BYTES];
        const int size = panel_http_probe_temperature(number, sizeof(number), temperature);
        if (send_bytes(TEMPERATURE_STATE, number, size, true)) sent_temperature = temperature;
        else send_failed = true;
    }
    if (announce && send_failed) atomic_store(&announce_light, true);
}

// Handles the remaining probe and runtime requests on the supervisor.
static void dispatch_request(const request *packet, bool firmware_trial) {
    if (packet->kind == PAIR_OPEN) {
        if (packet->size == sizeof(pairing_request.nonce)) {
            memcpy(pairing_request.nonce, packet->data, sizeof(pairing_request.nonce));
            pairing_request.pending = true;
        }
    } else if (packet->kind == FIRMWARE_REQUEST) {
        uint8_t reply[24];
        const uint8_t *data = (const uint8_t *)packet->data;
        if (!packet->size || data[0] == FW_BEGIN || data[0] == FW_CHUNK) return;
        const size_t bytes = firmware_update_request(data, packet->size, reply);
        if (bytes) send_bytes(FIRMWARE_REPLY, reply, bytes, false);
    } else if (!firmware_trial) {
        if (packet->kind <= CONFIG_SET) handle_probe_config(packet);
        else handle_core_request(packet);
    }
}

// Drains one authenticated command on the supervisor and publishes placement side effects.
static void process_transport(void) {
    static bool was_online;
    const bool online = link_connected();
    if (online != was_online) {
        atomic_store(&switch_sync_session, online ? esp_random() | 1u : 0);
        atomic_store(&announce_page, online);
        atomic_store(&announce_light, online);
        was_online = online;
    }
    if (!online) return;
    if (!inbox) inbox = heap_caps_calloc(1, sizeof(*inbox), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!inbox) return;
    request *packet = inbox;
    char path[49];
    const size_t size = panel_http_receive(path, packet->data, MAIN_WIRE_MAX);
    if (!size) return;
    const bool firmware_trial = firmware_update_trial();
    const panel_http_design_result design = panel_http_design_dispatch(
        path, (const uint8_t *)packet->data, size, firmware_trial, panel_http_send);
    if (design != PANEL_HTTP_DESIGN_UNHANDLED) {
        if (design == PANEL_HTTP_DESIGN_COMMITTED) {
            atomic_store(&announce_page, true);
            publish_button_states();
        }
        return;
    }
    if (!firmware_trial && panel_pin_receive(path,(const uint8_t *)packet->data,size,esp_timer_get_time()/1000)) return;
    if (!strcmp(path, PANEL_RESTART_COMMAND)) {
        uint8_t response[PANEL_CONTROL_RESULT_MAX];
        const size_t count = panel_control_apply(path, (const uint8_t *)packet->data, size, response);
        if (count) panel_http_send(PANEL_RESTART_REPLY, response, count);
        return;
    }
    if (!strcmp(path, PANEL_NOTIFICATION_COMMAND)) {
        if (size >= 5 && size <= PANEL_NOTIFICATION_REQUEST_MAX) {
            uint8_t response[5];
            memcpy(response, packet->data, 4);
            response[4] = firmware_trial ? NOTIFICATION_TRIAL :
                panel_notifications_command(false, (const uint8_t *)packet->data + 4, size - 4);
            panel_http_send(PANEL_NOTIFICATION_REPLY, response, sizeof(response));
        }
        return;
    }
    if (panel_http_incidents_dispatch(path, (const uint8_t *)packet->data, size)) return;
    // The existing owner diagnosis route is also available during an OTA trial.
    if (panel_http_probe_dispatch(path, packet->data, size)) return;
    for (int kind = 0; kind < REQUEST_TOPICS; ++kind) {
        if (strcmp(paths[kind], path) != 0 ||
            (kind <= CONFIG_SET && size > PANEL_HTTP_PROBE_JSON_LIMIT)) continue;
        packet->kind = kind;
        packet->size = size;
        packet->data[size] = 0;
        dispatch_request(packet, firmware_trial);
        break;
    }
}

// Runs connection, placement expiry and panel status work on the supervisor.
void mqtt_probe_tick(bool wifi_connected) {
    const bool connected = panel_http_ready();
    panel_design_tick(connected);
    panel_design_services_tick(wifi_connected);
    button_assets_tick();
    const int64_t now = esp_timer_get_time();
    panel_http_design_expire_archive(now, connected);
    static int64_t next_address;
    static char last_ip[16];
    char ip[16];
    wifi_setup_ip(ip, sizeof(ip));
    const bool changed = strcmp(last_ip, ip) != 0;
    const bool switched = changed && *last_ip && *ip;
    if (changed) {
        strcpy(last_ip, ip);
        next_address = 0;
    }
    mqtt_sources_tick(wifi_connected && !switched, now);
    panel_http_tick(wifi_connected && !switched);
    process_transport();
    if (panel_http_ready() && *ip && now >= next_address) {
        if (!panel_ethernet_status().present || panel_http_send("core/network/address", ip, strlen(ip)))
            next_address = now + 15000000;
    }
    uint8_t sync[12];
    const size_t sync_size = switch_sync_snapshot(sync);
    if (sync_size) {
        switch_sync_pending = sync[10] && (sync[9] || sync[11]);
        if (link_connected() && !firmware_update_trial() && memcmp(sync, switch_sync_sent, sizeof(sync)) &&
                send_bytes(SWITCH_SYNC_STATE, sync, sync_size, true))
            memcpy(switch_sync_sent, sync, sizeof(sync));
    } else switch_sync_pending = false;
    if (!link_connected()) return;
    const uint8_t page[] = {panel_core_page(), panel_core_config()->count};
    const bool announce = atomic_exchange(&announce_page, false);
    if (announce) publish_button_states();
    if (announce || memcmp(sent_page, page, sizeof(page))) {
        if (send_bytes(PAGE_STATE, page, sizeof(page), true))
            memcpy(sent_page, page, sizeof(page));
        else
            atomic_store(&announce_page, true);
    }
    static char last_sources[128];
    static int64_t next_sources;
    if (announce || now >= next_sources) {
        char state[sizeof(last_sources)];
        const size_t size = mqtt_sources_status(state, sizeof(state));
        if (size && (announce || strcmp(last_sources, state))) {
            if (send_bytes(SOURCES_STATE, state, size, true)) memcpy(last_sources, state, size + 1);
            else last_sources[0] = 0;
        }
        next_sources = now + 1000000;
    }
}

void mqtt_probe_sleep_state(void) {
    static uint8_t sent[4];
    static int64_t next_publish;
    if (!link_connected() || firmware_update_trial()) return;
    uint8_t state[4];
    panel_sleep_status(state);
    const int64_t now = esp_timer_get_time();
    if ((memcmp(sent, state, sizeof(state)) || now >= next_publish) &&
            send_bytes(SLEEP_STATE, state, sizeof(state), true)) {
        memcpy(sent, state, sizeof(state));
        next_publish = now + 30000000;
    }
}
