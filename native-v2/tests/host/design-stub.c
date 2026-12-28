#include "panel_design.h"
#include "main_views.h"
#include "panel_incidents.h"
uint32_t panel_design_token(void) { return 0; }
bool panel_design_active(void) { return false; }
const uint8_t *panel_design_main_image(uint16_t id, size_t *size) {
    (void)id;
    *size = 0;
    return NULL;
}
const uint8_t *panel_design_favorite_art(unsigned index, unsigned *edge) {
    (void)index;
    *edge=0;
    return NULL;
}
uint8_t test_start_page = 1;
uint8_t panel_design_start_page(void) { return test_start_page; }
const uint8_t *test_device_list;
size_t test_device_list_size;
static const uint8_t links[16]={2,7};
const uint8_t *test_incidents;
uint8_t panel_design_page_parts(uint8_t page) { (void)page; return 0; }

const uint8_t *test_status_lights;
const uint8_t *test_screen_actions;
size_t test_screen_actions_size = DESIGN_SCREEN_LED_BYTES;

const uint8_t *panel_design_record(uint8_t kind, uint8_t page, uint8_t id, size_t *size) {
    (void)id;
    if (test_status_lights && kind==DESIGN_STATUS_LIGHTS && page==2) {
        *size=38;
        return test_status_lights;
    }
    if (test_screen_actions && kind==DESIGN_SCREEN_ACTIONS && page==2) {
        *size=test_screen_actions_size;
        return test_screen_actions;
    }
    if (test_incidents && kind==DESIGN_INCIDENTS && page==2) {
        *size=INCIDENT_CONFIG_SIZE;
        return test_incidents;
    }
    if (test_device_list && kind==DESIGN_DEVICE_LIST && page==2) {
        *size=test_device_list_size;
        return test_device_list;
    }
    if (test_device_list && kind==DESIGN_DEVICE_LINKS && page==1) {
        *size=sizeof(links);
        return links;
    }
    *size=0;
    return NULL;
}

esp_err_t panel_design_save_levels(const panel_config *config, bool auto_dim) {
    (void)config; (void)auto_dim; return ESP_ERR_INVALID_STATE;
}

bool panel_design_custom_icon_valid(unsigned icon) { (void)icon; return false; }

__attribute__((weak)) void main_views_show(uint8_t alternate) { (void)alternate; }
__attribute__((weak)) void main_views_show_context(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level) {
    (void)view; (void)size; (void)name; (void)status; (void)level;
}
__attribute__((weak)) void main_views_show_group(const uint8_t *view,size_t size,const char *name,uint16_t status,uint8_t index) {
    (void)index;
    main_views_show_context(view,size,name,status,0);
}
__attribute__((weak)) uint8_t main_views_alternate(void) { return 0; }

__attribute__((weak)) void main_views_show_media(const uint8_t *view,size_t size,const device_list_entry *item) {
    main_views_show_context(view,size,item->name,item->status,item->level);
}

__attribute__((weak)) void main_views_show_lamp(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,uint16_t color,uint16_t temperature) {
    (void)color; (void)temperature;
    main_views_show_context(view,size,name,status,level);
}

__attribute__((weak)) void main_views_show_lamp_mode(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level,
                                                     uint16_t color,uint16_t temperature,uint16_t hue,uint16_t saturation) {
    (void)hue; (void)saturation;
    main_views_show_lamp(view,size,name,status,level,color,temperature);
}

__attribute__((weak)) void main_views_predict_lamp(unsigned mode,int direction,bool fine,uint32_t now) {
    (void)now;
    (void)fine;
    (void)mode; (void)direction;
}

__attribute__((weak)) void main_views_predict_cover(uint16_t id,int direction,uint32_t now) { (void)id; (void)direction; (void)now; }
__attribute__((weak)) void main_views_predict_media_volume(int direction,uint32_t now) { (void)direction; (void)now; }
__attribute__((weak)) void main_views_expire_adjustments(uint32_t now) { (void)now; }
__attribute__((weak)) void main_views_predict_heat(const device_list_entry *item,int direction,uint32_t now) {
    (void)item; (void)direction; (void)now;
}
__attribute__((weak)) void main_views_show_heat(const uint8_t *view,size_t size,const device_list_entry *item) {
    main_views_show_context(view,size,NULL,item->status,item->level);
}

__attribute__((weak)) void main_views_show_favorite(const uint8_t *view,size_t size,const char *name,unsigned image,uint8_t index,uint8_t count) {
    (void)image; (void)index; (void)count;
    main_views_show_context(view,size,name,0,0);
}
