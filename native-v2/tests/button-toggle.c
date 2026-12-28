#include "button_view_format.h"
#include "panel_design.h"
#include "font_fit.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

unsigned texture_find_icon(const char *id) {
    static const struct { const char *id; _Bool colored; const char *svg; } icons[] = {
#include "studio_icon_vectors.inc"
    };
    for (unsigned i=0;i<sizeof(icons)/sizeof(*icons);++i)
        if (icons[i].id && !strcmp(icons[i].id,id)) return i;
    return 256;
}

#include "button_views.h"
#include "device_list.h"
#include "panel_core.h"
#include "panel_runtime.h"
#include "panel_incidents.h"
#include "startup_lights.h"
#include "led_probe.h"
#include "shared_values.h"
#include "esp_partition.h"
#include "nvs.h"

typedef struct { uint8_t data[8192]; size_t size; } blob;
static blob blobs[3][PANEL_MAX_PAGES+1];
static uint8_t *saved_design;
static size_t saved_design_size;
static blob saved_levels;
static uint8_t files_marker;
int64_t esp_timer_get_time(void) { return 0; }
static panel_page last_leds;

// Expose the last LED driver frame to the firmware integration harness.
const panel_page *test_led_frame(void) { return &last_leds; }
static unsigned blackouts, led_frames, main_backlight, mini_backlight;
static unsigned actions, last_action, singles, doubles, triples;
#ifdef TEST_DEVICE_LIST
static uint8_t test_alternate;
void main_views_show(uint8_t alternate) { test_alternate=alternate; }
uint8_t main_views_alternate(void) { return test_alternate; }
#endif
static uint32_t prepared_assets;
void panel_temperature_tick(uint32_t now) { (void)now; }
void ambient_light_tick(uint32_t now) { (void)now; }
static unsigned ambient_scale = 100;
unsigned ambient_light_scale(void) { return ambient_scale; }
void *heap_caps_calloc(size_t count,size_t size,unsigned caps) { (void)caps; return calloc(count,size); }
// Reports the simulated main display at connector 0.
int hardware_main_display_slot(void) { return 0; }

__attribute__((weak)) bool panel_http_send(const char *path,const void *data,size_t size) { (void)path;(void)data;(void)size;return true; }
void *heap_caps_malloc(size_t size, unsigned capabilities) { (void)capabilities; return malloc(size); }
// Track allocations during selection without counting setup or placement.
unsigned test_preferred_allocations;
void *heap_caps_malloc_prefer(size_t size, size_t count, ...) {
    (void)count;
    ++test_preferred_allocations;
    return malloc(size);
}
void *heap_caps_calloc_prefer(size_t count, size_t size, size_t choices, ...) { (void)choices; return calloc(count,size); }
const char *esp_err_to_name(esp_err_t error) { (void)error; return "host"; }
esp_err_t esp_partition_register_external(const void *a, size_t b, size_t c, const char *d, int e, int f, const esp_partition_t **p) {
    (void)a;(void)b;(void)c;(void)d;(void)e;(void)f; static esp_partition_t part; *p=&part; return ESP_OK;
}
esp_err_t nvs_flash_init_partition_ptr(const esp_partition_t *p) { (void)p; return ESP_OK; }
esp_err_t nvs_open_from_partition(const char *p,const char *space,int mode,nvs_handle_t *h) {
    if (!strcmp(space, "notifications")) return ESP_ERR_NVS_NOT_FOUND;
    (void)mode; *h=!strcmp(p,"bp_design") ? 3 : strcmp(space,"views") ? 1 : strcmp(p,"bp_main") ? 0 : 2; return ESP_OK;
}
static blob *entry(nvs_handle_t h,const char *key) { return &blobs[h][h == 1 ? 0 : atoi(key+1)]; }
esp_err_t nvs_get_blob(nvs_handle_t h,const char *key,void *data,size_t *size) {
    if (h == 3 && !strcmp(key,"levels")) {
        if (!saved_levels.size) return ESP_ERR_NVS_NOT_FOUND;
        assert(*size >= saved_levels.size);
        *size = saved_levels.size;
        if (data) memcpy(data,saved_levels.data,*size);
        return ESP_OK;
    }
    if (h == 3) {
        if (!saved_design) return ESP_ERR_NVS_NOT_FOUND;
        if (data) { assert(*size >= saved_design_size); memcpy(data,saved_design,saved_design_size); }
        *size = saved_design_size;
        return ESP_OK;
    }
    blob *b=entry(h,key); if (!b->size) return ESP_ERR_NVS_NOT_FOUND;
    assert(*size>=b->size); *size=b->size; memcpy(data,b->data,b->size); return ESP_OK;
}
esp_err_t nvs_set_blob(nvs_handle_t h,const char *key,const void *data,size_t size) {
    if (h == 3 && !strcmp(key,"levels")) {
        assert(size <= sizeof(saved_levels.data));
        saved_levels.size = size;
        memcpy(saved_levels.data,data,size);
        return ESP_OK;
    }
    if (h == 3) {
        free(saved_design);
        saved_design = malloc(size);
        assert(saved_design);
        memcpy(saved_design,data,size);
        saved_design_size = size;
        return ESP_OK;
    }
    blob *b=entry(h,key); assert(size<=sizeof(b->data)); memcpy(b->data,data,size); b->size=size; return ESP_OK;
}
esp_err_t nvs_commit(nvs_handle_t h) { (void)h; return ESP_OK; }
void nvs_close(nvs_handle_t h) { (void)h; }
esp_err_t nvs_get_u8(nvs_handle_t h,const char *key,uint8_t *out) {
    if (h != 3 || strcmp(key,"files") || !files_marker) return ESP_ERR_NVS_NOT_FOUND;
    *out = files_marker;
    return ESP_OK;
}
esp_err_t nvs_set_u8(nvs_handle_t h,const char *key,uint8_t value) {
    if (h == 3 && !strcmp(key,"files")) files_marker = value;
    return ESP_OK;
}
unsigned texture_icon_count(void) {
    static const struct { const char *id; bool colored; const char *svg; } icons[] = {
#include "studio_icon_vectors.inc"
    };
    return sizeof(icons) / sizeof(icons[0]);
}
bool texture_icon_valid(unsigned icon) {
    return icon < texture_icon_count() || panel_design_custom_icon_valid(icon);
}
void texture_clear_custom(void) {}
esp_err_t button_assets_init(void) { return ESP_OK; }
esp_err_t button_assets_prepare(uint8_t page,uint32_t refs) { (void)page; prepared_assets=refs; return ESP_OK; }
void button_assets_prune(uint8_t page,uint32_t refs) { (void)page;(void)refs; }
esp_err_t hardware_draw_button_value(unsigned p,unsigned b,const char *s) { (void)p;(void)b;(void)s; return ESP_OK; }
esp_err_t hardware_set_backlight(bool main,unsigned value) {
    if (main) main_backlight=value;
    else mini_backlight=value;
    return ESP_OK;
}
esp_err_t led_probe_blackout(void) {
    ++blackouts;
    return ESP_OK;
}
esp_err_t led_probe_render(const panel_page *page,panel_rgb pulse,const uint8_t flash[PANEL_BUTTON_COUNT],const panel_rgb *rear) {
    (void)pulse;(void)rear;
    // Toggle LEDs must show their configured state immediately.
    assert(flash[2]==0);
    last_leds=*page;
    ++led_frames;
    return ESP_OK;
}
static void emit(uint8_t page,uint8_t button,uint8_t kind,uint8_t context) {
    (void)context;
    (void)page;(void)button;
    if (kind==PANEL_SINGLE) ++singles;
    if (kind==PANEL_DOUBLE) ++doubles;
    if (kind==PANEL_TRIPLE) ++triples;
    if (kind==PANEL_ON || kind==PANEL_OFF) { ++actions; last_action=kind; }
}
static blob load(const char *dir,const char *name) {
    char file[1024]; snprintf(file,sizeof(file),"%s/%s",dir,name);
    FILE *f=fopen(file,"rb"); assert(f); blob b={0}; b.size=fread(b.data,1,sizeof(b.data),f); fclose(f); return b;
}
static void check_state(unsigned page,unsigned button,bool expected) {
    bool on=!expected; assert(button_views_state(page,button,&on)==ESP_OK); assert(on==expected);
}
#ifdef TEST_DEVICE_LIST
extern uint8_t test_start_page;
extern const uint8_t *test_device_list;
extern size_t test_device_list_size;
#include "status_lights.h"
extern const uint8_t *test_status_lights;
extern const uint8_t *test_screen_actions;
extern const uint8_t *test_incidents;
extern size_t test_screen_actions_size;
static void set_overview_status(uint16_t id, const char *text) {
    uint8_t wire[3+1+48] = {0,id & 255,id >> 8,strlen(text)};
    const bool wide = id > 255;
    const size_t header = wide ? 4 : 2;
    assert(strlen(text)<=48);
    if (!wide) {
        wire[0]=id;
        wire[1]=strlen(text);
    }
    memcpy(wire+header,text,strlen(text));
    bool changed;
    assert(shared_value_set(wire,header+strlen(text),&changed)==ESP_OK && changed);
    button_views_shared_value_changed(id);
}

static char context_name[97];
static unsigned context_status, context_level, context_view, context_events, selected_context;

void main_views_set_media_group(unsigned anchor) {(void)anchor;}
void main_views_show_media_overview(const device_list_view *shell,const device_list_view *cards,
    const uint16_t *groups,unsigned slots,unsigned sheet,unsigned sheets,const char *name) {
    (void)shell;(void)cards;(void)groups;(void)slots;(void)sheet;(void)sheets;(void)name;
}
void main_views_show_context(const uint8_t *view,size_t size,const char *name,uint16_t status,uint16_t level) {
    assert(view && size>=6);
    snprintf(context_name,sizeof(context_name),"%s",name?name:"");
    context_status=status;
    context_level=level;
    ++context_view;
}

static void context_emit(uint8_t page,uint8_t button,uint8_t kind,uint8_t context) {
    if (kind!=PANEL_SINGLE) return;
    selected_context=context;
    assert(selected_context>=101 && (page&31)==2 && (button&15)==5);
    ++context_events;
}

static void tap_key(uint8_t key,uint32_t now,panel_input_emit receive) {
    hardware_button_edge edge={.number=key,.ms=now,.down=true};
    panel_core_edge(&edge,receive);
    edge.down=false;
    edge.ms+=25;
    panel_core_edge(&edge,receive);
    panel_core_tick(now+500,receive);
}

static unsigned shutter_events[12], shutter_count;

// Record physical button and event pairs to detect extra endpoint taps on release.
static void capture_shutter(uint8_t page,uint8_t button,uint8_t kind,uint16_t index) {
    assert(page==2 && index==0 && shutter_count<12);
    shutter_events[shutter_count++]=100*button+kind;
}

static void tap_device_key(uint8_t key,uint32_t now) {
    tap_key(key,now,context_emit);
}

#endif

static unsigned module_bars = PANEL_SLOT_COUNT - 1;

// Sets the visible button module inventory for PIN integration tests.
void test_module_bars(unsigned count) { module_bars = count; }

bp_module_type hardware_module_type(unsigned slot) {
    return slot == 0 ? BP_DISPLAY_V2 : slot <= module_bars ? BP_BAR : BP_UNKNOWN;
}

static void check_unconfigured_lights(void) {
    assert(!panel_core_has_config());
    panel_core_tick(0, emit);
    assert(led_frames == 0 && mini_backlight == 0);
    panel_core_finish_startup();

    const panel_rgb off = {0};
    for (unsigned wifi_setup = 0; wifi_setup < 2; ++wifi_setup) {
        panel_core_set_wifi_setup(wifi_setup != 0);
        panel_core_tick(wifi_setup + 1, emit);
        assert(led_frames == wifi_setup + 1);
        for (unsigned button = 0; button < PANEL_BUTTON_COUNT; ++button) {
            assert(memcmp(&last_leds.buttons[button].front, &off, sizeof(off)) == 0);
            assert(memcmp(&last_leds.buttons[button].rear, &off, sizeof(off)) == 0);
            assert(!(last_leds.buttons[button].flags & (PANEL_FLASH_FRONT | PANEL_FLASH_REAR)));
        }
        if (wifi_setup) assert(mini_backlight == 0);
    }
    puts("Unconfigured front and rear LEDs remain dark, including during Wi-Fi setup: OK");
}

static bool lit(panel_rgb color) {
    return color.red || color.green || color.blue;
}

static void check_startup_lights(void) {
    panel_page target = {.front_percent = 80, .rear_percent = 50};
    panel_page frame;
    target.buttons[0].front = (panel_rgb){20, 128, 64};
    assert(!startup_lights_frame(&target, 0, 300, &frame));
    assert(startup_lights_frame(&target, 0xff, 60, &frame));
    assert(frame.front_percent == 30 && frame.rear_percent == 22);
    assert(lit(frame.buttons[0].front) && !lit(frame.buttons[0].rear));
    assert(startup_lights_frame(&target, 0xff, 350, &frame));
    assert(lit(frame.buttons[0].rear));
    assert(lit(frame.buttons[3].front) && !lit(frame.buttons[2].front));
    // With only two non-adjacent modules, the gap does not delay the wave.
    assert(startup_lights_frame(&target, 0xc3, 350, &frame));
    assert(lit(frame.buttons[7].front) && !lit(frame.buttons[6].front));
    // All six modules fit into the same animation, including the last halo.
    const uint16_t all_buttons = (1u << PANEL_BUTTON_COUNT) - 1;
    assert(startup_lights_frame(&target, all_buttons, 1500, &frame));
    assert(lit(frame.buttons[PANEL_BUTTON_COUNT - 2].rear));
    assert(startup_lights_frame(&target, all_buttons, 1999, &frame));
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b)
        assert(!lit(frame.buttons[b].front) && !lit(frame.buttons[b].rear));
    assert(startup_lights_frame(&target, all_buttons, 2400, &frame));
    assert(frame.buttons[0].front.red == 255 && frame.buttons[0].rear.green == 185);
    assert(startup_lights_frame(&target, all_buttons, 2700, &frame));
    assert(frame.front_percent > 30 && frame.buttons[0].front.red < 255);
    assert(!startup_lights_frame(&target, all_buttons, STARTUP_LIGHTS_MS, &frame));

    // The supervisor cancels on input, and natural completion restores the
    // black frame of an unconfigured panel before its first page is ready.
    panel_core_startup_lights(3250);
    panel_core_tick(249, emit);
    assert(led_frames == 0 && mini_backlight == 0);
    panel_core_tick(450, emit);
    assert(led_frames == 1 && lit(last_leds.buttons[0].front));
    panel_core_cancel_startup_lights();
    panel_core_tick(451, emit);
    assert(led_frames == 1 && blackouts == 1);
    panel_core_startup_lights(4250);
    panel_core_tick(3650, emit);
    assert(led_frames == 2 && lit(last_leds.buttons[0].rear));
    panel_core_tick(4250, emit);
    assert(led_frames == 3 && mini_backlight == 0);
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b)
        assert(!lit(last_leds.buttons[b].front) && !lit(last_leds.buttons[b].rear));
    panel_core_finish_startup();
    panel_core_tick(4270, emit);
    assert(led_frames == 4 && !lit(last_leds.buttons[0].front));
    puts("Startup lighting: serpentine order, sparse and full panels, fade, cancellation and blank-panel handoff: OK");
}

int main(int argc,char **argv) {
    const uint8_t emoji[] = "\027Demo: 🎅🏻 testdata";
    char title[VIEW_TEXT_BYTES+1];
    assert(button_view_format_live_text(emoji,sizeof(emoji)-1,title));
    assert(!strcmp(title,"Demo: 🎅🏻 testdata"));
    assert(argc==2); const char *dir=argv[1];
    assert(panel_core_init("test",35)==ESP_OK);
    assert(button_views_init(true)==ESP_OK);
    if (!strcmp(dir, "--unconfigured")) {
        check_unconfigured_lights();
        return 0;
    }
    if (!strcmp(dir, "--startup-lights")) {
        check_startup_lights();
        return 0;
    }
    panel_config config=*panel_core_config(); config.count=2;
    config.pages[1]=config.pages[0];
    config.pages[0].buttons[7].flags=PANEL_NEXT;
    config.pages[1].buttons[7].flags=PANEL_NEXT;
    assert(panel_core_save(&config,panel_config_size(&config))==ESP_OK);
    // Label orientation shares the size byte only on compact labelled faces.
    uint8_t labelled[]={1,1,VIEW_TEXT_LABEL,0x80|50,255,255,255,1,'X',255,255,255,1,'L',0,0,0,0,0};
    assert(button_views_save(labelled,sizeof(labelled),2)==ESP_OK);
    button_views_select(1);
    assert(button_views_get(3)->label_bottom && button_views_get(3)->size==50);
    labelled[3]=0x80|51;
    assert(button_views_save(labelled,sizeof(labelled),2)==ESP_ERR_INVALID_ARG);
    blob fonts=load(dir,"fonts.bin");
    assert(button_views_save(fonts.data,fonts.size,2)==ESP_OK);button_views_select(1);
    const button_view *font_view=button_views_get(3);assert(font_view && font_view->type==VIEW_FREE);
    const uint8_t *font_cursor=button_views_objects(font_view);view_object font_object;
    assert(button_views_next_object(font_view, &font_cursor,&font_object) && font_object.font_family==1 && font_object.size==18);
    assert(font_object.text_alignment==(FONT_ALIGN_CENTER|FONT_ALIGN_TOP));
    assert(button_views_next_object(font_view, &font_cursor,&font_object) && font_object.font_family==3 && font_object.size==32);
    for(size_t i=0;i<fonts.size;++i)assert(button_views_save(fonts.data,i,2)==ESP_ERR_INVALID_ARG);
    // A single card follows the actual side on sparse bars, retaining its text and icon dimensions.
    const blob selector=load(dir,"media-selector.bin");
    const device_list_view shell={.buttons=fonts.data,.button_size=fonts.size};
    const device_list_view card={.buttons=selector.data,.button_size=selector.size};
    const device_list_view cards[]={card,card};
    const uint8_t keys[]={5,6};
    button_views_show_media_overview(&shell,cards,keys,2);
    button_views_select(1);
    for(unsigned side=0;side<2;++side){
        const button_view *face=button_views_get(keys[side]);
        const uint8_t *cursor=button_views_objects(face);
        view_object part;
        assert(button_views_next_object(face,&cursor,&part) && part.x==(side?121:7) && part.width==32);
        assert(button_views_next_object(face,&cursor,&part) && part.x==(side?5:45) && part.size==23);
        assert(part.text_alignment==((side?FONT_ALIGN_RIGHT:FONT_ALIGN_LEFT)|FONT_ALIGN_BOTTOM) && !strcmp(part.text,"Sonos"));
    }
    button_views_show_context(NULL,0,0,0,0,-1);
    const blob many=load(dir,"many-objects.bin");
    assert(button_views_save(many.data,many.size,2)==ESP_OK);
    button_views_select(1);
    const button_view *many_view=button_views_get(3);
    assert(many_view && many_view->type==VIEW_FREE && many_view->object_count==255);
    const uint8_t *many_cursor=button_views_objects(many_view);
    view_object many_object;
    for (unsigned index=0; index<many_view->object_count; ++index)
        assert(button_views_next_object(many_view,&many_cursor,&many_object));
    assert(!strcmp(many_object.text,"255"));
    assert(button_views_save(many.data,many.size-1,2)==ESP_ERR_INVALID_ARG);
    blob p1=load(dir,"p1.bin"),p2=load(dir,"p2.bin"),legacy=load(dir,"legacy.bin"),large=load(dir,"large.bin");
    assert(button_views_save(legacy.data,legacy.size,2)==ESP_OK);
    button_views_select(1); bool on;
    assert(button_views_state(1,3,&on)==ESP_ERR_INVALID_ARG);
    assert(button_views_save(p1.data,p1.size,2)==ESP_OK);
    assert(button_views_save(p2.data,p2.size,2)==ESP_OK);
    uint8_t readback[VIEW_WIRE_MAX]; assert(button_views_read(1,readback)==p1.size);
    assert(memcmp(p1.data,readback,p1.size)==0);
    uint16_t mask, states;
    assert(button_views_states(1,&mask,&states) && mask==31 && states==2);
    panel_core_tick(1000,emit);
    assert(led_frames==0 && mini_backlight==0);
    assert(main_backlight==config.pages[0].main_percent);
    panel_core_finish_startup();
    panel_core_tick(1001,emit);
    assert(led_frames==1 && mini_backlight==config.pages[0].mini_percent);
    panel_core_set_sleep(true);
    panel_core_tick(1002,emit);
    panel_core_tick(1003,emit);
    assert(blackouts==1 && led_frames==1 && main_backlight==12 && mini_backlight==0);
    panel_core_set_sleep(false);
    panel_core_tick(1004,emit);
    assert(led_frames==2 && main_backlight==config.pages[0].main_percent &&
           mini_backlight==config.pages[0].mini_percent);
    for (unsigned button=3;button<=7;++button) {
        assert(button_views_get(button)->type==button-2);
        check_state(1,button,button==4);
    }
    assert(last_leds.buttons[2].front.green==0 && last_leds.buttons[2].rear.blue==0);
    assert(last_leds.buttons[3].front.green==255 && last_leds.buttons[3].rear.blue==255);
    // External synchronization is absolute and idempotent; no local action is emitted.
    unsigned generation=button_views_select(1);
    assert(button_views_set_state(1,3,true)==ESP_OK);
    panel_core_tick(1020,emit); check_state(1,3,true);
    assert(last_leds.buttons[2].front.green==255 && last_leds.buttons[2].rear.blue==255);
    assert(strcmp(button_views_get(3)->text,"AAN")==0);
    assert(button_views_select(1)>generation);
    generation=button_views_select(1);
    assert(button_views_set_state(1,3,true)==ESP_OK);
    assert(button_views_select(1)==generation && actions==0);
    assert(button_views_read(1,readback)==p1.size && memcmp(readback,p1.data,p1.size)==0);
    // A hidden-page update does not change the visible page or its generation.
    assert(button_views_set_state(2,5,true)==ESP_OK);
    assert(panel_core_page()==1 && button_views_select(1)==generation);
    panel_core_select(2); panel_core_tick(1040,emit); check_state(2,5,true);
    assert(last_leds.buttons[4].front.green==255);
    panel_core_select(1); panel_core_tick(1060,emit); check_state(1,3,true);
    // A single click only toggles after its recognition window, without waiting for Homey.
    hardware_button_edge edge={.number=3,.ms=1100,.down=true}; panel_core_edge(&edge,emit);
    assert(actions==0); check_state(1,3,true);
    edge.down=false; edge.ms=1150; panel_core_edge(&edge,emit);
    panel_core_tick(1450,emit); assert(actions==0);
    assert(last_leds.buttons[2].front.green==255);
    const unsigned frames_before_click = led_frames;
    panel_core_tick(1451,emit);
    assert(actions==1 && last_action==PANEL_OFF && singles==1); check_state(1,3,false);
    // Expiring the gesture updates the LED in the same supervisor tick.
    assert(led_frames==frames_before_click+1 && last_leds.buttons[2].front.green==0);
    // A double click sends its event and leaves both the state and LEDs untouched.
    edge.down=true; edge.ms=1600; panel_core_edge(&edge,emit);
    edge.down=false; edge.ms=1650; panel_core_edge(&edge,emit);
    edge.down=true; edge.ms=1700; panel_core_edge(&edge,emit);
    edge.down=false; edge.ms=1750; panel_core_edge(&edge,emit);
    panel_core_tick(2051,emit);
    assert(actions==1 && doubles==1 && singles==1); check_state(1,3,false);
    assert(last_leds.buttons[2].front.green==0 && last_leds.buttons[2].rear.blue==0);
    // Triple click is forwarded immediately at its third down, without a local toggle.
    for (unsigned i=0;i<3;++i) {
        edge.down=true; edge.ms=2200+100*i; panel_core_edge(&edge,emit);
        edge.down=false; edge.ms+=50; panel_core_edge(&edge,emit);
    }
    panel_core_tick(2800,emit);
    assert(actions==1 && triples==1 && singles==1 && doubles==1); check_state(1,3,false);
    // Homey can apply the result of a double/triple action without another local action.
    assert(button_views_set_state(1,3,true)==ESP_OK);
    panel_core_tick(2820,emit); check_state(1,3,true);
    assert(actions==1 && last_leds.buttons[2].front.green==255);
    assert(button_views_set_state(1,3,true)==ESP_OK && actions==1);
    // A pending single click stays associated with its original page.
    edge=(hardware_button_edge){.number=3,.ms=3000,.down=true}; panel_core_edge(&edge,emit);
    edge.down=false; edge.ms=3050; panel_core_edge(&edge,emit);
    panel_core_select(2); panel_core_tick(3351,emit);
    check_state(1,3,false); check_state(2,3,false);
    assert(actions==2 && singles==2);
    panel_core_select(1);
    // Navigation remains an ordinary action.
    edge=(hardware_button_edge){.number=8,.ms=3500,.down=true}; panel_core_edge(&edge,emit);
    assert(panel_core_page()==2 && actions==2);
    assert(button_views_set_state(1,8,true)==ESP_ERR_INVALID_ARG);
    // All five layouts select their on variants, including the free object payload.
    assert(!button_views_sync_states(1,0x0f,0x0f)); // Incomplete snapshot.
    assert(!button_views_sync_states(1,0x1f,0x20)); // Invalid bit outside the mask.
    assert(button_views_sync_states(1,0x1f,0x1f));
    panel_core_select(1); panel_core_tick(3600,emit);
    const uint8_t *cursor=button_views_objects(button_views_get(7)); view_object object;
    assert(button_views_next_object(button_views_get(7), &cursor,&object)); assert(strcmp(object.text,"AAN")==0);
    // Configuration rejects truncation, trailing bytes, bad mode/initial flag and nav/toggle overlap.
    for (size_t size=0;size<p1.size;++size) assert(button_views_save(p1.data,size,2)==ESP_ERR_INVALID_ARG);
    blob bad=p1; bad.data[bad.size++]=0; assert(button_views_save(bad.data,bad.size,2)==ESP_ERR_INVALID_ARG);
    bad=p1; bad.data[2]=2; assert(button_views_save(bad.data,bad.size,2)==ESP_ERR_INVALID_ARG);
    bad=p1; bad.data[3]=2; assert(button_views_save(bad.data,bad.size,2)==ESP_ERR_INVALID_ARG);
    config=*panel_core_config(); config.pages[0].buttons[2].flags=PANEL_NEXT;
    assert(panel_core_save(&config,panel_config_size(&config))==ESP_ERR_INVALID_ARG);
    assert(button_views_save(large.data,large.size,2)==ESP_ERR_INVALID_ARG); // 08 is navigation
    config=*panel_core_config(); config.pages[0].buttons[7].flags=0;
    assert(panel_core_save(&config,panel_config_size(&config))==ESP_OK);
    assert(button_views_save(large.data,large.size,2)==ESP_OK);
    button_views_select(1);
    assert(button_views_get(8)->type==VIEW_FREE);
    // Saving resets to configured initial states; live status never rewrites the saved payload.
    assert(button_views_save(p1.data,p1.size,2)==ESP_OK); check_state(1,3,false); check_state(1,4,true);
    assert(button_views_read(1,readback)==p1.size && memcmp(readback,p1.data,p1.size)==0);
    // Both off/on uploaded images must be retained by asset reference tracking.
    const uint8_t assets[]={2,1,1,0, 0,0,0,0,0,0, 5,1,3,0,0,16,16,0,255,255,255,128,
        0,255,0,0,0,0, 5,1,3,0,0,16,16,0,255,255,255,129, 0,0, 0,0, 0,0, 0,0, 0,0};
    assert(button_views_save(assets,sizeof(assets),2)==ESP_OK); assert(prepared_assets==3);
    assert(button_views_save(p1.data,p1.size,2)==ESP_OK);
    panel_core_select(2);panel_core_cancel_clicks();
    ambient_scale = 40;
    panel_core_apply_design_dim(true);
    panel_core_tick(15400,emit);
    const panel_page before_setup = last_leds;
    const unsigned before_setup_backlight = mini_backlight;
    const unsigned before_setup_main = main_backlight;
    assert(before_setup_backlight < 100);
    panel_core_set_wifi_setup(true);
    panel_core_tick(15401,emit);
    assert(mini_backlight == 100 && main_backlight == before_setup_main);
    const panel_rgb wifi_blue = PANEL_WIFI_SETUP_BLUE;
    for (unsigned i = 0; i < PANEL_BUTTON_COUNT; ++i) {
        assert(memcmp(&last_leds.buttons[i].front, &wifi_blue, sizeof wifi_blue) == 0);
        assert(memcmp(&last_leds.buttons[i].rear, &wifi_blue, sizeof wifi_blue) == 0);
    }
    assert(panel_core_page() == 2);
    panel_core_set_wifi_setup(false);
    panel_core_tick(15402,emit);
    assert(mini_backlight == before_setup_backlight);
    assert(memcmp(&last_leds, &before_setup, sizeof before_setup) == 0);
#ifdef TEST_DEVICE_LIST
    blob device_list_record=load(dir,"device-list.bin");
    test_device_list=device_list_record.data;
    test_device_list_size=device_list_record.size;
    panel_core_apply_design(&config,panel_config_size(&config));
    panel_core_select(1);
    panel_core_select(2);
    assert(context_view==1 && !context_name[0]);
    test_start_page = 2;
    assert(panel_core_at_home());
    tap_device_key(1,16000); // Left wraps from the first sheet to the last.
    assert(!panel_core_at_home());
    tap_device_key(3,16500);
    assert(!panel_core_at_home());
    assert(strcmp(context_name,"Lamp 9")==0);
    test_start_page = 1;
    tap_device_key(8,17000);
    tap_device_key(2,17500); // Right wraps back to the first sheet.
    tap_device_key(7,18000); // The lower Next key still works.
    tap_device_key(1,18500);
    tap_device_key(3,19000);
    assert(strcmp(context_name,"Lamp 1")==0 && context_status && !context_level);
    assert(button_views_get(4)->type==0);
    tap_device_key(5,20000);
    assert(context_events==0);
    tap_device_key(8,21000);
    tap_device_key(2,22000);
    tap_device_key(5,23000);
    assert(strcmp(context_name,"Lamp 7")==0 && context_status && context_level);
    tap_device_key(5,24000);
    assert(context_events==1 && selected_context==107);
    tap_device_key(8,25000);
    tap_device_key(5,26000);
    assert(strcmp(context_name,"Lamp 7")==0); // Back restored overview sheet two.
    tap_device_key(8,27000);
    tap_device_key(8,28000);
    assert(panel_core_page()==1);
    tap_device_key(1,29000);
    assert(panel_core_page()==2 && strcmp(context_name,"Lamp 7")==0);
    tap_device_key(8,30000);
    assert(panel_core_page()==1); // Direct entry returns to its origin.
    test_device_list=NULL;
    for (unsigned media=0;media<2;++media) {
        blob legacy=load(dir,media?"media-legacy.bin":"lamp-legacy.bin");
        blob compiled=load(dir,media?"media-leds.bin":"lamp-leds.bin");
        device_list list;
        device_list_view overview;
        device_list_entry first,last;
        assert(device_list_open(&list,legacy.data,legacy.size,2,config.count));
        assert(device_list_view_at(&list,device_list_detail_count(&list),&overview) && overview.buttons[0]==1);
        assert(device_list_open(&list,compiled.data,compiled.size,2,config.count));
        assert(device_list_view_at(&list,device_list_detail_count(&list),&overview) && overview.buttons[0]==3);
        assert(button_views_validate_design(overview.buttons,overview.button_size,2,&config.pages[1],NULL));
        assert(!button_views_validate_design(overview.buttons,overview.button_size-1,2,&config.pages[1],NULL));
        assert(device_list_entry_at(&list,0,&first) && device_list_entry_at(&list,4,&last));
        const char *active=media?"En cours":"Marche";
        const char *inactive=media?"En pause":"Arrêt";
        const panel_rgb active_color=media?(panel_rgb){4,8,31}:(panel_rgb){31,21,4};
        const panel_rgb dark={0};
        test_device_list=compiled.data;
        test_device_list_size=compiled.size;
        panel_core_select(2);
        unsigned now=32000+media*7000;
        panel_core_tick(now,emit);
        assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        set_overview_status(first.status,active);
        panel_core_tick(now+1,emit);
        assert(memcmp(&last_leds.buttons[2].front,&active_color,sizeof active_color)==0);
        assert(memcmp(&last_leds.buttons[3].front,&dark,sizeof dark)==0);
        if (media) {
            set_overview_status(first.status,"Marche");
            panel_core_tick(now+2,emit);
            assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        }
        set_overview_status(first.status,inactive);
        panel_core_tick(now+3,emit);
        assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        set_overview_status(first.status,active);
        tap_device_key(3,now+500); // The physical device key opens the detail.
        assert(!strcmp(context_name,"Lamp 1"));
        assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        tap_device_key(8,now+1000);
        assert(memcmp(&last_leds.buttons[2].front,&active_color,sizeof active_color)==0);
        tap_device_key(2,now+1500);
        assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        set_overview_status(last.status,active);
        panel_core_tick(now+1900,emit);
        assert(memcmp(&last_leds.buttons[2].front,&active_color,sizeof active_color)==0);
        assert(shared_value_clear(last.status));
        button_views_shared_value_changed(last.status);
        panel_core_tick(now+2000,emit);
        assert(memcmp(&last_leds.buttons[2].front,&dark,sizeof dark)==0);
        assert(shared_value_clear(first.status));
        panel_core_select(1);
        test_device_list=NULL;
    }

    // Validate the shared media map and route the reordered Next button to its original command.
    blob audio=load(dir,"media-controls.bin");
    device_list parsed_audio;
    assert(device_list_open(&parsed_audio,audio.data,audio.size,2,config.count));
    const size_t map_offset=parsed_audio.media_controls-audio.data;
    const uint8_t *map=audio.data+map_offset;
    assert(map[4]==3 && map[5]==0 && map[6]==255);
    assert(!device_list_open(&parsed_audio,audio.data,map_offset+9,2,config.count));
    audio.data[map_offset+6]=3;
    assert(!device_list_open(&parsed_audio,audio.data,audio.size,2,config.count));
    audio.data[map_offset+6]=255;
    assert(media_open_view(map,4,true,true)==4);
    assert(media_open_view(map,4,true,false)==0);
    overview_hold audio_hold={0};
    assert(media_control_action(&audio_hold,0,map,15,PANEL_DOUBLE,0)==242);
    assert(media_control_action(&audio_hold,0,map,15,PANEL_TRIPLE,0)==243);
    assert(!media_control_action(&audio_hold,0,map,15,PANEL_DOWN,0));
    assert(media_control_action(&audio_hold,0,map,15,PANEL_LONG,1010)==226);
    assert(media_control_action(&audio_hold,0,map,15,PANEL_REPEAT,1510)==226);
    assert(!media_control_action(&audio_hold,0,map,15,PANEL_UP,1600));
    assert(!media_control_action(&audio_hold,0,map,15,PANEL_REPEAT,1620));
    assert(!media_control_action(&audio_hold,0,map,15,PANEL_DOWN,1720));
    assert(media_control_action(&audio_hold,0,map,15,PANEL_LONG,2730)==227);
    test_device_list=audio.data;
    test_device_list_size=audio.size;
    panel_core_set_device_input(capture_shutter);
    panel_core_select(2);
    shutter_count=0;
    panel_device_gesture(2,3,PANEL_SINGLE,15000);
    panel_device_gesture(2,3,PANEL_DOWN,15100);
    panel_device_gesture(2,3,PANEL_UP,15200);
    assert(shutter_count==2 && shutter_events[0]==329 && shutter_events[1]==602);
    panel_core_select(1);
    test_device_list=NULL;

    // A room change must resolve its own membership, even when both faces are custom.
    blob rooms=load(dir,"media-rooms.bin");
    device_list_view room_view;
    assert(device_list_open(&parsed_audio,rooms.data,rooms.size,2,config.count));
    assert(device_list_view_at(&parsed_audio,3,&room_view));
    set_overview_status(395,"01:1");
    uint16_t faces[3];
    for (unsigned i=0;i<3;i++) {
        button_views_show_room_link(&room_view,395,i%2);
        button_views_select(2);
        const button_view *face=button_views_get(3);
        assert(face && face->type==VIEW_FREE);
        const uint8_t *start=button_views_objects(face);
        view_object mark;
        assert(button_views_next_object(face,&start,&mark) && mark.type==VIEW_OBJECT_ICON);
        faces[i]=mark.asset;
    }
    assert(faces[0]!=faces[1] && faces[0]==faces[2]);
    button_views_show_context(NULL,0,0,0,0,-1);

    // Run each real click sequence through a page whose first group member cannot dim or change color.
    blob lighting=load(dir,"lamp-gestures.bin");
    device_list parsed_lights;
    assert(device_list_open(&parsed_lights,lighting.data,lighting.size,2,config.count));
    const size_t offset=parsed_lights.lamp_gestures-lighting.data;
    const unsigned single=lighting.data[offset];
    lighting.data[offset]=LAMP_DIM;
    assert(!device_list_open(&parsed_lights,lighting.data,lighting.size,2,config.count));
    lighting.data[offset]=single;
    assert(!device_list_open(&parsed_lights,lighting.data,offset+3,2,config.count));
    overview_hold hold={0};
    const uint8_t choices[]={LAMP_ON,LAMP_OFF,LAMP_SCENES,LAMP_TOGGLE};
    assert(!lamp_gesture_action(&hold,0,choices,8,PANEL_SINGLE,0));
    assert(!lamp_gesture_action(&hold,0,choices,8,PANEL_DOWN,100));
    assert(lamp_gesture_action(&hold,0,choices,8,PANEL_LONG,1100)==LAMP_TOGGLE_EVENT);
    assert(!lamp_gesture_action(&hold,0,choices,8,PANEL_REPEAT,1600));
    assert(!lamp_gesture_action(&hold,0,choices,8,PANEL_UP,1650));
    assert(!overview_adjust(&hold,0,PANEL_REPEAT,2200));
    test_device_list=lighting.data;
    test_device_list_size=lighting.size;
    panel_core_set_device_input(capture_shutter);
    panel_core_select(2);
    shutter_count=0;
    for(unsigned count=1;count<=3;count++){
        unsigned start=17000+count*800;
        for(unsigned n=0;n<count;n++){
            hardware_button_edge click={.number=3,.down=true,.ms=start+n*90};
            panel_core_edge(&click,emit);
            click.down=false; click.ms+=30;
            panel_core_edge(&click,emit);
        }
        panel_core_tick(start+600,emit);
        assert(shutter_count==count);
    }
    assert(shutter_events[0]==531 && shutter_events[1]==530 && shutter_events[2]==535);
    for(unsigned n=0;n<2;n++){
        unsigned start=20050+n*1700;
        hardware_button_edge edge={.number=3,.ms=start,.down=true};
        panel_core_edge(&edge,emit);
        panel_core_tick(start+1010,emit);
        panel_core_tick(start+1520,emit);
        edge.down=false; edge.ms=start+1550;
        panel_core_edge(&edge,emit);
        assert(shutter_count==5+n*2 && shutter_events[3+n*2]==532+n && shutter_events[4+n*2]==532+n);
    }
    panel_core_select(1);
    test_device_list=NULL;
    // A quick second hold keeps a fixed direction, even with no position feedback.
    const char *fixed_files[]={"steps-open.bin","steps-close.bin","motor-open.bin","motor-close.bin"};
    panel_core_set_device_input(capture_shutter);
    for (unsigned mode=0;mode<4;mode++) {
        const blob fixed=load(dir,fixed_files[mode]);
        test_device_list=fixed.data;
        test_device_list_size=fixed.size;
        panel_core_select(2);
        shutter_count=0;
        for (unsigned press=0;press<2;press++) {
            const unsigned start=22000+mode*4000+press*1700;
            hardware_button_edge edge={.number=3,.ms=start,.down=true};
            panel_core_edge(&edge,emit);
            panel_core_tick(start+1010,emit);
            panel_core_tick(start+1520,emit);
            edge.down=false;
            edge.ms=start+1550;
            panel_core_edge(&edge,emit);
            assert(shutter_count==2*press+2);
            const unsigned step=mode%2?221:120;
            assert(shutter_events[2*press]==(mode<2?step:524+mode%2));
            assert(shutter_events[2*press+1]==(mode<2?step:529));
        }
        panel_core_select(1);
        test_device_list=NULL;
    }
    shutter_count=0;
    const blob shutter = load(dir,"shutter-detail.bin");
    test_device_list=shutter.data;
    test_device_list_size=shutter.size;
    panel_core_select(2);
    device_list shutter_list;
    device_list_entry shutter_entry;
    assert(device_list_open(&shutter_list,shutter.data,shutter.size,2,config.count));
    assert(device_list_entry_at(&shutter_list,0,&shutter_entry));
    set_overview_status(shutter_entry.level,"75%");
    hardware_button_edge hold_edge={.number=3,.ms=38300,.down=true};
    panel_core_edge(&hold_edge,emit);
    panel_core_tick(39310,emit);
    panel_core_tick(39820,emit);
    hold_edge.ms=39830; hold_edge.down=false;
    panel_core_edge(&hold_edge,emit);
    assert(shutter_count==2 && shutter_events[0]==120 && shutter_events[1]==120);
    hold_edge.ms=39900; hold_edge.down=true;
    panel_core_edge(&hold_edge,emit);
    panel_core_tick(40910,emit);
    hold_edge.ms=40920; hold_edge.down=false;
    panel_core_edge(&hold_edge,emit);
    assert(shutter_count==3 && shutter_events[2]==221);
    shutter_count=0;
    tap_key(3,42000,emit);
    for (unsigned side=0;side<2;++side) {
        const unsigned time=42600+side*1800;
        hardware_button_edge edge={.number=3+side,.ms=time,.down=true};
        panel_core_edge(&edge,emit);
        assert(shutter_count==side*2);
        panel_core_tick(time+1010,emit);
        panel_core_tick(time+1520,emit);
        edge.down=false;
        edge.ms=time+1550;
        panel_core_edge(&edge,emit);
        assert(shutter_count==side*2+2);
        assert(shutter_events[side*2]==120+101*side && shutter_events[side*2+1]==120+101*side);
    }
    for (unsigned key=3;key<=7;++key) {
        tap_key(key,46300+(key-3)*550,emit);
        assert(shutter_events[key+1]==100*key+PANEL_SINGLE);
    }
    assert(shutter_count==9);
    for (unsigned bars=4;bars<=5;++bars) {
        panel_core_select(1);
        test_module_bars(bars);
        const blob blind=load(dir,bars==4?"blind-4.bin":"blind-5.bin");
        test_device_list=blind.data;
        test_device_list_size=blind.size;
        panel_core_select(2);
        unsigned time=50000+(bars-4)*2000;
        shutter_count=0;
        tap_key(3,time,emit);
        tap_key(8,time+600,emit);
        tap_key(9,time+1200,emit);
        assert(shutter_count==2 && shutter_events[0]==802 && shutter_events[1]==902);

        // A preset in the old Open position never repeats. Tilt and Open can move to the last row.
        panel_core_select(1);
        const blob mapped=load(dir,bars==4?"mapped-blind-4.bin":"mapped-blind-5.bin");
        test_device_list=mapped.data;
        test_device_list_size=mapped.size;
        panel_core_select(2);
        time=55000+(bars-4)*9000;
        shutter_count=0;
        tap_key(3,time,emit);
        tap_key(3,time+600,emit);
        tap_key(4,time+1200,emit);
        tap_key(8,time+1800,emit);
        tap_key(1,time+2400,emit);
        assert(shutter_count==2 && shutter_events[0]==302 && shutter_events[1]==111);
        for (unsigned side=0;side<2;++side) {
            const unsigned start=time+3000+side*2000;
            hardware_button_edge edge={.number=side?5:9,.ms=start,.down=true};
            panel_core_edge(&edge,emit);
            panel_core_tick(start+1010,emit);
            edge.down=false;
            edge.ms=start+1030;
            panel_core_edge(&edge,emit);
            assert(shutter_count==3+side && shutter_events[2+side]==120+101*side);
        }
        device_list list;
        assert(device_list_open(&list,mapped.data,mapped.size,2,2));
        device_list_entry entry;
        assert(device_list_entry_at(&list,0,&entry));
        entry.cover_endpoints[0]=6;
        assert(!device_list_cover_valid(&list,&entry)); // Collides with Tilt.
        entry.cover_endpoints[0]=2;
        assert(!device_list_cover_valid(&list,&entry)); // Position two is empty.
        entry.cover_endpoints[0]=3;
        assert(!device_list_cover_valid(&list,&entry)); // Collides with Close.
    }
    test_module_bars(3);
    panel_core_set_device_input(NULL);
    panel_core_select(1);
    test_device_list=NULL;

    const blob heating = load(dir, "heat-controls.bin");
    test_device_list = heating.data;
    test_device_list_size = heating.size;
    panel_core_select(2);
    panel_core_tick(47000, emit);
    const panel_rgb before_decrease = last_leds.buttons[0].front;
    const panel_rgb before_increase = last_leds.buttons[1].front;
    tap_key(3, 47100, emit);
    const panel_rgb decrease = {55, 143, 255}, increase = {255, 134, 31};
    assert(memcmp(&last_leds.buttons[0].front, &decrease, sizeof decrease) == 0);
    assert(memcmp(&last_leds.buttons[1].front, &increase, sizeof increase) == 0);
    tap_key(8, 47500, emit);
    assert(memcmp(&last_leds.buttons[0].front, &before_decrease, sizeof before_decrease) == 0);
    assert(memcmp(&last_leds.buttons[1].front, &before_increase, sizeof before_increase) == 0);
    panel_core_select(1);
    test_device_list = NULL;

    const uint8_t weather_routes[DESIGN_SCREEN_LED_BYTES]={
        [8]=DESIGN_ROUTE_BASE, [12]=1, [16]=2, [28]=DESIGN_ROUTE_BACK,
        [DESIGN_SCREEN_ROUTE_BYTES]=(1u<<2)|(1u<<3)|(1u<<4),
    };
    test_screen_actions=weather_routes;
    for (unsigned b=2; b<=4; ++b) config.pages[1].buttons[b].front=(panel_rgb){145,186,255};
    for (unsigned b=0; b<PANEL_BUTTON_COUNT; ++b) config.pages[1].buttons[b].flags=0;
    panel_core_apply_design(&config,panel_config_size(&config));
    panel_core_select(2);
    panel_core_tick(48000,emit);
    assert(last_leds.buttons[2].front.blue==255 && !last_leds.buttons[3].front.blue && !last_leds.buttons[4].front.blue);
    test_start_page = 2;
    assert(panel_core_at_home());
    tap_key(4,49000,emit);
    assert(!panel_core_at_home());
    assert(test_alternate==1 && !last_leds.buttons[2].front.blue && last_leds.buttons[3].front.blue==255 && !last_leds.buttons[4].front.blue);
    tap_key(5,50000,emit);
    assert(test_alternate==2 && !last_leds.buttons[2].front.blue && !last_leds.buttons[3].front.blue && last_leds.buttons[4].front.blue==255);
    tap_key(8,51000,emit);
    assert(panel_core_at_home());
    // The weather tabs are siblings. Back returns from either tab to Today.
    assert(!test_alternate && last_leds.buttons[2].front.blue==255 &&
        !last_leds.buttons[3].front.blue && !last_leds.buttons[4].front.blue);
    // A data-driven alternate stays closed until its button acquires a visible face.
    const uint8_t more_routes[DESIGN_SCREEN_LED_BYTES] = {[8]=1,[12]=DESIGN_ROUTE_BACK};
    const blob more = load(dir,"conditional-more.bin");
    assert(button_views_save(more.data,more.size,2)==ESP_OK);
    button_views_select(2);
    test_screen_actions=more_routes;
    panel_navigation_route(2,3,PANEL_SINGLE);
    assert(!test_alternate);
    set_overview_status(143,"gft");
    panel_navigation_route(2,3,PANEL_SINGLE);
    assert(test_alternate==1);
    panel_navigation_route(2,4,PANEL_SINGLE);
    assert(!test_alternate);
    set_overview_status(143,"—");
    panel_navigation_route(2,3,PANEL_SINGLE);
    assert(!test_alternate);
    assert(button_views_save(p2.data,p2.size,2)==ESP_OK);
    panel_core_select(1);
    assert(!panel_core_at_home());
    test_start_page = 1;
    // Check an existing incident design with no explicit double-click route.
    const uint8_t incident_layout[INCIDENT_CONFIG_SIZE]={1,8,7,1,4,3,4,5,6};
    test_screen_actions=NULL;
    test_incidents=incident_layout;
    panel_core_select(2);
    panel_core_tick(51500,emit);
    hardware_button_edge back={.number=8,.ms=51600,.down=true};
    panel_core_edge(&back,emit);
    back.down=false;
    back.ms+=25;
    panel_core_edge(&back,emit);
    assert(panel_core_page()==2);
    back.down=true;
    back.ms+=80;
    panel_core_edge(&back,emit);
    back.down=false;
    back.ms+=25;
    panel_core_edge(&back,emit);
    panel_core_tick(52100,emit);
    assert(panel_core_at_home());
    test_incidents=NULL;
    panel_core_select(2);
    const uint16_t value_led_id = 342;
    const uint8_t value_led_routes[DESIGN_SCREEN_VALUE_LED_BYTES] = {
        [DESIGN_SCREEN_LED_BYTES + DESIGN_VALUE_LED_BYTES] = value_led_id & 255,
        [DESIGN_SCREEN_LED_BYTES + DESIGN_VALUE_LED_BYTES + 1] = value_led_id >> 8,
        [DESIGN_SCREEN_LED_BYTES + DESIGN_VALUE_LED_BYTES + 2] = 255,
    };
    test_screen_actions=value_led_routes;
    test_screen_actions_size=sizeof(value_led_routes);
    set_overview_status(value_led_id,"true");
    panel_core_tick(52200,emit);
    assert(last_leds.buttons[1].front.red==255 && !last_leds.buttons[1].front.green);
    set_overview_status(value_led_id,"false");
    panel_core_tick(52300,emit);
    assert(!last_leds.buttons[1].front.red);
    assert(shared_value_clear(value_led_id));
    test_screen_actions_size=DESIGN_SCREEN_LED_BYTES;
    test_screen_actions=NULL;
    // A front light is independent of the screen and disappears on a missing value.
    uint8_t table[]={ [2]=24, [24]=170,2, 1,'1',128,0,0, 3,'R','u','n',0,70,0 };
    assert(status_lights_valid(table,sizeof table));
    for (size_t n=0;n<sizeof table;++n) assert(!status_lights_valid(table,n));
    table[2]=25;
    assert(!status_lights_valid(table,sizeof table));
    table[2]=24;
    test_status_lights=table;
    set_overview_status(170,"1");
    panel_core_tick(52400,emit);
    assert(last_leds.buttons[1].front.red==128);
    set_overview_status(170,"Run");
    panel_core_tick(52500,emit);
    assert(last_leds.buttons[1].front.green==70 && !last_leds.buttons[1].front.red);
    set_overview_status(170,"run");
    panel_core_tick(52600,emit);
    assert(!last_leds.buttons[1].front.green);
    set_overview_status(170,"1");
    panel_core_tick(52700,emit);
    assert(shared_value_clear(170));
    panel_core_tick(52800,emit);
    assert(!last_leds.buttons[1].front.red);
    test_status_lights=NULL;
#endif
    puts("Firmware: five layouts, LEDs, local toggle, click sequences, hidden page, navigation, storage, assets and invalid inputs passed");
    return 0;
}
