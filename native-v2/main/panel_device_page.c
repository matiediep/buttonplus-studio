#include "panel_runtime.h"
#include "button_views.h"
#include "device_list.h"
#include "main_views.h"
#include "panel_media_overview.h"
#include "panel_design.h"
#include "shared_values.h"
#include "media_group_display.h"

#include <string.h>
#include <stdlib.h>

static device_list active_list;
static cover_endpoint_press cover_endpoints[2];
static unsigned list_sheet, list_detail;
static uint8_t list_origin, list_mode;
static uint8_t lamp_last[PANEL_MAX_PAGES+1];
static uint32_t lamp_token;
static bool list_favorites, list_groups, room_second;
static uint8_t list_favorite, list_favorite_category, media_hold_keys, held_detail_keys;

static void (*device_input_sink)(uint8_t page,uint8_t button,uint8_t kind,uint16_t index);
static bool scene_start, scene_waiting, scene_shortcut;
typedef struct {
    uint16_t size, filled;
    uint8_t version[8], count, names[];
} scene_list;
static scene_list *current_scenes, *incoming_scenes;

// Own at most one complete list and one bounded transfer for the open detail.
static void clear_scenes(void) {
    free(current_scenes);
    free(incoming_scenes);
    current_scenes=incoming_scenes=NULL;
    scene_start=scene_waiting=scene_shortcut=false;
}

// Only the new controller-owned lamp records can use the scene transport.
static bool live_scenes(void) {
    return active_list.data && active_list.wide && (active_list.data[3]&DEVICE_LIST_LIVE_SCENES) && list_detail;
}

// Stamp an event before navigation can change its source.
bool panel_core_scene_stamp(uint8_t kind, uint8_t stamp[12]) {
    if (!live_scenes() || (kind!=DEVICE_SCENE_READ && (kind<64 || kind>=192))) return false;
    const uint32_t token=panel_design_token();
    memcpy(stamp,&token,4);
    if (current_scenes) memcpy(stamp+4,current_scenes->version,8);
    else memset(stamp+4,0,8);
    return true;
}

// Keep the original capability bits. Replace only the transient names and navigation.
static bool detail_entry(device_list_entry *item) {
    if (!device_list_entry_at(&active_list,list_detail-1,item)) return false;
    if (live_scenes()) {
        item->favorite_count=current_scenes?current_scenes->count:0;
        item->favorites=current_scenes?current_scenes->names:NULL;
        if (!item->favorite_count) item->room_keys=NULL;
    }
    return true;
}

// Resolve a fresh detail entry, including direct links. Remember only explicit selections.
static void start_lamp_detail(void) {
    if (!active_list.data) return;
    clear_scenes();
    if (live_scenes() && device_input_sink) {
        scene_waiting=true;
        device_input_sink(panel_core_page(),active_list.data[4],DEVICE_SCENE_READ,list_detail-1);
    }
    const uint8_t *map=device_list_lamp_layout(&active_list);
    if (!map) return;
    if (lamp_token!=panel_design_token()) {
        lamp_token=panel_design_token();
        for (unsigned i=0;i<=PANEL_MAX_PAGES;++i) lamp_last[i]=0;
    }
    const unsigned page=panel_core_page();
    const unsigned saved=page<=PANEL_MAX_PAGES?lamp_last[page]:0;
    list_mode=map[DEVICE_LIST_ACTIONS];
    if (list_mode==DEVICE_LIST_ACTIONS && saved) list_mode=saved-1;
    scene_start=list_mode==6;
    const unsigned scene_key=device_list_scene_key(&active_list);
    device_list_entry entry;
    if (scene_key && list_detail && detail_entry(&entry) && entry.favorite_count) {
        unsigned first=scene_key;
        for (unsigned i=0;i<DEVICE_LIST_ACTIONS;i++)
            if ((entry.actions&(1u<<i)) && map[i]<first) first=map[i];
        if (list_mode==6 || (!(entry.actions&(1u<<list_mode)) && first==scene_key)) {
            scene_start=list_favorites=true;
            list_favorite=list_favorite_category=0;
        }
    }
}
static cover_hold cover_holds[PANEL_BUTTON_COUNT];

// Stop the original target once, including when navigation cancels a held key.
static bool release_cover(uint8_t button, uint32_t now) {
    cover_hold *hold=&cover_holds[button-1];
    if (!cover_hold_release(hold,now)) return false;
    if (!hold->stepping && device_input_sink) device_input_sink(hold->page,button,COVER_STOP_EVENT,hold->index);
    return true;
}

static overview_hold overview_holds[PANEL_BUTTON_COUNT];
// Ignore repeats and release from the hold that just opened a detail screen.
static uint16_t lamp_navigation_holds;

static unsigned media_anchor, member_sheet, group_favorite_count;
static bool member_detail;
typedef struct { uint16_t device,key; uint8_t favorite; } group_favorite;
static group_favorite group_favorites[DEVICE_LIST_FAVORITES_MAX];

// Detects the standard media detail opened from a grouped overview tile.
static bool group_detail(void) { return media_anchor && !member_detail; }

// Translate only the main media controls. Subviews retain their own fixed keys.
static unsigned media_detail_key(unsigned slot) {
    const uint8_t *map=active_list.media_controls;
    if (!map || slot>=5 || list_favorites || list_groups || (member_sheet && !member_detail))
        return device_list_action_key(&active_list,slot);
    unsigned position=4;
    for (unsigned i=0;i<5;i++) {
        unsigned key=device_list_action_key(&active_list,i);
        if (key && map[position++]==slot) return key;
    }
    return 0;
}

// Uses the lower link key when there is a separate row for room linking.
static unsigned group_more_button(void) {
    const unsigned link=media_detail_key(4);
    return link||active_list.media_controls?link:device_list_media_more_key(&active_list);
}

// Combines favorite labels across the placed members in stable design order.
static void collect_group_favorites(void) {
    group_favorite_count=0;
    const unsigned group=panel_media_overview_group(media_anchor);
    if (!group) return;
    const uint8_t *cursor=active_list.entries;
    for (unsigned index=0;index<active_list.count && group_favorite_count<DEVICE_LIST_FAVORITES_MAX;++index) {
        device_list_entry item;
        if (!device_list_read_entry(&cursor,active_list.views,&item,active_list.data[0],active_list.wide,
            active_list.shortcuts,active_list.group_detail)) return;
        if (panel_media_overview_group(index+1)!=group) continue;
        for (unsigned choice=0;choice<item.favorite_count && group_favorite_count<DEVICE_LIST_FAVORITES_MAX;++choice) {
            const unsigned key=device_list_favorite_group_key(&item,choice);
            unsigned duplicate=0;
            while (duplicate<group_favorite_count && group_favorites[duplicate].key!=key) ++duplicate;
            if (duplicate<group_favorite_count) continue;
            group_favorites[group_favorite_count++]=(group_favorite){index,key,choice};
        }
    }
}



// Returns the live audio sheet count or the number of fixed overview sheets.
static unsigned device_overview_sheets(void) {
    return active_list.live_media?panel_media_overview_sheet_count():active_list.sheets;
}

// Resolves an overview cell to an original zero-based list index.
static unsigned device_overview_index(unsigned slot) {
    if (active_list.live_media) {
        const unsigned item=panel_media_overview_item(list_sheet,slot);
        return item?item-1:active_list.count;
    }
    return (list_sheet-1)*device_list_overview_slots(&active_list)+slot;
}

// Only change the button modules, preserving local predictions on the main display.
static void show_room_keys(const device_list_entry *item) {
    device_list_view view;
    if (!device_list_view_at(&active_list,item->room_keys[0]+room_second,&view)) return;
    button_views_show_context(view.buttons,view.button_size,0,0,list_mode+1,-1);
    panel_core_cancel_clicks();
}

// Updates the main and button views for the selected device context.
static void show_device_list(void) {
    if (member_sheet && !member_detail && !list_groups) {
        const unsigned sheets=panel_media_overview_member_sheets(media_anchor);
        device_list_entry anchor;
        device_list_view link;
        if (!sheets || !device_list_entry_at(&active_list,media_anchor-1,&anchor) ||
                !device_list_view_at(&active_list,3,&link)) return;
        if (member_sheet>sheets) member_sheet=sheets;
        panel_media_overview_show(member_sheet,media_anchor,anchor.name,&link);
        panel_core_cancel_clicks();
        return;
    }
    if (!list_detail && active_list.live_media) {
        panel_media_overview_repack();
        const unsigned sheets=device_overview_sheets();
        if (list_sheet>sheets) list_sheet=sheets;
        panel_media_overview_show(list_sheet,0,NULL,NULL);
        panel_core_cancel_clicks();
        return;
    }
    device_list_view view;
    device_list_entry item={0};
    if (list_detail && !detail_entry(&item)) return;
    const bool interactive=device_list_has_lamp_modes(active_list.data[0]);
    const bool media=device_list_is_media(active_list.data[0]);
    const bool heat=device_list_is_heat(active_list.data[0]);
    const bool cover=active_list.data[0]==DEVICE_LIST_COVER;
    if (interactive && list_detail && !(item.actions & (1u<<list_mode))) {
        unsigned first=PANEL_BUTTON_COUNT+1;
        for (unsigned mode=0;mode<DEVICE_LIST_ACTIONS;++mode) {
            if (!(item.actions & (1u<<mode))) continue;
            const unsigned key=device_list_action_key(&active_list,mode);
            if (key<first) { first=key; list_mode=mode; }
            if (!device_list_lamp_layout(&active_list)) break;
        }
        if (!item.actions && device_list_lamp_layout(&active_list)) list_mode=0;
    }
    const unsigned favorite_view=list_favorite_category?3+list_favorite_category:2;
    const unsigned details=device_list_detail_count(&active_list);
    const unsigned scene_key=device_list_scene_key(&active_list);
    const unsigned lamp_view=active_list.data[0]==DEVICE_LIST_SCENE_LAYOUT ? (list_favorites?6:item.actions?list_mode:5) : !item.actions && device_list_lamp_layout(&active_list) ? DEVICE_LIST_ACTIONS : item.room_keys ? (list_favorites?DEVICE_LIST_ACTIONS:list_mode) :
        interactive && item.favorite_count && (list_favorites || !list_mode) ? DEVICE_LIST_ACTIONS+list_favorites:list_mode;
    const unsigned index=list_detail ? (cover?2*(list_detail-1)+list_mode:heat?list_detail-1:
        media?(list_groups?3:group_detail()?(list_favorites?details-1:details-2):
        list_favorites?favorite_view:item.saturation):
        lamp_view) :
        list_sheet+device_list_detail_count(&active_list)-1;
    unsigned favorite_count=0;
    int favorite_context=-1;
    if (!device_list_view_at(&active_list,index,&view)) return;
    if (list_detail && interactive && !list_favorites)
        main_views_show_lamp_mode(view.main,view.main_size,item.name,item.status,item.level,item.color,item.temperature,item.hue,item.saturation);
    else if (list_detail && list_favorites) {
        unsigned favorite;
        if (group_detail()) {
            favorite_count=group_favorite_count;
            if (list_favorite>=favorite_count) list_favorite=0;
            const group_favorite selection=group_favorites[list_favorite];
            favorite=favorite_count && device_list_entry_at(&active_list,selection.device,&item)?
                selection.favorite:item.favorite_count;
        } else {
            favorite=device_list_favorite_selection(&item,list_favorite_category,list_favorite,&favorite_count);
            if (item.favorite_playback && favorite<item.favorite_count) favorite_context=favorite;
        }
        main_views_show_favorite(view.main,view.main_size,device_list_favorite(&item,favorite),
                                 device_list_favorite_image(&item,favorite),list_favorite,favorite_count);
    } else if (list_detail && list_groups)
        main_views_show_group(view.main,view.main_size,device_list_group(&item,list_favorite),item.group_value,list_favorite);
    else if (list_detail && media) {
        main_views_show_media(view.main,view.main_size,&item);
        if (group_detail()) main_views_set_media_group(media_anchor);
    }
    else if (list_detail && active_list.data[0]==DEVICE_LIST_HEAT_LOCAL)
        main_views_show_heat(view.main,view.main_size,&item);
    else if (list_detail && active_list.data[0]==DEVICE_LIST_LAMP)
        main_views_show_lamp(view.main,view.main_size,item.name,item.status,item.level,item.color,item.temperature);
    else main_views_show_context(view.main,view.main_size,heat||cover?NULL:item.name,item.status,item.level);
    media_hold_keys = list_detail && !list_favorites && !list_groups && item.media_volume_hold ? item.actions >> 5 : 0;
    if (cover && list_detail && (list_mode ? item.cover_adjust_tilt : item.cover_adjust_position)) media_hold_keys=3;
    if (list_detail && item.room_keys && !list_favorites) {
        show_room_keys(&item);
        return;
    }
    uint16_t hidden=0;
    if (scene_key && list_detail && !list_favorites && !item.favorite_count) hidden|=1u<<(scene_key-3);
    if (!interactive && !scene_key && list_favorites && !favorite_count)
        hidden|=1u<<(device_list_action_key(&active_list,0)-3);
    if (!scene_key && active_list.data[0]!=DEVICE_LIST_SCENE_LAYOUT && list_favorites && !group_detail() && !item.favorite_all) {
        for (unsigned slot=item.favorite_categories?4:1;slot<=4;++slot) {
            const unsigned key=device_list_action_key(&active_list,slot);
            if (key>=3) hidden|=1u<<(key-3);
        }
    }
    if (list_detail && !list_favorites && !list_groups) for (unsigned slot=0;slot<DEVICE_LIST_ACTIONS;++slot) {
        const unsigned key=media_detail_key(slot);
        const bool available=group_detail() && (key==group_more_button() ||
            (slot==1 && group_favorite_count));
        if (key>=3 && !available && !(item.actions & (1u<<slot))) hidden|=1u<<(key-3);
    }
    const uint16_t button_status=list_detail && media && !list_groups &&
        (!list_favorites || favorite_context>=0) ? item.status : 0;
    uint8_t selection=0;
    if (list_detail) {
        if (list_favorites) selection=item.favorite_all && !list_favorite_category ? 4 : list_favorite_category;
        else if (interactive) selection=list_mode+1;
        else if (cover) selection=list_mode;
    }
    if (group_detail() && !list_favorites && !list_groups)
        button_views_show_media_group(&view,hidden,button_status,device_list_media_more_key(&active_list),
            device_list_action_key(&active_list,4));
    else if (list_groups) button_views_show_room_link(&view,item.group_value,list_favorite);
    else button_views_show_context(view.buttons,view.button_size,hidden,button_status,selection,favorite_context);
    panel_core_cancel_clicks();
}

// Loads the selected page’s device list and resets its view state.
// Commit a complete list only after validating every name, count and boundary.
bool panel_core_scene_fragment(const uint8_t *wire, size_t size) {
    if (size<21 || !live_scenes() || wire[13]!=panel_core_page() ||
        device_list_u16(wire+14)!=list_detail-1) return false;
    const unsigned total=device_list_u16(wire+16), offset=device_list_u16(wire+18), count=wire[20];
    if (count>128 || total>count*98 || total<count*3 || offset+size-21>total) return false;
    if (!offset) {
        free(incoming_scenes);
        incoming_scenes=calloc(1,sizeof(scene_list)+total);
        if (!incoming_scenes) return false;
        incoming_scenes->size=total;
        incoming_scenes->count=count;
        memcpy(incoming_scenes->version,wire+4,8);
    }
    scene_list *next=incoming_scenes;
    if (!next || next->size!=total || next->count!=count || next->filled!=offset ||
        memcmp(next->version,wire+4,8)) return false;
    memcpy(next->names+offset,wire+21,size-21);
    next->filled+=size-21;
    if (next->filled<total) return true;
    const uint8_t *cursor=next->names, *end=cursor+total;
    for (unsigned i=0;i<count;i++) if (!device_list_read_name(&cursor,end)) return false;
    if (cursor!=end) return false;
    free(current_scenes);
    current_scenes=next;
    incoming_scenes=NULL;
    list_favorite=list_favorite_category=0;
    list_favorites=count && (list_favorites || (scene_waiting && scene_start));
    if (!count && scene_waiting && scene_shortcut) {
        list_detail=0;
        clear_scenes();
    }
    scene_waiting=room_second=false;
    show_device_list();
    return true;
}

// Reset transient scene state with the design or page.
void panel_core_refresh_device_list(void) {
    clear_scenes();
    memset(cover_endpoints,0,sizeof(cover_endpoints));
    lamp_navigation_holds=0;
    memset(overview_holds,0,sizeof(overview_holds));
    active_list=(device_list){0};
    panel_media_overview_reset();
    list_sheet=1;
    media_hold_keys=0;
    list_detail=list_origin=list_mode=list_favorite=list_favorite_category=0;
    list_favorites=list_groups=member_detail=room_second=false;
    media_anchor=member_sheet=group_favorite_count=0;
    button_views_show_context(NULL,0,0,0,0,-1);
    size_t size;
    const uint8_t *wire=panel_design_record(DESIGN_DEVICE_LIST,panel_core_page(),0,&size);
    if (device_list_open(&active_list,wire,size,panel_core_page(),panel_core_config()->count)) {
        if (active_list.live_media && !panel_media_overview_open(&active_list)) {
            active_list=(device_list){0};
            return;
        }
        if (active_list.data[0]==2) list_detail=1;
        show_device_list();
    }
}

// Applies live grouping after the supervisor has received the current value batch.
void panel_device_refresh_overview(void) {
    if (!active_list.live_media || (list_detail && !active_list.group_detail) ||
        !panel_media_overview_repack()) return;
    if (media_anchor && !panel_media_overview_group(media_anchor)) {
        // Keep the link chooser open when the last room leaves the group.
        if (!member_detail && !list_groups) list_detail=0;
        media_anchor=member_sheet=0;
        list_favorites=member_detail=false;
    }
    if (group_detail()) {
        const group_favorite previous=list_favorite<group_favorite_count?group_favorites[list_favorite]:(group_favorite){0};
        collect_group_favorites();
        if (list_favorites) {
            unsigned next=0;
            while (next<group_favorite_count &&
                (group_favorites[next].device!=previous.device || group_favorites[next].favorite!=previous.favorite)) ++next;
            list_favorites=next<group_favorite_count;
            list_favorite=list_favorites?next:0;
        }
    }
    if (!list_detail || group_detail()) show_device_list();
}

// Registers the existing controller callback for device actions.
void panel_core_set_device_input(void (*receive)(uint8_t,uint8_t,uint8_t,uint16_t)) {
    device_input_sink=receive;
}

// Reports a device action in its configured event format.
static void emit_device_action(uint8_t page,uint8_t button,uint8_t kind,uint8_t legacy_event) {
    if (active_list.wide) {
        const unsigned scope=group_detail() && !list_groups ? DEVICE_MEDIA_GROUP_CONTEXT:0;
        if (device_input_sink) device_input_sink(page,button,kind,scope|(list_detail-1));
    } else panel_buttons_emit_context(page,button,kind,legacy_event);
}

// Requests fresh controller data for an open media detail.
static void report_media_detail(uint8_t button) {
    device_list_entry selected;
    if (active_list.data && device_list_is_media(active_list.data[0]) && list_detail &&
            device_list_entry_at(&active_list,list_detail-1,&selected))
        emit_device_action(panel_core_page(),button,29,selected.event);
}

// Applies the local lighting prediction and reports the matching adjustment.
static bool adjust_lamp(uint8_t page, uint8_t button, device_list_entry item, bool fine, uint32_t now) {
    if (button > 2 || !(item.actions & (1u << list_mode)) || (fine && !list_mode)) return false;
    main_views_predict_lamp(list_mode, button == 2 ? 1 : -1, fine,now);
    const uint8_t code = fine ? 20 + 2 * (list_mode - 1) : 9 + 2 * list_mode;
    emit_device_action(page, button, code + button - 1, item.event);
    return true;
}

// Opens the media group selector and requests current membership.
static void open_media_groups(uint8_t page,uint8_t button,device_list_entry item) {
    list_groups=true;
    list_favorite=0;
    show_device_list();
    emit_device_action(page,button,DEVICE_LIST_GROUP_STATUS,item.event);
}

// Remember explicit subview choices per page until the design changes.
static uint8_t media_last[PANEL_MAX_PAGES+1];
static uint32_t media_token;
static unsigned media_requested;
static void start_media_detail(unsigned page) {
    const uint8_t *map=active_list.media_controls;
    device_list_entry item;
    if (!map || page>PANEL_MAX_PAGES || !detail_entry(&item)) return;
    if (media_token!=panel_design_token()) {
        media_token=panel_design_token();
        memset(media_last,255,sizeof(media_last));
    }
    const bool favorites=group_detail()?group_favorite_count!=0:(item.actions&2u)!=0;
    const bool rooms=item.group_count!=0;
    unsigned view=media_open_view(map,media_last[page],favorites,rooms);
    if (media_requested==MEDIA_FAVORITES && favorites) view=1;
    if (media_requested==MEDIA_ROOMS && rooms) view=4;
    list_favorites=view==1;
    list_groups=view==4 && !group_detail();
    if (view==4 && group_detail()) member_sheet=1;
    list_favorite=0;
    list_favorite_category=list_favorites && !group_detail() && item.favorite_categories?1:0;
    if (media_requested) media_last[page]=view;
}

// Handles device selectors and actions in the current overview or detail.
static void device_list_click(uint8_t page,uint8_t button,bool volume_repeat,uint32_t now) {
    const uint8_t *keys=active_list.data+4;
    if (member_sheet && !member_detail && !list_groups) {
        if (button==keys[5]) {
            member_sheet=0;
            show_device_list();
            return;
        }
        const unsigned sheets=panel_media_overview_member_sheets(media_anchor);
        if (button<=2 || button==keys[4]) {
            if (sheets>1) {
                member_sheet=(member_sheet-1+(button==1?sheets-1:1))%sheets+1;
                show_device_list();
            }
            return;
        }
        const unsigned slots=device_list_overview_slots(&active_list);
        for (unsigned slot=0;slot<slots;++slot) if (button==device_list_select_key(&active_list,slot)) {
            if (panel_media_overview_member_link(media_anchor,member_sheet,slot)) {
                device_list_entry anchor;
                if (device_list_entry_at(&active_list,media_anchor-1,&anchor) && anchor.group_count)
                    open_media_groups(page,device_list_action_key(&active_list,0),anchor);
                return;
            }
            const unsigned selected=panel_media_overview_member_at(media_anchor,member_sheet,slot);
            if (selected) {
                list_detail=selected;
                member_detail=true;
                show_device_list();
                report_media_detail(button);
            }
            break;
        }
        return;
    }
    if (button==keys[5]) {
        if (list_favorites && scene_start) list_favorites=scene_start=false;
        if (list_favorites || list_groups) {
            list_favorites=list_groups=false;
            show_device_list();
            return;
        }
        if (member_detail && media_anchor) {
            list_detail=media_anchor;
            member_detail=false;
            collect_group_favorites();
            show_device_list();
        } else if (!list_origin && list_detail && active_list.data[0]!=2) {
            clear_scenes();
            room_second=false;
            list_detail=list_mode=media_anchor=member_sheet=0;
            show_device_list();
        } else {
            panel_core_cancel_clicks();
            panel_navigation_return(list_origin ? list_origin : active_list.data[1]);
        }
        return;
    }
    if (list_detail) {
        device_list_entry item;
        if (!detail_entry(&item)) return;
        if (active_list.data[0]==DEVICE_LIST_COVER) {
            if (button<=2) {
                const bool compact=device_list_slots(&active_list)==1;
                if (compact && !list_mode && !volume_repeat) {
                    if (item.actions & (1u<<(button+4))) emit_device_action(page,button,16+button,item.event);
                    return;
                }
                if (list_mode ? (item.cover_tilt_directions & (1u<<(button-1))) : item.cover_adjust_position && (item.actions & (1u<<(button+4)))) {
                    const unsigned code=(volume_repeat?20:9)+2*list_mode+button-1;
                    if (!list_mode || item.cover_adjust_tilt) main_views_predict_cover(list_mode?item.tilt:item.level,button==2?1:-1,now);
                    emit_device_action(page,button,code,item.event);
                }
                return;
            }
            if (item.actions & 128) {
                const unsigned seventh=device_list_overview_slots(&active_list)>6 ?
                    device_list_select_key(&active_list,6):active_list.data[8];
                if (button==device_list_select_key(&active_list,5) || button==seventh) {
                    emit_device_action(page,button,PANEL_SINGLE,item.event);
                    return;
                }
            }
            for (unsigned slot=0;slot<DEVICE_LIST_ACTIONS;++slot)
                if (button==device_list_action_key(&active_list,slot) && (item.actions & (1u<<slot))) {
                    if (button==item.cover_tilt_key) {
                        list_mode=!list_mode;
                        show_device_list();
                        panel_lights_mark_dirty();
                    } else emit_device_action(page,button,PANEL_SINGLE,item.event);
                    return;
                }
            return;
        }
        if (device_list_has_lamp_modes(active_list.data[0])) {
            scene_waiting=false;
            if (list_favorites && item.favorite_count) {
                if (button<=2) {
                    const unsigned step=button==1?item.favorite_count-1:1;
                    list_favorite=(list_favorite+step)%item.favorite_count;
                    show_device_list();
                } else if (button==active_list.data[4]) {
                    emit_device_action(page,button,DEVICE_LIST_FAVORITE_EVENT+list_favorite,item.event);
                    if (scene_start) {
                        scene_start=list_favorites=false;
                        device_list_click(page,keys[5],false,now);
                        return;
                    }
                    list_favorites=false;
                    show_device_list();
                }
                return;
            }
            if (button==device_list_scene_key(&active_list) && item.favorite_count) {
                list_favorites=true;
                list_favorite=list_favorite_category=0;
                if (page<=PANEL_MAX_PAGES) lamp_last[page]=7;
                show_device_list();
                return;
            }
            if (adjust_lamp(page,button,item,false,now)) return;
            if (item.room_keys) {
                if (button==keys[4] && device_list_room_paged(&item)) {
                    room_second=!room_second;
                    show_room_keys(&item);
                    return;
                }
                if (!room_second && button==keys[1]) {
                    list_favorites=true;
                    list_favorite=list_favorite_category=0;
                    show_device_list();
                    return;
                }
            }
            for (unsigned mode=0;mode<DEVICE_LIST_ACTIONS;++mode) {
                const unsigned key=item.room_keys?item.room_keys[mode+1]:device_list_action_key(&active_list,mode);
                if (key!=(button|(room_second?128u:0u)) || !(item.actions & (1u<<mode))) continue;
                list_mode=mode;
                if (device_list_lamp_layout(&active_list) && page<=PANEL_MAX_PAGES) lamp_last[page]=mode+1;
                show_device_list();
                if (mode==0) {
                    main_views_predict_lamp(0,0,false,now);
                    emit_device_action(page,button,19,item.event);
                }
                return;
            }
            return;
        }
        if (device_list_is_heat(active_list.data[0])) {
            for (unsigned slot=0;slot<DEVICE_LIST_MEDIA_ACTIONS;++slot)
                if (button==device_list_action_key(&active_list,slot) && (item.actions & (1u<<slot))) {
                    if (button<=2 && active_list.data[0]==DEVICE_LIST_HEAT_LOCAL)
                        main_views_predict_heat(&item,button==2?1:-1,now);
                    emit_device_action(page,button,button<=2?28:PANEL_SINGLE,item.event);
                    return;
                }
            return;
        }
        if (device_list_is_media(active_list.data[0])) {
            if (list_groups) {
                if (button<=2) {
                    const unsigned increment=button==1?item.group_count-1:1;
                    list_favorite=(list_favorite+increment)%item.group_count;
                    show_device_list();
                } else if (button==device_list_action_key(&active_list,0)) {
                    const char linked=media_group_member_state(item.group_value,list_favorite);
                    const unsigned code=linked=='1'?DEVICE_LIST_GROUP_LEAVE:linked=='0'?DEVICE_LIST_GROUP_JOIN:0;
                    emit_device_action(page,button,code?code+list_favorite:DEVICE_LIST_GROUP_STATUS,item.event);
                }
                return;
            }
            if (list_favorites) {
                if (group_detail()) {
                    if (button<=2 && group_favorite_count>1) {
                        list_favorite=(list_favorite+(button==1?group_favorite_count-1:1))%group_favorite_count;
                        show_device_list();
                    } else if (button==device_list_action_key(&active_list,0) && list_favorite<group_favorite_count && device_input_sink) {
                        const group_favorite selected=group_favorites[list_favorite];
                        device_input_sink(page,button,DEVICE_LIST_FAVORITE_EVENT+selected.favorite,
                            DEVICE_MEDIA_GROUP_CONTEXT|selected.device);
                    }
                    return;
                }
                if (item.favorite_categories) {
                    for (unsigned slot=1;slot<=(item.favorite_all?4u:3u);++slot) {
                        if (button!=device_list_action_key(&active_list,slot)) continue;
                        const unsigned category=slot==4?0:slot;
                        if (category!=list_favorite_category) {
                            list_favorite_category=category;
                            list_favorite=0;
                            show_device_list();
                        }
                        return;
                    }
                }
                unsigned count;
                const unsigned favorite=device_list_favorite_selection(&item,list_favorite_category,list_favorite,&count);
                if (button<=2 && count>1) {
                    const unsigned increment=button==1?count-1:1;
                    list_favorite=(list_favorite+increment)%count;
                    show_device_list();
                } else if (button==device_list_action_key(&active_list,0) && favorite<item.favorite_count) {
                    const bool toggle=item.favorite_playback && button_views_favorite_selected();
                    if (item.favorite_playback) button_views_predict_playback(!toggle,now);
                    emit_device_action(page,button,toggle?PANEL_SINGLE:DEVICE_LIST_FAVORITE_EVENT+favorite,item.event);
                }
                return;
            }
            if (active_list.media_controls && page<=PANEL_MAX_PAGES) {
                if (button==media_detail_key(1) && (group_detail()?group_favorite_count:(item.actions&2u))) media_last[page]=1;
                else if (button==media_detail_key(4) && item.group_count) media_last[page]=4;
                else for (unsigned slot=0;slot<DEVICE_LIST_MEDIA_ACTIONS;slot++)
                    if (button==media_detail_key(slot) && (item.actions&(1u<<slot))) media_last[page]=0;
            }
            if (group_detail() && button==group_more_button()) {
                member_sheet=1;
                show_device_list();
                return;
            }
            if (button==media_detail_key(1) && (group_detail()?group_favorite_count:(item.actions&2u))) {
                list_favorites=true;
                list_favorite=0;
                list_favorite_category=item.favorite_categories?1:0;
                show_device_list();
                return;
            }
            const unsigned link=media_detail_key(4);
            if (!group_detail() && button==link && item.group_count) {
                open_media_groups(page,device_list_action_key(&active_list,0),item);
                return;
            }
            for (unsigned slot=0;slot<DEVICE_LIST_MEDIA_ACTIONS;++slot)
                if (button==media_detail_key(slot) && (item.actions & (1u<<slot)))
                    {
                        if (button<=2) main_views_predict_media_volume(button==2?1:-1,now);
                        else if (slot==0) button_views_predict_playback(false,now);
                        const uint8_t code = volume_repeat ? DEVICE_LIST_MEDIA_VOLUME_REPEAT :
                            button<=2 ? 28 : PANEL_SINGLE;
                        emit_device_action(page,device_list_action_key(&active_list,slot),code,item.event);
                        return;
                    }
            return;
        }
        for (unsigned slot=0;slot<DEVICE_LIST_ACTIONS;++slot)
            if (button==device_list_action_key(&active_list,slot) && (item.actions & (1u<<slot))) emit_device_action(page,button,PANEL_SINGLE,item.event);
        return;
    }
    if (button<=2 || button==keys[4]) {
        const unsigned sheets=device_overview_sheets();
        if (sheets>1) {
            const unsigned step=button==1 ? sheets-1 : 1;
            list_sheet=(list_sheet-1+step)%sheets+1;
            show_device_list();
        }
        return;
    }
    const unsigned slots=device_list_overview_slots(&active_list);
    for (unsigned slot=0;slot<slots;++slot) {
        const unsigned item=device_overview_index(slot);
        if (button==device_list_select_key(&active_list, slot) && item<active_list.count) {
            list_detail=item+1;
            start_lamp_detail();
            if (active_list.group_detail && panel_media_overview_group(list_detail)) {
                media_anchor=list_detail;
                collect_group_favorites();
            }
            start_media_detail(page);
            show_device_list();
            if (list_groups) emit_device_action(page,device_list_action_key(&active_list,0),DEVICE_LIST_GROUP_STATUS,0);
            else report_media_detail(button);
            return;
        }
    }
}

// Resolves a device shortcut from its current state.
static unsigned overview_shortcut_code(unsigned kind, const device_list_entry *item) {
    if (kind!=DEVICE_LIST_COVER) return DEVICE_OVERVIEW_PRIMARY;
    unsigned direction=cover_direction(shared_value_get(item->status));
    if (direction==COVER_OPEN) return DEVICE_OVERVIEW_PRIMARY;
    if (direction==COVER_CLOSE) return DEVICE_OVERVIEW_CLOSE;
    return 0;
}

// Handles overview shortcuts and tracks the direction of held gestures.
static bool device_overview_gesture(uint8_t page, uint8_t button, uint8_t gesture, uint32_t now) {
    if (!active_list.shortcuts || list_detail) return false;
    const unsigned slots=device_list_overview_slots(&active_list);
    unsigned slot=0;
    while (slot<slots && device_list_select_key(&active_list,slot)!=button) ++slot;
    if (slot==slots) return false;
    const unsigned index=device_overview_index(slot);
    device_list_entry item;
    if (!device_list_entry_at(&active_list,index,&item)) return true;

    const unsigned kind=active_list.data[0];
    unsigned command=0;
    if (active_list.media_controls) {
        const unsigned action=media_control_action(&overview_holds[button-1],index,active_list.media_controls,
            item.overview_actions,gesture,now);
        if (action==MEDIA_DETAIL || action==MEDIA_FAVORITES || action==MEDIA_ROOMS) {
            if (gesture==PANEL_LONG) lamp_navigation_holds|=1u<<(button-1);
            media_requested=action==MEDIA_DETAIL?0:action;
            device_list_click(page,button,false,now);
            media_requested=0;
        } else if (action && device_input_sink)
            device_input_sink(page,button,action,index|(active_list.group_detail &&
                panel_media_overview_group(index+1)?DEVICE_MEDIA_GROUP_CONTEXT:0));
        return true;
    }
    if (active_list.lamp_gestures) {
        const unsigned action=lamp_gesture_action(&overview_holds[button-1],index,active_list.lamp_gestures,
            item.overview_actions,gesture,now);
        if (action==LAMP_DETAIL || action==LAMP_SCENES) {
            if (gesture==PANEL_LONG) lamp_navigation_holds|=1u<<(button-1);
            if (action==LAMP_DETAIL) device_list_click(page,button,false,now);
            else if (item.favorite_count || (active_list.data[3]&DEVICE_LIST_LIVE_SCENES)) {
                list_detail=index+1;
                start_lamp_detail();
                scene_start=scene_shortcut=true;
                list_favorites=item.favorite_count!=0;
                list_favorite=list_favorite_category=0;
                show_device_list();
            }
        } else if (action && device_input_sink) device_input_sink(page,button,action,index);
        return true;
    }
    if (item.cover_gestures) {
        cover_hold *hold=&cover_holds[button-1];
        const char *status=shared_value_get(item.status);
        if (gesture==PANEL_LONG && item.level && (item.cover_gestures>>11)>=COVER_MOVE &&
            (item.cover_gestures>>11)<=COVER_MOVE_STEPS)
            status=cover_hold_status(shared_value_get(item.level),status);
        const unsigned action=cover_gesture_action(hold,page,index,item.cover_gestures,gesture,now,status);
        if (action==COVER_DETAIL) device_list_click(page,button,false,now);
        else if (device_input_sink && action && hold->moving && hold->stepping) {
            // Reuse the two existing detail step commands for this overview entry.
            const unsigned side=action==COVER_OPEN?0:1;
            main_views_predict_cover(item.level,side?1:-1,now);
            device_input_sink(page,side+1,20+side,index);
        }
        else if (device_input_sink && (action==COVER_OPEN || action==COVER_CLOSE))
            device_input_sink(page,button,action==COVER_OPEN?DEVICE_OVERVIEW_PRIMARY:DEVICE_OVERVIEW_CLOSE,index);
        return true;
    }
    if (active_list.direct) {
        if (gesture==PANEL_SINGLE || gesture==PANEL_DOUBLE) command=overview_shortcut_code(kind,&item);
    } else if (gesture==PANEL_SINGLE) {
        device_list_click(page,button,false,now);
    } else if (gesture==PANEL_DOUBLE) {
        command=overview_shortcut_code(kind,&item);
    } else {
        const unsigned b=button-1;
        const bool adjustable=(item.overview_actions & 12u)==12u;
        if (!adjustable) return true;
        if (overview_adjust(&overview_holds[b],index,gesture,now))
            command=overview_holds[b].reverse?DEVICE_OVERVIEW_RAISE:DEVICE_OVERVIEW_LOWER;
    }
    if (command && (item.overview_actions & (1u<<(command-DEVICE_OVERVIEW_PRIMARY))) && device_input_sink)
        device_input_sink(page,button,command,index|(active_list.group_detail &&
            panel_media_overview_group(index+1)?DEVICE_MEDIA_GROUP_CONTEXT:0));
    return true;
}

// Lower Open and Close keys repeat the existing position steps, even in tilt view.
static bool cover_endpoint_gesture(uint8_t page, uint8_t button, uint8_t kind, uint32_t now) {
    if (button <= 2 || device_list_slots(&active_list) == 1) return false;
    for (unsigned side=0;side<2;++side) {
        if (button != device_list_action_key(&active_list,side)) continue;
        device_list_entry item;
        if (!detail_entry(&item) || !item.cover_adjust_position || !(item.actions & (1u<<side))) return false;
        const unsigned action=cover_endpoint_edge(&cover_endpoints[side],page,list_detail,kind);
        if (action == COVER_TAP) device_list_click(page,button,false,now);
        if (action == COVER_STEP) {
            main_views_predict_cover(item.level,side?1:-1,now);
            emit_device_action(page,side+1,20+side,item.event);
        }
        return true;
    }
    return false;
}

// Handles the gesture while a device overview or detail is open.
void panel_device_gesture(uint8_t page, uint8_t button, uint8_t kind, uint32_t now) {
    if (!button || button>PANEL_BUTTON_COUNT) return;
    const uint16_t navigation_key=1u<<(button-1);
    if (lamp_navigation_holds&navigation_key) {
        if (kind==PANEL_DOWN || kind==PANEL_UP) lamp_navigation_holds&=~navigation_key;
        if (kind!=PANEL_DOWN) return;
    }
    if (kind==PANEL_UP && release_cover(button,now)) return;
    if (page != panel_core_page() || device_overview_gesture(page,button,kind,now)) return;
    const unsigned list_kind=active_list.data[0];
    const bool lamp_modes=device_list_has_lamp_modes(list_kind);
    if (list_detail && list_kind==DEVICE_LIST_COVER && cover_endpoint_gesture(page,button,kind,now)) return;
    if (member_sheet && !member_detail && !list_groups) {
        if (kind==PANEL_LONG && button==active_list.data[9] &&
            !active_list.media_controls && !device_list_action_key(&active_list,1) && group_favorite_count) {
            member_sheet=0;
            list_favorites=true;
            list_favorite=list_favorite_category=0;
            show_device_list();
            return;
        }
        if (kind==PANEL_SINGLE) device_list_click(page,button,false,now);
        return;
    }
    if (group_detail() && !list_favorites && !list_groups && kind==PANEL_LONG) {
        if (button==group_more_button() && button>=3) {
            held_detail_keys |= 1u<<(button-1);
            device_list_entry item;
            if (!active_list.media_controls && !device_list_action_key(&active_list,4) &&
                    detail_entry(&item) && (item.actions&8u))
                emit_device_action(page,device_list_media_more_key(&active_list),PANEL_SINGLE,item.event);
            return;
        }
    }
    if (list_detail && button!=active_list.data[9] &&
            (lamp_modes || device_list_is_media(list_kind) || device_list_is_heat(list_kind) || list_kind==DEVICE_LIST_COVER)) {
        const unsigned key=1u<<(button-1);
        // Defer only controls whose tap and hold perform different actions.
        const bool compact_cover_hold=list_kind==DEVICE_LIST_COVER && !list_mode &&
            device_list_slots(&active_list)==1 && (media_hold_keys & key);
        device_list_entry group_item;
        // Defer power until release only in rooms with a scene selector.
        const bool scene_key=list_kind==DEVICE_LIST_LAMP_SCENES &&
            button==device_list_action_key(&active_list,0) &&
            detail_entry(&group_item) && group_item.favorite_count;
        const bool play_or_group=device_list_is_media(list_kind) && !list_favorites && !list_groups &&
            button==media_detail_key(0) && !active_list.media_controls && !device_list_action_key(&active_list,4) &&
            detail_entry(&group_item) && group_item.group_count;
        if (kind==PANEL_DOWN) {
            held_detail_keys &= ~key;
            if (!scene_key && !compact_cover_hold && !play_or_group &&
                !(group_detail() && button==group_more_button()))
                device_list_click(page,button,false,now);
        } else if (kind==PANEL_UP && (scene_key || compact_cover_hold || play_or_group ||
                (group_detail() && button==group_more_button()))) {
            if (!(held_detail_keys & key)) device_list_click(page,button,false,now);
            held_detail_keys &= ~key;
        } else if (kind==PANEL_LONG || kind==PANEL_REPEAT) {
            if (scene_key && !list_favorites && kind==PANEL_LONG) {
                held_detail_keys |= key;
                list_favorites=true;
                list_favorite=list_favorite_category=0;
                show_device_list();
            } else if (play_or_group && kind==PANEL_LONG) {
                if (group_detail() && !device_list_media_more_key(&active_list)) {
                    member_sheet=1;
                    show_device_list();
                } else open_media_groups(page,button,group_item);
            } else if (lamp_modes && !list_favorites && button<=2 && list_mode) {
                size_t size;
                device_list_entry item;
                if (panel_design_record(DESIGN_LAMP_HOLD,0,0,&size) &&
                        detail_entry(&item))
                    adjust_lamp(page,button,item,true,now);
            } else if (media_hold_keys & key) {
                if (compact_cover_hold) held_detail_keys |= key;
                device_list_click(page,button,true,now);
            }
        }
        return;
    }
    // The overview's paging key is free on single-sheet lists. Device selectors and
    // detail controls keep their normal behavior, even when a list entry is empty.
    if (kind == PANEL_SINGLE && !list_detail && device_overview_sheets() == 1 &&
            button >= 3 && button == active_list.data[8]) {
        const uint8_t target = panel_navigation_screen_route(page, button, 0);
        if (target > DESIGN_ROUTE_PAGE && target <= DESIGN_ROUTE_PAGE + panel_core_config()->count) {
            panel_core_select(target - DESIGN_ROUTE_PAGE);
            return;
        }
    }
    if (kind == PANEL_SINGLE) device_list_click(page,button,false,now);
    return;
}

// Applies the lighting accents of the current device detail or media selector.
void panel_device_apply_leds(panel_page *effective) {
    if (active_list.data && list_detail && device_list_has_lamp_modes(active_list.data[0])) {
        device_list_entry item;
        if (detail_entry(&item) && (item.actions & (1u<<list_mode))) {
            effective->buttons[0].front=(panel_rgb){121,185,255};
            effective->buttons[1].front=(panel_rgb){255,155,81};
        }
    }
    if (active_list.data && device_list_is_heat(active_list.data[0]) && list_detail) {
        effective->buttons[0].front = (panel_rgb){55, 143, 255};
        effective->buttons[1].front = (panel_rgb){255, 134, 31};
    }
    if (active_list.data && active_list.data[0]==DEVICE_LIST_COVER && list_detail) {
        device_list_entry item;
        if (detail_entry(&item)) {
            const unsigned directions=list_mode?item.cover_tilt_directions:item.actions>>5;
            if (directions & 1u) effective->buttons[0].front=(panel_rgb){121,185,255};
            if (directions & 2u) effective->buttons[1].front=(panel_rgb){255,155,81};
        }
    }
    if (list_favorites || list_groups) {
        effective->buttons[0].front=(panel_rgb){121,185,255};
        effective->buttons[1].front=(panel_rgb){255,155,81};
    }
}

// Reports whether device pages are handling navigation on the current page.
bool panel_device_active(void) { return active_list.data != NULL; }

// Allows Home on normal pages and on a device list's assigned Home key.
bool panel_device_allows_home(uint8_t button) { return !active_list.data || button == active_list.data[9]; }

// Checks whether a device page is in its initial overview or direct detail.
bool panel_device_at_home(void) {
    const bool starts_in_detail = active_list.data && active_list.data[0] == 2;
    return list_sheet <= 1 && !list_origin && !list_mode && list_detail == starts_in_detail;
}

// Shows a device detail after selecting its linked page.
void panel_device_open_link(uint8_t origin, uint8_t button, unsigned detail) {
    room_second=false;
    list_detail = detail;
    start_lamp_detail();
    list_origin = origin;
    start_media_detail(panel_core_page());
    show_device_list();
    if (list_groups) emit_device_action(panel_core_page(),device_list_action_key(&active_list,0),DEVICE_LIST_GROUP_STATUS,0);
    else if (button >= 3) report_media_detail(button);
}

// Drops held device gestures when the input context changes.
void panel_device_cancel_holds(void) {
    for (unsigned i=1;i<=PANEL_BUTTON_COUNT;++i) release_cover(i,0);
    memset(cover_holds,0,sizeof(cover_holds));
    memset(cover_endpoints,0,sizeof(cover_endpoints));
    held_detail_keys = 0;
    memset(overview_holds, 0, sizeof(overview_holds));
}
