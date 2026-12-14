#include "mqtt_sources.h"
#include "mqtt_probe.h"
#include "shared_values.h"
#include "hardware.h"

#include "cJSON.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "mqtt_client.h"
#include "nvs.h"

#include <ctype.h>
#include <math.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { BROKER_MAX = 2, BINDING_MAX = 16, SOURCE_BYTES = 1024, CONFIG_BYTES = 3072, JSON_DEPTH = 12 };
static const char *const TAG = "mqtt-sources";
static const char *store;
static SemaphoreHandle_t mailbox_lock;

typedef struct {
    uint8_t broker, value_id;
    char topic[97], path[49], suffix[17];
} source_binding;

typedef struct {
    uint16_t size;
    char data[SOURCE_BYTES + 1];
} source_payload;

typedef struct source_config source_config;
typedef struct {
    char id[17];
    mqtt_broker_settings settings;
    source_config *owner;
    esp_mqtt_client_handle_t client;
    atomic_bool connected;
    uint8_t index;
    uint16_t incoming_mask;
    uint16_t received;
    char incoming[SOURCE_BYTES];
} source_broker;

struct source_config {
    uint8_t broker_count, binding_count;
    source_broker brokers[BROKER_MAX];
    source_binding bindings[BINDING_MAX];
    source_payload scratch;
    source_payload mailbox[];
};

static source_config *active;
static int64_t next_start;

static bool json_depth_ok(const char *data, size_t size) {
    unsigned depth = 0;
    bool quoted = false;
    for (size_t i = 0; i < size; ++i) {
        const char c = data[i];
        if (quoted && c == '\\') ++i;
        else if (c == '"') quoted = !quoted;
        else if (!quoted && (c == '[' || c == '{') && ++depth > JSON_DEPTH) return false;
        else if (!quoted && (c == ']' || c == '}')) {
            if (!depth) return false;
            --depth;
        }
    }
    return !quoted && !depth;
}

static bool field(const cJSON *object, const char *key, char *out, size_t capacity, bool required) {
    const cJSON *item = cJSON_GetObjectItemCaseSensitive(object, key);
    if (!item) return !required;
    if (!cJSON_IsString(item) || (required && !*item->valuestring)) return false;
    return strlcpy(out, item->valuestring, capacity) < capacity;
}

static bool name_valid(const char *name, bool path) {
    const char *allowed = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
    while (*name) {
        const size_t count = strspn(name, allowed);
        if (!count) return false;
        name += count;
        if (!*name) return true;
        if (!path || *name++ != '.' || !*name) return false;
    }
    return false;
}

static int find_broker(const source_config *config, const char *id) {
    for (unsigned i = 0; i < config->broker_count; ++i)
        if (!strcmp(config->brokers[i].id, id)) return i;
    return -1;
}

static esp_err_t decode(const char *json, size_t size, source_config **result) {
    if (!size || size > CONFIG_BYTES || memchr(json, 0, size) || !json_depth_ok(json, size))
        return ESP_ERR_INVALID_ARG;
    cJSON *root = cJSON_ParseWithLengthOpts(json, size + 1, NULL, true);
    const cJSON *brokers = cJSON_GetObjectItemCaseSensitive(root, "brokers");
    const cJSON *bindings = cJSON_GetObjectItemCaseSensitive(root, "bindings");
    const int broker_count = cJSON_GetArraySize(brokers), binding_count = cJSON_GetArraySize(bindings);
    esp_err_t error = ESP_ERR_INVALID_ARG;
    source_config *next = NULL;
    if (!cJSON_IsArray(brokers) || !cJSON_IsArray(bindings) || broker_count > BROKER_MAX ||
            binding_count > BINDING_MAX) goto done;
    if (!broker_count && !binding_count) {
        *result = NULL;
        error = ESP_OK;
        goto done;
    }
    next = heap_caps_calloc(1, sizeof(*next) + binding_count * sizeof(source_payload),
                           MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!next) {
        error = ESP_ERR_NO_MEM;
        goto done;
    }
    const cJSON *item;
    cJSON_ArrayForEach(item, brokers) {
        source_broker *b = &next->brokers[next->broker_count];
        if (!field(item, "id", b->id, sizeof(b->id), true) || !name_valid(b->id, false) ||
                find_broker(next, b->id) >= 0 ||
                !field(item, "uri", b->settings.uri, sizeof(b->settings.uri), true) ||
                strncmp(b->settings.uri, "mqtt://", 7) || !b->settings.uri[7] ||
                strpbrk(b->settings.uri + 7, "@/?# \t\r\n") ||
                !field(item, "username", b->settings.username, sizeof(b->settings.username), false) ||
                !field(item, "password", b->settings.password, sizeof(b->settings.password), false)) goto done;
        b->index = next->broker_count++;
        b->owner = next;
        atomic_init(&b->connected, false);
    }
    cJSON_ArrayForEach(item, bindings) {
        source_binding *binding = &next->bindings[next->binding_count];
        const cJSON *id = cJSON_GetObjectItemCaseSensitive(item, "valueId");
        char broker[17];
        if (!cJSON_IsNumber(id) || id->valueint < 1 || id->valueint > 255 || id->valuedouble != id->valueint ||
                !field(item, "broker", broker, sizeof(broker), true) ||
                !field(item, "topic", binding->topic, sizeof(binding->topic), true) ||
                strpbrk(binding->topic, "+#\r\n") ||
                !field(item, "path", binding->path, sizeof(binding->path), false) ||
                (*binding->path && !name_valid(binding->path, true)) ||
                !field(item, "suffix", binding->suffix, sizeof(binding->suffix), false)) goto done;
        const int broker_index = find_broker(next, broker);
        if (broker_index < 0) goto done;
        for (unsigned i = 0; i < next->binding_count; ++i)
            if (next->bindings[i].value_id == id->valueint) goto done;
        binding->value_id = id->valueint;
        binding->broker = broker_index;
        ++next->binding_count;
    }
    if (!mailbox_lock) mailbox_lock = xSemaphoreCreateMutex();
    if (!mailbox_lock) {
        error = ESP_ERR_NO_MEM;
        goto done;
    }
    *result = next;
    next = NULL;
    error = ESP_OK;
done:
    free(next);
    cJSON_Delete(root);
    return error;
}

static void replace(source_config *next) {
    if (active) {
        for (unsigned i = 0; i < active->broker_count; ++i)
            if (active->brokers[i].client) esp_mqtt_client_destroy(active->brokers[i].client);
        for (unsigned i = 0; i < active->binding_count; ++i) {
            const uint8_t id = active->bindings[i].value_id;
            if (shared_value_clear(id)) hardware_shared_value_changed(id);
        }
        free(active);
    }
    active = next;
    next_start = 0;
}

void mqtt_sources_init(const char *partition) {
    store = partition;
    nvs_handle_t handle;
    if (nvs_open_from_partition(store, "sources", NVS_READONLY, &handle) != ESP_OK) return;
    size_t size = 0;
    if (nvs_get_blob(handle, "config", NULL, &size) == ESP_OK && size && size <= CONFIG_BYTES) {
        char *json = heap_caps_malloc(size + 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (json && nvs_get_blob(handle, "config", json, &size) == ESP_OK) {
            json[size] = 0;
            source_config *next;
            const esp_err_t error = decode(json, size, &next);
            if (error == ESP_OK) replace(next);
            else ESP_LOGW(TAG, "Stored source config: %s", esp_err_to_name(error));
        }
        free(json);
    }
    nvs_close(handle);
}

esp_err_t mqtt_sources_set(const uint8_t *json, size_t size) {
    source_config *next;
    esp_err_t error = decode((const char *)json, size, &next);
    if (error != ESP_OK) return error;
    nvs_handle_t handle;
    error = nvs_open_from_partition(store, "sources", NVS_READWRITE, &handle);
    if (error == ESP_OK) {
        error = nvs_set_blob(handle, "config", json, size);
        if (error == ESP_OK) error = nvs_commit(handle);
        nvs_close(handle);
    }
    if (error == ESP_OK) replace(next);
    else free(next);
    return error;
}

static void receive(source_broker *broker, esp_mqtt_event_handle_t event) {
    source_config *config = broker->owner;
    if (!event->current_data_offset) {
        broker->incoming_mask = 0;
        broker->received = 0;
        if (event->total_data_len <= 0 || event->total_data_len > SOURCE_BYTES) return;
        for (unsigned i = 0; i < config->binding_count; ++i) {
            const source_binding *binding = &config->bindings[i];
            if (binding->broker == broker->index && strlen(binding->topic) == event->topic_len &&
                    !memcmp(binding->topic, event->topic, event->topic_len))
                broker->incoming_mask |= 1u << i;
        }
    }
    if (!broker->incoming_mask || event->current_data_offset != broker->received || event->data_len <= 0 ||
            event->data_len > event->total_data_len - broker->received) return;
    memcpy(broker->incoming + broker->received, event->data, event->data_len);
    broker->received += event->data_len;
    if (broker->received != event->total_data_len) return;
    xSemaphoreTake(mailbox_lock, portMAX_DELAY);
    for (unsigned i = 0; i < config->binding_count; ++i) {
        if (!(broker->incoming_mask & (1u << i))) continue;
        source_payload *target = &config->mailbox[i];
        memcpy(target->data, broker->incoming, broker->received);
        target->size = broker->received;
    }
    xSemaphoreGive(mailbox_lock);
    broker->incoming_mask = 0;
}

static void on_mqtt(void *arg, esp_event_base_t base, int32_t kind, void *data) {
    (void)base;
    source_broker *broker = arg;
    const source_config *config = broker->owner;
    esp_mqtt_event_handle_t event = data;
    if (kind == MQTT_EVENT_CONNECTED) {
        for (unsigned i = 0; i < config->binding_count; ++i) {
            const source_binding *binding = &config->bindings[i];
            if (binding->broker != broker->index) continue;
            bool duplicate = false;
            for (unsigned j = 0; j < i; ++j)
                if (config->bindings[j].broker == broker->index &&
                        !strcmp(config->bindings[j].topic, binding->topic)) duplicate = true;
            if (!duplicate) esp_mqtt_client_subscribe(event->client, binding->topic, 1);
        }
        atomic_store(&broker->connected, true);
    } else if (kind == MQTT_EVENT_DISCONNECTED) {
        broker->incoming_mask = 0;
        atomic_store(&broker->connected, false);
    } else if (kind == MQTT_EVENT_DATA) {
        receive(broker, event);
    }
}

static void start(source_broker *broker) {
    const mqtt_broker_settings *settings = &broker->settings;
    uint8_t mac[6];
    if (esp_read_mac(mac, ESP_MAC_WIFI_STA) != ESP_OK) return;
    char client_id[24];
    snprintf(client_id, sizeof(client_id), "bp-%02x%02x%02x-data-%u", mac[3], mac[4], mac[5], broker->index);
    const esp_mqtt_client_config_t config = {
        .broker.address.uri = settings->uri,
        .credentials.client_id = client_id,
        .credentials.username = *settings->username ? settings->username : NULL,
        .credentials.authentication.password = *settings->password ? settings->password : NULL,
        .session.protocol_ver = MQTT_PROTOCOL_V_3_1_1,
        .session.keepalive = 30,
        .network = {.reconnect_timeout_ms = 5000, .timeout_ms = 1500},
        .buffer = {.size = 512},
    };
    esp_mqtt_client_handle_t client = esp_mqtt_client_init(&config);
    if (client && esp_mqtt_client_register_event(client, ESP_EVENT_ANY_ID, on_mqtt, broker) == ESP_OK &&
            esp_mqtt_client_start(client) == ESP_OK) {
        broker->client = client;
    } else if (client) {
        esp_mqtt_client_destroy(client);
    }
}

static const cJSON *find_field(const cJSON *root, const char *path) {
    char key[sizeof(((source_binding *)0)->path)];
    while (*path) {
        const size_t size = strcspn(path, ".");
        memcpy(key, path, size);
        key[size] = 0;
        root = cJSON_GetObjectItemCaseSensitive(root, key);
        if (!root || !path[size]) return root;
        path += size + 1;
    }
    return NULL;
}

static void resolve(const source_binding *binding, char *data, size_t size) {
    if (memchr(data, 0, size)) return;
    data[size] = 0;
    cJSON *root = NULL;
    const char *value = data;
    char number[32];
    if (*binding->path) {
        if (!json_depth_ok(data, size)) return;
        root = cJSON_ParseWithLengthOpts(data, size + 1, NULL, true);
        const cJSON *item = find_field(root, binding->path);
        if (cJSON_IsString(item)) value = item->valuestring;
        else if (cJSON_IsBool(item)) value = cJSON_IsTrue(item) ? "true" : "false";
        else if (cJSON_IsNumber(item) && isfinite(item->valuedouble)) {
            snprintf(number, sizeof(number), "%.15g", item->valuedouble);
            value = number;
        } else value = "";
    }
    while (isspace((unsigned char)*value)) ++value;
    size_t length = strlen(value), suffix = strlen(binding->suffix);
    while (length && isspace((unsigned char)value[length - 1])) --length;
    if (length && length + suffix <= SHARED_VALUE_BYTES) {
        uint8_t wire[2 + SHARED_VALUE_BYTES] = {binding->value_id, length + suffix};
        memcpy(wire + 2, value, length);
        memcpy(wire + 2 + length, binding->suffix, suffix);
        bool changed;
        if (shared_value_set(wire, 2 + length + suffix, &changed) == ESP_OK && changed)
            hardware_shared_value_changed(binding->value_id);
    }
    cJSON_Delete(root);
}

void mqtt_sources_tick(bool wifi_connected, int64_t now) {
    if (!active) return;
    if (wifi_connected && now >= next_start) {
        for (unsigned i = 0; i < active->broker_count; ++i)
            if (!active->brokers[i].client) start(&active->brokers[i]);
        next_start = now + 5000000;
    }
    for (unsigned i = 0; i < active->binding_count; ++i) {
        source_payload *slot = &active->mailbox[i];
        xSemaphoreTake(mailbox_lock, portMAX_DELAY);
        const size_t size = slot->size;
        if (size) {
            memcpy(active->scratch.data, slot->data, size);
            slot->size = 0;
        }
        xSemaphoreGive(mailbox_lock);
        if (size) resolve(&active->bindings[i], active->scratch.data, size);
    }
}

size_t mqtt_sources_status(char *json, size_t size) {
    unsigned length = snprintf(json, size, "{\"bindings\":%u,\"brokers\":[", active ? active->binding_count : 0);
    for (unsigned i = 0; active && i < active->broker_count; ++i) {
        if (length >= size) return 0;
        const source_broker *b = &active->brokers[i];
        length += snprintf(json + length, size - length, "%s{\"id\":\"%s\",\"connected\":%s}",
                           i ? "," : "", b->id, atomic_load(&b->connected) ? "true" : "false");
    }
    if (length + 2 >= size) return 0;
    memcpy(json + length, "]}", 3);
    return length + 2;
}
