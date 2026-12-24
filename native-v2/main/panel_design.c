#include "emoji_cache.h"
#include "media_art.h"
#include "favorite_cache.h"
#include "panel_hue.h"
#include "panel_weather.h"
#include "panel_design_format.h"
#include <stdatomic.h>
#include "design_store.h"
#include "esp_log.h"
#include "panel_core.h"
#include "panel_sleep.h"
#include "panel_clock.h"
#include "shared_values.h"
#include "texture_cache.h"
#include "button_views.h"
#include "main_views.h"
#include "esp_heap_caps.h"
#include "esp_partition.h"
#include "esp_timer.h"
#include "nvs.h"
#include "nvs_flash.h"
#include <stdlib.h>
#include <string.h>

#define STORE "bp_design"
#define STORE_OFFSET 0x690000
#define STORE_SIZE 0x180000

static uint8_t *active, *pending;
static _Atomic uint32_t active_token;
static uint32_t active_size, pending_token, pending_size, received;
static int64_t deadline;
static design_index *design_records;
static bool ready;
// Uses PSRAM when available and preserves the existing generic heap fallback.
static void *allocate(size_t size) {
    return heap_caps_malloc_prefer(size, 2, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}

// Reports whether the panel has an active design.
bool panel_design_active(void) { return active != NULL; }

// Returns the active design’s initial page or the default.
uint8_t panel_design_start_page(void) {
    return design_records && design_records->start_page.data ? design_records->start_page.data[0] : 1;
}

// Returns the saved module routing mask for a page.
uint8_t panel_design_page_parts(uint8_t page) {
    const record *parts = design_records ? &design_records->page_parts : NULL;
    return parts && page && page <= parts->size ? parts->data[page - 1] : 0;
}

// Returns a borrowed pointer to an active record and its size.
const uint8_t *panel_design_record(uint8_t kind, uint8_t page, uint8_t id, size_t *size) {
    const record *entry = design_records ? panel_design_index_record(design_records, kind, page, id) : NULL;
    *size = entry ? entry->size : 0;
    return entry ? entry->data : NULL;
}

// Returns a favourite's artwork from the active design.
const uint8_t *panel_design_favorite_art(unsigned index, unsigned *edge) {
    return panel_design_index_favorite_art(design_records, index, edge);
}

// Resolves an image in the active design or during candidate validation.
const uint8_t *panel_design_main_image(uint16_t id, size_t *size) {
    return panel_design_index_main_image(design_records, id, size);
}

// Checks a custom icon reference in the active design or during validation.
bool panel_design_custom_icon_valid(unsigned icon) {
    return panel_design_index_has_icon(design_records, icon);
}

// Returns the SVG of an active custom icon.
const char *panel_design_custom_svg(unsigned icon) {
    if (icon < CUSTOM_ICON_BASE || icon >= CUSTOM_ICON_BASE + CUSTOM_ICON_COUNT || !design_records) return NULL;
    const uint8_t *data = design_records->icons[icon - CUSTOM_ICON_BASE].data;
    return data ? (const char *)(data + CUSTOM_ICON_HEADER + data[32]) : NULL;
}

// Copies the active custom icons into a caller-owned readback buffer.
esp_err_t panel_design_copy_icons(uint8_t **data, size_t *size) {
    *data = NULL;
    *size = 0;
    if (!design_records) return ESP_OK;
    for (unsigned i = 0; i < CUSTOM_ICON_COUNT; ++i) {
        const record *icon = &design_records->icons[i];
        if (icon->size) *size += 4 + icon->size;
    }
    if (!*size) return ESP_OK;
    *data = allocate(*size);
    if (!*data) return ESP_ERR_NO_MEM;
    uint8_t *out = *data;
    for (unsigned i = 0; i < CUSTOM_ICON_COUNT; ++i) {
        const record *icon = &design_records->icons[i];
        if (!icon->size) continue;
        design_write_u32(out, icon->size);
        memcpy(out + 4, icon->data, icon->size);
        out += 4 + icon->size;
    }
    return ESP_OK;
}

// Copies the active source archive into a caller-owned readback buffer.
esp_err_t panel_design_copy_source(uint8_t **data, size_t *size) {
    const record *source = design_records ? &design_records->source : NULL;
    *data = NULL;
    *size = source ? source->size : 0;
    if (!*size) return ESP_OK;
    *data = allocate(*size);
    if (!*data) return ESP_ERR_NO_MEM;
    memcpy(*data, source->data, *size);
    return ESP_OK;
}

// Installs a validated design and applies its runtime settings in supervisor order.
static void activate(uint8_t *wire, size_t size, uint32_t token, design_index *next) {
    uint8_t *previous = active;
    texture_clear_custom();
#ifdef ESP_PLATFORM
    media_art_reset();
    favorite_cache_reset();
    emoji_cache_reset();
    if (design_records && design_records->services) {
        panel_hue_stop(design_records->services->bridge);
        panel_weather_stop(design_records->services->forecast);
    }
#endif
    if (design_records) free(design_records->services);
    free(design_records);
    active = wire;
    active_size = size;
    active_token = token;
    design_records = next;
    panel_core_apply_design((const panel_config *)next->core.data, next->core.size);
    if (next->settings.data) panel_core_apply_design_dim(next->settings.data[0] != 0);
    panel_sleep_configure(next->standby.data);
    panel_home_timer_configure(next->home_return.data ? design_read_u32(next->home_return.data) : 0,
        esp_timer_get_time());
    panel_clock_configure(next->clock.data);
    shared_value_local_configure(next->local_sensors.data, next->local_sensors.size);
    button_views_design_changed();
    main_views_design_changed();
    panel_core_go_home();
    free(previous);
}

// Persists runtime brightness settings against the active design token.
esp_err_t panel_design_save_levels(const panel_config *config, bool auto_dim) {
    const size_t size = panel_config_size(config);
    uint8_t *wire = allocate(5 + size);
    if (!wire) return ESP_ERR_NO_MEM;
    design_write_u32(wire, active_token);
    wire[4] = auto_dim;
    memcpy(wire + 5, config, size);
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(STORE, "design", NVS_READWRITE, &handle);
    if (error == ESP_OK) {
        error = nvs_set_blob(handle, "levels", wire, 5 + size);
        if (error == ESP_OK) error = nvs_commit(handle);
        nvs_close(handle);
    }
    free(wire);
    return error;
}

// Applies saved levels only if they belong to the loaded design.
static void restore_levels(void) {
    nvs_handle_t handle;
    if (nvs_open_from_partition(STORE, "design", NVS_READONLY, &handle) != ESP_OK) return;
    size_t size = 5 + panel_config_size(panel_core_config());
    uint8_t *wire = allocate(size);
    if (!wire) { nvs_close(handle); return; }
    const esp_err_t error = nvs_get_blob(handle, "levels", wire, &size);
    nvs_close(handle);
    const panel_config *config = (const panel_config *)(wire + 5);
    if (error == ESP_OK && size >= 5 && design_read_u32(wire) == active_token && wire[4] <= 1 &&
            panel_config_valid(config, size - 5) && config->count == panel_core_config()->count) {
        panel_core_apply_design(config, size - 5);
        panel_core_apply_design_dim(wire[4] != 0);
    }
    free(wire);
}

// Loads the old NVS design when it is needed at startup.
static esp_err_t load_legacy(uint8_t **blob, size_t *size) {
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(STORE, "design", NVS_READONLY, &handle);
    if (error != ESP_OK) return error == ESP_ERR_NVS_NOT_FOUND ? ESP_ERR_NOT_FOUND : error;
    error = nvs_get_blob(handle, "active", NULL, size);
    if (error == ESP_OK) {
        if (*size < 6 || *size > DESIGN_LEGACY_MAX_BYTES + 4) error = ESP_ERR_INVALID_SIZE;
        else if (!(*blob = allocate(*size))) error = ESP_ERR_NO_MEM;
        else error = nvs_get_blob(handle, "active", *blob, size);
    }
    nvs_close(handle);
    return error == ESP_ERR_NVS_NOT_FOUND ? ESP_ERR_NOT_FOUND : error;
}

// Validates a loaded blob and takes ownership on activation or frees it.
static esp_err_t activate_stored(esp_err_t error, uint8_t *blob, size_t size) {
    if (error == ESP_OK) {
        design_index *next = allocate(sizeof(*next));
        if (!next) error = ESP_ERR_NO_MEM;
        else {
            memset(next, 0, sizeof(*next));
            if (panel_design_validate(blob + 4, size - 4, next)) {
                activate(blob, size - 4, design_read_u32(blob), next);
                restore_levels();
                return ESP_OK;
            }
            free(next->services); free(next);
            error = ESP_ERR_INVALID_ARG;
        }
    }
    free(blob);
    return error;
}

// Checks the existing filesystem migration marker before loading panel content.
static esp_err_t begin_filesystem_migration(bool *first) {
    nvs_handle_t handle;
    esp_err_t error = nvs_open_from_partition(STORE, "design", NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    uint8_t marker;
    error = nvs_get_u8(handle, "files", &marker);
    if (error == ESP_ERR_NVS_NOT_FOUND) {
        // An older firmware may have erased NVS in a factory reset.
        error = design_store_clear();
        if (error == ESP_OK) error = nvs_set_u8(handle, "files", 1);
        if (error == ESP_OK) error = nvs_commit(handle);
        *first = true;
    } else if (error == ESP_OK && marker != 1) {
        error = ESP_ERR_INVALID_STATE;
    }
    nvs_close(handle);
    return error;
}

// Loads and activates the confirmed design, using the existing NVS migration when needed.
esp_err_t panel_design_init(void) {
    const esp_partition_t *part = NULL;
    esp_err_t error = esp_partition_register_external(NULL, STORE_OFFSET, STORE_SIZE, STORE,
        ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &part);
    if (error == ESP_OK) error = nvs_flash_init_partition_ptr(part);
    if (error != ESP_OK) return error;
    esp_err_t filesystem = design_store_init();
    bool empty = false;
    if (filesystem == ESP_OK) filesystem = begin_filesystem_migration(&empty);
    ready = filesystem == ESP_OK;
    if (ready && !empty) {
        uint8_t *blob = NULL;
        size_t size = 0;
        error = design_store_load(&blob, &size);
        empty = error == ESP_ERR_NOT_FOUND;
        error = activate_stored(error, blob, size);
        if (error == ESP_OK) return ESP_OK;
        if (!empty) ESP_LOGW(STORE, "LittleFS design could not be loaded: %s", esp_err_to_name(error));
    } else if (!ready) {
        ESP_LOGW(STORE, "Design filesystem unavailable; retaining the legacy design");
    }
    uint8_t *legacy = NULL;
    size_t legacy_size = 0;
    error = load_legacy(&legacy, &legacy_size);
    error = activate_stored(error, legacy, legacy_size);
    if (error == ESP_OK && empty) {
        const esp_err_t migrated = design_store_save(active, active_size + 4);
        if (migrated != ESP_OK) return migrated;
        ESP_LOGI(STORE, "Migrated %lu bytes to LittleFS", (unsigned long)active_size);
    }
    return !ready ? filesystem : error == ESP_ERR_NOT_FOUND ? ESP_OK : error;
}

// Expires the staged upload after a disconnect or deadline.
void panel_design_tick(bool connected) {
    if (pending && (!connected || esp_timer_get_time() >= deadline)) {
        free(pending);
        pending = NULL;
    }
}

// Takes ownership of one complete bulk upload after checking its token and size.
const char *panel_design_stage_bulk(uint8_t **body, size_t size) {
    if (!ready) return "design_store_unavailable";
    if (pending) return "design_pending";
    if (size <= 4 || size - 4 > DESIGN_MAX_BYTES) return "invalid_size";
    const uint32_t token = design_read_u32(*body);
    if (!token || token == active_token) return "invalid_design_token";
    pending = *body;
    *body = NULL;
    pending_token = token;
    received = pending_size = size - 4;
    deadline = esp_timer_get_time() + 120000000;
    return NULL;
}

// Stages a chunk and returns progress using the existing chunk contract.
esp_err_t panel_design_chunk(const uint8_t *data, size_t size, uint32_t *progress) {
    *progress = 0;
    if (!ready) return ESP_ERR_INVALID_STATE;
    if (size <= 12) return ESP_ERR_INVALID_ARG;
    const uint32_t token = design_read_u32(data), total = design_read_u32(data + 4), offset = design_read_u32(data + 8);
    const size_t bytes = size - 12;
    if (!token || token == active_token || !total || total > DESIGN_MAX_BYTES || offset > total || bytes > total - offset)
        return ESP_ERR_INVALID_ARG;
    const int64_t now = esp_timer_get_time();
    if (pending && now >= deadline) {
        free(pending);
        pending = NULL;
    }
    if (!pending) {
        if (offset) return ESP_ERR_INVALID_ARG;
        pending = heap_caps_malloc(total + 4, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
        if (!pending) return ESP_ERR_NO_MEM;
        pending_size = total;
        pending_token = token;
        received = 0;
        design_write_u32(pending, token);
    }
    if (pending_token != token || pending_size != total || offset > received) return ESP_ERR_INVALID_ARG;
    if (offset == received) {
        memcpy(pending + 4 + offset, data + 12, bytes);
        received += bytes;
    } else if (bytes > received - offset || memcmp(pending + 4 + offset, data + 12, bytes)) {
        return ESP_ERR_INVALID_ARG;
    }
    deadline = now + 120000000;
    *progress = received;
    return ESP_OK;
}

// Validates and persists the matching upload before making it active.
esp_err_t panel_design_commit(const uint8_t *data, size_t size) {
    if (size != 4) return ESP_ERR_INVALID_ARG;
    const uint32_t token = design_read_u32(data);
    const uint32_t current_token = active_token;
    if (active && token == current_token && (!pending || pending_token != token)) return ESP_OK;
    if (!pending || pending_token != token) return ESP_ERR_INVALID_ARG;
    if (received != pending_size || esp_timer_get_time() >= deadline) {
        free(pending);
        pending = NULL;
        return ESP_ERR_INVALID_ARG;
    }
    design_index *next = allocate(sizeof(*next));
    if (!next) {
        free(pending);
        pending = NULL;
        return ESP_ERR_NO_MEM;
    }
    memset(next, 0, sizeof(*next));
    uint8_t *blob;
    uint32_t size_bytes;
    esp_err_t error = panel_design_expand(pending, pending_size, design_records, current_token, &blob, &size_bytes);
    if (error != ESP_OK) goto discard;
    if (!panel_design_validate(blob + 4, size_bytes, next)) {
        error = ESP_ERR_INVALID_ARG;
        goto discard;
    }
    const record source = next->source;
    const record before = design_records ? design_records->source : (record){0};
    const uint32_t revision = before.data ? design_read_u32(before.data + 1) : 0;
    if ((before.data && !source.data) || (source.data &&
        (revision == UINT32_MAX || design_read_u32(source.data + 1) != revision + 1 ||
            design_read_u32(source.data + 5) != current_token))) {
        error = ESP_ERR_INVALID_STATE;
        goto discard;
    }
    error = design_store_save(blob, size_bytes + 4);
    if (error != ESP_OK) goto discard;
    activate(blob, size_bytes, token, next);
    if (blob != pending) free(pending);
    pending = NULL;
    return ESP_OK;

discard:
    if (blob != pending) free(blob);
    free(next->services); free(next);
    free(pending);
    pending = NULL;
    return error;
}

// Encodes the active token and installed design size for the controller.
void panel_design_status(uint8_t status[8]) {
    design_write_u32(status, active_token);
    design_write_u32(status + 4, active_size);
}

// Reads the active design token across task boundaries.
uint32_t panel_design_token(void) {
    return atomic_load(&active_token);
}

#ifdef ESP_PLATFORM
// No task, timers or buffers for controller-managed panels.
void panel_design_services_tick(bool online) {
    struct local_services *s=design_records?design_records->services:NULL;
    if (!s) return;
    if (online && s->hue.data && !s->bridge) {
        s->bridge=panel_hue_start(s->hue.data,s->hue.size);
        if (!s->bridge) s->hue.data=NULL;
    }
    if (s->bridge) panel_hue_publish(s->bridge);
    if (online && s->weather.data && !s->forecast) {
        s->forecast=panel_weather_start(s->weather.data,s->weather.size);
        if (!s->forecast) s->weather.data=NULL;
    }
    if (s->forecast) panel_weather_publish(s->forecast);
}

// Consume only inputs for a locally owned Hue device.
bool panel_design_hue_input(uint8_t page,uint16_t index,uint8_t code) {
    struct local_services *s=design_records?design_records->services:NULL;
    return s && s->bridge && panel_hue_input(s->bridge,page,index,code);
}
#endif
