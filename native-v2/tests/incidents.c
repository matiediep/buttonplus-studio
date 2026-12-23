#include "panel_notifications.h"
#include "panel_incidents_internal.h"
#include "panel_design.h"
#include "panel_http_incidents.h"
#include "font_fit.h"
#include "nvs.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

unsigned texture_find_icon(const char *id) {
    static const char *const icons[] = {
#include "studio_icon_ids.inc"
    };
    for (unsigned i=0;i<sizeof(icons)/sizeof(*icons);++i)
        if (icons[i] && !strcmp(icons[i],id)) return i;
    return 256;
}


// Limit the host fixture to catalog icons, leaving invalid and missing custom slots free.
bool texture_icon_valid(unsigned icon){
    static const char *const icons[] = {
#include "studio_icon_ids.inc"
    };
    return icon<sizeof(icons)/sizeof(*icons)&&icons[icon];
}

static uint8_t layout[INCIDENT_ICONS_CONFIG_SIZE]={1,8,7,1,4,3,4,5,6};
static size_t layout_size=INCIDENT_CONFIG_SIZE;
static uint32_t token=0x30402010;
static unsigned sends;
static uint8_t dismissal[41], confirmation[9];
static size_t confirmation_size;
static unsigned confirmations;
static bool send_dismissal = true;
static int64_t now_us;
const uint8_t *panel_design_record(uint8_t kind,uint8_t page,uint8_t id,size_t *size) {
    if(kind==DESIGN_INCIDENTS&&page==2&&!id){*size=layout_size;return layout;}
    *size=0;return NULL;
}
uint32_t panel_design_token(void){return token;}
void *heap_caps_calloc(size_t count,size_t bytes,unsigned caps){(void)caps;return calloc(count,bytes);}
void *heap_caps_malloc(size_t size,unsigned caps){(void)caps;return malloc(size);}
static uint8_t persisted_incidents[INCIDENT_PERMANENT_WIRE_MAX+64];
static size_t persisted_incidents_size;
static bool fail_permanent_write;
static bool fail_relay_write;
static uint8_t persisted_relay[5200];
static size_t persisted_relay_size;
static uint8_t permanent_reply[INCIDENT_PERMANENT_WIRE_MAX+5];
static size_t permanent_reply_size;

static unsigned test_page;
static uint32_t test_now;

// Ticks the incident projection and the notification overlay in supervisor order.
static unsigned test_generation(unsigned page, uint32_t now) {
    test_page = page;
    test_now = now;
    const unsigned incident_generation = panel_incidents_generation(page, now);
    const unsigned notification_generation = panel_notifications_generation(!panel_incidents_active(page), now);
    return incident_generation + notification_generation;
}

// Reads whether the incident source supplies a banner, without navigating to it.
static bool has_banner(void) {
    panel_incidents_generation(test_page, test_now);
    panel_notifications_generation(true, test_now);
    return panel_notifications_visible();
}

// Models the component's single versioned NVS record and a failed write.
esp_err_t nvs_open_from_partition(const char *part,const char *name,int mode,nvs_handle_t *handle) {
    (void)mode;
    if (!strcmp(name, "notifications")) return ESP_ERR_NVS_NOT_FOUND;
    assert(!strcmp(part,"bp_main")&&!strcmp(name,"incidents"));
    *handle=1;
    return ESP_OK;
}
esp_err_t nvs_get_blob(nvs_handle_t handle,const char *key,void *data,size_t *size) {
    assert(handle==1);
    const bool relay=!strcmp(key,"relay_mute_v1");
    assert(relay||!strcmp(key,"dismiss_v1"));
    const uint8_t *record=relay?persisted_relay:persisted_incidents;
    const size_t stored=relay?persisted_relay_size:persisted_incidents_size;
    if(!stored)return ESP_ERR_NVS_NOT_FOUND;
    if(data){assert(*size>=stored);memcpy(data,record,stored);}
    *size=stored;
    return ESP_OK;
}
esp_err_t nvs_set_blob(nvs_handle_t handle,const char *key,const void *data,size_t size) {
    assert(handle==1);
    if(strlen(key)>=NVS_KEY_NAME_MAX_SIZE)return ESP_ERR_NVS_KEY_TOO_LONG;
    const bool relay=!strcmp(key,"relay_mute_v1");
    assert(relay||!strcmp(key,"dismiss_v1"));
    if(relay?fail_relay_write:fail_permanent_write)return ESP_FAIL;
    assert(size<=(relay?sizeof(persisted_relay):sizeof(persisted_incidents)));
    memcpy(relay?persisted_relay:persisted_incidents,data,size);
    *(relay?&persisted_relay_size:&persisted_incidents_size)=size;
    return ESP_OK;
}
esp_err_t nvs_commit(nvs_handle_t handle) { assert(handle==1);return ESP_OK; }
void nvs_close(nvs_handle_t handle) { assert(handle==1); }

bool panel_http_send(const char *path,const void *data,size_t size){
    if(!strcmp(path,"core/incidents/permanent/state")){
        assert(size<=sizeof(permanent_reply));
        memcpy(permanent_reply,data,size);
        permanent_reply_size=size;
        return true;
    }
    if (!strcmp(path, "core/incidents/state")) {
        assert(size == 5 || size == sizeof(confirmation));
        memcpy(confirmation, data, size);
        confirmation_size = size;
        ++confirmations;
        return true;
    }
    assert(!strcmp(path,"core/incidents/dismiss")&&size==sizeof(dismissal));
    memcpy(dismissal,data,size);
    ++sends;
    return send_dismissal;
}
int64_t esp_timer_get_time(void) { return now_us; }

// Checks that the HTTP adapter handles the payload and confirms accepted updates only.
static void dispatch_incident(const uint8_t *wire, size_t size, uint32_t now, bool accepted) {
    now_us = (int64_t)now * 1000;
    const unsigned before = confirmations;
    assert(panel_http_incidents_dispatch("core/incidents/set", wire, size));
    assert(confirmations == before + (accepted ? 1 : 0));
    if (accepted) {
        const bool revisioned = (wire[5] & 64) != 0;
        assert(confirmation_size == (revisioned ? 9 : 5));
        assert(!memcmp(confirmation, wire, 5));
        if (revisioned) assert(!memcmp(confirmation + 5, wire + 7, 4));
    }
}
// Confirms that unavailable icons and status text use the same accent.
static void assert_unavailable_ink(panel_rgb color) {
    assert(color.red==255 && color.green==132 && color.blue==132);
}

static unsigned append(uint8_t *buffer,unsigned offset,const char *value){
    unsigned length=strlen(value);
    buffer[offset++]=length;
    memcpy(buffer+offset,value,length);
    return offset+length;
}

static unsigned incident(uint8_t *wire,unsigned offset,uint8_t category,bool urgent,
                         const char *id,const char *name,const char *reason){
    wire[offset++]=category;
    wire[offset++]=urgent;
    memcpy(wire+offset,id,36);
    offset+=36;
    offset=append(wire,offset,name);
    offset=append(wire,offset,reason);
    return append(wire,offset,"Woonkamer · Sinds 11:14");
}

// Appends the little-endian wire representation of an epoch value.
static unsigned epoch(uint8_t *wire,unsigned offset,uint32_t seconds) {
    for(unsigned i=0;i<4;++i)wire[offset++]=(uint8_t)(seconds>>(8*i));
    return offset;
}

// Appends a styled row with its original start time.
static unsigned dated_incident(uint8_t *wire,unsigned offset,uint8_t category,bool urgent,
                               const char *id,const char *name,uint32_t started) {
    const unsigned start=offset;
    offset=incident(wire,offset,category,urgent,id,name,"Storing");
    wire[start+1]|=2;
    offset=append(wire,offset,"door");
    return epoch(wire,offset,started);
}

// Checks mixed categories, dated detail, local dismissal and the exact expiry boundary.
static void recent_incidents(void) {
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    panel_rgb background;
    uint8_t destination=0;
    const uint32_t at=1765700000u, uptime=87000000u;
    ++token;
    uint8_t relay[512]={(uint8_t)token,0x20,0x40,0x30,2,255,3,1,0,0,0,66,3};
    unsigned size=append(relay,19,"Onbeschikbaar");
    relay[size++]=128|1;
    size=append(relay,size,"Batterij laag");
    relay[size++]=2;
    size=append(relay,size,"Recent");
    size=append(relay,size,"Sinds");
    size=epoch(relay,size,at);
    size=dated_incident(relay,size,1,true,"00000000-0000-0000-0000-000000000001","Op de grens",at-72*3600);
    size=dated_incident(relay,size,0,true,"00000000-0000-0000-0000-000000000002","Bijna oud",at-72*3600+2);
    size=dated_incident(relay,size,1,false,"00000000-0000-0000-0000-000000000003","Net gemeld",at-1);
    dispatch_incident(relay,size-1,uptime,false);
    dispatch_incident(relay,size,uptime,true);
    test_generation(2,uptime);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Recent"));
    assert(panel_incidents_button(2,3)->icon==texture_find_icon("clock"));
    const unsigned overview_objects=panel_incidents_objects(2,objects,&background);
    bool count_found=false;
    for(unsigned i=0;i<overview_objects;++i)if(!strcmp(objects[i].text,"2"))count_found=true;
    assert(count_found);
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Net gemeld"));
    assert(!strcmp(panel_incidents_button(2,5)->label,"Bijna oud"));
    assert(panel_incidents_click(2,4,&destination));
    const unsigned detail_objects=panel_incidents_objects(2,objects,&background);
    bool since=false;
    for(unsigned i=0;i<detail_objects;++i)if(strncmp(objects[i].text,"Sinds ",6)==0)since=true;
    assert(since);
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Bijna oud"));
    test_generation(2,uptime+1999);
    assert(!strcmp(panel_incidents_button(2,4)->label,"Bijna oud"));
    test_generation(2,uptime+2000);
    assert(!panel_incidents_button(2,3)->type);
    assert(panel_incidents_click(2,8,&destination));
    assert(panel_incidents_click(2,6,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Op de grens"));
    assert(!panel_incidents_button(2,4)->type);
}

// Checks independent Recent and banner windows at the precise expiry instant.
static void configurable_incident_hours(void) {
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    uint8_t destination=0;
    const uint32_t at=1765700000u, uptime=87100000u;
    ++token;
    layout[0]=3;
    layout_size=INCIDENT_HOURS_CONFIG_SIZE;
    assert(!panel_incidents_valid_config(layout,layout_size,8));
    layout[40]=2;
    layout[42]=1;
    assert(panel_incidents_valid_config(layout,layout_size,8));
    assert(!panel_incidents_valid_config(layout,layout_size-1,8));
    uint8_t relay[512]={(uint8_t)token,0x20,0x40,0x30,2,255,2,1,0,0,0,65,1};
    unsigned size=append(relay,19,"Onbeschikbaar");
    relay[size++]=128|1;
    size=append(relay,size,"Recent");
    size=append(relay,size,"Sinds");
    size=epoch(relay,size,at);
    size=dated_incident(relay,size,0,true,"00000000-0000-0000-0000-000000000011","Net zichtbaar",at-3599);
    size=dated_incident(relay,size,0,true,"00000000-0000-0000-0000-000000000012","Al drie uur",at-10800);
    dispatch_incident(relay,size,uptime,true);
    test_generation(2,uptime);
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Net zichtbaar"));
    assert(!panel_incidents_button(2,5)->type);
    test_generation(1,uptime);
    assert(has_banner());
    assert(panel_notifications_objects(objects)==3);
    assert(strstr(objects[1].text,"Net zichtbaar"));
    assert(!strcmp(objects[2].text,"1"));
    const unsigned before=test_generation(1,uptime+999);
    assert(has_banner());
    assert(test_generation(1,uptime+1000)!=before);
    assert(!has_banner());
    assert(!panel_notifications_objects(objects));
    test_generation(2,uptime+1000);
    assert(panel_incidents_click(2,5,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Al drie uur"));

    // A blank banner window leaves even the older entry visible.
    layout[42]=0;
    relay[0]=(uint8_t)++token;
    dispatch_incident(relay,size,uptime+1001,true);
    test_generation(1,uptime+1001);
    assert(panel_notifications_objects(objects)==3);
    assert(!strcmp(objects[2].text,"1/2"));

    // Muting banners removes existing urgent notices but keeps the incident list.
    const uint8_t other_id[PANEL_NOTIFICATION_LOCAL_ID_BYTES]={42};
    assert(panel_notifications_set_local(2,other_id,"Losse notificatie",PANEL_NOTIFICATION_COLOR_red));
    layout[0]=3|INCIDENT_CONFIG_NONE|INCIDENT_CONFIG_ALL;
    assert(!panel_incidents_valid_config(layout,layout_size,8));
    layout[0]=3|INCIDENT_CONFIG_NONE|INCIDENT_CONFIG_LABEL_TOP;
    assert(panel_incidents_valid_config(layout,layout_size,8));
    relay[0]=(uint8_t)++token;
    dispatch_incident(relay,size,uptime+1002,true);
    test_generation(1,uptime+1002);
    assert(panel_notifications_objects(objects)==3);
    assert(!strcmp(objects[1].text,"Losse notificatie"));
    assert(!strcmp(objects[2].text,"1"));
    panel_notifications_retain_local(2,NULL,0);
    assert(!has_banner());
    test_generation(2,uptime+1002);
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Net zichtbaar"));
}

// Freezes the confirmed Recent selection and preserves older and newly arrived rows.
static void recent_bulk_dismissal(void) {
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    panel_rgb background;
    uint8_t destination=0;
    const uint32_t at=1765705000u, uptime=87200000u;
    ++token;
    layout[0]=0x83;
    layout_size=INCIDENT_HOURS_CONFIG_SIZE;
    layout[40]=1;
    layout[42]=0;
    uint8_t relay[512]={(uint8_t)token,0x20,0x40,0x30,2,255,3,1,0,0,0,65,1};
    unsigned size=append(relay,19,"Batterij laag");
    relay[size++]=128|2;
    size=append(relay,size,"Recent");
    size=append(relay,size,"Sinds");
    size=epoch(relay,size,at);
    size=dated_incident(relay,size,0,false,"00000000-0000-0000-0000-000000000022","Normaal",at-300);
    size=dated_incident(relay,size,0,true,"00000000-0000-0000-0000-000000000023","Urgent",at-600);
    size=dated_incident(relay,size,0,true,"00000000-0000-0000-0000-000000000024","Ouder",at-7200);
    dispatch_incident(relay,size,uptime,true);
    test_generation(2,uptime);
    assert(panel_incidents_click(2,3,&destination));
    layout[4]=1;
    const unsigned compact_objects=panel_incidents_objects(2,objects,&background);
    bool compact_action=false;
    for(unsigned i=0;i<compact_objects;++i)
        if(!strcmp(objects[i].text,"Afmelden"))compact_action=true;
    assert(compact_action);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Normaal"));
    layout[4]=4;
    const button_view *action=panel_incidents_button(2,3);
    assert(!strcmp(action->label,"Afmelden"));
    assert(action->type==VIEW_ICON_LABEL && action->icon==texture_find_icon("check"));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Normaal"));
    const unsigned list_objects=panel_incidents_objects(2,objects,&background);
    bool first_in_left_tile=false;
    for(unsigned i=0;i<list_objects;++i) {
        assert(strcmp(objects[i].text,"Afmelden"));
        if(!strcmp(objects[i].text,"Normaal"))first_in_left_tile=objects[i].x==27 && objects[i].y==86;
    }
    assert(first_in_left_tile);
    assert(panel_incidents_click(2,1,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_objects(2,objects,&background)==4);
    assert(!strcmp(objects[1].text,"2 meldingen"));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    assert(panel_incidents_click(2,8,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Normaal"));
    assert(panel_incidents_click(2,3,&destination));
    relay[6]=4;
    size=dated_incident(relay,size,0,false,"00000000-0000-0000-0000-000000000025","Nieuw tijdens bevestigen",at);
    dispatch_incident(relay,size,uptime+100,true);
    assert(panel_incidents_objects(2,objects,&background)==4);
    assert(!strcmp(objects[1].text,"2 meldingen"));
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Nieuw tijdens bevestigen"));
    assert(!panel_incidents_button(2,5)->type);
    // A resumed relay still delivers older and new reports but cannot reopen a dismissed ID.
    dispatch_incident(relay,size,uptime+200,true);
    assert(!panel_incidents_button(2,5)->type);
    assert(panel_incidents_click(2,8,&destination));
    assert(panel_incidents_click(2,5,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Ouder"));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Nieuw tijdens bevestigen"));
}

// Exercises the physical actions, panel-local durability and authenticated management adapter.
static void permanent_dismissal(void) {
    uint8_t destination=0;
    ++token;
    layout[0]=1;
    layout_size=INCIDENT_CONFIG_SIZE;
    layout[4]=4;
    uint8_t frame[512]={(uint8_t)token,0x20,0x40,0x30,2,129,2};
    unsigned size=append(frame,7,"Onbeschikbaar");
    frame[size++]=1;
    const unsigned start=size;
    size=incident(frame,size,0,true,"00000000-0000-0000-0000-000000000011","Deursensor","Offline");
    frame[start+1]|=4;
    size=append(frame,size,"door");
    uint8_t request[20]={19,23,55,61,42};
    memcpy(frame+size,request+4,16);
    size+=16;
    const unsigned second=size;
    size=incident(frame,size,0,false,"00000000-0000-0000-0000-000000000012","Raamsensor","Offline");
    frame[second+1]|=4;
    size=append(frame,size,"window");
    const uint8_t second_key[16]={81};
    memcpy(frame+size,second_key,sizeof(second_key));
    size+=sizeof(second_key);
    assert(panel_incidents_receive(frame,size,90000000));
    test_generation(2,90000000);
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(!strcmp(panel_incidents_button(2,4)->label,"Nooit meer"));
    assert(panel_incidents_button(2,4)->icon==texture_find_icon("alarm"));
    assert(panel_incidents_click(2,4,&destination));
    assert(panel_incidents_click(2,8,&destination));
    assert(!persisted_incidents_size);
    assert(panel_incidents_click(2,4,&destination));
    fail_permanent_write=true;
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    assert(!persisted_incidents_size);
    fail_permanent_write=false;
    assert(panel_incidents_click(2,3,&destination));
    assert(persisted_incidents_size);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Raamsensor"));
    assert(!has_banner());
    assert(panel_http_incidents_dispatch("core/incidents/permanent",request,4));
    assert(!memcmp(permanent_reply,request,4)&&permanent_reply[4]==0);
    assert(!memcmp(permanent_reply+5,request+4,16));
    assert(permanent_reply[21]==10&&!memcmp(permanent_reply+22,"Deursensor",10));
    assert(permanent_reply[32]==strlen("Woonkamer · Sinds 11:14"));
    assert(!memcmp(permanent_reply+33,"Woonkamer · Sinds 11:14",permanent_reply[32]));

    // A replacement design and a new occurrence ID still use the same suppression key.
    ++token;
    frame[0]=token;
    frame[start+37]='3';
    assert(panel_incidents_receive(frame,size,90000001));
    test_generation(2,90000001);
    assert(!has_banner());
    assert(!strcmp(panel_incidents_button(2,3)->label,"Raamsensor"));
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_click(2,4,&destination));
    assert(panel_incidents_click(2,3,&destination));
    assert(!panel_incidents_button(2,3)->type);
    fail_permanent_write=true;
    assert(panel_http_incidents_dispatch("core/incidents/permanent",request,sizeof(request)));
    assert(permanent_reply_size==5&&permanent_reply[4]==1);
    assert(!panel_incidents_button(2,3)->type);
    fail_permanent_write=false;
    assert(panel_http_incidents_dispatch("core/incidents/permanent",request,sizeof(request)));
    assert(permanent_reply[4]==0&&!memcmp(permanent_reply+5,second_key,sizeof(second_key)));
    assert(has_banner());
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    assert(!panel_incidents_button(2,4)->type);
    assert(panel_http_incidents_dispatch("core/incidents/permanent",request,sizeof(request)));
    assert(permanent_reply[4]==0&&!memcmp(permanent_reply+5,second_key,sizeof(second_key)));

    // One button module uses the spare Next action and can still dismiss normally.
    layout[4]=1;
    layout[2]=2;
    layout[1]=4;
    assert(panel_incidents_receive(frame,size,90000002));
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_click(2,2,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    assert(panel_incidents_click(2,4,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
}


// Keeps the source selected in Recent when the controller replaces its occurrence mid-confirmation.
static void recent_permanent_banner(void) {
    uint8_t destination=0;
    panel_rgb background;
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    const uint32_t at=1765705000u, uptime=91000000u;
    ++token;
    layout[0]=0x83;
    layout[1]=8;
    layout[2]=7;
    layout[4]=4;
    layout_size=INCIDENT_HOURS_CONFIG_SIZE;
    layout[40]=72;
    layout[42]=0;
    uint8_t frame[512]={(uint8_t)token,0x20,0x40,0x30,2,193,2,1,2,3,4};
    unsigned size=append(frame,11,"Batterij laag");
    frame[size++]=128|2;
    size=append(frame,size,"Recent");
    size=append(frame,size,"Sinds");
    size=epoch(frame,size,at);
    const unsigned first=size;
    for(unsigned i=0;i<2;++i){
        const unsigned start=size;
        size=dated_incident(frame,size,0,i==0,
            i?"00000000-0000-0000-0000-000000000033":"00000000-0000-0000-0000-000000000034",
            i?"Tweede":"Eerste",at-300-i);
        frame[start+1]|=4;
        const uint8_t stable[16]={(uint8_t)(101+i)};
        memcpy(frame+size,stable,sizeof(stable));
        size+=sizeof(stable);
    }
    dispatch_incident(frame,size,uptime,true);
    test_generation(2,uptime);
    assert(panel_incidents_click(2,3,&destination));  // Recent
    assert(!strcmp(panel_incidents_button(2,4)->label,"Nooit meer"));
    // The local confirmation is reversible until the single durable commit succeeds.
    assert(panel_incidents_click(2,4,&destination));
    assert(panel_incidents_objects(2,objects,&background)>=4);
    assert(!strcmp(objects[1].text,"2 bronnen"));
    assert(panel_incidents_click(2,8,&destination));
    assert(!strcmp(panel_incidents_button(2,5)->label,"Eerste"));
    assert(panel_incidents_click(2,8,&destination));
    assert(panel_incidents_click(2,4,&destination));  // Alles
    assert(!strcmp(panel_incidents_button(2,4)->label,"Nooit meer"));
    assert(panel_incidents_click(2,4,&destination));
    const size_t saved=persisted_incidents_size;
    fail_permanent_write=true;
    assert(panel_incidents_click(2,3,&destination));
    assert(persisted_incidents_size==saved);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    fail_permanent_write=false;
    assert(panel_incidents_click(2,3,&destination));
    assert(persisted_incidents_size>saved);
    assert(!panel_incidents_button(2,3)->label[0]);
    uint8_t keys[32]={101};
    keys[16]=102;
    assert(panel_incidents_permanent_remove(keys)&&panel_incidents_permanent_remove(keys+16));
    // Studio previews the actual sources, then confirms only the keys it saw.
    uint8_t selection[43]={1,2,3,4,0xa1,2,1};
    assert(panel_http_incidents_dispatch("core/incidents/permanent",selection,7));
    assert(permanent_reply[4]==0&&permanent_reply[5]==101&&permanent_reply_size>50);
    memcpy(selection+7,frame+first+2,36);
    assert(panel_http_incidents_dispatch("core/incidents/permanent",selection,43));
    assert(permanent_reply[4]==0&&permanent_reply[5]==101&&permanent_reply_size<80);
    selection[4]=0xa2;
    memcpy(selection+7,keys,32);
    selection[23]=77;
    assert(panel_http_incidents_dispatch("core/incidents/permanent",selection,39));
    assert(permanent_reply[4]==3&&persisted_incidents_size==saved);
    selection[23]=102;
    assert(panel_http_incidents_dispatch("core/incidents/permanent",selection,39));
    assert(permanent_reply[4]==0&&persisted_incidents_size>saved);
    assert(panel_incidents_permanent_remove(keys)&&panel_incidents_permanent_remove(keys+16));
    assert(panel_incidents_click(2,8,&destination));
    assert(panel_incidents_click(2,3,&destination));  // Recent
    assert(panel_incidents_click(2,5,&destination));  // Eerste
    assert(panel_incidents_click(2,4,&destination));  // Permanent afmelden
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    frame[first+37]='5';  // Same source, new occurrence from Home Assistant.
    dispatch_incident(frame,size,uptime+1,true);
    test_generation(2,uptime+1);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Bevestigen"));
    assert(panel_incidents_objects(2,objects,&background)>=4);
    assert(!strcmp(objects[1].text,"Eerste"));
    const size_t previous_storage=persisted_incidents_size;
    assert(panel_incidents_click(2,3,&destination));
    assert(persisted_incidents_size>previous_storage);
    assert(has_banner());
    assert(panel_notifications_objects(objects)>0);
    assert(!strncmp(objects[1].text,"Tweede ",7));
    assert(!strcmp(objects[2].text,"1"));
    assert(!strcmp(panel_incidents_button(2,5)->label,"Tweede"));
    assert(panel_incidents_click(2,5,&destination));
    assert(panel_incidents_click(2,4,&destination));
    assert(panel_incidents_click(2,3,&destination));
    test_generation(1,uptime+10);
    assert(!has_banner());
    assert(!panel_notifications_objects(objects));
    uint8_t request[4]={1,2,3,4};
    assert(panel_http_incidents_dispatch("core/incidents/permanent",request,sizeof(request)));
    assert(permanent_reply_size>5 && permanent_reply[4]==0);
}

// Exercises compact rows, physical paging, selection and flash restore across clean processes.
static void overview_restart(const char *mode,const char *file) {
    const bool restarted=!strcmp(mode,"reload");
    const bool multiple_modules=!strcmp(mode,"multi");
    const unsigned back=multiple_modules?8:4, next=multiple_modules?7:4;
    if(restarted){
        FILE *input=fopen(file,"rb");
        assert(input);
        persisted_relay_size=fread(persisted_relay,1,sizeof(persisted_relay),input);
        assert(persisted_relay_size&&feof(input)&&fclose(input)==0);
    }
    const uint32_t at=1765705000;
    layout[0]=0x83;
    layout[1]=back;
    layout[2]=multiple_modules?next:2;
    layout_size=INCIDENT_HOURS_CONFIG_SIZE;
    layout[4]=multiple_modules?4:1;
    layout[40]=1;
    uint8_t relay[1024]={0x10,0x20,0x40,0x30,2,255,8,1,0,0,0,65,1};
    unsigned size=append(relay,19,"Batterij laag");
    relay[size++]=128|2;
    size=append(relay,size,"Recent");
    size=append(relay,size,"Sinds");
    size=epoch(relay,size,at);
    const unsigned baseline=size;
    for(unsigned i=1;i<=8;++i){
        char id[37],name[24];
        snprintf(id,sizeof(id),"00000000-0000-0000-0000-%012u",i);
        snprintf(name,sizeof(name),"Oude storing %u",i);
        size=dated_incident(relay,size,0,true,id,name,at-7200-i);
    }
    dispatch_incident(relay,size,1000,true);
    test_generation(1,1000);
    assert(has_banner()!=restarted);
    test_generation(2,1000);
    uint8_t destination=0;
    assert(panel_incidents_click(2,3,&destination));
    assert(!panel_incidents_button(2,3)->type); // Recent is empty.
    assert(panel_incidents_click(2,back,&destination));
    if(!multiple_modules)assert(panel_incidents_click(2,2,&destination));
    const unsigned all_key=multiple_modules?4:3;
    assert(!strcmp(panel_incidents_button(2,all_key)->label,"Alles"));
    assert(panel_incidents_click(2,all_key,&destination));
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    panel_rgb background;
    if(restarted){
        assert(!panel_incidents_button(2,3)->type);
        relay[6]=1;
        size=dated_incident(relay,baseline,0,true,"00000000-0000-0000-0000-000000000001","Nieuwe storing",at-100);
        dispatch_incident(relay,size,1001,true);
        test_generation(1,1001);
        assert(has_banner());
        return;
    }
    // Main display buttons have no dismissal or paging action inside Alles.
    assert(panel_incidents_click(2,1,&destination));
    assert(panel_incidents_click(2,2,&destination));
    unsigned visible=panel_incidents_objects(2,objects,&background);
    assert(visible==16&&!strcmp(objects[1].text,"1 / 2"));
    assert(!strcmp(objects[3].text,"Oude storing 1")&&objects[3].y==52);
    assert(!strcmp(objects[15].text,"Oude storing 7")&&objects[15].y==196);
    assert(panel_incidents_button(2,next)->type==VIEW_ICON &&
            panel_incidents_button(2,next)->size==48 &&
            panel_incidents_button(2,next)->icon==texture_find_icon("next"));
    assert(panel_incidents_click(2,next,&destination));
    assert(panel_incidents_objects(2,objects,&background)==4);
    assert(!strcmp(objects[1].text,"2 / 2")&&!strcmp(objects[3].text,"Oude storing 8"));
    assert(panel_incidents_button(2,back)->icon==texture_find_icon("back"));
    if(multiple_modules)assert(panel_incidents_button(2,next)->type==VIEW_ICON &&
            panel_incidents_button(2,next)->size==48 &&
            panel_incidents_button(2,next)->icon==texture_find_icon("next"));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Alles afmelden"));
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_objects(2,objects,&background)==6);
    assert(!strcmp(objects[1].text,"8 meldingen"));
    assert(!strcmp(objects[3].text,"Afmeldingen gelden tot herstel."));
    assert(panel_incidents_click(2,back,&destination)); // Cancel without writing.
    assert(!persisted_relay_size);
    assert(panel_incidents_click(2,3,&destination));
    fail_relay_write=true;
    assert(panel_incidents_click(2,3,&destination));
    assert(!persisted_relay_size&&has_banner());
    fail_relay_write=false;
    assert(panel_incidents_click(2,3,&destination));
    relay[6]=9;
    const unsigned extended=dated_incident(relay,size,0,true,
        "00000000-0000-0000-0000-000000000009","Tussentijds gemeld",at-1);
    dispatch_incident(relay,extended,1002,true);
    assert(panel_incidents_click(2,3,&destination));
    assert(persisted_relay_size>1);
    assert(panel_incidents_objects(2,objects,&background)==4);
    assert(!strcmp(objects[3].text,"Tussentijds gemeld"));
    FILE *output=fopen(file,"wb");
    assert(output);
    assert(fwrite(persisted_relay,1,persisted_relay_size,output)==persisted_relay_size&&fclose(output)==0);
}

int main(int argc,char **argv){
    if(argc==3){overview_restart(argv[1],argv[2]);return 0;}
    static main_object objects[INCIDENT_FRAME_OBJECTS];
    panel_rgb background;
    uint8_t wire[512]={0x10,0x20,0x40,0x30,2,128|5,4};
    uint8_t legacy[]={0x10,0x20,0x40,0x30,2,1,0,1,65};
    test_generation(2,198);
    assert(panel_incidents_objects(2,objects,&background)==2);
    assert(!strcmp(objects[1].text,"Meldingen synchroniseren…"));
    assert(panel_http_incidents_accepts("core/incidents/set"));
    assert(!panel_http_incidents_accepts("core/incidents/state"));
    assert(!panel_http_incidents_accepts("core/incidents/dismiss"));
    assert(!panel_http_incidents_dispatch("core/incidents/state", legacy, sizeof(legacy)));
    assert(confirmations == 0);
    dispatch_incident(legacy, 4, 199, false);
    dispatch_incident(legacy, sizeof(legacy), 199, true);
    dispatch_incident(legacy, sizeof(legacy), 199, true);
    unsigned bytes=append(wire,7,"Onbeschikbaar");
    wire[bytes++]=1;
    bytes=append(wire,bytes,"Batterij laag");
    wire[bytes++]=2;
    bytes=append(wire,bytes,"Apparaatalarm");
    wire[bytes++]=3;
    bytes=append(wire,bytes,"Techniek");
    wire[bytes++]=4;
    bytes=append(wire,bytes,"Overig");
    wire[bytes++]=4;
    const char *id="008f469f-6a1e-4e8d-a5a2-fd14508fc205";
    const char *battery="37c3a45b-3ca4-46ff-9e36-c4c06bfe89ed";
    bytes=incident(wire,bytes,0,true,id,"Gezinskamer-TV","Onbeschikbaar");
    bytes=append(wire,bytes,"tv");
    bytes=incident(wire,bytes,1,false,battery,"Deursensor","Batterij 15%");
    bytes=append(wire,bytes,"door");
    bytes=incident(wire,bytes,0,true,"440facda-323b-43f3-99e9-e7a064836bff","Camera","Onbeschikbaar");
    bytes=append(wire,bytes,"camera");
    bytes=incident(wire,bytes,2,false,"a0d26c37-2210-4842-9fb5-dd68dc707add","Rookmelder","Rook gedetecteerd");
    bytes=append(wire,bytes,"alarm");
    assert(panel_incidents_valid_config(layout,layout_size,2));
    assert(!panel_incidents_valid_config(layout,layout_size-1,2));
    assert(!panel_incidents_receive(wire,bytes-1,200));
    assert(panel_incidents_receive(wire,bytes,200));
    test_generation(2,200);
    assert(panel_incidents_objects(2,objects,&background)==14);
    assert(objects[0].font_family==0 && objects[0].size==21);
    // v4 uses the same icons on the display and buttons and validates all optional bytes.
    layout[0]=0x84|INCIDENT_CONFIG_LABEL_TOP;
    layout_size=INCIDENT_ICONS_CONFIG_SIZE;
    layout[CFG_RECENT_HOURS]=72;
    memset(layout+ICON_UNAVAILABLE,ICON_DEFAULT,layout_size-ICON_UNAVAILABLE);
    layout[ICON_UNAVAILABLE]=texture_find_icon("sun");
    layout[ICON_BACK]=texture_find_icon("camera");
    assert(layout_size==58 && panel_incidents_valid_config(layout,layout_size,2));
    assert(!panel_incidents_valid_config(layout,layout_size-1,2));
    layout[ICON_PERMANENT]=254;
    assert(!panel_incidents_valid_config(layout,layout_size,2));
    layout[ICON_PERMANENT]=ICON_DEFAULT;
    assert(panel_incidents_objects(2,objects,&background)==14);
    assert(objects[1].icon==texture_find_icon("sun") && panel_incidents_button(2,3)->icon==objects[1].icon);
    assert(panel_incidents_button(2,8)->icon==texture_find_icon("camera"));
    assert(objects[4].icon==texture_find_icon("battery-25"));
    layout[0]=1;
    layout_size=INCIDENT_CONFIG_SIZE;
    assert(panel_incidents_objects(2,objects,&background)==14);
    assert(objects[1].icon==texture_find_icon("warning") && objects[1].size==34);
    assert_unavailable_ink(objects[1].color);
    assert_unavailable_ink(panel_incidents_button(2,3)->color);
    assert(objects[1].x+objects[1].width/2==19+138/2 && objects[1].y==59);
    assert(!strcmp(objects[2].text,"2") && objects[2].text_alignment==FONT_ALIGN_RIGHT);
    assert(objects[2].x+objects[2].width==19+138-8 && objects[2].y==57 && objects[2].size==21);
    assert(objects[5].x+objects[5].width==163+138-8 && objects[5].y==objects[2].y);
    for(unsigned i=2;i<=11;i+=3) {
        assert(objects[i].color.red==255 && objects[i].color.green==209 && objects[i].color.blue==123);
        assert(objects[i].font_family==0);
        assert(objects[i+1].type==INCIDENT_TILE_NAME && objects[i+1].font_family==0 && objects[i+1].size==17);
    }
    assert(objects[6].y==objects[3].y && objects[6].height==objects[3].height && objects[6].size==objects[3].size);
    assert(!strcmp(objects[3].text,"Onbeschikbaar") && objects[3].text_alignment==FONT_ALIGN_CENTER);
    assert(objects[3].type==INCIDENT_TILE_NAME && objects[3].width==122 && objects[3].y>objects[1].y+objects[1].height);
    assert(objects[4].icon==texture_find_icon("battery-25") && !strcmp(objects[5].text,"1"));
    assert(objects[13].text_alignment==FONT_ALIGN_RIGHT && objects[13].y==17 && objects[13].font_family==0);
    assert(objects[13].x+objects[13].width==301 && !strcmp(objects[13].text,"1 / 2"));
    const button_view *back=panel_incidents_button(2,8);
    assert(back->type==VIEW_ICON && back->icon==texture_find_icon("back") && !back->label[0]);
    assert(panel_incidents_button(2,4)->type==VIEW_ICON_LABEL && panel_incidents_button(2,4)->size==30);
    assert(!strcmp(panel_incidents_button(2,4)->label,"Batterij laag"));
    assert(!strcmp(panel_incidents_button(2,6)->label,"Techniek"));
    uint8_t destination=0;
    const button_view *next=panel_incidents_button(2,7);
    assert(next->type==VIEW_ICON && next->icon==texture_find_icon("next") && !next->label[0]);
    assert(panel_incidents_click(2,7,&destination));
    assert(panel_incidents_button(2,7)->icon==texture_find_icon("previous"));
    assert(panel_incidents_objects(2,objects,&background)==5);
    assert(!strcmp(objects[4].text,"2 / 2"));
    assert(panel_incidents_click(2,7,&destination));
    assert(panel_incidents_click(2,4,&destination)&&!destination);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    assert(panel_incidents_objects(2,objects,&background)==5);
    assert(!strcmp(objects[4].text,"1 / 1") && objects[4].text_alignment==FONT_ALIGN_RIGHT);
    assert(objects[1].icon==texture_find_icon("door") && objects[1].x==27);
    assert(panel_incidents_button(2,3)->icon==objects[1].icon);
    assert(!strcmp(objects[2].text,"15%") && objects[2].text_alignment==FONT_ALIGN_RIGHT);
    assert(objects[3].type==INCIDENT_DEVICE_NAME && objects[3].text_alignment==FONT_ALIGN_LEFT && objects[3].font_family==0);
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_objects(2,objects,&background)==7);
    assert(!strcmp(objects[0].text,"Batterij laag"));
    layout[0]=4;
    layout_size=INCIDENT_ICONS_CONFIG_SIZE;
    layout[ICON_DEVICE]=texture_find_icon("tv");
    layout[ICON_DISMISS]=texture_find_icon("sun");
    assert(panel_incidents_objects(2,objects,&background)==7);
    assert(objects[1].icon==texture_find_icon("tv"));
    assert(panel_incidents_button(2,3)->icon==texture_find_icon("sun"));
    layout[0]=1;
    layout[CFG_RECENT_HOURS]=0;
    layout_size=INCIDENT_CONFIG_SIZE;
    assert(panel_incidents_objects(2,objects,&background)==7);
    assert(objects[1].icon==texture_find_icon("door") && objects[1].x==31);
    assert(objects[2].type==INCIDENT_DEVICE_NAME && objects[2].height==44);
    assert(!strcmp(objects[3].text,"Woonkamer · Sinds 11:14"));
    assert(objects[4].type==MAIN_OVERLAY_RECT && objects[4].height==1);
    assert(!strcmp(objects[5].text,"Batterij") && objects[5].size==21);
    assert(!strcmp(objects[6].text,"15%") && objects[6].text_alignment==FONT_ALIGN_RIGHT);
    assert(objects[6].x+objects[6].width==289 && objects[6].y==164 && objects[6].font_family==0 && objects[6].size==34);
    assert(objects[6].color.red==255 && objects[6].color.green==209 && objects[6].color.blue==123);
    send_dismissal = false;
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_button(2,3)->size==INCIDENT_DISMISS_ICON_SIZE);
    assert(sends==1 && !memcmp(dismissal, wire, 5) && !memcmp(dismissal+5,battery,36));
    sends = 0;
    send_dismissal = true;
    assert(panel_incidents_click(2,3,&destination));
    assert(sends==1 && !memcmp(dismissal, wire, 5) && !memcmp(dismissal+5,battery,36));
    assert(panel_incidents_click(2,8,&destination)&&!destination);
    assert(panel_incidents_click(2,3,&destination)&&!destination);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Gezinskamer-TV"));
    assert(panel_incidents_objects(2,objects,&background)==6);
    assert(objects[1].size==20 && objects[1].x==27);
    assert(objects[2].type==INCIDENT_DEVICE_NAME && objects[2].width==122 && !strcmp(objects[2].text,"Gezinskamer-TV"));
    assert(objects[3].icon==texture_find_icon("camera") && !strcmp(objects[4].text,"Camera"));
    assert(panel_incidents_button(2,3)->icon==texture_find_icon("tv"));
    assert(panel_incidents_button(2,4)->icon==texture_find_icon("camera"));
    assert_unavailable_ink(objects[1].color);
    assert_unavailable_ink(objects[3].color);
    assert_unavailable_ink(panel_incidents_button(2,3)->color);
    assert_unavailable_ink(panel_incidents_button(2,4)->color);
    assert(panel_incidents_click(2,3,&destination)&&!destination);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_objects(2,objects,&background)==6);
    assert(!strcmp(objects[0].text,"Onbeschikbaar"));
    assert(objects[1].icon==texture_find_icon("tv") && objects[1].size==21);
    assert(objects[2].type==INCIDENT_DEVICE_NAME && !strcmp(objects[2].text,"Gezinskamer-TV"));
    assert(!strcmp(objects[3].text,"Woonkamer · Sinds 11:14"));
    assert(!strcmp(objects[5].text,"Onbeschikbaar"));
    assert_unavailable_ink(objects[0].color);
    assert_unavailable_ink(objects[1].color);
    assert_unavailable_ink(objects[5].color);
    assert(panel_incidents_click(2,3,&destination));
    assert(sends==2&&dismissal[4]==2&&!memcmp(dismissal+5,id,36));
    assert(panel_incidents_click(2,8,&destination)&&!destination);
    assert(panel_incidents_click(2,5,&destination)&&!destination);
    layout[16]=37; layout[17]=42; layout[18]=50;
    layout[0]=2;
    layout_size=INCIDENT_COLORS_CONFIG_SIZE;
    memcpy(layout+31,(uint8_t[]){25,35,45,55,65,75,85,95,105},9);
    assert(panel_incidents_valid_config(layout,layout_size,2));
    assert(!panel_incidents_valid_config(layout,INCIDENT_CONFIG_SIZE,2));
    assert(panel_incidents_button(2,8)->color.red==25);
    assert(panel_incidents_objects(2,objects,&background)==6);
    assert(objects[1].type==MAIN_OVERLAY_RECT && objects[1].color.red==37 && objects[1].width==138);
    assert(objects[2].icon==panel_incidents_button(2,3)->icon && objects[2].x==27);
    assert(!strcmp(objects[3].text,"Rook gedetecteerd") && objects[3].text_alignment==FONT_ALIGN_RIGHT);
    assert(objects[4].type==INCIDENT_DEVICE_NAME && !strcmp(objects[4].text,"Rookmelder"));
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_objects(2,objects,&background)==7);
    assert(objects[1].type==MAIN_OVERLAY_RECT && objects[1].color.red==37 && objects[1].color.green==42 && objects[1].color.blue==50);
    assert(objects[2].icon==texture_find_icon("alarm") && objects[2].x==31);
    assert(!strcmp(objects[6].text,"Rook gedetecteerd") && objects[6].y==160);
    assert(panel_incidents_button(2,3)->icon==texture_find_icon("check"));
    assert(panel_incidents_button(2,3)->color.red==55 && objects[4].color.red==85);
    assert(panel_incidents_click(2,8,&destination));
    assert(panel_incidents_click(2,8,&destination));
    layout[16]=layout[17]=layout[18]=0;
    layout[0]=1;
    layout_size=INCIDENT_CONFIG_SIZE;
    layout[1]=4; layout[2]=2; layout[4]=1;
    assert(panel_incidents_valid_config(layout,layout_size,2));
    assert(panel_incidents_objects(2,objects,&background)==6);
    assert(objects[5].icon==texture_find_icon("next") && objects[5].x==226);
    assert(panel_incidents_click(2,2,&destination));
    assert(panel_incidents_objects(2,objects,&background)==6 && !strcmp(objects[4].text,"2 / 5"));
    assert(panel_incidents_click(2,1,&destination));
    layout[1]=8; layout[2]=7; layout[4]=4;
    test_generation(1,200);
    assert(panel_notifications_objects(objects)==3);
    assert(strstr(objects[1].text,"Gezinskamer-TV"));
    assert(!strcmp(objects[2].text,"1/2"));
    assert(objects[2].text_alignment==FONT_ALIGN_RIGHT && objects[2].x+objects[2].width==316);
    assert(panel_incidents_receive(wire,bytes,2200));
    test_generation(1,3199);
    assert(panel_notifications_objects(objects)==3);
    assert(!strcmp(objects[2].text,"1/2"));
    test_generation(1,3200);
    assert(panel_notifications_objects(objects)==3);
    assert(strstr(objects[1].text,"Camera"));
    assert(!strcmp(objects[2].text,"2/2"));
    assert(objects[2].text_alignment==FONT_ALIGN_RIGHT && objects[2].x+objects[2].width==316);
    test_generation(1,6199);
    assert(panel_notifications_objects(objects)==3);
    assert(!strcmp(objects[2].text,"2/2"));
    test_generation(1,6200);
    assert(panel_notifications_objects(objects)==3);
    assert(!strcmp(objects[2].text,"1/2"));
    test_generation(1,47200);
    assert(!panel_notifications_objects(objects));
    token++;
    dispatch_incident(wire, bytes, 47201, false);
    uint8_t initial[512]={0x11,0x20,0x40,0x30,2,193,2,1,0,0,0};
    unsigned initial_size=append(initial,11,"Batterij laag");
    initial[initial_size++]=2;
    initial_size=incident(initial,initial_size,0,false,id,"Afstandsbediening","10%");
    initial_size=append(initial,initial_size,"");
    initial_size=incident(initial,initial_size,0,false,battery,"Deursensor","10%");
    initial_size=append(initial,initial_size,"door");
    dispatch_incident(initial, initial_size, 50000, true);
    test_generation(2,120000);
    assert(panel_incidents_active(2));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afstandsbediening"));
    uint8_t delta[256]={0x11,0x20,0x40,0x30,2,192,1,2,0,0,0,1};
    memcpy(delta+12,id,36);
    unsigned delta_size=48;
    delta[delta_size++]=0;
    delta_size=incident(delta,delta_size,0,false,battery,"Deursensor","9%");
    delta_size=append(delta,delta_size,"door");
    dispatch_incident(delta, delta_size - 1, 120001, false);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afstandsbediening"));
    dispatch_incident(delta, delta_size, 120002, true);
    dispatch_incident(delta, delta_size, 120003, true);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    test_generation(2,200000);
    assert(panel_incidents_objects(2,objects,&background)>0);
    /* Relay events carry no controller-side row positions. */
    uint8_t relay[512]={0x11,0x20,0x40,0x30,2,255,1,1,0,0,0,1,1,0,0,0,0,1,0};
    unsigned relay_size=append(relay,19,"Batterij laag");
    relay[relay_size++]=2;
    relay_size=incident(relay,relay_size,0,false,battery,"Deursensor","10%");
    relay_size=append(relay,relay_size,"door");
    uint8_t syncing[19]={0x11,0x20,0x40,0x30,2,255,0,9,0,0,0,128};
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    dispatch_incident(syncing, sizeof(syncing), 200001, true);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_receive(syncing,sizeof(syncing),200002));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(!panel_incidents_receive(relay,relay_size-1,200003));
    assert(panel_incidents_objects(2,objects,&background)>2);
    assert(!strcmp(objects[6].text,"9%"));
    assert(panel_incidents_receive(relay,relay_size,200999)); /* A refresh keeps the current detail usable. */
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    relay[11]|=64;
    dispatch_incident(relay, relay_size, 201000, true);
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_objects(2,objects,&background)>2);
    assert(!strcmp(objects[6].text,"10%"));
    assert(panel_incidents_click(2,8,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    uint8_t event[512]={0x11,0x20,0x40,0x30,2,255,1,2,0,0,0,0,0,0,0,0,0,1,0};
    unsigned event_size=incident(event,19,0,false,battery,"Deursensor","9%");
    event_size=append(event,event_size,"door");
    assert(!panel_incidents_receive(event,event_size-1,202000));
    assert(panel_incidents_receive(event,event_size,202000));
    test_generation(2,202000);
    assert(panel_incidents_click(2,3,&destination));
    assert(panel_incidents_click(2,3,&destination));
    assert(sends==2); /* Dismissal is kept on the panel. */
    assert(!strcmp(panel_incidents_button(2,3)->label,""));
    assert(panel_incidents_receive(event,event_size,203000));
    assert(!strcmp(panel_incidents_button(2,3)->label,""));
    uint8_t recovered[19+36]={0x11,0x20,0x40,0x30,2,255,0,3,0,0,0,0,0,0,0,0,1,1,0};
    memcpy(recovered+19,battery,36);
    assert(panel_incidents_receive(recovered,sizeof(recovered),204000));
    assert(panel_incidents_receive(event,event_size,205000));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    test_generation(2,205000+86400000);
    assert(!strcmp(panel_incidents_button(2,3)->label,""));
    ++token;
    test_generation(2,86500000+200000);
    assert(panel_incidents_objects(2,objects,&background)==2);
    assert(!strcmp(objects[1].text,"Meldingen synchroniseren…"));
    test_generation(2,86500000+320000);
    assert(panel_incidents_objects(2,objects,&background)==2);
    assert(!strcmp(objects[1].text,"Bronstatus onbekend"));
    ++token;
    syncing[0]=token;
    relay[0]=token;
    relay[11]&=(uint8_t)~64;
    assert(panel_incidents_receive(syncing,sizeof(syncing),86900000));
    assert(panel_incidents_receive(relay,relay_size,86900001));
    assert(panel_incidents_receive(syncing,sizeof(syncing),86900002));
    assert(panel_incidents_objects(2,objects,&background)==2);
    assert(!strcmp(objects[1].text,"Meldingen synchroniseren…"));
    assert(!panel_incidents_button(2,3)->type);
    relay[11]|=64;
    assert(panel_incidents_receive(relay,relay_size,86900003));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Deursensor"));
    assert(panel_incidents_click(2,3,&destination));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    assert(panel_incidents_receive(syncing,sizeof(syncing),86900004));
    assert(!strcmp(panel_incidents_button(2,3)->label,"Afmelden"));
    relay[6]=0;
    unsigned empty_relay=append(relay,19,"Batterij laag");
    relay[empty_relay++]=2;
    assert(panel_incidents_receive(relay,empty_relay,86900005));
    assert(!panel_incidents_button(2,3)->type);
    panel_incidents_objects(2,objects,&background);
    assert(!strcmp(objects[1].text,"Geen open meldingen"));
    // The existing relay carries a normal battery warning in both modes.
    ++token;
    relay[0]=token;
    relay[6]=1;
    assert(panel_incidents_receive(relay,relay_size,86900006));
    test_generation(1,86900006);
    assert(!has_banner());
    assert(!panel_notifications_objects(objects));
    layout_size=INCIDENT_COLORS_CONFIG_SIZE;
    layout[0]=0x83;
    assert(!panel_incidents_valid_config(layout,layout_size,2));
    layout[0]=0x82;
    assert(panel_incidents_valid_config(layout,layout_size,2));
    relay[0] = ++token;
    assert(panel_incidents_receive(relay,relay_size,86900007));
    test_generation(1,86900007);
    assert(has_banner());
    assert(panel_notifications_objects(objects)==3);
    assert(strstr(objects[1].text,"Deursensor"));
    relay[6]=0;
    assert(panel_incidents_receive(relay,empty_relay,86900008));
    test_generation(1,86900008);
    assert(!has_banner());
    assert(!panel_notifications_objects(objects));
    recent_incidents();
    configurable_incident_hours();
    recent_bulk_dismissal();
    permanent_dismissal();
    recent_permanent_banner();
    puts("incident firmware checks passed");
}
