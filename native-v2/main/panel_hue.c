#include "panel_hue.h"
#include "panel_core.h"
#include "device_list.h"
#include "mbedtls/sha256.h"
#include "panel_http.h"
#include "hardware.h"
#include "shared_values.h"
#include "esp_http_client.h"
#include "esp_heap_caps.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "mbedtls/platform_util.h"
#include "cJSON.h"
#include <math.h>
#include <stdatomic.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

// Little-endian placement tables. No mutable global state or unconditional startup.
typedef struct __attribute__((packed)) {
    char address[16],bridge[17],key[129],on[16],off[16];
    uint16_t targets,routes,bindings,scenes;
} header;
typedef struct __attribute__((packed)) {char id[37]; uint8_t kind; uint16_t room;} target;
typedef struct __attribute__((packed)) {uint16_t index,to,first; uint8_t page,count;} route;
typedef struct __attribute__((packed)) {uint16_t to,id; uint8_t field;} binding;
typedef struct {uint16_t route; uint8_t code; TickType_t at; uint8_t stamp[12];} command;
typedef struct {uint16_t id; char text[20];} reading;
typedef struct {
    char owner[37];
    bool valid,on,member,white,color,dim,temperature;
    float brightness,hue,saturation,kelvin;
    int min,max;
} lamp;
enum { RESPONSE_MAX=256*1024 };
typedef struct panel_hue {
    atomic_bool stop;
    _Atomic(uint8_t *) scene_result;
    QueueHandle_t commands,results;
    esp_http_client_handle_t client;
    char *response;
    size_t length,bytes;
    target *targets;
    route *routes;
    binding *bindings;
    char (*scenes)[37];
    lamp *state;
    header config;
} bridge;
extern const char hue_roots[] asm("_binary_hue_roots_crt_start");

// Collect bounded responses outside internal RAM, including chunked replies.
static esp_err_t receive(esp_http_client_event_t *event) {
    bridge *b=event->user_data;
    if (event->event_id==HTTP_EVENT_ON_DATA) {
        if (b->length+event->data_len>RESPONSE_MAX) { b->length=RESPONSE_MAX+1; return ESP_FAIL; }
        memcpy(b->response+b->length,event->data,event->data_len);
        b->length+=event->data_len;
    }
    return ESP_OK;
}

// Reuse one authenticated HTTPS connection. No redirects or application retries.
static bool request(bridge *b,const char *resource,const char *id,const char *body) {
    if (atomic_load(&b->stop)) return false;
    // An empty non-null body clears the preceding PUT without deleting an absent header.
    char url[128];
    snprintf(url,sizeof(url),"https://%s/clip/v2/resource/%s%s%s",b->config.address,resource,id?"/":"",id?id:"");
    b->length=0;
    if (!b->client) {
        esp_http_client_config_t options={.url=url,.common_name=b->config.bridge,.cert_pem=hue_roots,
            .timeout_ms=3500,.disable_auto_redirect=true,.event_handler=receive,.user_data=b};
        b->client=esp_http_client_init(&options);
        if (!b->client) return false;
    }
    esp_http_client_handle_t c=b->client;
    if (esp_http_client_set_url(c,url) ||
        esp_http_client_set_method(c,body?HTTP_METHOD_PUT:HTTP_METHOD_GET) ||
        esp_http_client_set_post_field(c,body?body:"",body?strlen(body):0) ||
        esp_http_client_set_header(c,"hue-application-key",b->config.key) ||
        esp_http_client_set_header(c,"Content-Type","application/json") ||
        esp_http_client_perform(c)!=ESP_OK || esp_http_client_get_status_code(c)!=200 ||
        b->length>RESPONSE_MAX || !esp_http_client_is_complete_data_received(c)) {
        esp_http_client_cleanup(c);
        b->client=NULL;
        return false;
    }
    b->response[b->length]=0;
    return true;
}

#define GET(obj,key) cJSON_GetObjectItemCaseSensitive(obj,key)
#define STR(obj,key) cJSON_GetStringValue(GET(obj,key))
#define NUM(obj,key) ((float)cJSON_GetNumberValue(GET(obj,key)))

// Match only provisioned UUIDs, never constructing routes from Bridge names.
static int find_target(bridge *b,const char *id) {
    if (id) for (int i=0;i<b->config.targets;i++) if (!strcmp(id,b->targets[i].id)) return i;
    return -1;
}

// Clip an adjustment at both ends of a physical range.
static float clip(float n,float low,float high) {return fminf(high,fmaxf(low,n));}

// Convert linear RGB into display channels.
static float gamma_channel(float c) {
    return c<=0.0031308f?12.92f*fmaxf(c,0):1.055f*powf(c,1/2.4f)-0.055f;
}

// Convert Bridge xy to the same hue and saturation used by Desktop.
static void chroma(lamp *s,cJSON *xy) {
    float x=NUM(xy,"x"),y=NUM(xy,"y");
    if (!(y>0 && x>=0 && x<=1 && y<=1)) return;
    float z=(1-x-y)/y;
    x/=y;
    float r=1.656492f*x-.354851f-.255038f*z,g=-.707196f*x+1.655397f+.036152f*z,d=.051713f*x-.121364f+1.01153f*z;
    float top=fmaxf(r,fmaxf(g,d));
    if (!(top>0)) return;
    r=gamma_channel(r/top);g=gamma_channel(g/top);d=gamma_channel(d/top);
    float delta=1-fminf(r,fminf(g,d));
    float sector=delta<.00001f?0:r>=g&&r>=d?(g-d)/delta:g>=d?2+(d-r)/delta:4+(r-g)/delta;
    s->hue=fmodf(sector+6,6)*60;
    s->saturation=delta;
    s->color=true;
}

// Convert the current HSV state to one Studio palette channel.
static float channel(float hue,float saturation,int offset) {
    float phase=fmodf(offset+hue/60,6);
    return 1-saturation*clip(fminf(phase,4-phase),0,1);
}

// Decode a light or verify a configured membership against the current room.
static void resource_state(bridge *b,cJSON *item,bool rooms) {
    int i=find_target(b,STR(item,"id"));
    if (i<0 || (b->targets[i].kind==1)!=rooms) return;
    if (rooms) {
        cJSON *child;
        cJSON_ArrayForEach(child,GET(item,"children")) {
            const char *id=STR(child,"rid"),*type=STR(child,"rtype");
            if (!id || !type || strcmp(type,"device")) continue;
            for (int j=0;j<b->config.targets;j++)
                if (b->targets[j].room==i && b->state[j].valid && !strcmp(id,b->state[j].owner))
                    b->state[j].member=true;
        }
        return;
    }
    lamp *s=&b->state[i];
    const char *owner=STR(GET(item,"owner"),"rid");
    cJSON *on=GET(GET(item,"on"),"on");
    if (!owner || strlen(owner)!=36 || !cJSON_IsBool(on)) return;
    strcpy(s->owner,owner);s->valid=true;s->on=cJSON_IsTrue(on);
    if (b->targets[i].kind==2) return;
    s->brightness=NUM(GET(item,"dimming"),"brightness");
    s->dim=s->brightness>=0 && s->brightness<=100;
    cJSON *white=GET(item,"color_temperature"),*schema=GET(white,"mirek_schema");
    float min=NUM(schema,"mirek_minimum"),max=NUM(schema,"mirek_maximum"),m=NUM(white,"mirek");
    if (min>0 && max>=min && max<1000) {
        s->min=min;s->max=max;s->white=true;
        s->kelvin=m>0?clip(1000000/m,2200,6500):4350;
        s->temperature=cJSON_IsTrue(GET(white,"mirek_valid"));
    }
    chroma(s,GET(GET(item,"color"),"xy"));
}

// Parse one object at a time to bound transient heap use for large Bridges.
static bool refresh(bridge *b,bool rooms) {
    if (!request(b,rooms?"room":"light",NULL,NULL)) return false;
    const char *p=strstr(b->response,"\"data\"");
    if (!p || !(p=strchr(p,'['))) return false;
    const char *end=b->response+b->length;
    for (++p;p<end;) {
        p+=strspn(p," \r\n\t,");
        if (*p==']') return true;
        cJSON *item=cJSON_ParseWithLengthOpts(p,end-p,&p,false);
        if (!item) return false;
        resource_state(b,item,rooms);
        cJSON_Delete(item);
    }
    return false;
}

// Select an active compatible member for each independent room reading.
static lamp aggregate(bridge *b,int i) {
    if (b->targets[i].kind!=1) return b->state[i];
    lamp out={0};
    for (int pass=1;pass>=0;pass--) for (int j=0;j<b->config.targets;j++) {
        lamp s=b->state[j];
        if (!s.member || b->targets[j].room!=i || s.on!=pass) continue;
        out.valid=true;out.on|=s.on;
        if (!out.dim && s.dim) {out.dim=true;out.brightness=s.brightness;}
        if (!out.white && s.white) {out.white=true;out.kelvin=s.kelvin;out.temperature=s.temperature;}
        if (!out.color && s.color) {out.color=true;out.hue=s.hue;out.saturation=s.saturation;}
    }
    return out;
}

// Format status, tile color and detail readings for the existing renderer.
static void readings(bridge *b) {
    for (unsigned i=0;i<b->config.bindings;i++) {
        binding v=b->bindings[i];
        lamp s=aggregate(b,v.to);
        if (!s.valid) continue;
        reading r={.id=v.id};
        float t=(s.kelvin-2200)/4300;
        switch (v.field) {
        case 0: strcpy(r.text,s.on?b->config.on:b->config.off);break;
        case 1: if (s.dim) snprintf(r.text,sizeof(r.text),"%d%%",(int)roundf(s.brightness));break;
        case 2:
            if (!s.on) strcpy(r.text,"off");
            else if (s.white && (s.temperature || !s.color))
                snprintf(r.text,sizeof(r.text),"#%02X%02X%02X",(unsigned)roundf(255-85*t),(unsigned)roundf(179+34*t),(unsigned)roundf(105+150*t));
            else if (!s.color) strcpy(r.text,"#FFD17B");
            else snprintf(r.text,sizeof(r.text),"#%02X%02X%02X",(unsigned)roundf(255*channel(s.hue,s.saturation,5)),
                (unsigned)roundf(255*channel(s.hue,s.saturation,3)),(unsigned)roundf(255*channel(s.hue,s.saturation,1)));
            break;
        case 3: if (s.white) snprintf(r.text,sizeof(r.text),"%d K",(int)roundf(s.kelvin));break;
        case 4: if (s.color) snprintf(r.text,sizeof(r.text),"%d°",(int)fminf(359,roundf(s.hue)));break;
        case 5: if (s.color) snprintf(r.text,sizeof(r.text),"%d%%",(int)roundf(s.saturation*100));break;
        }
        if (*r.text && !xQueueSend(b->results,&r,pdMS_TO_TICKS(100))) break;
    }
}

// A saved scene can change after placement. Verify every current action before recall.
static void recall(bridge *b,route r,unsigned index) {
    if (index>=r.count || b->targets[r.to].kind!=1) return;
    const char *id=b->scenes[r.first+index];
    if (!request(b,"scene",id,NULL)) return;
    cJSON *root=cJSON_Parse(b->response),*data=GET(root,"data"),*scene=cJSON_GetArrayItem(data,0);
    cJSON *group=GET(scene,"group"),*actions=GET(scene,"actions"),*action;
    const char *room=STR(group,"rid"),*type=STR(group,"rtype"),*actual=STR(scene,"id");
    bool valid=cJSON_GetArraySize(data)==1 && actual && !strcmp(actual,id) && type && !strcmp(type,"room") &&
        room && !strcmp(room,b->targets[r.to].id) && cJSON_IsArray(actions) && cJSON_GetArraySize(actions)>0 &&
        cJSON_IsArray(GET(root,"errors")) && !cJSON_GetArraySize(GET(root,"errors"));
    cJSON_ArrayForEach(action,actions) {
        cJSON *dest=GET(action,"target");
        const char *kind=STR(dest,"rtype");
        int j=find_target(b,STR(dest,"rid"));
        if (!kind || strcmp(kind,"light") || j<0 || !b->state[j].member || b->targets[j].room!=r.to) valid=false;
    }
    cJSON_Delete(root);
    if (valid) request(b,"scene",id,"{\"recall\":{\"action\":\"active\"}}");
}

static bool uuid(const char *id);

// Check every action against the same freshly resolved set of trusted room lights.
static bool room_scene(bridge *b,route r,cJSON *scene) {
    cJSON *group=GET(scene,"group"),*actions=GET(scene,"actions"),*action;
    const char *type=STR(group,"rtype"),*room=STR(group,"rid");
    if (!type || strcmp(type,"room") || !room || strcmp(room,b->targets[r.to].id) ||
        !cJSON_IsArray(actions) || !cJSON_GetArraySize(actions)) return false;
    cJSON_ArrayForEach(action,actions) {
        cJSON *dest=GET(action,"target");
        const char *kind=STR(dest,"rtype");
        int j=find_target(b,STR(dest,"rid"));
        if (!kind || strcmp(kind,"light") || j<0 || !b->state[j].member || b->targets[j].room!=r.to) return false;
    }
    return true;
}

// Reuse the Hue worker and HTTPS session. Keep all temporary lists in external RAM.
static void refresh_scenes(bridge *b,route r,command cmd) {
    if (b->targets[r.to].kind!=1 || !request(b,"scene",NULL,NULL)) return;
    cJSON *root=cJSON_Parse(b->response),*data=GET(root,"data"),*scene;
    if (!cJSON_IsArray(data) || !cJSON_IsArray(GET(root,"errors")) || cJSON_GetArraySize(GET(root,"errors"))) {
        cJSON_Delete(root);
        return;
    }
    const size_t limit=21+128*98;
    uint8_t *wire=heap_caps_calloc(1,limit+128*37,MALLOC_CAP_SPIRAM);
    if (!wire) {cJSON_Delete(root);return;}
    uint8_t *ids=wire+limit;
    unsigned count=0,size=0;
    bool complete=true;
    cJSON_ArrayForEach(scene,data) {
        if (!room_scene(b,r,scene)) continue;
        const char *name=STR(GET(scene,"metadata"),"name"),*id=STR(scene,"id");
        if (!name || !*name || !id || !uuid(id)) continue;
        size_t length=strlen(name);
        if (length>96 || count>=128) {complete=false;break;}
        memcpy(ids+count*37,id,37);
        wire[21+size++]=length;
        memcpy(wire+21+size,name,length+1);
        size+=length+1;
        count++;
    }
    cJSON_Delete(root);
    uint8_t hash[32];
    if (!complete || mbedtls_sha256(wire+21,limit-21+count*37,hash,0)!=0) {free(wire);return;}
    unsigned index=cmd.code-64;
    if (index<count && !memcmp(cmd.stamp+4,hash,8)) {
        if (xTaskGetTickCount()-cmd.at<=pdMS_TO_TICKS(3500))
            request(b,"scene",(char *)ids+index*37,"{\"recall\":{\"action\":\"active\"}}");
        free(wire);
        return;
    }
    memcpy(wire,cmd.stamp,4);
    memcpy(wire+4,hash,8);
    wire[12]=255;wire[13]=r.page;wire[14]=r.index;wire[15]=r.index>>8;
    wire[16]=size;wire[17]=size>>8;wire[20]=count;
    free(atomic_exchange(&b->scene_result,wire));
}

// Inverse gamma for Bridge xy commands.
static float linear(float v) {return v<=.04045f?v/12.92f:powf((v+.055f)/1.055f,2.4f);}

// Turn one absolute adjustment into a bounded body for a compatible light.
static bool update(char body[128],lamp current,lamp member,unsigned code) {
    // Overview operations use the same local Hue semantics as the detail controls.
    if (code>=LAMP_STEP_EVENT && code<=LAMP_TOGGLE_EVENT) code=9+code-LAMP_STEP_EVENT;
    if (code==19 || code==224 || code==9 || code==10 || code==PANEL_SINGLE) {
        bool on=code==10 || (code!=9 && !current.on);
        snprintf(body,128,"{\"on\":{\"on\":%s}}",on?"true":"false");
        return true;
    }
    if (code==226 || code==227) code-=215;
    bool fine=code>=20 && code<=27;
    if (fine) code-=9;
    if (code<11 || code>18) return false;
    float step=(code%2?-1:1)/(fine?5.f:1.f);
    if (code<=12 && member.dim) {
        float value=clip(current.brightness+5*step,0,100);
        if (!value) strcpy(body,"{\"on\":{\"on\":false}}");
        else snprintf(body,128,"{\"on\":{\"on\":true},\"dimming\":{\"brightness\":%.2f}}",value);
    } else if ((code==15 || code==16) && member.white) {
        float kelvin=clip(current.kelvin+100*step,2200,6500);
        snprintf(body,128,"{\"color_temperature\":{\"mirek\":%d}}",(int)clip(roundf(1000000/kelvin),member.min,member.max));
    } else if ((code==13 || code==14 || code>=17) && member.color) {
        float hue=current.hue,sat=current.saturation;
        if (code<=14) {hue=fmodf(hue+360+step*15,360);if (sat<=.00001f) sat=1;}
        else sat=clip(sat+step*.1f,0,1);
        float r=linear(channel(hue,sat,5)),g=linear(channel(hue,sat,3)),d=linear(channel(hue,sat,1));
        float x=.664511f*r+.154324f*g+.162028f*d,y=.283881f*r+.668433f*g+.047685f*d,z=.000088f*r+.07231f*g+.986039f*d;
        snprintf(body,128,"{\"color\":{\"xy\":{\"x\":%.6f,\"y\":%.6f}}}",x/(x+y+z),y/(x+y+z));
    } else return false;
    return true;
}

// Send one command only to the intended currently present targets.
static void execute(bridge *b,command cmd) {
    route r=b->routes[cmd.route];
    lamp current=aggregate(b,r.to);
    if (!current.valid || xTaskGetTickCount()-cmd.at>pdMS_TO_TICKS(3500)) return;
    if (cmd.code==DEVICE_SCENE_READ || ((cmd.stamp[0]|cmd.stamp[1]|cmd.stamp[2]|cmd.stamp[3]) && cmd.code>=64 && cmd.code<192)) {
        refresh_scenes(b,r,cmd);
        return;
    }
    if (cmd.code>=64 && cmd.code<192) {recall(b,r,cmd.code-64);return;}
    for (int i=0;i<b->config.targets;i++) {
        if (b->targets[i].kind==1 || (i!=r.to && !(b->state[i].member && b->targets[i].room==r.to))) continue;
        char body[128];
        if (update(body,current,b->state[i],cmd.code) && !request(b,"light",b->targets[i].id,body)) break;
    }
}

// Release all resources on a design change or partial startup.
static void release(bridge *b) {
    if (b->client) esp_http_client_cleanup(b->client);
    if (b->commands) vQueueDelete(b->commands);
    if (b->results) vQueueDelete(b->results);
    free(atomic_exchange(&b->scene_result,NULL));
    free(b->response);free(b->state);
    mbedtls_platform_zeroize(b,b->bytes);
    free(b);
}

// Poll independently of the Desktop connection, never replay a failed button press.
static void worker(void *arg) {
    bridge *b=arg;
    command cmd;
    bool pending=false,rooms=false;
    for (int i=0;i<b->config.targets;i++) rooms|=b->targets[i].kind==1;
    while (!atomic_load(&b->stop)) {
        memset(b->state,0,sizeof(lamp)*b->config.targets);
        if (refresh(b,false)) {
            if (rooms && !refresh(b,true))
                for (int i=0;i<b->config.targets;i++) b->state[i].member=false;
            if (pending) {
                execute(b,cmd);
                pending=xQueueReceive(b->commands,&cmd,pdMS_TO_TICKS(350));
                continue;
            }
            readings(b);
        }
        pending=xQueueReceive(b->commands,&cmd,pdMS_TO_TICKS(5000));
    }
    release(b);
    vTaskDelete(NULL);
}

// Accept only canonical resource IDs for use in URLs.
static bool uuid(const char *id) {
    for (int i=0;i<36;i++) {
        if (i==8 || i==13 || i==18 || i==23) {if (id[i]!='-') return false;}
        else if (!id[i] || !strchr("0123456789abcdef",id[i])) return false;
    }
    return !id[36];
}

// Validate table lengths and references before allocating queues or opening sockets.
static bool decode(bridge *b,size_t size) {
    header *h=&b->config;
    if (!h->targets || !h->bindings || h->targets>512 || h->bindings>4096 ||
        size!=sizeof(*h)+40*h->targets+8*h->routes+5*h->bindings+37*h->scenes ||
        h->address[15] || h->bridge[16] || h->key[128] || h->on[15] || h->off[15] ||
        strspn(h->bridge,"0123456789abcdef")!=16 || !h->key[0] ||
        strspn(h->key,"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_")!=strlen(h->key)) return false;
    unsigned a,c,d,e;
    char extra;
    if (sscanf(h->address,"%u.%u.%u.%u%c",&a,&c,&d,&e,&extra)!=4 || c>255 || d>255 || e>255 ||
        !(a==10 || (a==192 && c==168) || (a==172 && c>=16 && c<=31))) return false;
    b->targets=(target *)(h+1);
    b->routes=(route *)(b->targets+h->targets);
    b->bindings=(binding *)(b->routes+h->routes);
    b->scenes=(void *)(b->bindings+h->bindings);
    for (int i=0;i<h->targets;i++) {
        target t=b->targets[i];
        if (!uuid(t.id) || t.kind>2 || (t.room!=65535 && (t.kind || t.room>=h->targets || b->targets[t.room].kind!=1))) return false;
    }
    for (int i=0;i<h->routes;i++) {
        route r=b->routes[i];
        if (r.to>=h->targets || r.first+r.count>h->scenes || r.count>128) return false;
    }
    for (int i=0;i<h->bindings;i++)
        if (b->bindings[i].to>=h->targets || b->bindings[i].field>5 || b->bindings[i].id<256) return false;
    for (int i=0;i<h->scenes;i++) if (!uuid(b->scenes[i])) return false;
    return true;
}

// Allocate the runtime only when a local Hue record is active.
bridge *panel_hue_start(const uint8_t *data,size_t size) {
    if (size<sizeof(header)+28 || size>131072) return NULL;
    size_t bytes=sizeof(bridge)+size;
    bridge *b=heap_caps_calloc(1,bytes,MALLOC_CAP_SPIRAM);
    if (!b) return NULL;
    b->bytes=bytes;
    atomic_init(&b->stop,false);
    atomic_init(&b->scene_result,NULL);
    if (panel_http_open_hue(data,size,(uint8_t *)&b->config) && decode(b,size-28)) {
        b->response=heap_caps_malloc(RESPONSE_MAX+1,MALLOC_CAP_SPIRAM);
        b->state=heap_caps_calloc(b->config.targets,sizeof(lamp),MALLOC_CAP_SPIRAM);
        b->results=xQueueCreate(32,sizeof(reading));
        b->commands=xQueueCreate(12,sizeof(command));
        if (b->response && b->state && b->results && b->commands &&
            xTaskCreate(worker,"hue",9216,b,3,NULL)==pdPASS) return b;
    }
    release(b);
    return NULL;
}

// The worker owns its detached copy and cannot publish into the next design.
void panel_hue_stop(bridge *b) {
    if (b) atomic_store(&b->stop,true);
}

// Never forward a local command to Desktop, including when the queue is full.
bool panel_hue_input(bridge *b,uint8_t page,uint16_t index,uint8_t code) {
    bool found=false;
    for (int i=0;i<b->config.routes;i++) if (b->routes[i].page==page && b->routes[i].index==index) {
        command cmd={.route=i,.code=code,.at=xTaskGetTickCount()};
        panel_core_scene_stamp(code,cmd.stamp);
        xQueueSend(b->commands,&cmd,0);
        found=true;
    }
    return found;
}

// Only the main task mutates shared display values.
void panel_hue_publish(bridge *b) {
    uint8_t *wire=atomic_exchange(&b->scene_result,NULL);
    if (wire) {
        panel_core_scene_fragment(wire,21+device_list_u16(wire+16));
        free(wire);
    }
    reading r;
    for (int i=0;i<32 && xQueueReceive(b->results,&r,0);i++) {
        uint8_t wire[24]={0,r.id,r.id>>8,strlen(r.text)};
        memcpy(wire+4,r.text,wire[3]);
        bool changed;
        if (shared_value_set(wire,4+wire[3],&changed)==ESP_OK && changed) hardware_shared_value_changed(r.id);
    }
}
