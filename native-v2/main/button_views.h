#pragma once
#include "esp_err.h"
#include "panel_model.h"
#include "button_assets.h"
#include "shared_values.h"
#include "device_list.h"

enum {
    VIEW_TEXT = 1, VIEW_ICON, VIEW_ICON_LABEL, VIEW_TEXT_LABEL, VIEW_FREE,
    VIEW_FIRST_BUTTON = 3, VIEW_LEGACY_COUNT = 6, VIEW_COUNT = PANEL_BUTTON_COUNT - 2, VIEW_LEGACY_WIRE_MAX = 4096, VIEW_WIRE_MAX = 8192,
    VIEW_LABEL_SIZE = 20, VIEW_HEIGHT = 72, VIEW_LABELED_HEIGHT = 50,
    VIEW_SCREEN_WIDTH = 160, VIEW_SCREEN_HEIGHT = 80,
    VIEW_OBJECT_TEXT = 1, VIEW_OBJECT_ICON, VIEW_OBJECT_IMAGE, VIEW_OBJECT_BOUND_TEXT, VIEW_OBJECT_MEDIA_MAP,
};


typedef struct {
    uint8_t type, size, icon;
    panel_rgb color, label_color;
    char text[49], label[49];
    const uint8_t *objects, *objects_end;
    uint8_t object_count;
    bool highlighted, label_bottom, mirror_media;
    panel_rgb highlight;
} button_view;

typedef struct {
    uint16_t text_fit;
    uint8_t font_family;
    uint8_t type, text_alignment;
    uint16_t asset, value_id, color_value_id;
    shared_text_icon text_icon;
    uint16_t x, y, width, height, size;
    panel_rgb color;
    bool highlighted;
    char text[49];
} view_object;

esp_err_t button_views_init(bool cleanup);
unsigned button_views_select(uint8_t page);
void button_views_show_context(const uint8_t *wire,size_t size,uint16_t hidden,uint16_t status,
        uint8_t selection,int favorite);
void button_views_show_media_group(const device_list_view *view,uint16_t hidden,uint16_t status,
    unsigned more,unsigned link);
void button_views_show_room_link(const device_list_view *view,uint16_t status,unsigned index);
void button_views_show_media_overview(const device_list_view *shell,const device_list_view *cards,
    const uint8_t *keys,unsigned slots);
bool button_views_favorite_selected(void);
const button_view *button_views_get(unsigned button);
const uint8_t *button_views_objects(const button_view *view);
bool button_views_next_object(const button_view *view, const uint8_t **cursor, view_object *object);
esp_err_t button_views_save(const uint8_t *wire, size_t size, uint8_t page_count);
size_t button_views_read(uint8_t page, uint8_t wire[VIEW_WIRE_MAX]);
esp_err_t button_views_live_value(uint8_t page, uint8_t button, const uint8_t *wire, size_t size);

// Toggle state is volatile; Homey can synchronize it after each reconnect.
esp_err_t button_views_state(uint8_t page, uint8_t button, bool *on);
esp_err_t button_views_set_state(uint8_t page, uint8_t button, bool on);
void button_views_apply_leds(uint8_t page, panel_page *frame);
bool button_views_states(uint8_t page, uint16_t *mask, uint16_t *on);
bool button_views_sync_states(uint8_t page, uint16_t mask, uint16_t on);

bool button_views_validate_design(const uint8_t *wire, size_t size, uint8_t page,
                                  const panel_page *settings, uint32_t *references);
void button_views_design_changed(void);

void button_views_predict_playback(bool start_favorite,uint32_t now);
void button_views_confirm_playback(uint16_t status);
void button_views_expire_playback(uint32_t now);
void button_views_shared_value_changed(uint16_t id);
void button_views_highlight_changed(void);
void button_views_highlight_object(const button_view *view, view_object *object);
