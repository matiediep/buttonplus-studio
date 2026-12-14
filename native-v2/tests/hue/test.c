// Exercise production command, state and scene handling without any network.
#include "../../main/panel_hue.c"
#include <assert.h>

const char hue_roots[] asm("_binary_hue_roots_crt_start")="test";
static const char *reply;
static char sent[128],url[128];
static int writes,method;
static command queued;
// Exercise dynamic scene reads with host memory and a deterministic design token.
void *heap_caps_calloc(size_t count,size_t size,unsigned caps) { return calloc(count,size); }
bool panel_core_scene_stamp(uint8_t kind,uint8_t stamp[12]) {
    if (kind!=DEVICE_SCENE_READ) return false;
    stamp[0]=1;
    return true;
}
// Capture a button press without starting a worker.
int xQueueSend(QueueHandle_t q,const void *v,unsigned timeout) {
    (void)q;(void)timeout;queued=*(const command *)v;return 1;
}
// Deterministic clock and transport doubles.
unsigned xTaskGetTickCount(void) {return 100;}
void *esp_http_client_init(const esp_http_client_config_t *opts) {
    assert(opts->disable_auto_redirect && opts->cert_pem==hue_roots);
    return opts->user_data;
}
int esp_http_client_set_url(void *c,const char *s) {strcpy(url,s);return 0;}
int esp_http_client_set_method(void *c,int m) {method=m;return 0;}
int esp_http_client_set_post_field(void *c,const char *data,int size) {strcpy(sent,data);return 0;}
int esp_http_client_set_header(void *c,const char *key,const char *value) {return 0;}
int esp_http_client_get_status_code(void *c) {return 200;}
bool esp_http_client_is_complete_data_received(void *c) {return true;}
void esp_http_client_cleanup(void *c) {}
// Return the supplied fixture through the real receive callback.
int esp_http_client_perform(void *c) {
    if (method==HTTP_METHOD_PUT) writes++;
    esp_http_client_event_t event={HTTP_EVENT_ON_DATA,(int)strlen(reply),c,(void *)reply};
    return receive(&event);
}

// Check wide device routing, mixed rooms, scene changes and stale commands.
int main(void) {
    char response[4096],scenes[1][37]={"scene1"};
    lamp state[3]={0};
    target targets[3]={{"bulb",0,1},{"room",1,65535},{"plug",2,65535}};
    route routes[]={{3,1,0,2,1},{4,2,0,4,0}};
    bridge b={.targets=targets,.routes=routes,.state=state,.response=response,.scenes=scenes,
        .config={.address="192.168.1.1",.targets=3,.routes=2}};
    reply="{\"data\":[{\"id\":\"bulb\",\"on\":{\"on\":true},\"owner\":{\"rid\":\"12345678-1234-1234-1234-123456789012\"},\"dimming\":{\"brightness\":60},\"color\":{\"xy\":{\"x\":0.3,\"y\":0.4}},\"color_temperature\":{\"mirek\":250,\"mirek_schema\":{\"mirek_minimum\":153,\"mirek_maximum\":454}}}]}";
    assert(refresh(&b,false));
    reply="{\"data\":[{\"id\":\"room\",\"children\":[{\"rtype\":\"device\",\"rid\":\"12345678-1234-1234-1234-123456789012\"}]}]}";
    assert(refresh(&b,true));
    state[2].valid=true;
    assert(!panel_hue_input(&b,1,3,19));
    assert(panel_hue_input(&b,2,3,19));execute(&b,queued);
    assert(writes==1 && strstr(url,"/light/bulb") && strstr(sent,"false"));
    assert(panel_hue_input(&b,2,3,12));execute(&b,queued);
    assert(writes==2 && strstr(sent,"65.00"));
    assert(panel_hue_input(&b,2,3,14));execute(&b,queued);
    assert(writes==3 && strstr(sent,"\"xy\""));
    assert(panel_hue_input(&b,2,3,16));execute(&b,queued);
    assert(writes==4 && strstr(sent,"244"));
    assert(panel_hue_input(&b,4,4,224));execute(&b,queued);
    assert(writes==5 && strstr(url,"/light/plug") && strstr(sent,"true"));
    assert(panel_hue_input(&b,2,3,64));
    reply="{\"errors\":[],\"data\":[{\"id\":\"scene1\",\"group\":{\"rid\":\"room\",\"rtype\":\"room\"},\"actions\":[{\"target\":{\"rid\":\"plug\",\"rtype\":\"light\"}}]}]}";
    execute(&b,queued);assert(writes==5);
    reply="{\"errors\":[],\"data\":[{\"id\":\"scene1\",\"group\":{\"rid\":\"room\",\"rtype\":\"room\"},\"actions\":[{\"target\":{\"rid\":\"bulb\",\"rtype\":\"light\"}}]}]}";
    execute(&b,queued);assert(writes==6 && strstr(url,"/scene/scene1") && strstr(sent,"recall"));
    queued.at-=4000;execute(&b,queued);assert(writes==6);
    state[0].member=false;execute(&b,(command){0,64,100});assert(writes==6);
    state[0].member=true;
    reply="{\"errors\":[],\"data\":[{\"id\":\"abcdef01-1234-1234-1234-123456789012\",\"metadata\":{\"name\":\"Read\"},\"group\":{\"rid\":\"room\",\"rtype\":\"room\"},\"actions\":[{\"target\":{\"rid\":\"bulb\",\"rtype\":\"light\"}}]}]}";
    assert(panel_hue_input(&b,2,3,DEVICE_SCENE_READ));
    execute(&b,queued);
    uint8_t *list=atomic_exchange(&b.scene_result,NULL);
    assert(list && list[20]==1 && !strcmp((const char *)list+22,"Read") && writes==6);
    queued.code=64;
    execute(&b,queued);
    assert(writes==6);
    free(atomic_exchange(&b.scene_result,NULL));
    memcpy(queued.stamp,list,12);
    free(list);
    execute(&b,queued);
    assert(writes==7 && strstr(url,"/scene/abcdef01-"));
    puts("Hue firmware routing, adjustments, scene checks and expiry passed.");
}
