#include "panel_weather.h"
#include "cJSON.h"
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <time.h>
#include <limits.h>
#ifdef ESP_PLATFORM
#include "hardware.h"
#include "shared_values.h"
#include "esp_heap_caps.h"
#include "esp_http_client.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include <stdatomic.h>
#endif

enum { SITES=8, DAYS=5, SLOTS=24, RESPONSE=16384 };
typedef struct { uint8_t id,field,decimals,style; char suffix[12]; } route;
typedef struct { uint8_t version,count; char names[16][24]; } header;
typedef struct {
    int32_t lat,lon;
    bool rain,hourly,expired;
    const char *zone, *wet;
    const uint8_t *rules[2];
    const route *rows;
    unsigned count;
    int64_t due,expires;
} site;
typedef struct {
    const header *config;
    site locations[SITES];
#ifdef ESP_PLATFORM
    atomic_bool stop;
    QueueHandle_t results;
#endif
} weather;
typedef struct { uint8_t id; char text[49]; } reading;
typedef struct {
    double value[57];
    char series[25],next[24],hours[5][6],until[6],date[11];
    int weekday;
} report;

// Read packed placement integers without alignment assumptions.
static uint32_t word(const uint8_t *p) {
    return p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}

// Validate the variable-length tables before exposing a route to the worker.
static bool decode(weather *w,const uint8_t *data,size_t size) {
    if (size<sizeof(header) || data[0]!=1 || !data[1] || data[1]>SITES) return false;
    w->config=(const header *)data;
    const uint8_t *p=data+sizeof(header),*end=data+size;
    for (int i=0;i<16;i++) if (w->config->names[i][23]) return false;
    bool used[256]={0};
    for (unsigned i=0;i<data[1];i++) {
        site *s=&w->locations[i];
        if (end-p<74 || p[0]>1 || !p[1] || p[73]) return false;
        s->rain=p[0];s->count=p[1];s->lat=word(p+2);s->lon=word(p+6);
        int limit=s->rain?9000:900000;
        if (s->lat < -limit || s->lat>limit || s->lon < -2*limit || s->lon>2*limit) return false;
        s->zone=(const char *)p+10;
        if (!*s->zone || strspn(s->zone,"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_+-/")!=strlen(s->zone)) return false;
        p+=74;
        if (s->rain) {
            if (end-p<144 || p[47] || p[95] || p[143]) return false;
            s->wet=(const char *)p;p+=144;
            for (int j=0;j<2;j++) {
                if (end-p<3 || *p>48 || end-p<3+6*(*p)) return false;
                s->rules[j]=p;
                p+=3+6*(*p);
            }
        }
        if ((size_t)(end-p)<sizeof(route)*s->count) return false;
        s->rows=(const route *)p;
        for (unsigned j=0;j<s->count;j++) {
            route r=s->rows[j];
            if (!r.id || used[r.id] || r.field>=(s->rain?24:57) || r.style>15 || r.decimals>3 || r.suffix[11]) return false;
            used[r.id]=true;
            if (!s->rain && r.field>=48) s->hourly=true;
        }
        p+=sizeof(route)*s->count;
    }
    return p==end;
}

// Check the complete record before committing a new design.
bool panel_weather_valid(const uint8_t *data,size_t size) {
    weather w={0};
    return decode(&w,data,size);
}

// Map provider codes to the existing weather icon keys.
static const char *condition(int code) {
    switch (code) {
        case 0:return "zonnig";case 1:return "lichtbewolkt";case 2:return "halfbewolkt";case 3:return "zwaarbewolkt";
        case 45:case 48:return "mist";
        case 51:case 53:case 55:case 56:case 57:return "motregen";
        case 61:case 63:case 65:case 66:case 67:return "regen";
        case 71:case 73:case 75:case 77:case 85:case 86:return "sneeuw";
        case 80:case 81:case 82:return "buien";
        case 95:case 96:case 99:return "bliksem";
        default:return "unknown";
    }
}

// Use the same km/h thresholds as Studio.
static double wind(double kmh) {
    const double thresholds[]={.3,1.6,3.4,5.5,8,10.8,13.9,17.2,20.8,24.5,28.5,32.7};
    if (!(kmh>=0)) return NAN;
    int n=0;
    while (n<12 && kmh/3.6>=thresholds[n]) n++;
    return n;
}

#define FIELD(obj,name) cJSON_GetObjectItemCaseSensitive(obj,name)
#define AT(obj,name,i) cJSON_GetArrayItem(FIELD(obj,name),i)

// Decode today's local date and five forecast days. Reject stale or incomplete dates.
static bool forecast(report *out,const cJSON *root,time_t now) {
    const cJSON *daily=FIELD(root,"daily"),*current=FIELD(root,"current"),*hours=FIELD(root,"hourly");
    double offset=cJSON_GetNumberValue(FIELD(root,"utc_offset_seconds"));
    if (!isfinite(offset) || fabs(offset)>50400) return false;
    time_t local=now+(int)offset;
    struct tm day;
    if (!gmtime_r(&local,&day) || !strftime(out->date,sizeof(out->date),"%Y-%m-%d",&day)) return false;
    out->weekday=day.tm_wday;
    const char *today=cJSON_GetStringValue(FIELD(current,"time"));
    if (!today || strncmp(today,out->date,10)) return false;
    const char *keys[]={"relative_humidity_2m","shortwave_radiation","temperature_2m","weather_code"};
    for (int i=0;i<4;i++) out->value[i]=cJSON_GetNumberValue(FIELD(current,keys[i]));
    const char *daily_keys[]={"weather_code","temperature_2m_max","temperature_2m_min","precipitation_probability_max",
        "uv_index_max","wind_speed_10m_max","precipitation_sum"};
    double low=INFINITY,high=-INFINITY;
    for (int i=0;i<DAYS;i++,local+=86400) {
        char expected[11];
        const char *date=cJSON_GetStringValue(AT(daily,"time",i));
        if (!date || !gmtime_r(&local,&day) || !strftime(expected,sizeof(expected),"%Y-%m-%d",&day) || strcmp(date,expected)) return false;
        double *v=out->value+13+7*i;
        for (int j=0;j<7;j++) v[j]=cJSON_GetNumberValue(AT(daily,daily_keys[j],i));
        v[5]=wind(v[5]);
        if (v[2]>=-150 && v[1]<=150 && v[2]<=v[1]) {low=fmin(low,v[2]);high=fmax(high,v[1]);}
    }
    if (!isfinite(low)) return false;
    out->value[5]=low=floor(low/5)*5;
    out->value[7]=high=fmax(low+10,ceil(high/5)*5);
    out->value[6]=(low+high)/2;
    const char *hour_keys[]={"weather_code","temperature_2m","precipitation_probability"};
    for (int i=0;hours && i<26;i++) {
        const char *stamp=cJSON_GetStringValue(AT(hours,"time",i));
        if (!stamp || strlen(stamp)!=16 || strncmp(stamp,out->date,10)) continue;
        for (int j=0;j<3;j++) if (!strcmp(stamp+10,((const char *[]){"T09:00","T15:00","T21:00"})[j]))
            for (int k=0;k<3;k++) out->value[48+j*3+k]=cJSON_GetNumberValue(AT(hours,hour_keys[k],i));
    }
    return true;
}

// Format a forecast point using the placement's clock transitions, including DST.
static void clock_text(char text[6],time_t utc,const uint8_t *rules) {
    const uint8_t *offset=rules+1;
    for (int i=0;i<rules[0];i++) {
        const uint8_t *next=rules+3+i*6;
        if (utc<word(next)) break;
        offset=next+4;
    }
    time_t local=utc+(int16_t)(offset[0]|offset[1]<<8)*60;
    struct tm t;
    gmtime_r(&local,&t);
    strftime(text,6,"%H:%M",&t);
}

// Decode the two-hour rain series and reject stale, missing or unordered rows.
static bool rain(report *out,const site *s,char *text,time_t now) {
    time_t start=now-now%300,anchor=0,wet=0,last=0;
    double rates[SLOTS],highest=0,sums[3]={0},bands[8]={0};
    int count=0,samples[3]={0},points[8]={0};
    const int minutes[]={30,60,120};
    for (int i=0;i<SLOTS;i++) rates[i]=NAN;
    char *save=NULL;
    for (char *line=strtok_r(text,"\r\n",&save);line;line=strtok_r(NULL,"\r\n",&save)) {
        if (count>=26 || strlen(line)!=9 || line[3]!='|' || strspn(line,"0123456789")!=3) return false;
        int code=atoi(line);
        if (code>255) return false;
        char stamp[6];
        if (!count) {
            for (int i=-5;i<=10;i++) {
                time_t candidate=now-now%60+i*60;
                clock_text(stamp,candidate,s->rules[0]);
                if (!strcmp(stamp,line+4)) {anchor=candidate;break;}
            }
            if (!anchor) return false;
        }
        time_t at=anchor+300*count++;
        clock_text(stamp,at,s->rules[0]);
        if (strcmp(stamp,line+4)) return false;
        if (at<now-300 || at>now+7200) continue;
        last=at;
        double rate=code?pow(10,(code-109)/32.):0;
        if (!wet && rate>=.1) wet=at;
        if (at>=start && at<start+7200) {
            rates[(at-start)/300]=rate;
            highest=fmax(highest,rate);
        }
        if (at<now) continue;
        for (int i=0;i<3;i++) if (at<=now+60*minutes[i] && samples[i]++<minutes[i]/5) sums[i]+=rate/12;
        int k=(at-now)/900;
        if (k<8) {bands[k]=fmax(bands[k],rate);points[k]++;}
    }
    if (last<now) return false;
    for (int i=0;i<3;i++) if (samples[i]>=minutes[i]/5) out->value[13+i]=sums[i];
    for (int i=0;i<8;i++) if (points[i]==3) out->value[16+i]=bands[i];
    if (wet) {
        out->value[0]=wet<=now?0:1;
        out->value[11]=fmax(0,ceil((wet-now)/60.));
        clock_text(out->next,wet,s->rules[1]);
    } else if (samples[0]>=6) out->value[0]=2;
    clock_text(out->until,last,s->rules[1]);
    const int scales[]={1,2,5,10,20,50,100,200,500,1000,10000,100000};
    int scale=0;
    while (scale<11 && highest>scales[scale]) scale++;
    out->value[3]=scales[scale];out->value[4]=scales[scale]/2.;
    for (int i=0;i<SLOTS;i++) {
        int n=isfinite(rates[i])?(rates[i]>0?fmax(1,round(rates[i]*35/scales[scale])):0):-1;
        out->series[i]=n<0?'-':"0123456789abcdefghijklmnopqrstuvwxyz"[n];
    }
    for (int i=0;i<5;i++) clock_text(out->hours[i],start+i*1800,s->rules[1]);
    return true;
}

// Convert a provider result to the same short strings consumed by existing screens.
static void format(reading *r,const weather *w,const site *s,const report *out,route row) {
    int field=row.field;
    double n=out->value[field];
    const char *text=NULL;
    r->id=row.id;
    if (s->rain) {
        if (field==0 && isfinite(n)) text=s->wet+48*(int)n;
        if (field==1) {
            if (out->value[0]==1) {
                snprintf(r->text,sizeof(r->text),"%d min · %.5s",(int)out->value[11],out->next);
                return;
            }
            text=" ";
        }
        if (field==2) text=out->series;
        if (field>=5 && field<=9) text=out->hours[field-5];
        if (field==10) text=out->next;
        if (field==12) text=out->until;
    } else if (field==4) {
        if (!row.style) text=out->date;
        else {
            int offset=(row.style-1)%5;
            int index=(out->weekday+offset)%7+(row.style>5?7:0);
            text=w->config->names[row.style>10 && offset<2?14+offset:index];
        }
    } else if (field>=8 && field<=12) {
        const double *v=out->value+13+(field-8)*7;
        if (v[2]>=out->value[5] && v[1]<=out->value[7] && v[2]<=v[1]) {
            double factor=1000/(out->value[7]-out->value[5]);
            snprintf(r->text,sizeof(r->text),"r%04d%04d",(int)round((v[2]-out->value[5])*factor),(int)round((v[1]-out->value[5])*factor));
            return;
        }
    } else if (field==3 || (field>=13 && field<48 && (field-13)%7==0) || (field>=48 && (field-48)%3==0))
        text=condition(n>=0 && n<=99?(int)n:-1);
    if (text && *text) snprintf(r->text,sizeof(r->text),"%s",text);
    else if (isfinite(n) && fabs(n)<1e7) {
        int factor=((int[]){1,10,100,1000})[row.decimals];
        snprintf(r->text,sizeof(r->text),"%.*f%s",row.decimals,round(n*factor)/factor,row.suffix);
    } else strcpy(r->text,"—");
}

// Parse in the worker and keep unavailable values distinct from zero.
static bool parse(report *out,const site *s,char *data,time_t now) {
    memset(out,0,sizeof(*out));
    for (unsigned i=0;i<57;i++) out->value[i]=NAN;
    if (s->rain) return rain(out,s,data,now);
    cJSON *root=cJSON_Parse(data);
    bool ok=root && forecast(out,root,now);
    cJSON_Delete(root);
    return ok;
}

#ifdef ESP_PLATFORM
#include "esp_timer.h"
extern const char weather_roots[] asm("_binary_weather_pem_start");
typedef struct panel_weather {
    weather w;
    size_t length;
    char data[RESPONSE+1];
    uint8_t config[];
} client;

// Bound memory independently of transfer encoding and declared Content-Length.
static esp_err_t receive(esp_http_client_event_t *event) {
    client *c=event->user_data;
    if (event->event_id==HTTP_EVENT_ON_DATA) {
        if (c->length+event->data_len>RESPONSE) { c->length=RESPONSE+1;return ESP_FAIL; }
        memcpy(c->data+c->length,event->data,event->data_len);
        c->length+=event->data_len;
    }
    return ESP_OK;
}

// Use a fixed verified HTTPS origin, independent of the Desktop connection.
static bool fetch(client *c,const site *s,report *out) {
    char url[640];
    if (s->rain) {
        char lat[16],lon[16];
        snprintf(lat,sizeof(lat),"%.2f",s->lat/100.);
        snprintf(lon,sizeof(lon),"%.2f",s->lon/100.);
        for (char *v=lat;v;v=v==lat?lon:NULL) {
            char *p=v+strlen(v)-1;
            while (*p=='0') *p--=0;
            if (*p=='.') *p=0;
        }
        snprintf(url,sizeof(url),"https://gadgets.buienradar.nl/data/raintext/?lat=%s&lon=%s",lat,lon);
    } else {
        char zone[192],*p=zone;
        for (const char *q=s->zone;*q;q++) {
            if (*q=='/' || *q=='+') {memcpy(p,*q=='/'?"%2F":"%2B",3);p+=3;}
            else *p++=*q;
        }
        *p=0;
        int n=snprintf(url,sizeof(url),"https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&timezone=%s"
          "&forecast_days=5&wind_speed_unit=kmh&current=temperature_2m,weather_code,relative_humidity_2m,shortwave_radiation"
          "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max,precipitation_sum%s",
          s->lat/10000.,s->lon/10000.,zone,s->hourly?"&hourly=temperature_2m,weather_code,precipitation_probability":"");
        if (n<0 || n>=(int)sizeof(url)) return false;
    }
    c->length=0;
    esp_http_client_config_t options={.url=url,.cert_pem=weather_roots,.timeout_ms=8000,
        .disable_auto_redirect=true,.event_handler=receive,.user_data=c,.user_agent="ButtonPlus-Studio/1.0",.buffer_size_tx=1024};
    esp_http_client_handle_t h=esp_http_client_init(&options);
    if (!h) return false;
    bool ok=esp_http_client_perform(h)==ESP_OK && esp_http_client_get_status_code(h)==200 &&
        esp_http_client_is_complete_data_received(h) && c->length<=RESPONSE;
    esp_http_client_cleanup(h);
    if (!ok) return false;
    c->data[c->length]=0;
    return parse(out,s,c->data,time(NULL));
}

// Queue complete readings and expire old forecasts on sustained outages.
static void publish(weather *w,site *s,const report *out) {
    for (unsigned i=0;i<s->count && !atomic_load(&w->stop);i++) {
        reading r={.id=s->rows[i].id,.text="—"};
        if (out) format(&r,w,s,out,s->rows[i]);
        if (!xQueueSend(w->results,&r,pdMS_TO_TICKS(500))) break;
    }
}

// One worker for all configured places, with independent deadlines and recovery.
static void worker(void *arg) {
    client *c=arg;
    weather *w=&c->w;
    while (!atomic_load(&w->stop)) {
        int64_t now=esp_timer_get_time()/1000000;
        for (int i=0;i<w->config->count && !atomic_load(&w->stop);i++) {
            site *s=&w->locations[i];
            if (s->due>now || (s->rain && time(NULL)<1700000000)) continue;
            report out;
            if (fetch(c,s,&out)) {
                publish(w,s,&out);
                s->expired=false;
                s->due=now+(s->rain?60:900);
                s->expires=now+(s->rain?600:7200);
            } else {
                if (!s->expired && now>=s->expires) {publish(w,s,NULL);s->expired=true;}
                s->due=now+60;
                if (time(NULL)<1700000000) s->due=now+10;
            }
        }
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
    vQueueDelete(w->results);
    free(c);
    vTaskDelete(NULL);
}

// Own a separate configuration copy so an in-flight reply cannot use a retired design.
client *panel_weather_start(const uint8_t *data,size_t size) {
    client *c=heap_caps_calloc(1,sizeof(client)+size,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if (!c) return NULL;
    memcpy(c->config,data,size);
    atomic_init(&c->w.stop,false);
    if (decode(&c->w,c->config,size)) {
        c->w.results=xQueueCreate(16,sizeof(reading));
        if (c->w.results && xTaskCreate(worker,"weather",10240,c,2,NULL)==pdPASS) return c;
        if (c->w.results) vQueueDelete(c->w.results);
    }
    free(c);
    return NULL;
}

// Stop future requests as soon as the active design changes.
void panel_weather_stop(client *c) {
    if (c) atomic_store(&c->w.stop,true);
}

// Update only changed values through the normal shared-value renderer.
void panel_weather_publish(client *c) {
    reading r;
    for (int i=0;i<16 && xQueueReceive(c->w.results,&r,0);i++) {
        uint8_t wire[50]={r.id,strlen(r.text)};
        memcpy(wire+2,r.text,wire[1]);
        bool changed;
        if (shared_value_set(wire,wire[1]+2,&changed)==ESP_OK && changed) hardware_shared_value_changed(r.id);
    }
}
#endif
