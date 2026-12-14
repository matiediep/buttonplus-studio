#include "panel_media_overview.h"
#include "media_group_display.h"
#include "main_views.h"
#include "button_views.h"

#include "esp_heap_caps.h"
#include <stdlib.h>
#include <stdio.h>

// A displayed cell carries the original one-based list index, with zero for an empty cell.
typedef struct {
    device_list_view view;
    uint16_t group_value, level, next;
    uint8_t group;
} media_card;

typedef struct {
    unsigned size;
    uint16_t first, last;
} media_group;

static device_list_view shells[DEVICE_LIST_MEDIA_SHELLS];
static media_card *cards;
static uint16_t *cells;
static unsigned card_count, slots, sheet_count;
static uint16_t first_group_value, last_group_value;
static uint8_t keys[MEDIA_OVERVIEW_SLOTS];
static bool dirty, collapsed;

// Drops references and allocation when navigating away from an audio overview.
void panel_media_overview_reset(void) {
    free(cards);
    free(cells);
    cards=NULL;
    cells=NULL;
    card_count=slots=sheet_count=0;
    first_group_value=UINT16_MAX;
    last_group_value=0;
    dirty=collapsed=false;
}

// Reads each validated card and its binding once per page visit.
bool panel_media_overview_open(const device_list *list) {
    slots=device_list_overview_slots(list);
    collapsed=list->group_detail;
    cards=heap_caps_calloc_prefer(list->count+1,sizeof(*cards),2,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT,MALLOC_CAP_8BIT);
    cells=heap_caps_calloc_prefer((size_t)list->count*slots,sizeof(*cells),2,MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT,MALLOC_CAP_8BIT);
    if (!cards || !cells) {
        panel_media_overview_reset();
        return false;
    }
    const uint8_t *view=list->views;
    device_list_view detail;
    for (unsigned i=0;i<device_list_detail_count(list);++i)
        if (!device_list_read_view(&view,list->end,&detail)) goto invalid;
    for (unsigned i=0;i<DEVICE_LIST_MEDIA_SHELLS;++i)
        if (!device_list_read_view(&view,list->end,&shells[i])) goto invalid;
    const uint8_t *entry=list->entries;
    for (unsigned i=1;i<=list->count;++i) {
        device_list_entry item;
        if (!device_list_read_entry(&entry,list->views,&item,list->data[0],list->wide,list->shortcuts,list->group_detail) ||
            !device_list_read_view(&view,list->end,&cards[i].view)) goto invalid;
        cards[i].group_value=item.group_value;
        cards[i].level=item.level;
        if (item.group_value && item.group_value<first_group_value) first_group_value=item.group_value;
        if (item.group_value>last_group_value) last_group_value=item.group_value;
    }
    for (unsigned i=0;i<slots;++i) keys[i]=device_list_select_key(list,i);
    card_count=list->count;
    dirty=true;
    return panel_media_overview_repack();
invalid:
    panel_media_overview_reset();
    return false;
}

// Defers layout work until the supervisor has accepted the current live-value batch.
void panel_media_overview_value_changed(uint16_t value_id) {
    if (dirty || value_id<first_group_value || value_id>last_group_value || !value_id) return;
    for (unsigned i=1;i<=card_count;++i) {
        if (cards[i].group_value!=value_id) continue;
        if (cards[i].group!=media_group_index(value_id)) {
            dirty=true;
            return;
        }
    }
}

// Places a contiguous block in the first sheet with sufficient space.
static void place_block(uint16_t first, unsigned length, unsigned *search) {
    unsigned sheet=*search, slot=0;
    while (sheet<sheet_count) {
        uint16_t *row=cells+sheet*slots;
        slot=0;
        while (slot<slots && row[slot]) ++slot;
        if (slot+length<=slots) break;
        ++sheet;
    }
    if (sheet==sheet_count) {
        ++sheet_count;
        slot=0;
    }
    *search=sheet;
    for (unsigned i=0;i<length;++i) {
        cells[sheet*slots+slot+i]=first;
        first=cards[first].next;
    }
}

// Consumes the next consecutive players in a group as one block.
static void place_group_block(media_group *group,unsigned length,unsigned *search) {
    place_block(group->first,length,search);
    for (unsigned i=0;i<length;++i) group->first=cards[group->first].next;
    group->size-=length;
}

// Places an oversized group on consecutive sheets, sharing the previous end when possible.
static void place_large_group(media_group *group) {
    const unsigned remainder=group->size%slots;
    if (remainder && sheet_count) {
        const unsigned previous=sheet_count-1;
        const uint16_t *row=cells+previous*slots;
        if (!row[slots-remainder]) {
            unsigned search=previous;
            place_group_block(group,remainder,&search);
        }
    }
    while (group->size) {
        unsigned next=sheet_count;
        place_group_block(group,group->size>=slots?slots:group->size,&next);
    }
}

// Keeps large groups consecutive, then fills space with the largest intact blocks first.
bool panel_media_overview_repack(void) {
    if (!dirty) return false;
    dirty=false;
    const unsigned previous_sheets=sheet_count;
    memset(cells,0,previous_sheets*slots*sizeof(*cells));
    sheet_count=0;
    media_group groups[MEDIA_GROUP_NUMBER_MAX+1]={0};
    uint8_t order[MEDIA_GROUP_NUMBER_MAX];
    unsigned group_count=0;
    for (unsigned i=1;i<=card_count;++i) {
        media_card *card=&cards[i];
        card->group=media_group_index(card->group_value);
        card->next=0;
        if (!card->group) continue;
        media_group *group=&groups[card->group];
        if (group->last) cards[group->last].next=i;
        else {
            group->first=i;
            order[group_count++]=card->group;
        }
        group->last=i;
        ++group->size;
    }
    if (collapsed) {
        unsigned search=0;
        for (unsigned j=0;j<group_count;++j) place_block(groups[order[j]].first,1,&search);
        for (unsigned i=1;i<=card_count;++i)
            if (!cards[i].group) place_block(i,1,&search);
        return true;
    }
    for (unsigned j=0;j<group_count;++j) {
        media_group *group=&groups[order[j]];
        if (group->size>slots) place_large_group(group);
    }
    unsigned search=0;
    for (unsigned length=slots;length;--length) {
        search=0;
        for (unsigned j=0;j<group_count;++j) {
            media_group *group=&groups[order[j]];
            if (group->size==length) place_group_block(group,length,&search);
        }
    }
    for (unsigned i=1;i<=card_count;++i)
        if (!cards[i].group) place_block(i,1,&search);
    return true;
}

// Reports the packed sheet count for paging and the navigation-key shortcut.
unsigned panel_media_overview_sheet_count(void) { return sheet_count; }

// Maps a visible cell back to the original device, using zero for an empty cell.
unsigned panel_media_overview_item(unsigned sheet, unsigned slot) {
    if (!sheet || sheet>sheet_count || slot>=slots) return 0;
    return cells[(sheet-1)*slots+slot];
}

// Looks up the active live group of a placed player.
unsigned panel_media_overview_group(unsigned item) {
    return item && item<=card_count ? cards[item].group : 0;
}

// Returns the placed player at a position in the current group.
unsigned panel_media_overview_member(unsigned anchor,unsigned position) {
    const unsigned group=panel_media_overview_group(anchor);
    if (!group) return 0;
    for (unsigned i=1;i<=card_count;++i)
        if (cards[i].group==group && position--==0) return i;
    return 0;
}

// Counts only the players with an individual detail in this audio overview.
unsigned panel_media_overview_member_count(unsigned anchor) {
    const unsigned group=panel_media_overview_group(anchor);
    if (!group) return 0;
    unsigned count=0;
    for (unsigned i=1;i<=card_count;++i) count+=cards[i].group==group;
    return count;
}

// Invalidates the group detail when the displayed level of one of its players changes.
bool panel_media_overview_group_level(unsigned anchor,uint16_t value_id) {
    const unsigned group=panel_media_overview_group(anchor);
    if (!group || !value_id) return false;
    for (unsigned i=1;i<=card_count;++i)
        if (cards[i].group==group && cards[i].level==value_id) return true;
    return false;
}

// Displays the average reported level of the placed, reachable group members.
const char *panel_media_overview_group_volume(unsigned anchor) {
    static char volume[6];
    const unsigned group=panel_media_overview_group(anchor);
    if (!group) return NULL;
    unsigned total=0,count=0;
    for (unsigned i=1;i<=card_count;++i) {
        if (cards[i].group!=group || !cards[i].level) continue;
        const char *level=shared_value_get(cards[i].level);
        if (!level || *level<'0' || *level>'9') continue;
        char *end;
        const long value=strtol(level,&end,10);
        if (value<0 || value>100 || strcmp(end,"%")) continue;
        total+=value;
        ++count;
    }
    if (!count) return NULL;
    snprintf(volume,sizeof(volume),"%u%%",(total+count/2)/count);
    return volume;
}

// Counts member sheets, reserving the last key for room linking on multi-key layouts.
unsigned panel_media_overview_member_sheets(unsigned anchor) {
    const unsigned count=panel_media_overview_member_count(anchor);
    return slots==1?count+1:(count+slots-2)/(slots-1);
}

// Uses a separate final screen for room linking on a single-selector layout.
bool panel_media_overview_member_link(unsigned anchor,unsigned sheet,unsigned slot) {
    return slot==slots-1 && (slots>1 || sheet==panel_media_overview_member_sheets(anchor));
}

// Converts an on-screen member cell to the original player index.
unsigned panel_media_overview_member_at(unsigned anchor,unsigned sheet,unsigned slot) {
    const unsigned capacity=slots>1?slots-1:1;
    return slot<capacity?panel_media_overview_member(anchor,(sheet-1)*capacity+slot):0;
}

// Presents member selectors and reuses the room-link face on their separate page.
void panel_media_overview_show(unsigned sheet,unsigned anchor,const char *name,const device_list_view *link) {
    const unsigned count=anchor?panel_media_overview_member_sheets(anchor):sheet_count;
    const unsigned variant=count<=1?0:count==2&&sheet==2?2:1;
    const device_list_view *shell=&shells[variant];
    device_list_view visible[MEDIA_OVERVIEW_SLOTS]={0};
    uint16_t values[MEDIA_OVERVIEW_SLOTS]={0};
    for (unsigned slot=0;slot<slots;++slot) {
        if (link && panel_media_overview_member_link(anchor,sheet,slot)) {
            visible[slot]=(device_list_view){.buttons=link->buttons,.button_size=link->button_size};
            continue;
        }
        const unsigned item=anchor?panel_media_overview_member_at(anchor,sheet,slot):
            panel_media_overview_item(sheet,slot);
        if (!item) continue;
        visible[slot]=cards[item].view;
        if (!anchor) values[slot]=cards[item].group_value;
    }
    main_views_show_media_overview(shell,visible,values,slots,sheet,count,name);
    button_views_show_media_overview(shell,visible,keys,slots);
}
