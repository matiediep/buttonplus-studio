#pragma once

#include "device_list.h"

enum { MEDIA_OVERVIEW_SLOTS = 8 };

// Loads the movable card views and retains their original action indexes.
bool panel_media_overview_open(const device_list *list);
void panel_media_overview_reset(void);
void panel_media_overview_value_changed(uint16_t value_id);
bool panel_media_overview_repack(void);
unsigned panel_media_overview_sheet_count(void);
unsigned panel_media_overview_item(unsigned sheet, unsigned slot);
unsigned panel_media_overview_group(unsigned item);
unsigned panel_media_overview_member_count(unsigned anchor);
unsigned panel_media_overview_member(unsigned anchor,unsigned position);
bool panel_media_overview_group_level(unsigned anchor,uint16_t value_id);
const char *panel_media_overview_group_volume(unsigned anchor);
unsigned panel_media_overview_member_sheets(unsigned anchor);
bool panel_media_overview_member_link(unsigned anchor,unsigned sheet,unsigned slot);
unsigned panel_media_overview_member_at(unsigned anchor,unsigned sheet,unsigned slot);
void panel_media_overview_show(unsigned sheet,unsigned anchor,const char *name,const device_list_view *link);
