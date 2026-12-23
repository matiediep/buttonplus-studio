#include "panel_notifications.h"
#include "panel_incidents_internal.h"
#include "panel_design.h"
#include "panel_incidents_events.h"
#include "esp_heap_caps.h"
#include "nvs.h"
#include "texture_cache.h"
#include <stdlib.h>
#include <string.h>


enum { FIRST_SNAPSHOT_BYTE = 7, ID_SIZE = PANEL_INCIDENT_ID_SIZE,
       SNAPSHOT_TTL = 45000, INCIDENT_PERSISTENT = 64, INCIDENT_STYLED = 128,
       INCIDENT_REVISION_END = 11, INCIDENT_DELTA_HEADER = 12, INCIDENT_RELAY = 255,
       RECENT_LABELS = 128, STARTED_AT = 2, STABLE_KEY = 4, DEFAULT_RECENT_HOURS = 72, SECONDS_PER_HOUR = 3600,
       RELAY_HEADER = 19, RELAY_SYNCING = 128, RELAY_SYNC_COMPLETE = 64,
       SYNC_TIMEOUT_MS = 120000, DISMISS_TIMEOUT_MS = 30000, DISMISS_RETRY_MS = 250, MAX_SELECT = 8 };
static snapshot *pages[PANEL_MAX_PAGES];
static uint32_t token;
static unsigned generation, current_page, sheet, category;
static uint64_t banner_deadline=UINT64_MAX;
static uint8_t selected[ID_SIZE];
static uint32_t selected_start;
// A relay ID can be reused after recovery. Keep the start of the dismissed occurrence.
typedef struct { uint8_t id[ID_SIZE]; uint32_t started_at; } occurrence;
enum { MAX_DISMISSED = 128 };
static occurrence *dismissed;
static unsigned dismissed_count;
static bool dismissed_loaded;
static uint32_t last_tick, last_expiry_second=UINT32_MAX;
static uint64_t relay_elapsed;
static bool clock_ready;
static bool detail, permanent_confirm, permanent_failed, live[PANEL_MAX_PAGES];
typedef struct {
    uint8_t key[INCIDENT_STABLE_KEY_SIZE];
    char name[INCIDENT_PERMANENT_NAME+1], room[INCIDENT_PERMANENT_ROOM+1], category[INCIDENT_PERMANENT_CATEGORY+1];
} permanent_entry;
typedef struct {
    unsigned count;
    permanent_entry entries[INCIDENT_PERMANENT_MAX];
} source_selection;
static permanent_entry *permanent;
static permanent_entry permanent_candidate;
static unsigned permanent_count;
static bool permanent_loaded;
static struct {
    occurrence rows[MAX_ITEMS];
    unsigned count, sent, page;
    uint32_t started, last_attempt;
    bool pending, relay, overview, full;
    source_selection *sources;
} *bulk;
static unsigned bulk_failed_page;
static bool initial_sync;
static uint32_t recent_checked_at;
static unsigned previous_recent_count;
static uint32_t design_started;
static struct { bool pending, wait_for_list; uint32_t started; } syncing[PANEL_MAX_PAGES];

// Reads a duration from an already bounded layout record.
static uint16_t layout_hours(const uint8_t *wire,unsigned offset) {
    return (uint16_t)(wire[offset]|wire[offset+1]<<8);
}

// Check the exact layout length before reading optional hours or icon slots.
static bool config_format(const uint8_t *wire,size_t size) {
    const unsigned modes=INCIDENT_CONFIG_ALL|INCIDENT_CONFIG_NONE;
    return wire && size && (wire[0]&modes)!=modes && ((size==INCIDENT_CONFIG_SIZE && wire[0]==1) ||
                    (size==INCIDENT_COLORS_CONFIG_SIZE && (wire[0]&~INCIDENT_CONFIG_ALL)==2) ||
                    (((size==INCIDENT_HOURS_CONFIG_SIZE && (wire[0]&INCIDENT_CONFIG_VERSION)==3) ||
                      (size==INCIDENT_ICONS_CONFIG_SIZE && (wire[0]&INCIDENT_CONFIG_VERSION)==4)) &&
                     layout_hours(wire,CFG_RECENT_HOURS)));
}

// Returns the validated incident page layout.
const uint8_t *panel_incidents_config(unsigned page) {
    size_t size;
    const uint8_t *wire=panel_design_record(DESIGN_INCIDENTS,page,0,&size);
    return config_format(wire,size) ? wire : NULL;
}

bool panel_incidents_valid_config(const uint8_t *wire,size_t size,unsigned count) {
    if (!config_format(wire,size) ||
        wire[CFG_RETURN]>count || !wire[CFG_SLOTS] || wire[CFG_SLOTS]>MAX_SELECT) return false;
    if(size==INCIDENT_ICONS_CONFIG_SIZE) {
        for(unsigned i=ICON_UNAVAILABLE;i<INCIDENT_ICONS_CONFIG_SIZE;++i)
            if(wire[i]!=ICON_DEFAULT&&!texture_icon_valid(wire[i]))return false;
    }
    unsigned used=0;
    for (unsigned i=CFG_BACK;i<CFG_KEYS+wire[CFG_SLOTS];++i) {
        if (i==CFG_RETURN || i==CFG_SLOTS) continue;
        const unsigned key=wire[i];
        if (!key || key>PANEL_BUTTON_COUNT || (used&(1u<<key))) return false;
        used|=1u<<key;
    }
    return true;
}

// Releases the bounded selection when the user cancels or processing finishes.
static void clear_bulk(void) {
    if(bulk)free(bulk->sources);
    free(bulk);
    bulk=NULL;
}

// Returns to the category list without discarding a source awaiting confirmation.
static void reset_list_selection(void) {
    if(bulk&&!bulk->pending)clear_bulk();
    bulk_failed_page=0;
    sheet=0;
    category=0;
    detail=false;
}

// Discards pending confirmation when the physical page or design changes.
static void reset_selection(void) {
    reset_list_selection();
    permanent_confirm=false;
    permanent_failed=false;
}

static void observe_design(uint32_t now) {
    const uint32_t current=panel_design_token();
    if (token==current) return;
    token=current;
    design_started=now;
    initial_sync=true;
    while(dismissed_count&&!dismissed[dismissed_count-1].started_at)--dismissed_count;
    clear_bulk();
    last_expiry_second=UINT32_MAX;
    for(unsigned i=0;i<PANEL_MAX_PAGES;++i) {
        if(pages[i])free(pages[i]->data);
        free(pages[i]);
        pages[i]=NULL;
        live[i]=false;
        syncing[i].pending=false;
    }
    reset_selection();
    ++generation;
}

static bool read_field(field *out,const uint8_t **cursor,const uint8_t *end) {
    if (*cursor==end) return false;
    const uint8_t size=*(*cursor)++;
    if ((size_t)(end-*cursor)<size) return false;
    *out=(field){size,*cursor};
    *cursor+=size;
    return true;
}

// Decodes an unsigned little-endian timestamp from four validated bytes.
static uint32_t read_epoch(const uint8_t *p) {
    return (uint32_t)p[0]|(uint32_t)p[1]<<8|(uint32_t)p[2]<<16|(uint32_t)p[3]<<24;
}

// Validates the labels, tones and optional clock sample. A temporary snapshot is unnecessary for relays.
static bool read_categories(snapshot *out,const uint8_t **cursor,const uint8_t *end,bool styled,unsigned count,bool *includes_time) {
    bool recent=false;
    field label;
    for(unsigned i=0;i<count;++i) {
        if(!read_field(out?&out->categories[i]:&label,cursor,end))return false;
        if(!styled)continue;
        if(*cursor==end)return false;
        uint8_t tone=*(*cursor)++;
        if(i==0 && (tone&RECENT_LABELS)){recent=true;tone&=~RECENT_LABELS;}
        if(tone>4)return false;
        if(out)out->tones[i]=tone;
    }
    if(includes_time)*includes_time=recent;
    if(!recent)return true;
    field recent_label,since_label;
    if(!read_field(&recent_label,cursor,end)||!recent_label.size||recent_label.size>24||
       !read_field(&since_label,cursor,end)||!since_label.size||since_label.size>24||end-*cursor<4)return false;
    const uint32_t epoch=read_epoch(*cursor);
    if(epoch<1700000000u)return false;
    if(out){out->recent_label=recent_label;out->since_label=since_label;out->recent_epoch=epoch;}
    *cursor+=4;
    return true;
}

// Reads an incident and validates its optional epoch timestamp.
static bool read_item(item *row,const uint8_t **cursor,const uint8_t *end,bool styled,unsigned categories) {
    const uint8_t *p=*cursor;
    if (end-p<ID_SIZE+2 || p[0]>=categories || p[1]>(styled?7:1)) return false;
    row->category=*p++;
    const unsigned flags=*p++;
    row->urgent=flags&1;
    row->started_at=0;
    row->stable_key=NULL;
    row->id=p;
    p+=ID_SIZE;
    if(!read_field(&row->name,&p,end)||!read_field(&row->detail,&p,end)||!read_field(&row->note,&p,end))return false;
    row->icon=256;
    if(styled) {
        field icon;
        char name[33];
        if(!read_field(&icon,&p,end)||icon.size>32)return false;
        if(icon.size) {
            memcpy(name,icon.data,icon.size);
            name[icon.size]=0;
            row->icon=texture_find_icon(name);
        }
    }
    if(flags&STARTED_AT) {
        if(end-p<4)return false;
        row->started_at=read_epoch(p);
        if(!row->started_at)return false;
        p+=4;
    }
    if(flags&STABLE_KEY) {
        if(end-p<INCIDENT_STABLE_KEY_SIZE || !row->name.size ||
           row->name.size>INCIDENT_PERMANENT_NAME || row->note.size>INCIDENT_PERMANENT_ROOM ||
           memchr(row->name.data,0,row->name.size) ||
           (row->note.size && memchr(row->note.data,0,row->note.size)))return false;
        row->stable_key=p;
        p+=INCIDENT_STABLE_KEY_SIZE;
    }
    row->wire_size=(uint16_t)(p-*cursor);
    *cursor=p;
    return true;
}

// Looks up the stable incident identity without comparing translated display text.
static unsigned permanent_index(const uint8_t *key) {
    for(unsigned i=0;i<permanent_count;++i)
        if(!memcmp(permanent[i].key,key,INCIDENT_STABLE_KEY_SIZE))return i;
    return permanent_count;
}

// Matches the occurrence as delivered, independent of display text or category selection.
static bool same_occurrence(const occurrence *saved,const item *row) {
    return saved->started_at==row->started_at&&!memcmp(saved->id,row->id,ID_SIZE);
}

// Keep the versioned key within the ESP-IDF NVS limit, including its terminator.
static const char relay_dismissals_key[]="relay_mute_v1";
_Static_assert(sizeof(relay_dismissals_key)<=NVS_KEY_NAME_MAX_SIZE,"Relay dismissal NVS key");

// Loads the committed, bounded dismissal record once for relay pages.
static bool load_dismissed(void) {
    if(dismissed_loaded)return true;
    nvs_handle_t handle;
    esp_err_t error=nvs_open_from_partition("bp_main","incidents",NVS_READONLY,&handle);
    if(error==ESP_ERR_NVS_NOT_FOUND){dismissed_loaded=true;return true;}
    if(error!=ESP_OK)return false;
    size_t size=0;
    error=nvs_get_blob(handle,relay_dismissals_key,NULL,&size);
    if(error==ESP_ERR_NVS_NOT_FOUND || (error==ESP_OK&&size==1)){
        uint8_t empty=0;
        dismissed_loaded=error==ESP_ERR_NVS_NOT_FOUND||
            (nvs_get_blob(handle,relay_dismissals_key,&empty,&size)==ESP_OK&&empty==0);
    }else if(error==ESP_OK&&size&&size%sizeof(occurrence)==0&&size<=MAX_DISMISSED*sizeof(occurrence)){
        occurrence *rows=heap_caps_malloc(MAX_DISMISSED*sizeof(*rows),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(rows&&nvs_get_blob(handle,relay_dismissals_key,rows,&size)==ESP_OK){
            dismissed=rows;
            dismissed_count=size/sizeof(*rows);
            dismissed_loaded=true;
        }else free(rows);
    }
    nvs_close(handle);
    return dismissed_loaded;
}

// Publishes a new dismissal set only after its single flash record has committed.
static bool replace_dismissed(occurrence *rows,unsigned count) {
    // Older relay frames without a start can only identify a dismissal during this boot.
    unsigned durable=0;
    for(unsigned i=0;i<count;++i)if(rows[i].started_at){
        const occurrence row=rows[i];
        rows[i]=rows[durable];
        rows[durable++]=row;
    }
    unsigned previous=0;
    while(previous<dismissed_count&&dismissed[previous].started_at)++previous;
    if(durable!=previous||(durable&&memcmp(rows,dismissed,durable*sizeof(*rows)))){
        nvs_handle_t handle;
        esp_err_t error=nvs_open_from_partition("bp_main","incidents",NVS_READWRITE,&handle);
        if(error!=ESP_OK)return false;
        const uint8_t empty=0;
        error=nvs_set_blob(handle,relay_dismissals_key,durable?(const void *)rows:&empty,
                           durable?durable*sizeof(*rows):sizeof(empty));
        if(error==ESP_OK)error=nvs_commit(handle);
        nvs_close(handle);
        if(error!=ESP_OK)return false;
    }
    free(dismissed);
    if(!count){free(rows);rows=NULL;}
    dismissed=rows;
    dismissed_count=count;
    return true;
}

// Reports whether this exact relay occurrence has been dismissed on this panel.
static bool occurrence_dismissed(const item *row) {
    for(unsigned i=0;i<dismissed_count;++i)if(same_occurrence(&dismissed[i],row))return true;
    return false;
}

// Updates the display projection while retaining the complete controller snapshot for deltas.
static void project_snapshot(snapshot *data) {
    data->recent_order_count=0;
    for(unsigned i=0;i<data->item_count;++i){
        item *row=&data->items[i];
        row->suppressed=(row->stable_key&&permanent_index(row->stable_key)<permanent_count)||
            (data->relay&&occurrence_dismissed(row));
        if(row->suppressed || !data->recent_label.size || !row->started_at)continue;
        unsigned pos=data->recent_order_count++;
        while(pos&&data->items[data->recent_order[pos-1]].started_at<row->started_at){
            data->recent_order[pos]=data->recent_order[pos-1];
            --pos;
        }
        data->recent_order[pos]=(uint8_t)i;
    }
}

// Applies a confirmed change to the lists and urgent banner in the next frame.
static void project_all(void) {
    for(unsigned i=0;i<PANEL_MAX_PAGES;++i)if(pages[i])project_snapshot(pages[i]);
    ++generation;
}

// Loads suppression records once from the existing Studio-only main display partition.
static bool load_permanent(void) {
    if(permanent_loaded)return true;
    nvs_handle_t handle;
    esp_err_t error=nvs_open_from_partition("bp_main","incidents",NVS_READONLY,&handle);
    if(error==ESP_ERR_NVS_NOT_FOUND){permanent_loaded=true;return true;}
    if(error!=ESP_OK)return false;
    size_t size=0;
    error=nvs_get_blob(handle,"dismiss_v1",NULL,&size);
    if(error==ESP_ERR_NVS_NOT_FOUND){
        nvs_close(handle);
        permanent_loaded=true;
        return true;
    }
    if(error==ESP_OK && size==1){
        uint8_t empty;
        permanent_loaded=nvs_get_blob(handle,"dismiss_v1",&empty,&size)==ESP_OK && empty==0;
    } else if(error==ESP_OK && size && size%sizeof(*permanent)==0 && size<=INCIDENT_PERMANENT_MAX*sizeof(*permanent)){
        permanent=heap_caps_malloc(INCIDENT_PERMANENT_MAX*sizeof(*permanent),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(permanent && nvs_get_blob(handle,"dismiss_v1",permanent,&size)==ESP_OK){
            permanent_count=size/sizeof(*permanent);
            permanent_loaded=true;
            for(unsigned i=0;i<permanent_count;++i){
                permanent[i].name[INCIDENT_PERMANENT_NAME]=0;
                permanent[i].room[INCIDENT_PERMANENT_ROOM]=0;
                permanent[i].category[INCIDENT_PERMANENT_CATEGORY]=0;
            }
        } else {
            free(permanent);
            permanent=NULL;
        }
    }
    nvs_close(handle);
    if(permanent_loaded && permanent_count)project_all();
    return permanent_loaded;
}

// Commits the bounded list atomically before making a change visible.
static bool save_permanent(unsigned count) {
    nvs_handle_t handle;
    esp_err_t error=nvs_open_from_partition("bp_main","incidents",NVS_READWRITE,&handle);
    if(error!=ESP_OK)return false;
    // Keep an explicit empty record so an absent namespace is only read at first use.
    const uint8_t empty=0;
    error=count?nvs_set_blob(handle,"dismiss_v1",permanent,count*sizeof(*permanent)):
                nvs_set_blob(handle,"dismiss_v1",&empty,sizeof(empty));
    if(error==ESP_OK)error=nvs_commit(handle);
    nvs_close(handle);
    return error==ESP_OK;
}

// Copy metadata while the owning snapshot is still valid.
static void copy_source(permanent_entry *entry,const item *row,field category_label) {
    memset(entry,0,sizeof(*entry));
    memcpy(entry->key,row->stable_key,sizeof(entry->key));
    memcpy(entry->name,row->name.data,row->name.size);
    if(row->note.size)memcpy(entry->room,row->note.data,row->note.size);
    size_t category_size=category_label.size;
    if(category_size>INCIDENT_PERMANENT_CATEGORY){
        category_size=INCIDENT_PERMANENT_CATEGORY;
        while(category_size && (category_label.data[category_size]&0xc0)==0x80)--category_size;
    }
    if(category_size)memcpy(entry->category,category_label.data,category_size);
}

// Freeze the detail selection even if the controller replaces its occurrence.
static void open_permanent_confirmation(const item *row,field category_label) {
    copy_source(&permanent_candidate,row,category_label);
    permanent_confirm=true;
    permanent_failed=false;
}

// Commit the entire batch in one NVS write. Until commit, readers only see the old prefix.
static bool suppress_permanently(const permanent_entry *entries,unsigned count) {
    if(!load_permanent())return false;
    unsigned next=permanent_count;
    if(!permanent)permanent=heap_caps_malloc(INCIDENT_PERMANENT_MAX*sizeof(*permanent),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!permanent)return false;
    for(unsigned i=0;i<count;++i){
        if(permanent_index(entries[i].key)<permanent_count)continue;
        if(next==INCIDENT_PERMANENT_MAX)return false;
        permanent[next++]=entries[i];
    }
    if(next==permanent_count)return true;
    if(!save_permanent(next))return false;
    permanent_count=next;
    project_all();
    return true;
}

bool panel_incidents_permanent_remove(const uint8_t key[INCIDENT_STABLE_KEY_SIZE]) {
    if(!load_permanent())return false;
    const unsigned index=permanent_index(key);
    if(index==permanent_count)return true;
    const permanent_entry removed=permanent[index];
    permanent[index]=permanent[permanent_count-1];
    if(!save_permanent(permanent_count-1)){
        permanent[index]=removed;
        return false;
    }
    --permanent_count;
    project_all();
    if(!permanent_count){free(permanent);permanent=NULL;}
    return true;
}

// Use one bounded reply format for proposed sources and saved suppressions.
static size_t encode_sources(const permanent_entry *entries,unsigned count,uint8_t *out) {
    uint8_t *cursor=out;
    for(unsigned i=0;i<count;++i){
        const permanent_entry *entry=&entries[i];
        memcpy(cursor,entry->key,sizeof(entry->key));
        cursor+=sizeof(entry->key);
        const char *fields[]={entry->name,entry->room,entry->category};
        for(unsigned j=0;j<sizeof(fields)/sizeof(fields[0]);++j){
            const size_t length=strlen(fields[j]);
            *cursor++=length;
            memcpy(cursor,fields[j],length);
            cursor+=length;
        }
    }
    return (size_t)(cursor-out);
}

bool panel_incidents_permanent_list(uint8_t out[INCIDENT_PERMANENT_WIRE_MAX],size_t *written) {
    if(!load_permanent())return false;
    *written=encode_sources(permanent,permanent_count,out);
    return true;
}

// Validates the complete wire data and constructs a projection for rendering.
static bool snapshot_fields(snapshot *out) {
    const uint8_t *p=out->data+FIRST_SNAPSHOT_BYTE,*end=out->data+out->size;
    const bool styled=(out->data[5]&INCIDENT_STYLED)!=0;
    out->category_count=out->data[5]&127;
    out->item_count=out->data[6];
    if (!out->category_count || out->category_count>MAX_CATEGORIES || out->item_count>MAX_ITEMS) return false;
    if(!read_categories(out,&p,end,styled,out->category_count,NULL))return false;
    bool keyed=false;
    for(unsigned i=0;i<out->item_count;++i){
        if(!read_item(&out->items[i],&p,end,styled,out->category_count))return false;
        keyed|=out->items[i].stable_key!=NULL;
    }
    if(p!=end)return false;
    // Incident data remains usable if the suppression partition cannot be read.
    if(keyed)(void)load_permanent();
    project_snapshot(out);
    return true;
}

typedef struct { const uint8_t *data; uint16_t size; } incident_entry;

static bool has_id(const uint8_t *ids,unsigned count,const uint8_t *id) {
    for(unsigned i=0;i<count;++i)if(!memcmp(ids+i*ID_SIZE,id,ID_SIZE))return true;
    return false;
}

static uint32_t relay_seconds(uint32_t now) {
    if(!clock_ready){last_tick=now;clock_ready=true;}
    const uint32_t elapsed=now-last_tick;
    if(elapsed<=INT32_MAX){relay_elapsed+=elapsed;last_tick=now;}
    return (uint32_t)(relay_elapsed/1000);
}

static uint8_t *apply_relay(const snapshot *stored,const uint8_t *wire,size_t size,size_t *result_size) {
    if(size<RELAY_HEADER)return NULL;
    const unsigned updates=wire[6], supplied=(wire[11]&~RELAY_SYNC_COMPLETE), removals=wire[16];
    if(updates>MAX_ITEMS||supplied>MAX_CATEGORIES||removals>MAX_ITEMS)return NULL;
    const uint32_t mask=(uint32_t)wire[12]|(uint32_t)wire[13]<<8|(uint32_t)wire[14]<<16|(uint32_t)wire[15]<<24;
    const uint8_t *p=wire+RELAY_HEADER,*end=wire+size;
    const uint8_t *labels=p;
    unsigned categories=supplied;
    bool incoming_clock=false;
    if(supplied){
        if(!read_categories(NULL,&p,end,true,supplied,&incoming_clock))return NULL;
    }else if(stored&&stored->relay){
        categories=stored->category_count;
        labels=stored->data+FIRST_SNAPSHOT_BYTE;
    }else return NULL;
    const size_t stored_labels=stored?(stored->item_count?
        (size_t)(stored->items[0].id-2-stored->data):stored->size)-FIRST_SNAPSHOT_BYTE:0;
    const size_t label_size=supplied?(size_t)(p-labels):stored_labels;
    const bool compare_without_clock=incoming_clock&&stored&&stored->recent_label.size;
    const size_t compare_size=label_size-(compare_without_clock?4:0);
    const bool preserve=stored&&stored->relay&&stored->category_count==categories&&
        stored_labels==label_size&&!memcmp(stored->data+FIRST_SNAPSHOT_BYTE,labels,compare_size);
    if((categories<32&&(mask>>categories))||(size_t)(end-p)<removals*ID_SIZE)return NULL;
    const uint8_t *removed=p;
    p+=removals*ID_SIZE;
    incident_entry added[MAX_ITEMS],rows[MAX_ITEMS];
    unsigned count=0;
    for(unsigned i=0;i<updates;++i){
        item row;
        added[i].data=p;
        if(!read_item(&row,&p,end,true,categories))return NULL;
        added[i].size=row.wire_size;
        for(unsigned j=0;j<i;++j)if(!memcmp(added[j].data+2,row.id,ID_SIZE))return NULL;
        if(!occurrence_dismissed(&row))rows[count++]=added[i];
    }
    if(p!=end)return NULL;
    if(preserve)for(unsigned i=0;i<stored->item_count&&count<MAX_ITEMS;++i){
        const item *row=&stored->items[i];
        if((mask&(1u<<row->category))||has_id(removed,removals,row->id)||occurrence_dismissed(row))continue;
        bool replaced=false;
        for(unsigned j=0;j<updates&&!replaced;++j)replaced=!memcmp(added[j].data+2,row->id,ID_SIZE);
        if(!replaced)rows[count++]=(incident_entry){row->id-2,row->wire_size};
    }
    size_t total=FIRST_SNAPSHOT_BYTE+label_size;
    unsigned encoded=0;
    for(unsigned priority=1;priority<=2;++priority)for(unsigned i=0;i<count;++i){
        if((rows[i].data[1]&1)!=(2-priority))continue;
        if(total+rows[i].size>8192)continue;
        total+=rows[i].size;
        ++encoded;
    }
    uint8_t *data=heap_caps_malloc(total,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!data)return NULL;
    memcpy(data,wire,5);
    data[5]=INCIDENT_STYLED|categories;
    data[6]=(uint8_t)encoded;
    memcpy(data+FIRST_SNAPSHOT_BYTE,labels,label_size);
    size_t offset=FIRST_SNAPSHOT_BYTE+label_size;
    for(unsigned priority=1;priority<=2;++priority)for(unsigned i=0;i<count;++i){
        if((rows[i].data[1]&1)!=(2-priority)||offset+rows[i].size>8192)continue;
        memcpy(data+offset,rows[i].data,rows[i].size);
        offset+=rows[i].size;
    }
    *result_size=total;
    return data;
}

static uint8_t *apply_delta(const snapshot *stored,const uint8_t *wire,size_t size,size_t *result_size) {
    if(!stored||!stored->persistent||size<INCIDENT_DELTA_HEADER)return NULL;
    const unsigned updates=wire[6],removals=wire[11];
    if(updates>MAX_ITEMS||removals>MAX_ITEMS)return NULL;
    const uint8_t *p=wire+INCIDENT_DELTA_HEADER,*end=wire+size;
    if((size_t)(end-p)<removals*ID_SIZE)return NULL;
    const uint8_t *removed=p;
    p+=removals*ID_SIZE;
    incident_entry ordered[MAX_ITEMS]={0};
    bool upserted[MAX_ITEMS]={0};
    for(unsigned i=0;i<updates;i++) {
        if(p==end||*p>=MAX_ITEMS||ordered[*p].data)return NULL;
        const unsigned position=*p++;
        const uint8_t *entry=p;
        item row;
        if(!read_item(&row,&p,end,true,stored->category_count))return NULL;
        for(unsigned j=0;j<MAX_ITEMS;j++)
            if(ordered[j].data&&!memcmp(ordered[j].data+2,row.id,ID_SIZE))return NULL;
        ordered[position]=(incident_entry){entry,row.wire_size};
        upserted[position]=true;
    }
    if(p!=end)return NULL;
    unsigned count=updates, position=0;
    for(unsigned i=0;i<stored->item_count;i++) {
        const item *row=&stored->items[i];
        bool skip=false;
        for(unsigned j=0;j<removals&&!skip;j++)skip=!memcmp(row->id,removed+j*ID_SIZE,ID_SIZE);
        for(unsigned j=0;j<MAX_ITEMS&&!skip;j++)
            skip=upserted[j]&&!memcmp(row->id,ordered[j].data+2,ID_SIZE);
        if(skip)continue;
        while(position<MAX_ITEMS&&ordered[position].data)position++;
        if(position==MAX_ITEMS)return NULL;
        ordered[position++]=(incident_entry){row->id-2,row->wire_size};
        count++;
    }
    const size_t header=stored->item_count?(size_t)(stored->items[0].id-2-stored->data):stored->size;
    size_t total=header;
    for(unsigned i=0;i<MAX_ITEMS;i++) {
        if((i<count)!=(ordered[i].data!=NULL))return NULL;
        total+=ordered[i].size;
    }
    if(total>8192)return NULL;
    uint8_t *data=heap_caps_malloc(total,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!data)return NULL;
    memcpy(data,stored->data,header);
    data[6]=(uint8_t)count;
    size_t offset=header;
    for(unsigned i=0;i<count;i++) {
        memcpy(data+offset,ordered[i].data,ordered[i].size);
        offset+=ordered[i].size;
    }
    *result_size=total;
    return data;
}

// Removes obsolete dismissals on an authenticated recovery or a newer occurrence.
static bool retire_dismissed(const snapshot *data,const uint8_t *removed,unsigned removals) {
    occurrence *kept=NULL;
    unsigned count=0;
    for(unsigned i=0;i<dismissed_count;++i){
        const occurrence *saved=&dismissed[i];
        bool obsolete=has_id(removed,removals,saved->id);
        for(unsigned j=0;j<data->item_count&&!obsolete;++j){
            const item *row=&data->items[j];
            obsolete=row->started_at>saved->started_at&&!memcmp(saved->id,row->id,ID_SIZE);
        }
        if(obsolete&&!kept){
            kept=heap_caps_malloc(MAX_DISMISSED*sizeof(*kept),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
            if(!kept)return false;
            memcpy(kept,dismissed,i*sizeof(*kept));
            count=i;
        }
        if(kept&&!obsolete)kept[count++]=*saved;
    }
    if(!kept)return false;
    if(replace_dismissed(kept,count))return true;
    free(kept);
    return false;
}

// Finds the selected incident in the current snapshot.
const item *panel_incidents_selected_item(const snapshot *data) {
    for(unsigned i=0;i<data->item_count;++i)
        if(!data->items[i].suppressed&&data->items[i].started_at==selected_start&&
           !memcmp(data->items[i].id,selected,ID_SIZE))return &data->items[i];
    return NULL;
}

bool panel_incidents_receive(const uint8_t *wire,size_t size,uint32_t now) {
    observe_design(now);
    if (size<FIRST_SNAPSHOT_BYTE || size>8192) return false;
    const uint32_t revision=(uint32_t)wire[0]|(uint32_t)wire[1]<<8|(uint32_t)wire[2]<<16|(uint32_t)wire[3]<<24;
    const unsigned page=wire[4];
    if (!token || revision!=token || !page || page>PANEL_MAX_PAGES) return false;
    const uint8_t *layout=panel_incidents_config(page);
    if(!layout)return false;
    if(wire[5]==INCIDENT_RELAY && size>=RELAY_HEADER && (wire[11]&RELAY_SYNCING)) {
        static const uint8_t reserved[7]={0};
        if(size!=RELAY_HEADER||wire[11]!=RELAY_SYNCING||wire[6]||memcmp(wire+12,reserved,sizeof(reserved)))
            return false;
        if(!syncing[page-1].pending) {
            syncing[page-1].wait_for_list=!live[page-1];
            if(page==current_page&&syncing[page-1].wait_for_list)reset_selection();
        }
        syncing[page-1].pending=true;
        syncing[page-1].started=now;
        ++generation;
        return true;
    }
    snapshot *stored=pages[page-1];
    const bool persistent=(wire[5]&INCIDENT_PERSISTENT)!=0;
    if(persistent&&(size<INCIDENT_REVISION_END||!(wire[5]&INCIDENT_STYLED)))return false;
    if (!persistent && stored && !stored->persistent && stored->size==size && !memcmp(stored->data,wire,size)) {
        stored->received=now;
        if(!live[page-1]) { live[page-1]=true; ++generation; }
        return true;
    }
    snapshot *next=heap_caps_calloc(1,sizeof(*next),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!next)return false;
    next->size=persistent?size-4:size;
    if(wire[5]==INCIDENT_RELAY) {
        if(size<RELAY_HEADER){free(next);return false;}
        next->relay=true;
        if(!dismissed_loaded&&load_dismissed()&&dismissed_count)project_all();
        next->dismiss_days=(uint16_t)(wire[17]|wire[18]<<8);
        if(next->dismiss_days>3650){free(next);return false;}
        next->data=apply_relay(stored,wire,size,&next->size);
    } else if(wire[5]==(INCIDENT_PERSISTENT|INCIDENT_STYLED)) {
        next->data=apply_delta(stored,wire,size,&next->size);
    } else {
        next->data=heap_caps_malloc(next->size,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(next->data) {
            memcpy(next->data,wire,FIRST_SNAPSHOT_BYTE);
            next->data[5]&=(uint8_t)~INCIDENT_PERSISTENT;
            memcpy(next->data+FIRST_SNAPSHOT_BYTE,wire+(persistent?INCIDENT_REVISION_END:FIRST_SNAPSHOT_BYTE),next->size-FIRST_SNAPSHOT_BYTE);
        }
    }
    if(!next->data){free(next);return false;}
    next->received=now;
    const bool timed=(layout[0]&INCIDENT_CONFIG_VERSION)>=3;
    next->recent_hours=timed?layout_hours(layout,CFG_RECENT_HOURS):DEFAULT_RECENT_HOURS;
    next->banner_hours=timed?layout_hours(layout,CFG_BANNER_HOURS):0;
    next->persistent=persistent;
    if(!snapshot_fields(next)) { free(next->data); free(next); return false; }
    const uint32_t opened=relay_seconds(now);
    next->recent_uptime=relay_elapsed;
    if(stored&&next->recent_epoch&&
       (wire[5]==(INCIDENT_PERSISTENT|INCIDENT_STYLED)||(next->relay&&!(wire[11]&63u)))){
        next->recent_epoch=stored->recent_epoch;
        next->recent_uptime=stored->recent_uptime;
    }
    if(next->relay){
        for(unsigned i=0;i<next->item_count;++i){
            next->opened[i]=opened;
            if(stored&&stored->relay)for(unsigned j=0;j<stored->item_count;++j){
                if(next->items[i].started_at==stored->items[j].started_at&&
                   !memcmp(next->items[i].id,stored->items[j].id,ID_SIZE)){
                    next->opened[i]=stored->opened[j];
                    break;
                }
            }
        }
    }
    if(stored)free(stored->data);
    free(stored);
    pages[page-1]=next;
    if(next->relay&&dismissed_count){
        const uint8_t *removed=wire+RELAY_HEADER;
        const unsigned supplied=wire[11]&63u;
        if(supplied){
            const uint8_t *end=wire+size;
            (void)read_categories(NULL,&removed,end,true,supplied,NULL);
        }
        if(retire_dismissed(next,removed,wire[16]))project_all();
    }
    if(!next->relay || (wire[11]&RELAY_SYNC_COMPLETE))syncing[page-1].pending=false;
    if(page==current_page){
        if(category>next->category_count&&
           ((!next->recent_label.size)||(category!=RECENT_CATEGORY&&category!=ALL_CATEGORY)))reset_list_selection();
        else if(detail&&!panel_incidents_selected_item(next))detail=false;
    }
    live[page-1]=true;
    ++generation;
    return true;
}

bool panel_incidents_active(unsigned page) { return page && panel_incidents_config(page)!=NULL; }

// Commits a single or bulk relay dismissal before removing its rows from view.
static bool dismiss_relay_rows(const occurrence *rows,unsigned count) {
    if(!load_dismissed()||count>MAX_DISMISSED-dismissed_count)return false;
    occurrence *next=heap_caps_malloc(MAX_DISMISSED*sizeof(*next),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!next)return false;
    if(dismissed_count)memcpy(next,dismissed,dismissed_count*sizeof(*next));
    memcpy(next+dismissed_count,rows,count*sizeof(*next));
    if(!replace_dismissed(next,dismissed_count+count)){free(next);return false;}
    project_all();
    return true;
}

// Uses the same commit and projection for a dismissal from the detail or expiry path.
static bool dismiss_relay(const item *row) {
    occurrence selected={.started_at=row->started_at};
    memcpy(selected.id,row->id,ID_SIZE);
    return dismiss_relay_rows(&selected,1);
}

// Pumps controller-owned dismissals using the existing authenticated event queue.
static void process_bulk(uint32_t now) {
    if(!bulk||!bulk->pending||now-bulk->last_attempt<DISMISS_RETRY_MS)return;
    bulk->last_attempt=now;
    const unsigned page=bulk->page;
    if(bulk->relay) {
        if(dismiss_relay_rows(bulk->rows,bulk->count))bulk->sent=bulk->count;
    } else {
        const snapshot *data=live[page-1]?pages[page-1]:NULL;
        while(bulk->sent<bulk->count&&data) {
            const occurrence *selected=&bulk->rows[bulk->sent];
            bool active=false;
            for(unsigned i=0;i<data->item_count&&!active;++i)
                active=!data->items[i].suppressed&&same_occurrence(selected,&data->items[i]);
            if(active&&!panel_incidents_publish_dismissal(token,page,selected->id))break;
            ++bulk->sent;
        }
    }
    if(!bulk->relay&&bulk->sent<bulk->count&&now-bulk->started<DISMISS_TIMEOUT_MS)return;
    if(bulk->sent<bulk->count)bulk_failed_page=page;
    clear_bulk();
    ++generation;
}

static bool due_on_all_pages(const uint8_t *id,uint32_t seconds) {
    for(unsigned p=0;p<PANEL_MAX_PAGES;++p){
        const snapshot *data=pages[p];
        if(!data||!data->relay)continue;
        for(unsigned i=0;i<data->item_count;++i)if(!memcmp(id,data->items[i].id,ID_SIZE)){
            if(!data->dismiss_days||seconds-data->opened[i]<data->dismiss_days*86400u)return false;
            break;
        }
    }
    return true;
}

static void expire_relay(uint32_t now) {
    const uint32_t seconds=relay_seconds(now);
    if(last_expiry_second==seconds)return;
    last_expiry_second=seconds;
    for(unsigned p=0;p<PANEL_MAX_PAGES;++p){
        unsigned i=0;
        while(pages[p]&&pages[p]->relay&&pages[p]->dismiss_days&&i<pages[p]->item_count){
            const snapshot *data=pages[p];
            const uint8_t *id=data->items[i].id;
            if(!data->items[i].suppressed&&seconds-data->opened[i]>=data->dismiss_days*86400u&&due_on_all_pages(id,seconds)){
                if(!dismiss_relay(&data->items[i]))return;
            }
            ++i;
        }
    }
}

// Advances the controller's clock sample by elapsed milliseconds since receipt.
static uint32_t recent_now(const snapshot *data) {
    return data->recent_epoch+(uint32_t)((relay_elapsed-data->recent_uptime)/1000);
}

static void publish_notifications(void);

unsigned panel_incidents_generation(unsigned page,uint32_t now) {
    observe_design(now);
    expire_relay(now);
    process_bulk(now);
    if(initial_sync&&now-design_started>=SYNC_TIMEOUT_MS){initial_sync=false;++generation;}
    for(unsigned i=0;i<PANEL_MAX_PAGES;++i){
        if(syncing[i].pending&&now-syncing[i].started>=SYNC_TIMEOUT_MS){
            syncing[i].pending=false;
            ++generation;
        }
    }
    if(current_page!=page) { current_page=page; reset_selection(); ++generation; }
    for(unsigned index=0;index<PANEL_MAX_PAGES;++index)
        if(live[index] && !pages[index]->persistent && now-pages[index]->received>=SNAPSHOT_TTL) { live[index]=false; ++generation; }
    const snapshot *active=page&&page<=PANEL_MAX_PAGES&&live[page-1]?pages[page-1]:NULL;
    if(active&&active->recent_label.size){
        const uint32_t utc=recent_now(active);
        if(utc!=recent_checked_at){
            recent_checked_at=utc;
            const unsigned count=panel_incidents_recent_count(active);
            if(count!=previous_recent_count){
                previous_recent_count=count;
                if(detail&&category==RECENT_CATEGORY){
                    const item *row=panel_incidents_selected_item(active);
                    if(row&&utc>=row->started_at&&utc-row->started_at>=active->recent_hours*SECONDS_PER_HOUR)
                        detail=false;
                }
                ++generation;
            }
        }
    }
    static unsigned published_generation;
    if (published_generation != generation || relay_elapsed >= banner_deadline) {
        publish_notifications();
        published_generation = generation;
    }
    return generation;
}

static bool waiting_for_sync(unsigned page) {
    if(!page || page>PANEL_MAX_PAGES)return false;
    const unsigned index=page-1;
    return (syncing[index].pending&&(syncing[index].wait_for_list||!live[index])) ||
           (initial_sync&&!pages[index]);
}

static const snapshot *current_snapshot(unsigned page) {
    return page && page<=PANEL_MAX_PAGES && live[page-1] ? pages[page-1] : NULL;
}

// Returns the monotonic deadline for a dated banner entry; unknown dates stay visible.
static uint64_t banner_expires(const snapshot *data,const item *row) {
    if(!data->banner_hours||!data->recent_epoch||!row->started_at)return UINT64_MAX;
    const uint64_t expires=(uint64_t)row->started_at+data->banner_hours*SECONDS_PER_HOUR;
    if(expires<=data->recent_epoch)return data->recent_uptime;
    return data->recent_uptime+(expires-data->recent_epoch)*1000;
}

// Tests whether the placed design includes ordinary incidents in the banner.
static bool banner_shows_all(const uint8_t *layout) {
    return layout && (layout[0]&INCIDENT_CONFIG_ALL);
}

// Indicates whether the first level shows category tiles.
bool panel_incidents_groups(const snapshot *data) {
    return !category&&(data->category_count>1||data->recent_label.size);
}

// Maps a tile to the same category in the renderer and in physical navigation.
unsigned panel_incidents_group_category(const snapshot *data,unsigned index) {
    if(!data->recent_label.size)return index+1;
    if(index==0)return RECENT_CATEGORY;
    if(index==1)return ALL_CATEGORY;
    return index-1;
}

// Counts the active dated incidents within the configured Recent window.
unsigned panel_incidents_recent_count(const snapshot *data) {
    if(!data->recent_epoch)return 0;
    const uint32_t utc=recent_now(data);
    unsigned count=0;
    while(count<data->recent_order_count){
        const uint32_t start=data->items[data->recent_order[count]].started_at;
        if(utc>=start&&utc-start>=data->recent_hours*SECONDS_PER_HOUR)break;
        ++count;
    }
    return count;
}

// Counts entries at the current selection level.
unsigned panel_incidents_entry_count(const snapshot *data) {
    if(panel_incidents_groups(data))return data->category_count+(data->recent_label.size?2:0);
    if(category==RECENT_CATEGORY)return panel_incidents_recent_count(data);
    unsigned count=0,target=category?category-1:0;
    for(unsigned i=0;i<data->item_count;++i)if(!data->items[i].suppressed&&(category==ALL_CATEGORY||data->items[i].category==target))++count;
    return count;
}

// Finds an incident by index in the selected category.
const item *panel_incidents_entry(const snapshot *data,unsigned index) {
    if(category==RECENT_CATEGORY)return index<data->recent_order_count?&data->items[data->recent_order[index]]:NULL;
    const unsigned target=category?category-1:0;
    for(unsigned i=0;i<data->item_count;++i)
        if(!data->items[i].suppressed&&(category==ALL_CATEGORY||data->items[i].category==target) && !index--)return &data->items[i];
    return NULL;
}

// Picks a physical More key. The only other module key becomes Back on the last sheet.
unsigned panel_incidents_more_button(const uint8_t *layout,unsigned count) {
    if(count<=INCIDENT_ROWS_PER_SHEET)return 0;
    if(layout[CFG_NEXT]>2)return layout[CFG_NEXT];
    const unsigned at=panel_incidents_visible_sheet(count,INCIDENT_ROWS_PER_SHEET);
    return (at+1)*INCIDENT_ROWS_PER_SHEET<count?layout[CFG_BACK]:0;
}

// Reserve the second selector when possible. Keep one selector for opening a recent detail.
unsigned panel_incidents_bulk_key(const uint8_t *layout,const snapshot *data) {
    if(!data||detail||(category!=RECENT_CATEGORY&&category!=ALL_CATEGORY))return 0;
    const bool recent=category==RECENT_CATEGORY;
    const unsigned limit=recent?panel_incidents_recent_count(data):data->item_count;
    for(unsigned i=0;i<limit;++i){
        const item *row=&data->items[recent?data->recent_order[i]:i];
        if(row->suppressed||!row->stable_key)continue;
        if(recent&&layout[CFG_SLOTS]==2)return 1;
        return panel_incidents_permanent_button(layout);
    }
    return 0;
}

// Leave room for both actions without ever consuming the last incident selector.
unsigned panel_incidents_select_offset(unsigned slots,unsigned count,unsigned permanent_key) {
    if(category!=RECENT_CATEGORY||slots<2||!count)return 0;
    return slots>2&&permanent_key?2:1;
}

// Add a unique source once, even when several occurrences share its stable key.
static bool collect_source(source_selection *selection,const snapshot *data,const item *row){
    for(unsigned i=0;i<selection->count;++i)
        if(!memcmp(selection->entries[i].key,row->stable_key,INCIDENT_STABLE_KEY_SIZE))return true;
    if(selection->count>=INCIDENT_PERMANENT_MAX)return false;
    copy_source(&selection->entries[selection->count++],row,data->categories[row->category]);
    return true;
}

// Filter current panel rows by occurrence ID for preview or confirmed stable key for commit.
static unsigned collect_sources(source_selection *selection,const snapshot *data,bool recent,
                                const uint8_t *ids,unsigned count,bool commit){
    const unsigned limit=recent?panel_incidents_recent_count(data):data->item_count;
    const unsigned width=commit?INCIDENT_STABLE_KEY_SIZE:ID_SIZE;
    // Preserve request order so Studio can reconcile individual sources after a later restore.
    for(unsigned j=0;j<(count?count:1);++j){
        bool found=false;
        for(unsigned i=0;i<limit;++i){
            const item *row=&data->items[recent?data->recent_order[i]:i];
            if(row->suppressed||!row->stable_key)continue;
            if(count&&memcmp(ids+j*width,commit?row->stable_key:row->id,width))continue;
            if(!collect_source(selection,data,row))return 2;
            found=true;
            if(count)break;
        }
        if(count&&!found)return 3;
    }
    if(commit&&selection->count!=count)return 3;
    return selection->count+permanent_count>INCIDENT_PERMANENT_MAX?2:0;
}

// Only the authenticated panel owner can request these operations. Never accept names from Studio.
unsigned panel_incidents_permanent_selection(const uint8_t *request,size_t size,uint8_t *out,size_t *written){
    if(size<3||(request[0]!=0xa1&&request[0]!=0xa2)||request[2]>1)return 1;
    const bool commit=request[0]==0xa2;
    const size_t width=commit?INCIDENT_STABLE_KEY_SIZE:ID_SIZE;
    const size_t count=(size-3)/width;
    if((size-3)%width||count>(commit?INCIDENT_PERMANENT_MAX:MAX_ITEMS)||(commit&&!count))return 1;
    const unsigned page=request[1];
    const snapshot *data=current_snapshot(page);
    if(!data||waiting_for_sync(page)||!load_permanent())return 1;
    source_selection *selection=heap_caps_calloc(1,sizeof(*selection),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!selection)return 1;
    unsigned result=collect_sources(selection,data,request[2]!=0,request+3,count,commit);
    if(!result&&commit&&!suppress_permanently(selection->entries,selection->count))result=1;
    if(!result)*written=encode_sources(selection->entries,selection->count,out);
    free(selection);
    return result;
}

// Clamps the selected sheet to the range of the current list.
unsigned panel_incidents_visible_sheet(unsigned count,unsigned slots) {
    return !count ? 0 : sheet*slots>=count ? (count-1)/slots : sheet;
}

// Freezes the occurrences selected by this action across all result sheets.
static void open_bulk(unsigned page,const snapshot *data,unsigned count,bool permanent_mode) {
    bulk=heap_caps_calloc(1,sizeof(*bulk),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    if(!bulk){bulk_failed_page=page;return;}
    bulk_failed_page=0;
    bulk->page=page;
    bulk->relay=data->relay;
    bulk->overview=category==ALL_CATEGORY;
    if(permanent_mode){
        bulk->sources=heap_caps_calloc(1,sizeof(*bulk->sources),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
        if(!bulk->sources||!load_permanent()){clear_bulk();bulk_failed_page=page;return;}
        bulk->full=collect_sources(bulk->sources,data,!bulk->overview,NULL,0,false)==2;
        bulk->count=bulk->sources->count;
        if(!bulk->count)clear_bulk();
        return;
    }
    const unsigned limit=bulk->overview?data->item_count:count;
    for(unsigned i=0;i<limit;++i){
        const item *row=&data->items[bulk->overview?i:data->recent_order[i]];
        if(row->suppressed)continue;
        occurrence *selected=&bulk->rows[bulk->count++];
        memcpy(selected->id,row->id,ID_SIZE);
        selected->started_at=row->started_at;
    }
}

// Revalidates the frozen occurrences against the same selection when confirming.
static void confirm_bulk(const snapshot *data) {
    if(bulk->sources){
        if(bulk->full)return;
        if(!suppress_permanently(bulk->sources->entries,bulk->count)){bulk_failed_page=bulk->page;return;}
        clear_bulk();
        bulk_failed_page=0;
        sheet=0;
        return;
    }
    unsigned retained=0;
    if(data){
        const unsigned limit=bulk->overview?data->item_count:panel_incidents_recent_count(data);
        for(unsigned i=0;i<bulk->count;++i){
            for(unsigned j=0;j<limit;++j){
                const item *row=&data->items[bulk->overview?j:data->recent_order[j]];
                if(row->suppressed||!same_occurrence(&bulk->rows[i],row))continue;
                bulk->rows[retained++]=bulk->rows[i];
                break;
            }
        }
    }
    bulk->count=retained;
    bulk->started=last_tick;
    bulk->last_attempt=last_tick-DISMISS_RETRY_MS;
    bulk->pending=true;
    if(!retained)clear_bulk();
    else process_bulk(last_tick);
}

// Identifies Back from the active incident layout, including designs placed before the shortcut.
bool panel_incidents_is_back_button(unsigned page,unsigned button) {
    const uint8_t *layout=panel_incidents_config(page);
    return layout && button==layout[CFG_BACK];
}

unsigned panel_incidents_permanent_button(const uint8_t *layout) {
    return layout[CFG_SLOTS]>1?layout[CFG_KEYS+1]:layout[CFG_NEXT];
}

// Handles a local incident gesture and returns any requested page change.
bool panel_incidents_click(unsigned page,unsigned button,uint8_t *return_page) {
    const uint8_t *layout=panel_incidents_config(page);
    if(!layout)return false;
    const snapshot *data=waiting_for_sync(page)?NULL:current_snapshot(page);
    if(bulk&&bulk->page==page&&!bulk->pending) {
        if(button==layout[CFG_BACK])clear_bulk();
        else if(button==layout[CFG_KEYS])confirm_bulk(data);
        ++generation;
        return true;
    }
    if(permanent_confirm) {
        if(button==layout[CFG_BACK]){
            permanent_confirm=false;
            permanent_failed=false;
        } else if(button==layout[CFG_KEYS]){
            if(suppress_permanently(&permanent_candidate,1)){
                permanent_confirm=false;
                permanent_failed=false;
                detail=false;
            } else permanent_failed=true;
        }
        ++generation;
        return true;
    }
    const unsigned permanent_key=panel_incidents_bulk_key(layout,data);
    if(!bulk&&permanent_key&&button==permanent_key){
        open_bulk(page,data,panel_incidents_entry_count(data),true);
        ++generation;
        return true;
    }
    if(permanent_key==2&&category==RECENT_CATEGORY&&button==layout[CFG_BACK]&&
       panel_incidents_visible_sheet(panel_incidents_entry_count(data),1)+1<panel_incidents_entry_count(data)){
        ++sheet;
        ++generation;
        return true;
    }
    if(data&&category==ALL_CATEGORY){
        const unsigned count=panel_incidents_entry_count(data);
        if(button==panel_incidents_more_button(layout,count)){
            const unsigned last=(count-1)/INCIDENT_ROWS_PER_SHEET;
            const unsigned at=panel_incidents_visible_sheet(count,INCIDENT_ROWS_PER_SHEET);
            sheet=at==last?0:at+1;
        }else if(button==layout[CFG_BACK])reset_list_selection();
        else if(!bulk&&count&&button==layout[CFG_KEYS])open_bulk(page,data,count,false);
        ++generation;
        return true;
    }
    if(button==layout[CFG_BACK]) {
        if(detail)detail=false;
        else if(category)reset_selection();
        else *return_page=layout[CFG_RETURN] ? layout[CFG_RETURN] : 255;
    } else if(data) {
        const unsigned slots=layout[CFG_SLOTS], count=panel_incidents_entry_count(data);
        const unsigned offset=panel_incidents_select_offset(slots,count,permanent_key), capacity=slots-offset;
        if(detail) {
            const item *row=panel_incidents_selected_item(data);
            if(row&&row->stable_key&&button==panel_incidents_permanent_button(layout)){
                open_permanent_confirmation(row,data->categories[row->category]);
            } else if(row&&button==layout[CFG_KEYS]) {
                if(data->relay){
                    if(dismiss_relay(row)){detail=false;bulk_failed_page=0;}
                    else {bulk_failed_page=page;++generation;}
                    return true;
                }
                if(panel_incidents_publish_dismissal(token,page,row->id))detail=false;
            }
        } else if(!bulk&&category==RECENT_CATEGORY&&count&&button==(offset?layout[CFG_KEYS]:INCIDENT_BULK_KEY)) {
            open_bulk(page,data,count,false);
        } else if(button==layout[CFG_NEXT] || button<=2) {
            const unsigned last=count?(count-1)/capacity:0;
            const unsigned at=panel_incidents_visible_sheet(count,capacity);
            sheet=button==1?(at?at-1:last):(at==last?0:at+1);
        } else for(unsigned i=offset;i<slots;++i) {
            const unsigned index=panel_incidents_visible_sheet(count,capacity)*capacity+i-offset;
            if(button!=layout[CFG_KEYS+i]||index>=count)continue;
            if(panel_incidents_groups(data)) {
                category=panel_incidents_group_category(data,index);
                sheet=0;
            }
            else {
                const item *row=panel_incidents_entry(data,index);
                if(row) { memcpy(selected,row->id,ID_SIZE);selected_start=row->started_at;detail=true; }
            }
            break;
        }
    }
    ++generation;
    return true;
}

// Copies display text up to the last complete UTF-8 character that fits.
static size_t append_notification_text(char *out, size_t room, field text) {
    size_t size = text.size;
    if (size > room) {
        size = room;
        while (size && (text.data[size] & 0xc0) == 0x80) --size;
    }
    if (size) memcpy(out, text.data, size);
    return size;
}

// Sends the current selection of incidents to the generic notification source.
static void publish_notifications(void) {
    enum { INCIDENT_NOTIFICATION_SOURCE = 1 };
    _Static_assert((unsigned)ID_SIZE == PANEL_NOTIFICATION_LOCAL_ID_BYTES, "Incident notification ID size");
    const item *rows[MAX_ITEMS];
    const uint8_t *ids[MAX_ITEMS];
    unsigned count = 0;
    banner_deadline = UINT64_MAX;
    for (unsigned page = 1; page <= PANEL_MAX_PAGES && count < MAX_ITEMS; ++page) {
        const snapshot *data = current_snapshot(page);
        if (!data) continue;
        const uint8_t *layout = panel_incidents_config(page);
        if (!layout || (layout[0] & INCIDENT_CONFIG_NONE)) continue;
        const bool show_all = banner_shows_all(layout);
        for (unsigned i = 0; i < data->item_count && count < MAX_ITEMS; ++i) {
            const item *row = &data->items[i];
            if (row->suppressed || (!show_all && !row->urgent)) continue;
            const uint64_t expires = banner_expires(data, row);
            if (relay_elapsed >= expires) continue;
            if (expires < banner_deadline) banner_deadline = expires;
            unsigned previous = 0;
            while (previous < count && memcmp(ids[previous], row->id, ID_SIZE)) ++previous;
            if (previous == count) {
                rows[count] = row;
                ids[count++] = row->id;
            }
        }
    }
    panel_notifications_retain_local(INCIDENT_NOTIFICATION_SOURCE, ids, count);
    for (unsigned i = 0; i < count; ++i) {
        char text[PANEL_NOTIFICATION_TEXT_BYTES + 1] = {0};
        size_t used = append_notification_text(text, PANEL_NOTIFICATION_TEXT_BYTES, rows[i]->name);
        if (used && used < PANEL_NOTIFICATION_TEXT_BYTES) text[used++] = ' ';
        append_notification_text(text + used, PANEL_NOTIFICATION_TEXT_BYTES - used, rows[i]->detail);
        panel_notifications_set_local(INCIDENT_NOTIFICATION_SOURCE, ids[i], text, PANEL_NOTIFICATION_COLOR_red);
    }
}

// Reads the current incident list and selection for a frame.
incident_view panel_incidents_current_view(unsigned page) {
    const bool waiting=waiting_for_sync(page);
    return (incident_view){.bulk_count=bulk&&bulk->page==page?bulk->count:0,
                           .bulk_pending=bulk&&bulk->page==page&&bulk->pending,
                           .bulk_overview=bulk&&bulk->page==page&&bulk->overview,
                           .bulk_permanent=bulk&&bulk->page==page&&bulk->sources,
                           .bulk_full=bulk&&bulk->page==page&&bulk->full,
                           .bulk_failed=bulk_failed_page==page,
                           .data=waiting?NULL:current_snapshot(page),
                           .waiting=waiting,.category=category,.detail=detail,
                           .permanent_name=permanent_confirm?permanent_candidate.name:NULL,.permanent_failed=permanent_failed};
}
