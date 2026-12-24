#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "main_views.h"
#include "font_fit.h"
#include "position_marker.h"
#include "panel_clock.h"
#include <time.h>
#include "shared_values.h"
#include "esp_partition.h"
#include "nvs.h"
static const char *reported_group_volume;
const char *panel_media_overview_group_volume(unsigned anchor) {return anchor?reported_group_volume:NULL;}
bool panel_media_overview_group_level(unsigned anchor,uint16_t value) {(void)anchor;(void)value;return false;}
static uint8_t saved[PANEL_MAX_PAGES+1][MAIN_WIRE_MAX];
static size_t sizes[PANEL_MAX_PAGES+1];
void *heap_caps_malloc_prefer(size_t n,size_t choices,...) {(void)choices; return malloc(n);}
void *heap_caps_calloc_prefer(size_t count,size_t size,size_t choices,...) {
    (void)choices;
    return calloc(count,size);
}
bool texture_icon_valid(unsigned icon) {return icon < 100;}
esp_err_t esp_partition_register_external(const void *a,size_t offset,size_t size,const char *label,int t,int st,const esp_partition_t **p) {
    (void)a;(void)t;(void)st; assert(offset==0x660000 && size==0x30000 && strcmp(label,"bp_main")==0);
    static esp_partition_t part; *p=&part; return ESP_OK;
}
esp_err_t nvs_flash_init_partition_ptr(const esp_partition_t *p) {(void)p;return ESP_OK;}
esp_err_t nvs_open_from_partition(const char *p,const char *ns,int mode,nvs_handle_t *h) {
    (void)mode; assert(strcmp(p,"bp_main")==0 && strcmp(ns,"views")==0); *h=0; return ESP_OK;
}
esp_err_t nvs_get_blob(nvs_handle_t h,const char *key,void *out,size_t *size) {
    (void)h; unsigned i=atoi(key+1); if(!sizes[i])return ESP_ERR_NVS_NOT_FOUND;
    assert(*size>=sizes[i]); *size=sizes[i]; memcpy(out,saved[i],*size); return ESP_OK;
}
esp_err_t nvs_set_blob(nvs_handle_t h,const char *key,const void *data,size_t size) {
    (void)h;unsigned i=atoi(key+1); assert(size<=MAIN_WIRE_MAX); memcpy(saved[i],data,size); sizes[i]=size; return ESP_OK;
}
esp_err_t nvs_commit(nvs_handle_t h) {(void)h;return ESP_OK;}
void nvs_close(nvs_handle_t h) {(void)h;}
static size_t load(const char *dir,const char *name,uint8_t *data) {
    char file[1024];snprintf(file,sizeof(file),"%s/%s",dir,name);
    FILE *f=fopen(file,"rb");assert(f);size_t n=fread(data,1,MAIN_WIRE_MAX,f);fclose(f);return n;
}
static void check_status_colors(void) {
    const uint8_t rules[] = {
        99, 0x82,
        3, 'A', 'a', 'n', 0, 255, 0,
        3, 'U', 'i', 't', 255, 0, 0,
    };
    const uint8_t *cursor = rules;
    panel_rgb color = {1, 2, 3};
    uint16_t id;
    bool changed;
    assert(shared_value_read_scale(&cursor, rules + sizeof(rules), &id, &color, true));
    assert(id == 99 && cursor == rules + sizeof(rules) && color.red == 1);
    assert(shared_value_set((const uint8_t[]){99, 3, 'A', 'a', 'n'}, 5, &changed) == ESP_OK);
    cursor = rules;
    assert(shared_value_read_scale(&cursor, rules + sizeof(rules), &id, &color, true));
    assert(color.red == 0 && color.green == 255);
    assert(shared_value_set((const uint8_t[]){99, 3, 'a', 'a', 'n'}, 5, &changed) == ESP_OK);
    cursor = rules;
    color = (panel_rgb){1, 2, 3};
    assert(shared_value_read_scale(&cursor, rules + sizeof(rules), &id, &color, true));
    assert(color.red == 1 && color.green == 2);
    for (unsigned n = 0; n < sizeof(rules); ++n) {
        cursor = rules;
        assert(!shared_value_read_scale(&cursor, rules + n, &id, &color, false));
    }
    uint8_t duplicate[sizeof(rules)];
    memcpy(duplicate, rules, sizeof(rules));
    memcpy(duplicate + 10, duplicate + 3, 3);
    cursor = duplicate;
    assert(!shared_value_read_scale(&cursor, duplicate + sizeof(duplicate), &id, &color, false));
}

static unsigned local_updates;
static void sensor_changed(uint16_t id) {
    assert(id == 42 || id == 300);
    ++local_updates;
}
static bool allow_value(uint16_t id, const void *context) {
    (void)id;
    (void)context;
    return true;
}
static void sensor_batch(uint16_t id, bool changed) {
    assert(id == 42 && !changed);
}
static void check_local_sensors(void) {
    // Decimal comma, -1.2 C correction, narrow and wide IDs.
    const uint8_t sensors[] = {1, 1, 244, 255, 42, 0, 1, 44, 1, 2};
    assert(shared_value_local_valid(sensors, sizeof(sensors)));
    assert(!shared_value_local_valid(sensors, sizeof(sensors) - 1));
    assert(!shared_value_local_valid((const uint8_t[]){1,0,0,0,42,0,1,42,0,2}, sizeof(sensors)));
    shared_value_local_configure(sensors, sizeof(sensors));
    assert(strcmp(shared_value_get(42), "—") == 0);
    shared_value_local_sample(2189, 73, sensor_changed);
    assert(strcmp(shared_value_get(42), "20,7 °C") == 0);
    assert(strcmp(shared_value_get(300), "73 lx") == 0);
    assert(local_updates == 2);
    shared_value_local_sample(2188, 73, sensor_changed);
    assert(local_updates == 2);
    bool changed = true;
    const uint8_t remote[] = {42, 1, '9'};
    assert(shared_value_set(remote, sizeof(remote), &changed) == ESP_OK && !changed);
    assert(shared_value_set_batch(remote, sizeof(remote), 1, allow_value, NULL, sensor_batch) == ESP_OK);
    assert(strcmp(shared_value_get(42), "20,7 °C") == 0);
    shared_value_local_sample(INT32_MIN, -1, sensor_changed);
    assert(local_updates == 4);
    assert(strcmp(shared_value_get(42), "—") == 0);
    assert(strcmp(shared_value_get(300), "—") == 0);
    shared_value_local_configure(NULL, 0);
    assert(!shared_value_get(300));
}
static time_t test_clock = 1796082900; // 2026-11-30 23:55 UTC
time_t time(time_t *out) {
    if (out) *out=test_clock;
    return test_clock;
}

// Exercises the visible volume through presses, delayed reports and a view change.
static void check_media_group_feedback(const char *dir) {
    uint8_t view[MAIN_WIRE_MAX];
    const size_t size=load(dir,"media-volume.bin",view);
    device_list_entry player={.name="Audio",.level=15,.actions=96,.volume_step=1};
    main_object volume;
    main_views_show_media(view,size,&player);
    main_views_set_media_group(1);
    reported_group_volume="25%";
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"25%"));
    main_views_predict_media_volume(1,100);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"26%"));
    main_views_predict_media_volume(1,300);
    reported_group_volume="28%";
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"27%"));
    main_views_expire_adjustments(2299);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"27%"));
    main_views_expire_adjustments(2300);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"28%"));
    reported_group_volume="99%";
    main_views_predict_media_volume(1,2400);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"100%"));
    main_views_show_media(view,size,&player);
    main_views_set_media_group(2);
    reported_group_volume="1%";
    main_views_predict_media_volume(-1,2450);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"0%"));
    player.volume_step=0;
    main_views_show_media(view,size,&player);
    main_views_set_media_group(3);
    reported_group_volume="30%";
    main_views_predict_media_volume(1,2500);
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"30%"));
    reported_group_volume="31%";
    assert(main_views_object(0,&volume) && !strcmp(volume.text,"31%"));
    main_views_show(0);
    reported_group_volume=NULL;
}

// Verify atomic validation and preservation of the issue #2 agenda bytes.
static void agenda_changed(uint16_t id, bool changed) {
    assert(id >= 6 && id <= 8 && changed);
}

static void check_agenda(void) {
    uint8_t rows[] = "\006\00512:34\007\027Demo: 🎅🏻 testdata\010\00520°C";
    const uint8_t invalid[][4] = {{0xf0,0x80,0x80,0x80},{0xf4,0x90,0x80,0x80},
        {0xed,0xa0,0x80,0x41},{0xf0,0x9f,0x8e,0x41},{0xf5,0x80,0x80,0x80}};
    for (unsigned i=0;i<sizeof(invalid)/4;i++) {
        memcpy(rows+15,invalid[i],4);
        assert(shared_value_set_batch(rows,sizeof(rows)-1,3,allow_value,NULL,agenda_changed)==ESP_ERR_INVALID_ARG);
        assert(!shared_value_get(6));
    }
    memcpy(rows+15,"🎅",4);
    assert(shared_value_set_batch(rows,sizeof(rows)-1,3,allow_value,NULL,agenda_changed)==ESP_OK);
    assert(!strcmp(shared_value_get(7),"Demo: 🎅🏻 testdata"));
    assert(!strcmp(shared_value_get(6),"12:34") && !strcmp(shared_value_get(8),"20°C"));
    for (int id=6;id<=8;id++) shared_value_clear(id);
}

int main(int argc,char **argv) {
    check_agenda();
    // Reject truncated, reserved or out-of-range extensions before reading the string.
    const uint8_t extended[]={129,138,1,'X'};
    uint16_t fit=0;
    for(unsigned n=0;n<3;++n) {
        const uint8_t *cursor=extended;
        assert(!shared_text_length(&cursor,extended+n,&fit));
    }
    const uint8_t *cursor=extended;
    assert(!shared_text_length(&cursor,extended+4,NULL));
    assert(shared_text_length(&cursor,extended+4,&fit)==1 && fit==394 && *cursor=='X');
    const uint8_t malformed[][3]={{129,0,0},{129,36,0},{129,52,0},{129,0,255}};
    for(unsigned i=0;i<4;++i){
        cursor=malformed[i];
        assert(!shared_text_length(&cursor,malformed[i]+3,&fit));
    }
    check_local_sensors();
    assert(argc==2);uint8_t wire[MAIN_WIRE_MAX],readback[MAIN_WIRE_MAX],bad[MAIN_WIRE_MAX],update[MAIN_WIRE_MAX];
    size_t n=load(argv[1],"main.bin",wire),u=load(argv[1],"update.bin",update);
    assert(main_views_init()==ESP_OK);
    main_views_select(1);assert(!main_views_active());
    assert(main_views_save(wire,n,2)==ESP_OK);
    main_views_select(1);assert(main_views_active() && main_views_count()==64);
    assert(main_views_background().blue==32);
    main_object o;assert(main_views_object(63,&o) && o.id==64);
    assert(main_views_read(1,readback)==n && memcmp(wire,readback,n)==0);
    // Reject every truncated record, duplicate IDs, invalid geometry and malformed UTF-8.
    for(size_t i=0;i<n;++i) assert(main_views_save(wire,i,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[n]=0;assert(main_views_save(bad,n+1,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[5]=65;assert(main_views_save(bad,n,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[25]=1;assert(main_views_save(bad,n,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[6]=0;assert(main_views_save(bad,n,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[8]=255;bad[9]=255;assert(main_views_save(bad,n,2)==ESP_ERR_INVALID_ARG);
    memcpy(bad,wire,n);bad[22]=0xc0;assert(main_views_save(bad,n,2)==ESP_ERR_INVALID_ARG);
    assert(main_views_save(wire,n,0)==ESP_ERR_INVALID_ARG);
    // Hidden-page updates retain RAM changes without changing active page or persisted bytes.
    main_views_select(2);assert(!main_views_active());
    assert(main_views_update(update,u,2)==ESP_OK);assert(!main_views_active());
    main_views_select(1);assert(main_views_object(0,&o) && strcmp(o.text,"Bijgewerkt")==0);
    assert(o.color.red==0 && o.color.green==255);
    assert(main_views_read(1,readback)==n && memcmp(wire,readback,n)==0);
    // Longer and shorter variable records preserve all later objects and their IDs.
    assert(main_views_object(63,&o) && o.id==64);
    update[16]=1;update[17]='X';assert(main_views_update(update,18,2)==ESP_OK);
    assert(main_views_object(0,&o) && strcmp(o.text,"X")==0);
    assert(main_views_object(63,&o) && o.id==64);
    update[1]=99;assert(main_views_update(update,18,2)==ESP_ERR_INVALID_ARG);
    update[1]=1;update[2]=2;update[16]=0; // Replace first text with icon zero.
    assert(main_views_update(update,17,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.type==2 && o.icon==0);
    assert(main_views_object(63,&o) && o.id==64);
    update[16]=255;assert(main_views_update(update,17,2)==ESP_ERR_INVALID_ARG);
    assert(main_views_save(wire,n,2)==ESP_OK);assert(main_views_object(0,&o) && strcmp(o.text,"V01")==0);
    const size_t clock_size = load(argv[1], "clock.bin", bad);
    assert(main_views_save(bad,clock_size,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.clock_blink && o.type==1 && o.value_id==42);
    assert(o.underline && o.text_alignment==2 && strcmp(o.text,"12:45")==0);
    uint8_t ntp[1024];
    const size_t ntp_size=load(argv[1],"ntp.bin",ntp);
    assert(panel_clock_valid(ntp,ntp_size));
    assert(!panel_clock_valid(ntp,ntp_size-1));
    panel_clock_configure(ntp);
    assert(panel_clock_tick(true));
    assert(panel_clock_minute()==55);
    assert(panel_clock_date()==20261201);
    assert(main_views_object(0,&o) && strcmp(o.text,"00:55")==0);
    char date[48];
    assert(panel_clock_text(43,date,sizeof(date)) && strcmp(date,"01 dec 2026")==0);
    assert(!panel_clock_tick(false));
    test_clock=1782858300; // 2026-06-30 22:25 UTC
    assert(panel_clock_tick(false));
    assert(panel_clock_minute()==25);
    assert(panel_clock_date()==20260701);
    assert(panel_clock_text(44,date,sizeof(date)) && strcmp(date,"1")==0);
    panel_clock_configure(NULL);
    assert(panel_clock_date()==0);
    assert(main_views_object(0,&o) && strcmp(o.text,"12:45")==0);
    bad[21]=0; // A blinking clock must be a bound value.
    assert(main_views_save(bad,clock_size,2)==ESP_ERR_INVALID_ARG);
    const size_t underline_size=load(argv[1],"underline.bin",bad);
    assert(main_views_save(bad,underline_size,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.underline && o.has_underline_color && o.size==19 && o.font_family==1);
    assert(o.underline_color.red==0x12 && o.underline_color.green==0x34 && o.underline_color.blue==0x56);
    assert(o.underline_x==0 && o.underline_y==239 && o.underline_width==320);
    assert(main_views_object(1,&o) && o.clock_blink && o.underline && o.has_underline_color);
    assert(!o.underline_color.red && !o.underline_color.green && !o.underline_color.blue);
    assert(o.underline_x==12 && o.underline_y==99 && o.underline_width==200);
    assert(main_views_save(bad,underline_size-1,2)==ESP_ERR_INVALID_ARG);
    bad[underline_size-1]=0x02; // Span crosses the right edge.
    assert(main_views_save(bad,underline_size,2)==ESP_ERR_INVALID_ARG);
    bad[underline_size-1]=0x00;
    bad[7] &= ~MAIN_TEXT_UNDERLINE_FLAG;
    assert(main_views_save(bad,underline_size,2)==ESP_ERR_INVALID_ARG);
    const size_t marker_size=load(argv[1],"position.bin",bad);
    assert(main_views_save(bad,marker_size,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.type==MAIN_RAIN_CHART_TYPE && o.size==MAIN_CHART_POSITION && o.value_id==93);
    bool marker_changed;
    assert(shared_value_set((const uint8_t[]){93,3,'4','2','0'},5,&marker_changed)==ESP_OK && marker_changed);
    assert(main_views_object(0,&o) && strcmp(o.text,"420")==0);
    uint16_t marker[11*243]={0};
    position_marker_draw(marker,243,0,0,243,11,o.text,1);
    assert(marker[103]==1 && marker[98]==0);
    position_marker_draw(marker,243,0,0,243,11,"400",2);
    assert(marker[98]==2 && marker[103]==1);
    position_marker_draw(marker,243,0,0,243,11,"460",3);
    assert(marker[112]==3);
    position_marker_draw(marker,243,0,0,243,11,"0",4);
    position_marker_draw(marker,243,0,0,243,11,"1000",5);
    assert(marker[6]==4 && marker[236]==5);
    position_marker_draw(marker,243,0,0,243,11,"1001",6);
    position_marker_draw(marker,243,0,0,243,11,"—",6);
    for(size_t i=0;i<sizeof(marker)/sizeof(*marker);++i)assert(marker[i]!=6);
    bad[16]=MAIN_CHART_LAMP_BACKGROUND+1;
    assert(main_views_save(bad,marker_size,2)==ESP_ERR_INVALID_ARG);
    const size_t guide_size=load(argv[1],"day-marker.bin",bad);
    assert(main_views_save(bad,guide_size,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.size==MAIN_CHART_DAY_MARKER && strcmp(o.text,"420")==0);
    assert(shared_value_set((const uint8_t[]){93,3,'4','2','1'},5,&marker_changed)==ESP_OK && marker_changed);
    assert(main_views_object(0,&o) && strcmp(o.text,"421")==0);
    const size_t ring_size=load(argv[1],"ring.bin",bad);
    assert(main_views_save(bad,ring_size,2)==ESP_OK);
    assert(main_views_object(0,&o) && o.size==MAIN_CHART_RING && o.ring.start==135 &&
           o.ring.sweep==270 && o.ring.duration_ms==600 && o.ring.thickness==10);
    assert(ring_position(o.text)==421 && ring_position("1000")==1000 && ring_position("0")==0);
    assert(ring_position("1001")==-1 && ring_position("")==-1 && ring_position("44%")==-1);
    for(size_t n=1;n<=10;n++)assert(main_views_save(bad,ring_size-n,2)==ESP_ERR_INVALID_ARG);
    bad[ring_size-4]=0;
    assert(main_views_save(bad,ring_size,2)==ESP_ERR_INVALID_ARG);
    ring_motion motion={0};
    bool moving=false;
    assert(ring_step(&motion,600,0,440,&moving)==0 && moving);
    assert(ring_step(&motion,600,150,440,&moving)==69);
    assert(ring_step(&motion,600,300,440,&moving)==220);
    assert(ring_step(&motion,600,450,440,&moving)==371);
    assert(ring_step(&motion,600,450,100,&moving)==371);
    moving=false;
    assert(ring_step(&motion,600,1050,100,&moving)==100 && !moving);
    assert(ring_step(&motion,600,1051,-1,&moving)==0 && !moving);
    assert(ring_step(&motion,0,1052,440,&moving)==440 && !moving);
    // A long screen switch must not skip the first part of the 44% animation.
    assert(ring_entry_start(160,180)==160 && ring_entry_start(UINT32_MAX-10,15)==UINT32_MAX-10);
    motion=(ring_motion){.started=ring_entry_start(160,375),.target=440};
    assert(ring_sample(&motion,600,375,&moving)==9);
    assert(ring_sample(&motion,600,625,&moving)==220);
    assert(ring_sample(&motion,600,925,&moving)==440);
    static uint16_t pixels[132*132];
    ring_draw(pixels,132,132,132,o.ring,440,0x07e0);
    assert(pixels[66*132+7]==0x07e0 && pixels[66*132+124]==o.ring.track);
    assert(!pixels[66*132+66] && !pixels[125*132+66]);
    unsigned antialias=0;
    for(unsigned i=0;i<132*132;i++)if(pixels[i] && pixels[i]!=0x07e0 && pixels[i]!=o.ring.track)antialias++;
    assert(antialias>200);
    const size_t goal_size=load(argv[1],"goal-ring.bin",bad);
    assert(main_views_save(bad,goal_size-1,2)==ESP_ERR_INVALID_ARG);
    assert(main_views_save(bad,goal_size,2)==ESP_OK);
    assert(shared_value_set((const uint8_t[]){94,3,'7','0','0'},5,&marker_changed)==ESP_OK);
    assert(main_views_object(0,&o) && o.ring.gradient && o.ring.goal==700 && ring_position(o.text)==421);
    assert(ring_color(0,700)==0xf986 && ring_color(350,700)==0xff46);
    assert(ring_color(700,700)==0x170c && ring_color(850,700)==0x170c);
    assert(ring_color(700,0)==ring_color(700,1000) && ring_color(700,0)!=0x170c);
    ring_motion goal={0};
    moving=false;
    assert(ring_goal(&goal,600,0,700,&moving)==700 && !moving);
    assert(ring_goal(&goal,600,10,900,&moving)==700 && moving);
    assert(ring_goal(&goal,600,310,900,&moving)==800);
    assert(ring_goal(&goal,600,610,900,&moving)==900);
    assert(ring_goal(&goal,600,611,0,&moving)==0);
    memset(pixels,0,sizeof(pixels));
    ring_draw(pixels,132,132,132,o.ring,440,0);
    assert(pixels[31*132+113]==0xffff && pixels[66*132+7]==ring_color(440,700));
    assert(pixels[66*132+124]==o.ring.track);
    bad[goal_size-2]=0;
    assert(main_views_save(bad,goal_size,2)==ESP_OK && main_views_object(0,&o) && !o.ring.goal && o.ring.gradient);
    // Empty layout clears every object while keeping a custom background.
    wire[5]=0;assert(main_views_save(wire,6,2)==ESP_OK);assert(main_views_active() && main_views_count()==0);
    // Shared objects have their own IDs, render last, and survive page changes.
    uint8_t shared[MAIN_WIRE_MAX];
    const size_t shared_size = load(argv[1], "shared.bin", shared);
    assert(main_views_save(shared, shared_size, 3) == ESP_ERR_INVALID_ARG); // references 16
    for (size_t i=0; i<shared_size; ++i)
        assert(main_views_save(shared, i, 16) == ESP_ERR_INVALID_ARG);
    assert(main_views_save(shared, shared_size, 16) == ESP_OK);
    wire[5] = 64;
    assert(main_views_save(wire,n,16) == ESP_OK);
    assert(main_views_count() == 65 && main_views_object(64,&o) && o.value_id == 42);
    assert(main_views_background().blue == 32);
    bool changed;
    assert(shared_value_set((const uint8_t[]){42, 2, 'O', 'K'}, 4, &changed) == ESP_OK && changed);
    assert(main_views_object(64,&o) && strcmp(o.text,"OK") == 0);
    main_views_select(2);
    assert(main_views_active() && main_views_count() == 1 && main_views_object(0,&o) && o.id == 2);
    main_views_select(3);
    assert(main_views_count() == 1 && main_views_object(0,&o) && strcmp(o.text,"OK") == 0);
    main_views_select(16);
    assert(main_views_count() == 1 && main_views_object(0,&o) && o.id == 1);
    main_views_select(4);
    assert(!main_views_active() && !main_views_count());
    assert(main_views_read(0,readback) == shared_size && memcmp(readback,shared,shared_size) == 0);
    // Check bit 63, truncated records and a mask outside the configured pages.
    uint8_t wide[MAIN_WIRE_MAX];
    const size_t wide_size = load(argv[1], "wide.bin", wide);
    assert(main_views_save(wide,wide_size,63)==ESP_ERR_INVALID_ARG);
    for (size_t size=0; size<wide_size; ++size)
        assert(main_views_save(wide,size,64)==ESP_ERR_INVALID_ARG);
    assert(main_views_save(wide,wide_size,64)==ESP_OK);
    main_views_select(64);
    assert(main_views_count()==1 && main_views_object(0,&o) && o.id==1);
    main_views_select(32);
    assert(main_views_count()==0);
    main_views_select(4);
    shared[5] = 0;
    assert(main_views_save(shared,6,16) == ESP_OK);
    main_views_select(3);
    assert(!main_views_active());
    uint8_t fonts[MAIN_WIRE_MAX];size_t font_bytes=load(argv[1],"fonts.bin",fonts);
    assert(main_views_save(fonts,font_bytes,2)==ESP_OK);main_views_select(1);
    assert(main_views_object(0,&o) && o.font_family==1 && o.size==20 && o.text_alignment==(FONT_ALIGN_LEFT|FONT_ALIGN_TOP));
    assert(main_views_object(1,&o) && o.font_family==2 && o.size==32 && o.value_id==42 && o.text_alignment==(FONT_ALIGN_LEFT|FONT_ALIGN_BOTTOM));
    fonts[17]|=0x0c;assert(main_views_save(fonts,font_bytes,2)==ESP_ERR_INVALID_ARG);
    fonts[17]=0x44;
    for(size_t i=0;i<font_bytes;++i) assert(main_views_save(fonts,i,2)==ESP_ERR_INVALID_ARG);
    fonts[17]=0xc0;assert(main_views_save(fonts,font_bytes,2)==ESP_OK);main_views_select(1);
    assert(main_views_object(0,&o) && o.font_family==3 && o.size==20);
    check_status_colors();
    uint8_t chart[] = {1,1,0,0,0,1,1,7,0,0,0,0,32,1,114,0,0,0,64,169,255,77};
    assert(main_views_save(chart,sizeof(chart),1)==ESP_OK);main_views_select(1);
    assert(main_views_object(0,&o)&&o.type==MAIN_RAIN_CHART_TYPE&&o.value_id==77&&o.width==288);
    uint8_t live[26]={77,24};memset(live+2,'0',24);live[6]='z';
    assert(shared_value_set(live,sizeof(live),&changed)==ESP_OK&&changed);
    assert(main_views_object(0,&o)&&o.text[4]=='z'&&strlen(o.text)==24);
    for(size_t i=0;i<sizeof(chart);++i)assert(main_views_save(chart,i,1)==ESP_ERR_INVALID_ARG);
    chart[21]=0;assert(main_views_save(chart,sizeof(chart),1)==ESP_ERR_INVALID_ARG);
    chart[21]=77;chart[16]=MAIN_CHART_RANGE;
    assert(main_views_save(chart,sizeof(chart),1)==ESP_OK);
    const uint8_t range[]={77,9,'r','0','2','5','0','0','7','5','0'};
    assert(shared_value_set(range,sizeof(range),&changed)==ESP_OK&&changed);
    assert(main_views_object(0,&o)&&o.size==MAIN_CHART_RANGE&&!strcmp(o.text,"r02500750"));
    chart[16]=MAIN_CHART_LAMP_BACKGROUND+1;assert(main_views_save(chart,sizeof(chart),1)==ESP_ERR_INVALID_ARG);

    check_media_group_feedback(argv[1]);
    puts("Main view storage, 64 objects, bounds, UTF-8, live updates and persistence: OK");
}
