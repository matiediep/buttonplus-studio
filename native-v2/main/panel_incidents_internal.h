#pragma once

#include "panel_incidents.h"

enum { MAX_CATEGORIES = 32, MAX_ITEMS = 64, RECENT_CATEGORY = MAX_CATEGORIES+1, ALL_CATEGORY = MAX_CATEGORIES+2,
       INCIDENT_ROWS_PER_SHEET = 7, INCIDENT_BULK_KEY = 1 };
enum { INCIDENT_CONFIG_ALL = 0x80, INCIDENT_CONFIG_LABEL_TOP = 0x40, INCIDENT_CONFIG_NONE = 0x20, INCIDENT_CONFIG_VERSION = 0x1f };
// Record 23 v4 appends one optional icon byte per role in Studio's incidentIconFields order.
enum { ICON_UNAVAILABLE=INCIDENT_HOURS_CONFIG_SIZE, ICON_BATTERY, ICON_ALARM, ICON_EXTERNAL,
       ICON_RECENT, ICON_ALL, ICON_DEVICE, ICON_BACK, ICON_MORE, ICON_NEXT, ICON_PREVIOUS,
       ICON_DISMISS, ICON_CONFIRM, ICON_PERMANENT, INCIDENT_ICONS_CONFIG_SIZE, ICON_DEFAULT=255 };
enum { CFG_BACK=1, CFG_NEXT=2, CFG_RETURN=3, CFG_SLOTS=4, CFG_KEYS=5, CFG_BG=13,
       CFG_CARD=16, CFG_TEXT=19, CFG_BUTTON_TEXT=22, CFG_BANNER=25, CFG_BUTTON_BG=28,
       CFG_BACK_COLOR=31, CFG_DISMISS_COLOR=34, CFG_NOTE_COLOR=37, CFG_RECENT_HOURS=40, CFG_BANNER_HOURS=42 };
typedef struct { uint8_t size; const uint8_t *data; } field;
typedef struct { uint8_t category, urgent; bool suppressed; const uint8_t *id, *stable_key; field name, detail, note; uint16_t icon, wire_size; uint32_t started_at; } item;
typedef struct {
    uint8_t *data;
    size_t size;
    uint32_t received, recent_epoch;
    uint64_t recent_uptime;
    bool persistent, relay;
    field categories[MAX_CATEGORIES], recent_label, since_label;
    uint8_t tones[MAX_CATEGORIES], recent_order[MAX_ITEMS], recent_order_count;
    item items[MAX_ITEMS];
    uint32_t opened[MAX_ITEMS];
    uint16_t dismiss_days, recent_hours, banner_hours;
    uint8_t category_count, item_count;
} snapshot;

// Borrows the current list for immediate rendering on the supervisor.
typedef struct {
    const snapshot *data;
    bool waiting;
    unsigned category;
    bool detail;
    unsigned bulk_count;
    const char *permanent_name;
    bool permanent_failed;
    bool bulk_pending, bulk_failed, bulk_overview, bulk_permanent, bulk_full;
} incident_view;

const uint8_t *panel_incidents_config(unsigned page);
incident_view panel_incidents_current_view(unsigned page);
bool panel_incidents_groups(const snapshot *data);
unsigned panel_incidents_group_category(const snapshot *data,unsigned index);
unsigned panel_incidents_more_button(const uint8_t *layout,unsigned count);
unsigned panel_incidents_recent_count(const snapshot *data);
unsigned panel_incidents_entry_count(const snapshot *data);
const item *panel_incidents_entry(const snapshot *data,unsigned index);
const item *panel_incidents_selected_item(const snapshot *data);
// Shared key allocation for the list renderer and its physical controls.
unsigned panel_incidents_bulk_key(const uint8_t *layout,const snapshot *data);
unsigned panel_incidents_select_offset(unsigned slots,unsigned count,unsigned permanent_key);
unsigned panel_incidents_visible_sheet(unsigned count,unsigned slots);

// Selects the second physical action, or uses Next when there is one selector.
unsigned panel_incidents_permanent_button(const uint8_t *layout);
