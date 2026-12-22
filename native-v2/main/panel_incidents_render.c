#include "panel_incidents_internal.h"
#include "font_fit.h"
#include "panel_clock.h"
#include "texture_cache.h"
#include <stdio.h>
#include <string.h>

// Resolve a role from the validated page layout, preserving pre-v4 defaults.
static unsigned role_icon(const uint8_t *layout,unsigned role,const char *fallback) {
    if((layout[0]&INCIDENT_CONFIG_VERSION)==4 && layout[role]!=ICON_DEFAULT)return layout[role];
    return texture_find_icon(fallback);
}

// Select the matching icon for the current paging direction.
static unsigned paging_icon(const uint8_t *layout,unsigned index,unsigned total) {
    return total==2 && index==1 ? role_icon(layout,ICON_PREVIOUS,"previous") : role_icon(layout,ICON_NEXT,"next");
}

// Reads an RGB triplet from the validated page layout.
static panel_rgb color(const uint8_t *layout,unsigned offset) {
    return (panel_rgb){layout[offset],layout[offset+1],layout[offset+2]};
}

// Reads a custom color when the page format supports it.
static panel_rgb appearance_color(const uint8_t *layout,unsigned offset,panel_rgb fallback) {
    return layout[0]>=2 ? color(layout,offset) : fallback;
}

// Returns the configured background for the incident button displays.
bool panel_incidents_button_background(unsigned page,panel_rgb *out) {
    const uint8_t *layout=panel_incidents_config(page);
    if(!layout)return false;
    *out=color(layout,CFG_BUTTON_BG);
    return true;
}

// Copies a field without splitting a UTF-8 character.
static void copy_text(char *out,size_t limit,field value) {
    unsigned length=value.size<limit-1?value.size:limit-1;
    while(length && length<value.size && (value.data[length]&0xc0)==0x80)--length;
    if(length) memcpy(out,value.data,length);
    out[length]=0;
}

// Builds a field from a string for immediate rendering.
static field literal(const char *text) { return (field){strlen(text),(const uint8_t *)text}; }

enum { INCIDENT_FONT_ROBOTO=1, INCIDENT_FONT_CONDENSED=2,
       INCIDENT_TITLE_SIZE=21, INCIDENT_CARD_LABEL_SIZE=17, INCIDENT_READING_SIZE=21 };

static const char dismiss_label[]="Afmelden";

static const panel_rgb incident_muted={166,183,195};
static const panel_rgb incident_reading={255,209,123};

// Returns the category accent, distinct from the color of device icons.
static panel_rgb category_color(unsigned tone) {
    static const panel_rgb colors[]={{166,183,195},{255,132,132},{255,209,123},{255,132,132},{159,201,255}};
    return colors[tone];
}

// Carries the unavailable category accent through its device icons.
static panel_rgb device_icon_color(unsigned tone) {
    return tone==1?category_color(tone):incident_muted;
}

// Extracts the battery percentage at the end of the detail field.
static field battery_percentage(field value) {
    if(!value.size || value.data[value.size-1]!='%')return (field){0};
    unsigned start=value.size-1;
    while(start) {
        const uint8_t c=value.data[start-1];
        if((c<'0'||c>'9')&&c!='.'&&c!=',')break;
        --start;
    }
    if(start==value.size-1 || value.data[start]<'0' || value.data[start]>'9' ||
       (start && value.data[start-1]!=' '))return (field){0};
    return (field){value.size-start,value.data+start};
}

// Finds the default status icon for an incident tone.
static unsigned status_icon(const uint8_t *layout,unsigned tone) {
    static const char *const icons[]={"warning","warning","battery-25","alarm","info"};
    return tone?role_icon(layout,ICON_UNAVAILABLE+tone-1,icons[tone]):texture_find_icon(icons[0]);
}

// Uses the incident icon when present and the status icon otherwise.
static unsigned item_icon(const uint8_t *layout,const item *row,unsigned tone) {
    if(row && (layout[0]&INCIDENT_CONFIG_VERSION)==4 && layout[ICON_DEVICE]!=ICON_DEFAULT)return layout[ICON_DEVICE];
    return row && row->icon<256 ? row->icon : status_icon(layout,tone);
}

// Composes the current face for an incident button.
const button_view *panel_incidents_button(unsigned page,unsigned button) {
    static button_view views[PANEL_BUTTON_COUNT];
    const uint8_t *layout=panel_incidents_config(page);
    if(!layout||!button||button>PANEL_BUTTON_COUNT)return NULL;
    button_view *view=&views[button-1];
    *view=(button_view){0};
    const incident_view state=panel_incidents_current_view(page);
    const snapshot *data=state.data;
    const unsigned count=data?panel_incidents_entry_count(data):0;
    const bool all=state.category==ALL_CATEGORY;
    const unsigned permanent_key=state.bulk_count?0:panel_incidents_bulk_key(layout,data);
    const bool recent_more=!all&&permanent_key==2&&count>1&&panel_incidents_visible_sheet(count,1)+1<count;
    if((recent_more&&button==layout[CFG_BACK])||(all&&!state.bulk_count&&button==panel_incidents_more_button(layout,count))){
        *view=(button_view){.type=VIEW_ICON,.size=48,.icon=role_icon(layout,ICON_MORE,"next"),.color={74,134,232}};
        return view;
    }
    if(button==layout[CFG_BACK]) {
        *view=(button_view){.type=VIEW_ICON,.size=54,.icon=role_icon(layout,ICON_BACK,"back"),
                            .color=appearance_color(layout,CFG_BACK_COLOR,(panel_rgb){255,195,141})};
        return view;
    }
    if (!data && !state.permanent_name) return view;
    const unsigned slots=layout[CFG_SLOTS];
    const unsigned offset=panel_incidents_select_offset(slots,count,permanent_key), capacity=slots-offset;
    if(!all && button!=permanent_key && !state.bulk_count && !state.detail && !state.permanent_name && button==layout[CFG_NEXT] && count>capacity) {
        const unsigned total=(count+capacity-1)/capacity;
        *view=(button_view){.type=VIEW_ICON,.size=48,
                            .icon=paging_icon(layout,panel_incidents_visible_sheet(count,capacity),total),.color={145,186,255}};
        return view;
    }
    unsigned icon=status_icon(layout,0);
    panel_rgb ink=incident_muted;
    field label={0};
    const bool bulk_button=offset && !state.bulk_count && !state.detail && button==layout[CFG_KEYS];
    if(state.bulk_count) {
        if(!state.bulk_pending && !state.bulk_full && button==layout[CFG_KEYS]) {
            label=literal("Bevestigen");
            icon=role_icon(layout,ICON_CONFIRM,"check");
            ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
        }
    } else if(state.detail || state.permanent_name) {
        const item *row=state.detail&&data?panel_incidents_selected_item(data):NULL;
        if((row || state.permanent_name) && button==layout[CFG_KEYS]) {
            label=literal(state.permanent_name?"Bevestigen":dismiss_label);
            icon=role_icon(layout,state.permanent_name?ICON_CONFIRM:ICON_DISMISS,"check");
            ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
        } else if(row && row->stable_key && !state.permanent_name &&
                  button==panel_incidents_permanent_button(layout)) {
            label=literal("Nooit meer");
            icon=role_icon(layout,ICON_PERMANENT,"alarm");
            ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
        }
    } else if(button==permanent_key) {
        label=literal("Nooit meer");
        icon=role_icon(layout,ICON_PERMANENT,"alarm");
        ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
    } else if(all) {
        if(count&&button==layout[CFG_KEYS]){
            label=literal("Alles afmelden");
            icon=role_icon(layout,ICON_DISMISS,"check");
            ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
        }
    } else if(bulk_button) {
        label=literal(dismiss_label);
        icon=role_icon(layout,ICON_DISMISS,"check");
        ink=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
    } else {
        const unsigned first=panel_incidents_visible_sheet(count,capacity)*capacity;
        for(unsigned i=offset;i<slots;++i) {
            const unsigned index=first+i-offset;
            if(button!=layout[CFG_KEYS+i]||index>=count)continue;
            if(panel_incidents_groups(data)) {
                const unsigned group=panel_incidents_group_category(data,index);
                if(group==RECENT_CATEGORY||group==ALL_CATEGORY){
                    label=group==RECENT_CATEGORY?data->recent_label:literal("Alles");
                    icon=group==RECENT_CATEGORY?role_icon(layout,ICON_RECENT,"clock"):role_icon(layout,ICON_ALL,"menu");
                    ink=category_color(4);
                } else {
                    label=data->categories[group-1];
                    icon=status_icon(layout,data->tones[group-1]);
                    ink=category_color(data->tones[group-1]);
                }
            } else {
                const item *row=panel_incidents_entry(data,index);
                if(row) {
                    label=row->name;
                    icon=item_icon(layout,row,data->tones[row->category]);
                    ink=device_icon_color(data->tones[row->category]);
                }
            }
            break;
        }
    }
    if(label.size) {
        *view=(button_view){.type=VIEW_ICON_LABEL,.size=(state.detail||state.bulk_count||bulk_button||button==permanent_key)?INCIDENT_DISMISS_ICON_SIZE:30,.icon=icon,
                            .label_bottom=!(layout[0]&INCIDENT_CONFIG_LABEL_TOP),
                            .color=ink,.label_color=color(layout,CFG_BUTTON_TEXT)};
        copy_text(view->label,sizeof(view->label),label);
    }
    return view;
}

// Fills one display object with geometry, color and text.
static void object(main_object *out,unsigned type,unsigned x,unsigned y,unsigned w,unsigned h,
                   unsigned size,panel_rgb shade,field value) {
    *out=(main_object){.type=type,.x=x,.y=y,.width=w,.height=h,.size=size,.color=shade,
                       .font_family=type==SHARED_MEDIA_ICON||type==MAIN_OVERLAY_RECT?0:INCIDENT_FONT_CONDENSED};
    copy_text(out->text,sizeof(out->text),value);
}

// Adds a card rectangle when it differs from the background.
static unsigned card(main_object *out,unsigned x,unsigned y,unsigned width,unsigned height,
                     panel_rgb shade,panel_rgb background) {
    if(shade.red==background.red && shade.green==background.green && shade.blue==background.blue)return 0;
    object(out,MAIN_OVERLAY_RECT,x,y,width,height,5,shade,(field){0});
    return 1;
}

// Composes a category or device tile, with counts and readings on the right.
static unsigned overview_tile(main_object *out,unsigned x,unsigned y,unsigned width,unsigned height,
                              bool compact,panel_rgb tile,panel_rgb background,panel_rgb text,
                              unsigned icon,field name,field value,bool category_tile,bool recent_list,unsigned tone) {
    unsigned n=card(out,x,y,width,height,tile,background);
    const unsigned icon_size=category_tile?(compact?18:34):(compact?15:20);
    const unsigned icon_top=category_tile?(compact?4:11):(compact?4:8);
    object(&out[n],SHARED_MEDIA_ICON,category_tile?x+(width-icon_size)/2:x+8,y+icon_top,
           icon_size,icon_size,icon_size,category_tile?category_color(tone):device_icon_color(tone),(field){0});
    out[n++].icon=icon;
    if(value.size) {
        const unsigned left=category_tile?width/2+icon_size/2+3:icon_size+13;
        object(&out[n],1,x+left,y+(compact?3:9),width-left-8,compact?18:24,
               category_tile||(tone==2&&!recent_list)?(compact?17:INCIDENT_READING_SIZE):(compact?11:15),
               recent_list?category_color(tone):incident_reading,value);
        out[n++].text_alignment=FONT_ALIGN_RIGHT;
    }
    const unsigned label_top=category_tile?(compact?23:48):(compact?20:38);
    object(&out[n],category_tile?INCIDENT_TILE_NAME:INCIDENT_DEVICE_NAME,x+8,y+label_top,width-16,
           height-label_top,compact?12:INCIDENT_CARD_LABEL_SIZE,text,name);
    if(!compact)out[n].font_family=INCIDENT_FONT_ROBOTO;
    out[n++].text_alignment=category_tile?FONT_ALIGN_CENTER:FONT_ALIGN_LEFT;
    return n;
}

// Composes the detail with the device, room and reading in separate rows.
static unsigned detail_card(const uint8_t *layout,main_object *out,const item *row,field category,field since,unsigned tone,
                            panel_rgb tile,panel_rgb background,panel_rgb text,panel_rgb muted) {
    unsigned n=0;
    const panel_rgb status=tone==1?category_color(tone):incident_reading;
    object(&out[n++],1,19,16,282,25,INCIDENT_TITLE_SIZE,tone==1?status:text,category);
    n+=card(out+n,19,48,282,174,tile,background);
    object(&out[n],SHARED_MEDIA_ICON,31,76,21,21,21,device_icon_color(tone),(field){0});
    out[n++].icon=item_icon(layout,row,tone);
    object(&out[n++],INCIDENT_DEVICE_NAME,59,67,230,44,23,text,row->name);
    if(row->note.size) {
        object(&out[n++],1,31,113,258,23,16,muted,row->note);
    }
    char date[32],stamp[60];
    if(since.size&&panel_clock_incident_stamp(row->started_at,date,sizeof(date))) {
        snprintf(stamp,sizeof(stamp),"%.*s %s",(int)since.size,(const char *)since.data,date);
        object(&out[n++],1,31,135,258,16,14,muted,literal(stamp));
    }
    if(row->detail.size) {
        object(&out[n++],MAIN_OVERLAY_RECT,31,151,258,1,0,muted,(field){0});
        const field reading=tone==2?battery_percentage(row->detail):(field){0};
        if(reading.size) {
            const unsigned prefix=reading.data-row->detail.data;
            const field label=prefix?(field){prefix-1,row->detail.data}:category;
            object(&out[n++],1,31,164,157,38,21,text,label);
            object(&out[n],1,188,164,101,38,34,incident_reading,reading);
            out[n++].text_alignment=FONT_ALIGN_RIGHT;
        } else {
            object(&out[n++],INCIDENT_NAME,31,160,258,48,20,status,row->detail);
        }
    }
    return n;
}

// Render the permanent action beside a main display key on compact panels.
static unsigned permanent_hint(const uint8_t *layout,main_object *out,unsigned key,int y,panel_rgb ink){
    if(!key||key>2)return 0;
    const bool right=key==2;
    object(out,1,right?151:40,y,128,20,14,ink,literal("Nooit meer"));
    out->text_alignment=right?FONT_ALIGN_RIGHT:FONT_ALIGN_LEFT;
    object(out+1,SHARED_MEDIA_ICON,right?281:19,y+1,17,17,17,ink,(field){0});
    out[1].icon=role_icon(layout,ICON_PERMANENT,"alarm");
    return 2;
}

// Renders the same seven-line geometry as the waste overview using incident theme colors.
static unsigned all_rows(const uint8_t *layout,main_object *out,const snapshot *data,panel_rgb background,
                         panel_rgb tile,panel_rgb text,bool failed) {
    const unsigned count=panel_incidents_entry_count(data);
    const unsigned sheet=panel_incidents_visible_sheet(count,INCIDENT_ROWS_PER_SHEET);
    unsigned n=0;
    object(&out[n++],1,12,22,220,24,22,text,literal("Alles"));
    char counter[18];
    const unsigned pages=count?(count+INCIDENT_ROWS_PER_SHEET-1)/INCIDENT_ROWS_PER_SHEET:1;
    snprintf(counter,sizeof(counter),"%u / %u",sheet+1,pages);
    object(&out[n],1,243,22,65,24,16,incident_muted,literal(counter));
    out[n++].text_alignment=FONT_ALIGN_RIGHT;
    if(!count)object(&out[n++],1,12,52,296,30,18,text,literal("Geen open meldingen"));
    for(unsigned i=0;i<INCIDENT_ROWS_PER_SHEET&&sheet*INCIDENT_ROWS_PER_SHEET+i<count;++i){
        const item *row=panel_incidents_entry(data,sheet*INCIDENT_ROWS_PER_SHEET+i);
        const unsigned y=52+i*24,tone=data->tones[row->category];
        n+=card(out+n,12,y,296,21,tile,background);
        object(&out[n],SHARED_MEDIA_ICON,21,y+2,17,17,17,device_icon_color(tone),(field){0});
        out[n++].icon=item_icon(layout,row,tone);
        object(&out[n++],1,47,y,252,21,16,text,row->name);
    }
    if(failed)object(&out[n++],1,12,218,296,20,14,incident_reading,literal("Afmelden niet gelukt"));
    return n;
}

// Composes the incident page from the current state.
unsigned panel_incidents_objects(unsigned page,main_object out[INCIDENT_FRAME_OBJECTS],panel_rgb *background) {
    unsigned n=0;
    const uint8_t *layout=panel_incidents_config(page);
    if(layout) {
        *background=color(layout,CFG_BG);
        const panel_rgb text=color(layout,CFG_TEXT),tile=color(layout,CFG_CARD);
        const incident_view state=panel_incidents_current_view(page);
        if(state.bulk_permanent){
            char count_label[48];
            snprintf(count_label,sizeof(count_label),state.bulk_count==1?"%u bron":"%u bronnen",state.bulk_count);
            object(&out[n++],1,19,16,282,25,INCIDENT_TITLE_SIZE,text,literal(state.bulk_overview?"Nooit meer · Alles":"Nooit meer · Recent"));
            object(&out[n++],1,19,60,282,42,27,text,literal(state.bulk_full?"Lijst vol":count_label));
            object(&out[n++],1,19,114,282,25,16,incident_muted,literal(state.bulk_full?"Maximaal 32 permanente bronnen.":"Blijvend verbergen op dit paneel."));
            object(&out[n++],1,19,143,282,25,16,incident_muted,literal("Opheffen kan in Button+ Studio."));
            if(state.bulk_failed)object(&out[n++],1,19,170,282,25,15,incident_reading,literal("Opslaan niet gelukt."));
            object(&out[n++],1,19,201,282,24,16,incident_muted,literal("Terug om te annuleren"));
            return n;
        }
        if(state.bulk_count) {
            char count_label[60];
            snprintf(count_label,sizeof(count_label),state.bulk_count==1?"%u melding":"%u meldingen",state.bulk_count);
            object(&out[n++],1,19,16,282,25,INCIDENT_TITLE_SIZE,text,
                   literal(state.bulk_overview?"Alles afmelden":"Recente meldingen afmelden"));
            object(&out[n],1,19,62,282,45,32,text,literal(count_label));
            out[n++].text_alignment=FONT_ALIGN_CENTER;
            object(&out[n],1,19,118,282,28,18,incident_muted,
                   literal(state.bulk_pending?"Meldingen afmelden…":"Bevestigen om af te melden"));
            out[n++].text_alignment=FONT_ALIGN_CENTER;
            if(!state.bulk_pending) {
                if(state.bulk_overview){
                    object(&out[n],1,19,149,282,23,16,incident_muted,literal("Afmeldingen gelden tot herstel."));
                    out[n++].text_alignment=FONT_ALIGN_CENTER;
                    object(&out[n],1,19,172,282,23,16,incident_muted,literal("Een nieuwe storing verschijnt weer."));
                    out[n++].text_alignment=FONT_ALIGN_CENTER;
                }
                object(&out[n],1,19,state.bulk_overview?198:149,282,24,16,incident_muted,literal("Terug om te annuleren"));
                out[n++].text_alignment=FONT_ALIGN_CENTER;
            }
            return n;
        }
        if(state.permanent_name){
            object(&out[n++],1,19,16,282,25,INCIDENT_TITLE_SIZE,text,literal("Permanent afmelden"));
            object(&out[n++],INCIDENT_NAME,19,64,282,54,24,text,literal(state.permanent_name));
            object(&out[n++],1,19,126,282,28,16,incident_muted,literal("Verberg deze storing op dit paneel."));
            object(&out[n++],1,19,156,282,28,16,incident_muted,literal("Opheffen kan in Button+ Studio."));
            if(state.permanent_failed)
                object(&out[n++],1,19,188,282,28,16,incident_reading,literal("Permanent afmelden is niet gelukt."));
            return n;
        }
        if(state.waiting) {
            object(&out[n++],1,19,16,215,25,INCIDENT_TITLE_SIZE,text,literal("Storingsmeldingen"));
            object(&out[n],1,12,65,296,46,22,text,literal("Meldingen synchroniseren…"));
            out[n++].text_alignment=FONT_ALIGN_CENTER;
            return n;
        }
        const snapshot *data=state.data;
        const item *row=state.detail&&data?panel_incidents_selected_item(data):NULL;
        if(row){
            n=detail_card(layout,out,row,data->categories[row->category],data->since_label,data->tones[row->category],
                          tile,*background,text,appearance_color(layout,CFG_NOTE_COLOR,incident_muted));
            const unsigned permanent_button=panel_incidents_permanent_button(layout);
            if(row->stable_key && permanent_button<=2){
                const panel_rgb action=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
                const bool right=permanent_button==2;
                object(&out[n],1,right?124:41,220,152,20,14,action,literal("Nooit meer"));
                out[n++].text_alignment=right?FONT_ALIGN_RIGHT:FONT_ALIGN_LEFT;
                object(&out[n],SHARED_MEDIA_ICON,right?280:20,221,17,17,17,action,(field){0});
                out[n++].icon=role_icon(layout,ICON_PERMANENT,"alarm");
            }
            if(state.bulk_failed)
                object(&out[n++],1,19,212,190,20,14,incident_reading,literal("Afmelden niet gelukt"));
            return n;
        }
        const unsigned permanent_key=panel_incidents_bulk_key(layout,data);
        const panel_rgb permanent_color=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
        if(data&&state.category==ALL_CATEGORY){
            n=all_rows(layout,out,data,*background,tile,text,state.bulk_failed);
            return state.bulk_failed?n:n+permanent_hint(layout,out+n,permanent_key,219,permanent_color);
        }
        const bool groups=data&&panel_incidents_groups(data);
        const bool recent_list=data&&state.category==RECENT_CATEGORY;
        const field title=recent_list?data->recent_label:
            data&&!groups?data->categories[state.category?state.category-1:0]:literal("Storingsmeldingen");
        const unsigned slots=layout[CFG_SLOTS], count=data?panel_incidents_entry_count(data):0;
        const unsigned offset=panel_incidents_select_offset(slots,count,permanent_key), capacity=slots-offset;
        const bool side_paging=layout[CFG_NEXT]==2 && permanent_key!=2 && count>capacity;
        const bool bulk_action=recent_list&&count&&!offset;
        if(bulk_action) {
            const panel_rgb action=appearance_color(layout,CFG_DISMISS_COLOR,incident_reading);
            object(&out[n],SHARED_MEDIA_ICON,19,20,16,16,16,action,(field){0});
            out[n++].icon=role_icon(layout,ICON_DISMISS,"check");
            object(&out[n++],1,40,16,183,25,14,action,
                   literal(dismiss_label));
        }
        const bool main_permanent=permanent_key&&permanent_key<=2;
        if(main_permanent&&!state.bulk_failed)n+=permanent_hint(layout,out+n,permanent_key,17,permanent_color);
        if(state.bulk_failed)
            object(&out[n++],1,bulk_action?230:19,16,bulk_action?80:282,25,12,incident_reading,literal("Afmelden niet gelukt"));
        else if(!bulk_action&&!main_permanent)
            object(&out[n++],1,19,16,side_paging?199:220,25,INCIDENT_TITLE_SIZE,text,title);
        const unsigned visible_sheet=panel_incidents_visible_sheet(count,capacity);
        if(!count) {
            object(&out[n++],1,12,50,296,46,22,text,literal(data?"Geen open meldingen":"Bronstatus onbekend"));
        } else {
            const unsigned rows=(slots+1)/2;
            const unsigned width=138, gap=slots>4?4:6;
            const unsigned top=slots>4?43:48;
            const unsigned height=slots>4?(192-(rows-1)*gap)/rows:84;
            for(unsigned i=offset;i<slots && visible_sheet*capacity+i-offset<count;++i) {
                const unsigned position=i-offset, index=visible_sheet*capacity+position;
                const unsigned x=19+144*(position%2), y=top+(height+gap)*(position/2);
                const item *match=groups?NULL:panel_incidents_entry(data,index);
                const unsigned category=groups?panel_incidents_group_category(data,index):0;
                const bool recent_tile=category==RECENT_CATEGORY, all_tile=category==ALL_CATEGORY;
                const unsigned tone=recent_tile||all_tile?4:data->tones[groups?category-1:match->category];
                char number[18];
                field value={0};
                if(groups) {
                    unsigned total=0;
                    if(recent_tile)total=panel_incidents_recent_count(data);
                    else for(unsigned j=0;j<data->item_count;++j)
                        if(!data->items[j].suppressed&&(all_tile||data->items[j].category==category-1))++total;
                    snprintf(number,sizeof(number),"%u",total);
                    value=literal(number);
                } else if(recent_list) {
                    value=data->categories[match->category];
                } else if(tone==2) {
                    value=battery_percentage(match->detail);
                } else if(tone!=1) {
                    value=match->detail;
                }
                const field name=recent_tile?data->recent_label:all_tile?literal("Alles"):groups?data->categories[category-1]:match->name;
                const unsigned icon=recent_tile?role_icon(layout,ICON_RECENT,"clock"):all_tile?role_icon(layout,ICON_ALL,"menu"):item_icon(layout,match,tone);
                n+=overview_tile(out+n,x,y,width,height,rows>2,tile,*background,text,
                                 icon,name,value,groups,recent_list,tone);
            }
        }
        if(data&&!state.bulk_failed&&permanent_key!=2) {
            const unsigned total=count?(count+capacity-1)/capacity:1;
            const unsigned index=visible_sheet;
            char page_label[32];
            snprintf(page_label,sizeof(page_label),"%u / %u",index+1,total);
            object(&out[n],1,247,17,54,20,14,(panel_rgb){166,183,195},literal(page_label));
            out[n++].text_alignment=FONT_ALIGN_RIGHT;
            if(side_paging) {
                object(&out[n],SHARED_MEDIA_ICON,226,16,20,20,20,(panel_rgb){145,186,255},(field){0});
                out[n++].icon=paging_icon(layout,index,total);
            }
        }
        return n;
    }

    return 0;
}
