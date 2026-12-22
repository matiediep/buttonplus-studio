#define _POSIX_C_SOURCE 200809L
#include "panel_clock.h"
#include <stdio.h>
#include <string.h>
#include <time.h>

#ifdef ESP_PLATFORM
#include "esp_netif_sntp.h"
#include <stdatomic.h>
#endif

enum { HEADER = 11, MAX_SERVER = 253, MAX_TRANSITIONS = 48, FIRST_DAY = 20000, SECONDS_PER_DAY = 86400 };
static const uint8_t *config;
static uint8_t sources[256];
static struct tm local;
static bool has_local;
static int64_t last_minute = -1;
#ifdef ESP_PLATFORM
static bool started, was_online;
static atomic_bool synced;
static char active_server[MAX_SERVER+1];

static void synchronized(struct timeval *time) {
    (void)time;
    atomic_store(&synced, true);
}
#endif

static uint16_t u16(const uint8_t *p) { return p[0] | (uint16_t)p[1] << 8; }
static uint32_t u32(const uint8_t *p) { return u16(p) | (uint32_t)u16(p+2) << 16; }
static bool valid_offset(int16_t value) { return value >= -14*60 && value <= 14*60; }

bool panel_clock_valid(const uint8_t *wire, size_t size) {
    if (size < HEADER || wire[0] != 1 || !wire[1] || wire[1] > MAX_SERVER || wire[2] > MAX_TRANSITIONS ||
        wire[4] > 2 || wire[5] >> 5 > 2 || wire[10] ||
        !valid_offset((int16_t)u16(wire+6)) || u16(wire+8) < FIRST_DAY ||
        size != HEADER + wire[1] + 6u*wire[2] + 2u*wire[3]) return false;
    for (unsigned i=0; i<wire[1]; ++i) {
        const char c=wire[HEADER+i];
        if (!((c>='a'&&c<='z') || (c>='0'&&c<='9') || c=='-' || c=='.')) return false;
    }
    uint32_t last=0;
    const uint8_t *p=wire+HEADER+wire[1];
    for (unsigned i=0; i<wire[2]; ++i,p+=6) {
        const uint32_t second=u32(p);
        if (second <= last || second > (uint64_t)u16(wire+8)*SECONDS_PER_DAY ||
            !valid_offset((int16_t)u16(p+4))) return false;
        last=second;
    }
    bool mapped[256]={0};
    for (unsigned i=0; i<wire[3]; ++i,p+=2) {
        if (!p[0] || mapped[p[0]] || !p[1] || p[1]>8) return false;
        mapped[p[0]]=true;
    }
    return true;
}

void panel_clock_configure(const uint8_t *wire) {
    config=wire;
    memset(sources,0,sizeof(sources));
    if (wire) {
        const uint8_t *p=wire+HEADER+wire[1]+6u*wire[2];
        for (unsigned i=0; i<wire[3]; ++i,p+=2) sources[p[0]]=p[1];
    }
    last_minute=-1;
    has_local=false;
}

// Converts a timestamp using the panel's configured time-zone transitions.
static bool panel_local_time(time_t utc,struct tm *result) {
    int offset=0;
    if(config){
        offset=(int16_t)u16(config+6);
        const uint8_t *p=config+HEADER+config[1];
        for(unsigned i=0;i<config[2]&&utc>=u32(p);++i,p+=6)offset=(int16_t)u16(p+4);
    }
    const time_t shifted=utc+offset*60;
    return gmtime_r(&shifted,result)!=NULL;
}

// Formats a start time in the panel's time zone, or explicitly in UTC.
bool panel_clock_incident_stamp(uint32_t seconds,char *text,size_t size) {
    struct tm stamp;
    if(!seconds||!panel_local_time(seconds,&stamp))return false;
    if(!strftime(text,size,config?"%d-%m-%Y %H:%M":"%d-%m-%Y %H:%M UTC",&stamp))return false;
    return true;
}

bool panel_clock_tick(bool online) {
#ifdef ESP_PLATFORM
    const size_t length=config ? config[1] : 0;
    const bool changed = strlen(active_server)!=length ||
        (length && memcmp(active_server,config+HEADER,length));
    if (changed) {
        if (started) esp_netif_sntp_deinit();
        started=false;
        if(length)memcpy(active_server,config+HEADER,length);
        active_server[length]=0;
    }
    if (online && length) {
        if (!started) {
            esp_sntp_config_t sntp=ESP_NETIF_SNTP_DEFAULT_CONFIG(active_server);
            sntp.sync_cb=synchronized;
            sntp.wait_for_sync=false;
            sntp.smooth_sync=true;
            started=esp_netif_sntp_init(&sntp)==ESP_OK;
        } else if (!was_online) esp_netif_sntp_start();
    }
    was_online=online;
    if (!config || !atomic_load(&synced)) return false;
#else
    (void)online;
    if (!config) return false;
#endif
    const time_t utc=time(NULL);
    if (utc < (int64_t)FIRST_DAY*SECONDS_PER_DAY ||
        utc >= (int64_t)u16(config+8)*SECONDS_PER_DAY) {
        const bool had_local=has_local;
        has_local=false;
        last_minute=-1;
        return had_local && config[3];
    }
    const int64_t minute=utc/60;
    if (minute==last_minute) return false;
    has_local=panel_local_time(utc,&local);
    last_minute=minute;
    return config[3]!=0;
}

int panel_clock_minute(void) { return has_local ? local.tm_hour*60+local.tm_min : -1; }

static const char *const months[3][12]={
    {"January","February","March","April","May","June","July","August","September","October","November","December"},
    {"januari","februari","maart","april","mei","juni","juli","augustus","september","oktober","november","december"},
    {"janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"},
};
static const char *const short_months[3][12]={
    {"Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"},
    {"jan","feb","mrt","apr","mei","jun","jul","aug","sep","okt","nov","dec"},
    {"janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."},
};
static const char *const weekdays[3][7]={
    {"Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"},
    {"zondag","maandag","dinsdag","woensdag","donderdag","vrijdag","zaterdag"},
    {"dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"},
};
static const char *const short_weekdays[3][7]={
    {"Sun","Mon","Tue","Wed","Thu","Fri","Sat"},
    {"zo","ma","di","wo","do","vr","za"},
    {"dim.","lun.","mar.","mer.","jeu.","ven.","sam."},
};

bool panel_clock_text(uint8_t id, char *text, size_t max) {
    if (!has_local || !sources[id]) return false;
    const unsigned lang=config[4], flags=config[5], month_format=(flags>>3)&3, weekday_format=flags>>5;
    const int day=local.tm_mday, month=local.tm_mon+1, year=local.tm_year+1900, wday=local.tm_wday;
    const char *month_name=months[lang][month-1];
    switch (sources[id]) {
        case 1:
            if(flags&1)snprintf(text,max,"%02d:%02d %s",(local.tm_hour+11)%12+1,local.tm_min,local.tm_hour<12?"AM":"PM");
            else snprintf(text,max,"%02d:%02d",local.tm_hour,local.tm_min);
            break;
        case 2: {
            char day_text[4],year_text[8],month_text[4],date[52];
            snprintf(day_text,sizeof(day_text),flags&2?"%02d":"%d",day);
            snprintf(year_text,sizeof(year_text),flags&4?"%02d":"%04d",flags&4?year%100:year);
            snprintf(month_text,sizeof(month_text),month_format==2?"%02d":"%d",month);
            const char *m=month_format==0?short_months[lang][month-1]:month_format==1?month_name:month_text;
            if (month_format<2) {
                if (!lang)snprintf(date,sizeof(date),"%s %s, %s",m,day_text,year_text);
                else snprintf(date,sizeof(date),"%s %s %s",day_text,m,year_text);
            } else if (lang==1) snprintf(date,sizeof(date),"%s-%s-%s",day_text,m,year_text);
            else snprintf(date,sizeof(date),"%s/%s/%s",lang?day_text:m,lang?m:day_text,year_text);
            if (weekday_format)snprintf(text,max,"%s%s%s",weekday_format==1?short_weekdays[lang][wday]:weekdays[lang][wday],lang?" ":", ",date);
            else snprintf(text,max,"%s",date);
            break;
        }
        case 3:
            if(lang==1)snprintf(text,max,"%02d-%02d-%02d",day,month,year%100);
            else snprintf(text,max,"%02d/%02d/%02d",lang?day:month,lang?month:day,year%100);
            break;
        case 4:
            if(lang)snprintf(text,max,"%d %s",day,month_name);
            else snprintf(text,max,"%s %d",month_name,day);
            break;
        case 5: snprintf(text,max,"%s",weekdays[lang][wday]);break;
        case 6: snprintf(text,max,"%d",day);break;
        case 7: snprintf(text,max,"%s",month_name);break;
        case 8: snprintf(text,max,"%d",year);break;
    }
    return true;
}

// Use the same zone and daylight saving transitions as the display clock.
uint32_t panel_clock_date(void) {
    return has_local ? (local.tm_year+1900)*10000 + (local.tm_mon+1)*100 + local.tm_mday : 0;
}
