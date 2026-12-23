#pragma once
#include "esp_err.h"
#include "panel_model.h"
#include "shared_values.h"
#include "device_list.h"
#include "ring_meter.h"

enum { MAIN_VIEW_MAX = 64, MAIN_WIRE_MAX = 8192, MAIN_TEXT_MAX = 96, MAIN_TEXT_UNDERLINE_FLAG = 0x10, MAIN_UNDERLINE_COLOR_FLAG = 0x2000, MAIN_CLOCK_VALUE_TYPE = 6, MAIN_RAIN_CHART_TYPE = 7 };
enum { MAIN_OVERLAY_RECT = 240 };
enum { MAIN_UNDERLINE_SPAN_FLAG = 0x1000 };
enum { MAIN_CHART_BARS = 0, MAIN_CHART_RANGE = 1, MAIN_CHART_POSITION = 2, MAIN_CHART_LAMP_DIM, MAIN_CHART_LAMP_HUE,
       MAIN_CHART_LAMP_TINT, MAIN_CHART_LAMP_SATURATION, MAIN_CHART_LAMP_SWATCH, MAIN_CHART_LAMP_BACKGROUND, MAIN_CHART_VOLUME_WAVES, MAIN_CHART_LEVEL_FILL, MAIN_CHART_DAY_BARS,
       MAIN_CHART_DAY_MARKER, MAIN_CHART_RING, MAIN_CHART_GOAL_RING };
typedef struct {
    uint16_t text_fit;
    uint8_t font_family;
    uint8_t id, type, text_alignment, audio_title;
    uint16_t icon, value_id, color_value_id;
    bool underline, has_underline_color, clock_blink;
    uint16_t x, y, width, height, size;
    uint16_t underline_x, underline_y, underline_width;
    panel_rgb color, underline_color;
    union { shared_text_icon text_icon; ring_style ring; };
    char text[SHARED_LIVE_TEXT_BYTES + 1];
} main_object;

esp_err_t main_views_init(void);
esp_err_t main_views_save(const uint8_t *wire, size_t size, uint8_t pages);
size_t main_views_read(uint8_t page, uint8_t *wire);
unsigned main_views_select(uint8_t page);
unsigned main_views_view_generation(void);
void main_views_show(uint8_t alternate);
void main_views_show_context(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level);
void main_views_show_media_overview(const device_list_view *shell,const device_list_view *cards,
    const uint16_t *group_values,unsigned slots,unsigned sheet,unsigned sheets,const char *name);
unsigned main_views_favorite_request(void);
const uint8_t *main_views_artwork(unsigned *edge, unsigned *top);
void main_views_show_favorite(const uint8_t *view,size_t size,const char *name,unsigned image,uint8_t index,uint8_t count);
void main_views_show_group(const uint8_t *view,size_t size,const char *name,uint16_t status,uint8_t index);
void main_views_predict_lamp(unsigned mode, int direction, bool fine, uint32_t now);
void main_views_predict_cover(uint16_t id,int direction,uint32_t now);
void main_views_predict_media_volume(int direction,uint32_t now);
void main_views_predict_heat(const device_list_entry *item,int direction,uint32_t now);
void main_views_show_heat(const uint8_t *view,size_t size,const device_list_entry *item);
void main_views_confirm_adjustment(uint16_t id);
void main_views_expire_adjustments(uint32_t now);
void main_views_show_lamp_mode(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,
                               uint16_t color,uint16_t temperature,uint16_t hue,uint16_t saturation);
bool main_views_group_level_changed(uint16_t value_id);
void main_views_set_media_group(unsigned anchor);
void main_views_show_media(const uint8_t *view,size_t size,const device_list_entry *item);
void main_views_show_lamp(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,uint16_t color,uint16_t temperature);
uint8_t main_views_alternate(void);
bool main_views_active(void);
panel_rgb main_views_background(void);
unsigned main_views_count(void);
bool main_views_object(unsigned index, main_object *object);
esp_err_t main_views_update(const uint8_t *wire, size_t size, uint8_t pages);

bool main_views_validate_design(const uint8_t *wire, size_t size, uint8_t page,
                                uint8_t page_count, uint32_t *references);
void main_views_design_changed(void);
