#include "button_views.h"
#include "font_fit.h"
#include "button_view_format.h"
#include "panel_media_overview.h"
#include "shared_values.h"
#include "panel_design.h"
#include "button_assets.h"
#include "hardware.h"
#include "panel_core.h"
#include "media_group_display.h"
#include "texture_cache.h"
#include "esp_partition.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_memory_utils.h"
#include "nvs_flash.h"
#include "nvs.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define VIEW_STORE_OFFSET 0x61a000
#define VIEW_STORE_SIZE   0x4000
#define VIEW_STORE_LABEL  "bp_views"
enum { VIEW_CONTEXT_STATUS = 2, VIEW_CONTEXT_SELECTION = 3, LIVE_FRONT_PERCENT = 12 };

typedef struct {
    button_view active[VIEW_COUNT];
    char *live_values[PANEL_MAX_PAGES][VIEW_COUNT];
    uint16_t states[PANEL_MAX_PAGES], toggle_masks[PANEL_MAX_PAGES];
    uint64_t initialized;
    uint16_t toggle_mask;
    panel_rgb front[VIEW_COUNT], rear[VIEW_COUNT];
    live_front_rule live_front[VIEW_COUNT];
} button_view_state;

static button_view_state *view_state;
static uint8_t *active_object_wire;
static uint8_t loaded_page, loaded_sources[VIEW_COUNT / 2];
static const uint8_t *context_wire;
static size_t context_size;
static device_list_view media_cards[MEDIA_OVERVIEW_SLOTS];
static uint8_t media_keys[MEDIA_OVERVIEW_SLOTS];
static unsigned media_slots;
static uint16_t context_hidden;
static unsigned context_more, context_link;
static uint16_t room_link_status, room_link_icon, room_unlink_icon;
static unsigned room_link_index;
static uint16_t context_status;
static uint8_t context_selection;
static int context_favorite;
static struct { uint16_t status; unsigned index; bool pending; } playing_favorite;
static const char *const playback_labels[][2] = {
    {"Playing", "Paused"}, {"Speelt", "Gepauzeerd"}, {"En cours", "En pause"},
};

static unsigned generation;
static struct {
    uint16_t status;
    const char *text;
    uint32_t deadline;
} playback_prediction;

void button_views_confirm_playback(uint16_t status) {
    if (!status || playback_prediction.status != status) return;
    if (playing_favorite.pending && playing_favorite.status==status) {
        const char *reported=shared_value_get(status);
        bool playing=false;
        for (unsigned lang=0; reported && lang<sizeof(playback_labels)/sizeof(*playback_labels); ++lang)
            if (!strcmp(reported,playback_labels[lang][0])) playing=true;
        if (!playing) playing_favorite.status=0;
        playing_favorite.pending=false;
    }
    playback_prediction.status = 0;
    ++generation;
}

void button_views_expire_playback(uint32_t now) {
    if (playback_prediction.status && (int32_t)(now - playback_prediction.deadline) >= 0)
        button_views_confirm_playback(playback_prediction.status);
}

static const char *reported_playback(void) {
    return playback_prediction.status && playback_prediction.status == context_status ?
        playback_prediction.text : shared_value_get(context_status);
}

static unsigned playback_language(const char *text) {
    for (unsigned lang=0; text && lang<sizeof(playback_labels)/sizeof(*playback_labels); ++lang)
        if (!strcmp(text,playback_labels[lang][0]) || !strcmp(text,playback_labels[lang][1])) return lang;
    return 0;
}

bool button_views_favorite_selected(void) {
    return context_status && context_favorite>=0 && playing_favorite.status==context_status &&
        playing_favorite.index==(unsigned)context_favorite;
}

static const char *playback_face_value(void) {
    const char *text=reported_playback();
    if (context_favorite>=0 && !button_views_favorite_selected())
        return playback_labels[playback_language(text)][1];
    return text;
}

void button_views_predict_playback(bool start_favorite,uint32_t now) {
    if (!context_status) return;
    const char *text=playback_face_value();
    const unsigned lang=playback_language(text);
    if (!start_favorite && (!text || (strcmp(text,playback_labels[lang][0]) &&
                                      strcmp(text,playback_labels[lang][1])))) return;
    if (start_favorite) {
        playing_favorite.status=context_status;
        playing_favorite.index=context_favorite;
        playing_favorite.pending=true;
    } else if (playing_favorite.status==context_status) playing_favorite.pending=false;
    const bool playing=start_favorite || !strcmp(text,playback_labels[lang][1]);
    playback_prediction.status=context_status;
    playback_prediction.text=playback_labels[lang][playing?0:1];
    playback_prediction.deadline=now+15000u;
    ++generation;
}

// Selects the contextual button view and its playback or selection bindings.
static void show_context(const uint8_t *wire,size_t size,uint16_t hidden,uint16_t status,
        uint8_t selection,int favorite,unsigned more,unsigned link) {
    if (!media_slots && context_wire==wire && context_hidden==hidden && context_status==status &&
            context_selection==selection && context_favorite==favorite &&
            context_more==more && context_link==link) return;
    media_slots=0;
    context_hidden=hidden;
    context_wire=wire;
    context_size=size;
    context_status=status;
    context_selection=selection;
    context_favorite=favorite;
    context_more=more;
    context_link=link;
    loaded_page=0;
}

// Shows the contextual buttons in their encoded positions.
void button_views_show_context(const uint8_t *wire,size_t size,uint16_t hidden,uint16_t status,
        uint8_t selection,int favorite) {
    room_link_status=0;
    show_context(wire,size,hidden,status,selection,favorite,0,0);
}

// Recognizes both the icon-only More face and the older group-detail layout.
void button_views_show_media_group(const device_list_view *view,uint16_t hidden,uint16_t status,
        unsigned more,unsigned link) {
    room_link_status=0;
    show_context(view->buttons,view->button_size,hidden,status,0,-1,more,link);
}

// Shows the link chooser with the action for the currently selected room.
void button_views_show_room_link(const device_list_view *view,uint16_t status,unsigned index) {
    show_context(view->buttons,view->button_size,0,0,0,-1,0,0);
    if (!room_link_icon) {
        room_link_icon=texture_find_icon("audio-link");
        room_unlink_icon=texture_find_icon("audio-unlink");
    }
    if (room_link_status!=status || room_link_index!=index) ++generation;
    room_link_status=status;
    room_link_index=index;
}

// Keeps each movable card's selector and live LED together in the destination slot.
void button_views_show_media_overview(const device_list_view *shell,const device_list_view *cards,
    const uint8_t *keys,unsigned slots) {
    button_views_show_context(shell->buttons,shell->button_size,0,0,0,-1);
    memcpy(media_cards,cards,slots*sizeof(*cards));
    memcpy(media_keys,keys,slots*sizeof(*keys));
    media_slots=slots;
    loaded_page=0;
}

// Resolves media values against the active button view context.
static const char *button_value(uint16_t id) {
    if (id==VIEW_CONTEXT_STATUS && room_link_status) {
        const char member=media_group_member_state(room_link_status,room_link_index);
        return member=='1'?"1":member=='0'?"0":NULL;
    }
    if (id==VIEW_CONTEXT_STATUS && context_status) return playback_face_value();
    if (id==VIEW_CONTEXT_SELECTION && context_wire && context_selection && context_selection<=5)
        return (const char *const[]){"1","2","3","4","5"}[context_selection-1];
    return shared_value_get(id);
}
// Maps the media status placeholder to the active device's value ID.
static uint16_t button_media_id(uint16_t id) {
    if (id==VIEW_CONTEXT_STATUS && room_link_status) return room_link_status;
    return id == VIEW_CONTEXT_STATUS && context_status ? context_status : id;
}

static const button_view_value_resolver live_values = {
    .media_value = button_value,
    .media_id = button_media_id,
};

static bool store_ready;

static uint8_t *wire_buffer(void) {
    return heap_caps_malloc_prefer(VIEW_WIRE_MAX, 2,
                                  MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
}

// Supplies the current toggle state while decoding a stored or contextual layout.
static bool decode_views(const uint8_t *wire, size_t size, button_view *views, uint16_t *text_mask,
    bool *has_objects, uint32_t *references, button_view_toggle_meta *meta) {
    return button_view_format_decode(wire, size, views, text_mask, has_objects, references, meta,
        view_state ? view_state->initialized : 0, view_state ? view_state->states : NULL);
}

static void view_key(char key[8], uint8_t page) {
    snprintf(key, 8, "p%u", page);
}

static void prune_saved_assets(void) {
    nvs_handle_t handle;
    const esp_err_t opened = nvs_open_from_partition(VIEW_STORE_LABEL, "views", NVS_READONLY, &handle);
    if (opened != ESP_OK && opened != ESP_ERR_NVS_NOT_FOUND) return;
    uint8_t *wire = wire_buffer();
    if (!wire) { if (opened == ESP_OK) nvs_close(handle); return; }
    for (uint8_t page = 1; page <= PANEL_MAX_PAGES; ++page) {
        size_t size = VIEW_WIRE_MAX;
        uint32_t references = 0;
        char key[8];
        view_key(key, page);
        const esp_err_t error = opened == ESP_OK ? nvs_get_blob(handle, key, wire, &size) : opened;
        if (error == ESP_ERR_NVS_NOT_FOUND ||
                (error == ESP_OK && size >= 2 && button_view_format_page(wire) == page &&
                 decode_views(wire, size, NULL, NULL, NULL, &references, NULL)))
            button_assets_prune(page, references);
    }
    free(wire);
    if (opened == ESP_OK) nvs_close(handle);
}

esp_err_t button_views_init(bool cleanup) {
    view_state = heap_caps_calloc_prefer(1, sizeof(*view_state), 2,
                                        MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
    if (!view_state) return ESP_ERR_NO_MEM;
    ESP_LOGI("views", "Active views and live values index: %u bytes in %s",
             (unsigned)sizeof(*view_state),
             esp_ptr_external_ram(view_state) ? "PSRAM" : "internal RAM");
    const esp_partition_t *partition = NULL;
    esp_err_t error = esp_partition_register_external(NULL, VIEW_STORE_OFFSET, VIEW_STORE_SIZE,
        VIEW_STORE_LABEL, ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, &partition);
    if (error == ESP_OK) error = nvs_flash_init_partition_ptr(partition);
    store_ready = error == ESP_OK;
    const esp_err_t assets = button_assets_init();
    if (cleanup && store_ready && assets == ESP_OK) prune_saved_assets();
    if (assets != ESP_OK) ESP_LOGW("views", "Image storage: %s", esp_err_to_name(assets));
    return error;
}

// Reads a layout from the active design or legacy store and supplies empty faces when absent.
static size_t read_views(uint8_t page, uint8_t wire[VIEW_WIRE_MAX], uint16_t *text_mask,
                         bool *has_objects) {
    nvs_handle_t handle;
    size_t size = VIEW_WIRE_MAX;
    if (text_mask) *text_mask = 0;
    char key[8];
    view_key(key, page);
    if (panel_design_active()) {
        const uint8_t *data = panel_design_record(DESIGN_BUTTONS, page, 0, &size);
        if (data && size <= VIEW_WIRE_MAX) {
            memcpy(wire, data, size);
            if (decode_views(wire, size, NULL, text_mask, has_objects, NULL, NULL)) return size;
        }
    } else if (store_ready && nvs_open_from_partition(VIEW_STORE_LABEL, "views", NVS_READONLY, &handle) == ESP_OK) {
        const esp_err_t error = nvs_get_blob(handle, key, wire, &size);
        nvs_close(handle);
        if (error == ESP_OK && size >= 2 && button_view_format_page(wire) == page &&
                decode_views(wire, size, NULL, text_mask, has_objects, NULL, NULL))
            return size;
    }
    if (text_mask) *text_mask = 0;
    if (has_objects) *has_objects = false;
    return button_view_format_empty(page, wire);
}

size_t button_views_read(uint8_t page, uint8_t wire[VIEW_WIRE_MAX]) {
    return read_views(page, wire, NULL, NULL);
}

static bool page_has_text(uint8_t page, unsigned index) {
    uint16_t text_mask = 0;
    uint8_t *wire = wire_buffer();
    if (!wire) return false;
    read_views(page, wire, &text_mask, NULL);
    free(wire);
    return (text_mask & (1u << index)) != 0;
}

// Retains resolved toggle masks and states for the source page.
static void store_toggle_meta(uint8_t source, const button_view_toggle_meta *meta) {
    view_state->states[source - 1] = meta->on;
    view_state->toggle_masks[source - 1] = meta->mask;
    view_state->initialized |= UINT64_C(1) << (source - 1);
}

static bool source_is_visible(uint8_t page) {
    for (unsigned slot = 0; slot < sizeof(loaded_sources); ++slot)
        if (loaded_sources[slot] == page) return true;
    return false;
}

// Decodes the fixed navigation plus the movable selectors for the active audio overview.
static bool select_media_buttons(void) {
    button_view_toggle_meta meta;
    if (!decode_views(context_wire,context_size,view_state->active,NULL,NULL,NULL,&meta)) return false;
    view_state->toggle_mask=0;
    memset(view_state->live_front,0,sizeof(view_state->live_front));
    const unsigned source=media_keys[0]-VIEW_FIRST_BUTTON;
    button_view decoded[VIEW_COUNT];
    for (unsigned slot=0;slot<media_slots;++slot) {
        const device_list_view *card=&media_cards[slot];
        const unsigned target=media_keys[slot]-VIEW_FIRST_BUTTON;
        view_state->active[target]=(button_view){0};
        if (!card->buttons) continue;
        if (!decode_views(card->buttons,card->button_size,decoded,NULL,NULL,NULL,&meta)) return false;
        view_state->active[target]=decoded[source];
        // The compiler supplies a left-hand selector. Group changes decide its physical side here.
        view_state->active[target].mirror_media=(media_keys[slot]%2)==0;
        view_state->live_front[target]=meta.live_front[source];
    }
    return true;
}

// Selects button faces and restores the volatile values for their source pages.
unsigned button_views_select(uint8_t page) {
    if (!view_state || !page || page > PANEL_MAX_PAGES) return generation;
    uint8_t sources[VIEW_COUNT / 2];
    for (unsigned slot = 0; slot < sizeof(sources); ++slot)
        sources[slot] = panel_core_button_page(page, VIEW_FIRST_BUTTON + slot * 2);
    if (loaded_page == page && !memcmp(sources, loaded_sources, sizeof(sources))) return generation;

    if (media_slots) {
        if (!select_media_buttons()) return generation;
    } else if (panel_design_active() && !context_wire) {
        uint8_t decoded_source = 0;
        button_view decoded[VIEW_COUNT];
        button_view_toggle_meta meta;
        view_state->toggle_mask = 0;
        for (unsigned slot = 0; slot < sizeof(sources); ++slot) {
            const uint8_t source = sources[slot];
            if (decoded_source != source) {
                size_t size;
                const uint8_t *wire = panel_design_record(DESIGN_BUTTONS, source, 0, &size);
                if (!wire || !decode_views(wire, size, decoded, NULL, NULL, NULL, &meta)) return generation;
                decoded_source = source;
                store_toggle_meta(source, &meta);
            }
            for (unsigned i = slot * 2; i < slot * 2 + 2; ++i) {
                view_state->active[i] = decoded[i];
                const char *value = view_state->live_values[source - 1][i];
                if (value && !(meta.mask & (1u << i)))
                    strlcpy(view_state->active[i].text, value, sizeof(view_state->active[i].text));
                view_state->toggle_mask |= meta.mask & (1u << i);
                view_state->front[i] = meta.front[i];
                view_state->rear[i] = meta.rear[i];
                view_state->live_front[i] = meta.live_front[i];
            }
        }
    } else {
        uint8_t *wire = wire_buffer();
        if (!wire) return generation;
        bool has_objects = false;
        const size_t size = context_wire ? context_size : read_views(page, wire, NULL, &has_objects);
        if (context_wire) {
            memcpy(wire,context_wire,size);
            decode_views(wire,size,NULL,NULL,&has_objects,NULL,NULL);
        }
        if (has_objects && !active_object_wire) active_object_wire = wire_buffer();
        if (has_objects && !active_object_wire) { free(wire); return generation; }
        if (has_objects) memcpy(active_object_wire, wire, size);
        button_view_toggle_meta meta;
        decode_views(has_objects ? active_object_wire : wire, size, view_state->active, NULL, NULL, NULL, &meta);
        if (context_more>=VIEW_FIRST_BUTTON && context_link>=VIEW_FIRST_BUTTON) {
            const unsigned upper=context_more-VIEW_FIRST_BUTTON, lower=context_link-VIEW_FIRST_BUTTON;
            if (view_state->active[lower].type != VIEW_ICON) {
                view_state->active[lower]=view_state->active[upper];
                view_state->active[upper]=(button_view){0};
            }
        }
        if (context_wire) for (unsigned i=0;i<VIEW_COUNT;++i)
            if (context_hidden & (1u<<i)) view_state->active[i]=(button_view){0};
        free(wire);
        view_state->toggle_mask = meta.mask;
        if (!context_wire) store_toggle_meta(page, &meta);
        memcpy(view_state->front, meta.front, sizeof(meta.front));
        memcpy(view_state->rear, meta.rear, sizeof(meta.rear));
        memcpy(view_state->live_front, meta.live_front, sizeof(meta.live_front));
        for (unsigned i = 0; i < VIEW_COUNT; ++i) {
            const char *value = context_wire ? NULL : view_state->live_values[page - 1][i];
            if (value && !(meta.mask & (1u << i)))
                strlcpy(view_state->active[i].text, value, sizeof(view_state->active[i].text));
        }
    }
    memcpy(loaded_sources, sources, sizeof(sources));
    loaded_page = page;
    return ++generation;
}

// Reads the known toggle state or initializes it from the stored layout.
bool button_views_states(uint8_t page, uint16_t *mask, uint16_t *on) {
    if (!view_state || !page || page > PANEL_MAX_PAGES) return false;
    if (view_state->initialized & (UINT64_C(1) << (page - 1))) {
        *mask = view_state->toggle_masks[page - 1];
        *on = view_state->states[page - 1];
        return true;
    }
    uint8_t *wire = wire_buffer();
    if (!wire) return false;
    const size_t size = read_views(page, wire, NULL, NULL);
    button_view_toggle_meta meta;
    const bool valid = decode_views(wire, size, NULL, NULL, NULL, NULL, &meta);
    free(wire);
    if (!valid) return false;
    store_toggle_meta(page, &meta);
    *mask = meta.mask;
    *on = meta.on;
    return true;
}

esp_err_t button_views_state(uint8_t page, uint8_t button, bool *on) {
    if (button < VIEW_FIRST_BUTTON || button - VIEW_FIRST_BUTTON >= VIEW_COUNT)
        return ESP_ERR_INVALID_ARG;
    uint16_t mask, states;
    if (!button_views_states(page, &mask, &states)) return ESP_ERR_INVALID_STATE;
    const uint16_t bit = 1u << (button - VIEW_FIRST_BUTTON);
    if (!(mask & bit)) return ESP_ERR_INVALID_ARG;
    *on = (states & bit) != 0;
    return ESP_OK;
}

bool button_views_sync_states(uint8_t page, uint16_t mask, uint16_t on) {
    uint16_t expected, previous;
    if ((on & ~mask) || !button_views_states(page, &expected, &previous) || mask != expected) return false;
    if (previous != on) {
        view_state->states[page - 1] = on;
        if (source_is_visible(page)) loaded_page = 0;
    }
    return true;
}

esp_err_t button_views_set_state(uint8_t page, uint8_t button, bool on) {
    bool previous;
    const esp_err_t error = button_views_state(page, button, &previous);
    if (error != ESP_OK || previous == on) return error;
    view_state->states[page - 1] ^= 1u << (button - VIEW_FIRST_BUTTON);
    if (source_is_visible(page)) loaded_page = 0;
    return ESP_OK;
}

void button_views_shared_value_changed(uint16_t id) {
    if (!view_state || !id) return;
    if (id==room_link_status) {
        ++generation;
        return;
    }
    for (unsigned i = 0; i < VIEW_COUNT; ++i) {
        if (view_state->live_front[i].value_id == id) {
            ++generation;
            return;
        }
    }
}

static uint8_t dim_status_led(uint8_t channel) {
    return (channel * LIVE_FRONT_PERCENT + 50) / 100;
}

void button_views_apply_leds(uint8_t page, panel_page *frame) {
    button_views_select(page);
    if (!view_state || loaded_page != page) return;
    for (unsigned i = 0; i < VIEW_COUNT; ++i) {
        const button_view *entry = &view_state->active[i];
        const live_front_rule *rule = &view_state->live_front[i];
        panel_button_config *button = &frame->buttons[i + VIEW_FIRST_BUTTON - 1];
        if (entry->type && rule->value_id) {
            const char *value = button_value(rule->value_id);
            button->front = value && !strcmp(value, rule->value) ?
                (panel_rgb){dim_status_led(rule->color.red), dim_status_led(rule->color.green),
                            dim_status_led(rule->color.blue)} : (panel_rgb){0};
        } else if (context_wire) {
            button->front = entry->type ? entry->color : (panel_rgb){0};
        } else if (view_state->toggle_mask & (1u << i)) {
            button->front = view_state->front[i];
            button->rear = view_state->rear[i];
        }
    }
}

const button_view *button_views_get(unsigned button) {
    static const button_view fallback;
    static button_view highlighted[VIEW_COUNT];
    panel_rgb pulse;
    if (view_state && button >= VIEW_FIRST_BUTTON && button - VIEW_FIRST_BUTTON < VIEW_COUNT &&
        panel_core_screen_highlight(button, &pulse)) {
        button_view *view = &highlighted[button - VIEW_FIRST_BUTTON];
        *view = view_state->active[button - VIEW_FIRST_BUTTON];
        view->color = view->label_color = view->highlight = pulse;
        view->highlighted = true;
        return view;
    }
    return view_state && button >= VIEW_FIRST_BUTTON && button - VIEW_FIRST_BUTTON < VIEW_COUNT ?
        &view_state->active[button - VIEW_FIRST_BUTTON] : &fallback;
}

const uint8_t *button_views_objects(const button_view *view) {
    return view->objects;
}

// Reads the next free-layout object using the active button context.
bool button_views_next_object(const button_view *view, const uint8_t **cursor, view_object *object) {
    if (!*cursor || !button_view_format_read_object(cursor,view->objects_end,object,&live_values,NULL)) return false;
    if (view->mirror_media) {
        object->x=VIEW_SCREEN_WIDTH-object->x-object->width;
        const unsigned horizontal = object->text_alignment & FONT_HORIZONTAL_MASK;
        if (horizontal==FONT_ALIGN_LEFT || horizontal==FONT_ALIGN_RIGHT)
            object->text_alignment ^= FONT_ALIGN_LEFT ^ FONT_ALIGN_RIGHT;
    }
    // Only legacy static faces rely on asset substitution. A media map already chose its icon.
    if (room_link_status && !object->value_id && object->type==VIEW_OBJECT_ICON && object->asset==room_link_icon &&
            media_group_member_state(room_link_status,room_link_index)=='1')
        object->asset=room_unlink_icon;
    return true;
}

// Validates a layout and rejects toggles assigned to navigation buttons.
bool button_views_validate_design(const uint8_t *wire, size_t size, uint8_t page,
                                  const panel_page *settings, uint32_t *references) {
    button_view_toggle_meta meta;
    if (!decode_views(wire, size, NULL, NULL, NULL, references, &meta) || button_view_format_page(wire) != page) return false;
    for (unsigned i = 0; i < VIEW_COUNT; ++i)
        if ((meta.mask & (1u << i)) && (settings->buttons[i + VIEW_FIRST_BUTTON - 1].flags & 3))
            return false;
    return true;
}

void button_views_design_changed(void) {
    playing_favorite.status=0;
    playback_prediction.status = 0;
    loaded_page = 0;
    if (!view_state) return;
    view_state->initialized = 0;
    for (unsigned page = 0; page < PANEL_MAX_PAGES; ++page)
        for (unsigned i = 0; i < VIEW_COUNT; ++i) {
            free(view_state->live_values[page][i]);
            view_state->live_values[page][i] = NULL;
        }
}

// Validates and stores a legacy button layout and refreshes the cached state.
esp_err_t button_views_save(const uint8_t *wire, size_t size, uint8_t page_count) {
    if (panel_design_active()) return ESP_ERR_INVALID_STATE;
    uint32_t references = 0;
    if (!decode_views(wire, size, NULL, NULL, NULL, &references, NULL)) return ESP_ERR_INVALID_ARG;
    const uint8_t page = button_view_format_page(wire);
    if (!page || page > page_count) return ESP_ERR_INVALID_ARG;
    if (!store_ready || !view_state) return ESP_ERR_INVALID_STATE;
    button_view_toggle_meta meta;
    decode_views(wire, size, NULL, NULL, NULL, NULL, &meta);
    for (unsigned i = 0; i < VIEW_COUNT; ++i)
        if ((meta.mask & (1u << i)) &&
                (panel_core_config()->pages[page - 1].buttons[i + VIEW_FIRST_BUTTON - 1].flags & 3))
            return ESP_ERR_INVALID_ARG;
    esp_err_t error = button_assets_prepare(page, references);
    if (error != ESP_OK) return error;
    nvs_handle_t handle;
    error = nvs_open_from_partition(VIEW_STORE_LABEL, "views", NVS_READWRITE, &handle);
    if (error != ESP_OK) return error;
    char key[8];
    view_key(key, page);
    error = nvs_set_blob(handle, key, wire, size);
    if (error == ESP_OK) error = nvs_commit(handle);
    nvs_close(handle);
    if (error == ESP_OK) {
        char **values = view_state->live_values[page - 1];
        for (unsigned i = 0; i < VIEW_COUNT; ++i) {
            free(values[i]);
            values[i] = NULL;
        }
        view_state->initialized &= ~(UINT64_C(1) << (page - 1));
        if (loaded_page == page) loaded_page = 0;
        button_assets_prune(page, references);
    }
    return error;
}

// Applies a direct text value through the existing partial display update.
esp_err_t button_views_live_value(uint8_t page, uint8_t button, const uint8_t *wire, size_t size) {
    if (!view_state) return ESP_ERR_INVALID_STATE;
    if (!page || page > PANEL_MAX_PAGES || button < VIEW_FIRST_BUTTON ||
            button - VIEW_FIRST_BUTTON >= VIEW_COUNT)
        return ESP_ERR_INVALID_ARG;

    const unsigned index = button - VIEW_FIRST_BUTTON;
    bool on;
    if (button_views_state(page, button, &on) == ESP_OK) return ESP_ERR_INVALID_ARG;
    button_view *view = loaded_page && !context_wire && page == loaded_sources[index / 2] ? &view_state->active[index] : NULL;
    if (view ? (view->type != VIEW_TEXT && view->type != VIEW_TEXT_LABEL) : !page_has_text(page, index))
        return ESP_ERR_INVALID_ARG;
    char value[VIEW_TEXT_BYTES + 1];
    if (!button_view_format_live_text(wire, size, value)) return ESP_ERR_INVALID_ARG;

    char **saved = &view_state->live_values[page - 1][index];
    const char *previous = view ? view->text : *saved;
    if (previous && strcmp(value, previous) == 0) return ESP_OK;
    char *cache = *saved;
    if (!cache) {
        cache = heap_caps_malloc_prefer(sizeof(value), 2,
                                       MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT, MALLOC_CAP_8BIT);
    }
    if (!cache) return ESP_ERR_NO_MEM;
    const esp_err_t error = view ? hardware_draw_button_value(page, button, value) : ESP_OK;
    if (error == ESP_OK) {
        strlcpy(cache, value, sizeof(value));
        if (view) strlcpy(view->text, value, sizeof(view->text));
        if (!*saved)
            ESP_LOGI("views", "Live value P%02u button %u allocated in %s", page, button,
                     esp_ptr_external_ram(cache) ? "PSRAM" : "internal RAM");
        *saved = cache;
    } else {
        if (!*saved) free(cache);
        ++generation; // Restore the previous value if a write failed partway.
    }
    return error;
}

void button_views_highlight_changed(void) { ++generation; }
void button_views_highlight_object(const button_view *view, view_object *object) {
    if (!view->highlighted || (object->type != VIEW_OBJECT_TEXT && object->type != VIEW_OBJECT_ICON)) return;
    object->color = view->highlight;
    object->highlighted = true;
    if (object->text_icon.position) object->text_icon.color = view->highlight;
}
