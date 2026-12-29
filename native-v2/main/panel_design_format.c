#include "media_art.h"
#include "status_lights.h"
#include "panel_design_format.h"
#include "panel_weather.h"

#include <string.h>

#include "button_views.h"
#include "device_list.h"
#include "esp_heap_caps.h"
#include "main_views.h"
#include "main_view_format.h"
#include "panel_clock.h"
#include "panel_incidents.h"
#include "panel_pin.h"
#include "panel_sleep.h"
#include "shared_values.h"
#include "texture_cache.h"

// Borrows the candidate only while the supervisor checks its screen references.
static const design_index *checking_design;

// Maps a supported record identifier to its unique slot.
record *panel_design_index_record(design_index *design, uint8_t kind, uint8_t page, uint8_t id) {
    if (page > PANEL_MAX_PAGES) return NULL;
    if (kind == DESIGN_MAIN_SHEETS && !page && !id) return &design->main_sheets;
    if (kind == DESIGN_PAGE_BRIGHTNESS && !page && !id) return &design->page_brightness;
    if (kind == DESIGN_WIFI_AUTO_RECONNECT && !page && !id) return &design->wifi_auto_reconnect;
    if (kind == DESIGN_MEDIA_ART && !page && !id) return &design->media_art;
    if (kind == DESIGN_SOURCE && page == 0 && id == 0) return &design->source;
    if (kind == DESIGN_MAIN_IMAGES && !page && !id) return &design->main_images;
    if (kind == DESIGN_FAVORITE_ART && !page && !id) return &design->favorite_art;
    if (kind == DESIGN_PAGE_PARTS && !page && !id) return &design->page_parts;
    if (kind == DESIGN_CORE && page == 0 && id == 0) return &design->core;
    if (kind == DESIGN_CLOCK && page == 0 && id == 0) return &design->clock;
    if (kind == DESIGN_LOCAL_SENSORS && !page && !id) return &design->local_sensors;
    if (kind == DESIGN_STANDBY && page == 0 && id == 0) return &design->standby;
    if (kind == DESIGN_SETTINGS && page == 0 && id == 0) return &design->settings;
    if (kind == DESIGN_START_PAGE && page == 0 && id == 0) return &design->start_page;
    if (kind == DESIGN_HOME_RETURN && page == 0 && id == 0) return &design->home_return;
    if (kind == DESIGN_LAMP_HOLD && page == 0 && id == 0) return &design->lamp_hold;
    if (!page && !id && design->services) {
        if (kind == DESIGN_HUE) return &design->services->hue;
        if (kind == DESIGN_WEATHER) return &design->services->weather;
    }
    if (kind == DESIGN_STATUS_LIGHTS && page && !id) return &design->status_lights[page-1];
    if (kind == DESIGN_HIGHLIGHTS && page && id == 0) return &design->highlights[page-1];
    if (kind == DESIGN_ALTERNATE_MAIN && !page && id && id <= DESIGN_ALTERNATE_MAX)
        return &design->alternate[id - 1];
    if (kind == DESIGN_CONTEXT_BUTTONS && !page && id && id <= DESIGN_ALTERNATE_MAX)
        return &design->context_buttons[id - 1];
    if (kind == DESIGN_SCREEN_ACTIONS && page && !id) return &design->screen_actions[page - 1];
    if (kind == DESIGN_PIN_ROUTES && page && !id) return &design->pin_routes[page-1];
    if (kind == DESIGN_INCIDENTS && page && !id) return &design->incidents[page-1];
    if (kind == DESIGN_DEVICE_LIST && page && !id) return &design->device_lists[page-1];
    if (kind == DESIGN_DEVICE_LINKS && page && !id) return &design->device_links[page-1];
    if (kind == DESIGN_MAIN && id == 0) return &design->main[page];
    if (kind == DESIGN_BUTTONS && page && id == 0) return &design->buttons[page-1];
    if (kind == DESIGN_CUSTOM_ICON && !page && id >= CUSTOM_ICON_BASE && id < CUSTOM_ICON_BASE + CUSTOM_ICON_COUNT)
        return &design->icons[id - CUSTOM_ICON_BASE];
    if (kind == DESIGN_IMAGE && button_asset_uploaded(id))
        return &design->images[page][id - BUTTON_ASSET_BASE];
    return NULL;
}

// Checks the dimensions and count of packed favourites artwork.
static bool favorite_art_layout(record art,unsigned *edge,size_t *count) {
    // A two-byte descriptor contains only the edge and number of live references.
    if(art.size==2) {
        *edge=art.data[0];
        *count=art.data[1];
        return *edge==FAVORITE_LARGE_ART_EDGE && *count;
    }
    const bool large=art.size%2!=0;
    *edge=large?FAVORITE_LARGE_ART_EDGE:FAVORITE_ART_EDGE;
    const size_t bytes=*edge * *edge * 2;
    const size_t size=art.size-large;
    *count=size/bytes;
    return (!large || (art.data[0]==FAVORITE_LARGE_ART_EDGE && *count)) &&
           size%bytes==0 && *count<=FAVORITE_ART_MAX;
}

// Returns a one-based artwork entry from the active design.
const uint8_t *panel_design_index_favorite_art(const design_index *design, unsigned index, unsigned *edge) {
    if (!design || !index) return NULL;
    const record art=design->favorite_art;
    size_t count;
    if (art.size==2 || !favorite_art_layout(art,edge,&count) || index>count) return NULL;
    return art.data+(art.size%2)+(index-1)*(*edge * *edge * 2);
}

// Checks the dimensions and byte length of one RGB565 image.
static bool image_valid(record entry, unsigned page) {
    if (entry.size < 4) return false;
    const unsigned width = entry.data[0] | entry.data[1] << 8;
    const unsigned height = entry.data[2] | entry.data[3] << 8;
    return width && height && width <= (page ? 160 : 320) && height <= (page ? 80 : 240) &&
           entry.size == 4 + 2 * width * height;
}

// Reads the number of images in the main-display pool.
static unsigned main_image_count(record pool) {
    return pool.size >= 2 ? pool.data[0] | (unsigned)pool.data[1] << 8 : 0;
}

// Checks that the image pool contains contiguous and individually valid images.
static bool main_images_valid(record pool) {
    if (!pool.data) return true;
    const unsigned count = main_image_count(pool);
    size_t offset = 2 + 4u * count;
    if (!count || count > UINT16_MAX - DESIGN_MAIN_IMAGE_FIRST + 1 || offset > pool.size) return false;
    for (unsigned index = 0; index < count; ++index) {
        const size_t begin = design_read_u32(pool.data + 2 + 4 * index);
        const size_t end = index + 1 < count ? design_read_u32(pool.data + 6 + 4 * index) : pool.size;
        if (begin != offset || end <= begin || end > pool.size ||
                !image_valid((record){pool.data + begin, end - begin}, 0)) return false;
        offset = end;
    }
    return offset == pool.size;
}

// Resolves a main-display image against the candidate or active index.
const uint8_t *panel_design_index_main_image(const design_index *design, uint16_t id, size_t *size) {
    *size = 0;
    if (checking_design) design = checking_design;
    if (!design || id < DESIGN_MAIN_IMAGE_FIRST) return NULL;
    const record pool = design->main_images;
    const unsigned slot = id - DESIGN_MAIN_IMAGE_FIRST, count = main_image_count(pool);
    if (slot >= count) return NULL;
    const size_t begin = design_read_u32(pool.data + 2 + 4 * slot);
    const size_t end = slot + 1 < count ? design_read_u32(pool.data + 6 + 4 * slot) : pool.size;
    *size = end - begin;
    return pool.data + begin;
}

// Checks whether a custom icon exists in the candidate or active index.
bool panel_design_index_has_icon(const design_index *design, unsigned icon) {
    if (checking_design) design = checking_design;
    return design && icon >= CUSTOM_ICON_BASE && icon < CUSTOM_ICON_BASE + CUSTOM_ICON_COUNT &&
           design->icons[icon - CUSTOM_ICON_BASE].data;
}

// Checks archive metadata and its compressed and expanded size bounds.
static bool source_valid(record source) {
    return !source.data || (source.size > 45 && source.size <= 512 * 1024 && source.data[0] == 1 &&
        design_read_u32(source.data + 1) && design_read_u32(source.data + 9) && design_read_u32(source.data + 9) <= 4 * 1024 * 1024);
}

// Accepts only the supported self-contained SVG Tiny icon format.
static bool custom_icon_valid(record entry) {
    if (entry.size <= CUSTOM_ICON_HEADER) return false;
    const unsigned name = entry.data[32];
    if (!name || name > CUSTOM_ICON_NAME_BYTES || entry.size <= CUSTOM_ICON_HEADER + name + 1) return false;
    const char *svg = (const char *)(entry.data + CUSTOM_ICON_HEADER + name);
    const size_t length = entry.size - CUSTOM_ICON_HEADER - name - 1;
    const char prefix[] = "<svg xmlns=\"http://www.w3.org/2000/svg\" version=\"1.2\" baseProfile=\"tiny\" width=\"96\" height=\"96\" viewBox=\"";
    if (length > CUSTOM_ICON_SVG_BYTES || length < sizeof(prefix) + 6 || svg[length] ||
        memchr(svg, 0, length) || memcmp(svg, prefix, sizeof(prefix) - 1) ||
        memcmp(svg + length - 6, "</svg>", 6)) return false;
    const char *content = svg + sizeof(prefix) - 1;
    for (const char *p = content; *p; ++p) {
        if (*p < ' ' || *p > '~' || *p == '&' || *p == '!' || *p == '?') return false;
        if (*p != '<') continue;
        const char *tag = p + 1;
        if (*tag == '/') ++tag;
        const size_t size = strcspn(tag, " />");
        const char *allowed[] = {"svg", "g", "path", "rect", "line", "circle", "ellipse", "polygon", "polyline", "defs", "linearGradient", "radialGradient", "stop"};
        bool known = false;
        for (unsigned i = 0; i < sizeof(allowed)/sizeof(allowed[0]); ++i)
            if (strlen(allowed[i]) == size && !memcmp(tag, allowed[i], size)) known = true;
        if (!known) return false;
    }
    // Paint URLs may only refer to an in-document gradient; no external hrefs.
    for (const char *p = content; (p = strstr(p, "url(")) != NULL; ++p) {
        p += 4;
        if (*p++ != '#') return false;
        const char *start = p;
        while ((*p >= 'a' && *p <= 'z') || (*p >= 'A' && *p <= 'Z') ||
               (*p >= '0' && *p <= '9') || *p == '_' || *p == '-' || *p == '.') ++p;
        if (p == start || p - start > 64 || *p != ')') return false;
    }
    return !strstr(content, "href") && !strstr(content, "style=");
}

// Checks the largest on-screen layout and the bounds of each translated card.
static bool live_media_view_valid(const device_list *list,const device_list_view *view,unsigned index,uint32_t *refs) {
    if (view->main_size<MAIN_VIEW_HEADER_SIZE || main_view_format_page(view->main)!=1) return false;
    const unsigned count=main_view_format_count(view->main);
    if (index<DEVICE_LIST_MEDIA_SHELLS)
        return count>=2 && count<=3 && main_view_format_valid(view->main,view->main_size,1,refs);
    const unsigned slots=device_list_overview_slots(list);
    if (!count || 3+slots*count>MAIN_VIEW_MAX) return false;
    const unsigned dx=slots>1?DEVICE_LIST_MEDIA_COLUMN_STEP:0;
    const unsigned dy=((slots-1)/2)*device_list_media_row_step(slots);
    return main_view_format_valid_translated(view->main,view->main_size,1,refs,dx,dy);
}

// Indexes and validates a full design before any activation or persistence.
bool panel_design_validate(const uint8_t *wire, size_t size, design_index *next) {
    if (size < 2 || wire[0] != 1) return false;
    const uint8_t *p = wire + 1, *end = wire + size;
    while (end - p >= 7) {
        if ((p[0]==DESIGN_HUE || p[0]==DESIGN_WEATHER) && !next->services) {
            next->services=heap_caps_calloc(1,sizeof(*next->services),MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
            if (!next->services) return false;
        }
        record *entry = panel_design_index_record(next, p[0], p[1], p[2]);
        const uint32_t length = design_read_u32(p + 3);
        p += 7;
        if (!entry || entry->data || !length || length > (size_t)(end - p)) return false;
        *entry = (record){p, length};
        p += length;
    }
#ifdef ESP_PLATFORM
    if (next->services && next->services->weather.data &&
        !panel_weather_valid(next->services->weather.data,next->services->weather.size)) return false;
#endif
    const panel_config *core = (const panel_config *)next->core.data;
    if (p != end || !panel_config_valid(core, next->core.size)) return false;
    const record wifi = next->wifi_auto_reconnect;
    if (wifi.data && (wifi.size != 1 || wifi.data[0] > 1)) return false;
    if (next->media_art.data && !media_art_valid(next->media_art.data,next->media_art.size,core->count)) return false;
    if (!source_valid(next->source) || !main_images_valid(next->main_images)) return false;
    unsigned favorite_edge;
    size_t favorite_art_count;
    if (!favorite_art_layout(next->favorite_art,&favorite_edge,&favorite_art_count)) return false;
    if (next->lamp_hold.data && (next->lamp_hold.size != 1 || next->lamp_hold.data[0] != 1)) return false;
    if (next->start_page.data && (next->start_page.size != 1 ||
            !next->start_page.data[0] || next->start_page.data[0] > core->count)) return false;
    if (next->page_parts.data) {
        const record parts = next->page_parts;
        if (parts.size != core->count) return false;
        const uint8_t start = next->start_page.data ? next->start_page.data[0] : 1;
        if (parts.data[start - 1] & DESIGN_PARTS_MASK) return false;
        for (unsigned i = 0; i < core->count; ++i) {
            const uint8_t mask = parts.data[i];
            if (mask != DESIGN_PARTS_UNAVAILABLE && mask & ~DESIGN_PARTS_MASK) return false;
            if ((mask & DESIGN_PARTS_MASK) && (next->device_lists[i].data || next->device_links[i].data))
                return false;
        }
    }
    if (next->home_return.data && (next->home_return.size != 4 ||
            design_read_u32(next->home_return.data) > PANEL_HOME_RETURN_MAX_SECONDS)) return false;
    if (next->clock.data && !panel_clock_valid(next->clock.data,next->clock.size)) return false;
    if (next->local_sensors.data &&
            !shared_value_local_valid(next->local_sensors.data, next->local_sensors.size)) return false;
    if (next->standby.data && !panel_sleep_valid(next->standby.data, next->standby.size)) return false;
    // Cumulative offsets per page followed by ordered alternate IDs. Zero is the implicit base.
    const record sheets = next->main_sheets;
    if (sheets.data) {
        if (sheets.size <= core->count || sheets.size > core->count + DESIGN_ALTERNATE_MAX) return false;
        size_t start = 0;
        for (unsigned i = 0; i < core->count; ++i) {
            const size_t end = sheets.data[i];
            if (end < start || end > sheets.size - core->count) return false;
            if (end != start && next->page_parts.data && next->page_parts.data[i]) return false;
            for (size_t j = start; j < end; ++j) {
                const uint8_t slot = sheets.data[core->count + j];
                if (!slot || slot > DESIGN_ALTERNATE_MAX || !next->alternate[slot - 1].data ||
                        next->context_buttons[slot - 1].data ||
                        memchr(sheets.data + core->count + start, slot, j - start)) return false;
            }
            start = end;
        }
        if (start != sheets.size - core->count) return false;
    }
    // One byte per enabled page. Zero inherits, 1..101 select 0..100 percent.
    const record brightness = next->page_brightness;
    if (brightness.data) {
        if (brightness.size != core->count) return false;
        for (size_t i = 0; i < brightness.size; ++i)
            if (brightness.data[i] > 101) return false;
    }
    // A media destination may only point at an alternate in the confirmed sheet list.
    for (size_t pos = 0; pos < next->media_art.size; pos += ART_ENTRY) {
        const unsigned target = next->media_art.data[pos];
        if (target > 128 && (!sheets.data || !memchr(sheets.data + core->count, target - 128,
                sheets.size - core->count))) return false;
    }
    if (next->settings.data && (next->settings.size != 1 || next->settings.data[0] > 1)) return false;
    for (unsigned i = 0; i < CUSTOM_ICON_COUNT; ++i)
        if (next->icons[i].data && !custom_icon_valid(next->icons[i])) return false;
    checking_design = next;
    bool valid = false;
    uint32_t main_refs = 0, device_events = 0;
    for (unsigned page = 0; page <= PANEL_MAX_PAGES; ++page) {
        panel_page decoded;
        if (page && page <= core->count) panel_config_read_page(&decoded, core, page - 1);
        record main = next->main[page], buttons = page ? next->buttons[page-1] : (record){0}, highlights = page ? next->highlights[page-1] : (record){0};
        if (page && next->status_lights[page-1].data) {
            const record lights = next->status_lights[page-1];
            if (page > core->count || !status_lights_valid(lights.data, lights.size)) goto finished;
        }
        if (highlights.data) {
            if (!page || page > core->count || (highlights.size != 24 && highlights.size != (PANEL_BUTTON_COUNT - 2) * 4)) goto finished;
            for (unsigned i = 0; i < highlights.size / 4; ++i) {
                const uint8_t mode = highlights.data[i * 4];
                if (mode > 3 || mode == 2) goto finished;
            }
        }
        uint32_t refs = 0;
        if (page > core->count) {
            if (main.data || buttons.data) goto finished;
        } else {
            if (main.data && !main_views_validate_design(main.data, main.size, page, core->count, &main_refs))
                goto finished;
            if (page && (!main.data || !buttons.data ||
                !button_views_validate_design(buttons.data, buttons.size, page, &decoded, &refs)))
                goto finished;
        }
        if (page && next->pin_routes[page-1].data &&
                (page>core->count || next->device_lists[page-1].data || next->incidents[page-1].data ||
                 !panel_pin_valid_routes(next->pin_routes[page-1].data,next->pin_routes[page-1].size,page,core->count))) goto finished;
        if (page && next->incidents[page-1].data &&
                (page>core->count || next->device_lists[page-1].data ||
                 !panel_incidents_valid_config(next->incidents[page-1].data,next->incidents[page-1].size,core->count))) goto finished;
        if (page && next->device_lists[page-1].data) {
            const record stored=next->device_lists[page-1];
            device_list list;
            if (!device_list_open(&list,stored.data,stored.size,page,core->count)) goto finished;
            const uint8_t *cursor=list.entries;
            for (unsigned i=0;i<list.count;++i) {
                device_list_entry item;
                if (!device_list_read_entry(&cursor,list.views,&item,list.data[0],list.wide,list.shortcuts,list.group_detail)) goto finished;
                for (unsigned choice=0;choice<item.favorite_count;++choice)
                    if (device_list_favorite_image(&item,choice)>favorite_art_count) goto finished;
                if (!list.wide) {
                    const uint32_t event=UINT32_C(1)<<(item.event-DEVICE_LIST_EVENT_BASE);
                    if (device_events&event) goto finished;
                    device_events|=event;
                }
            }
            cursor=list.views;
            const unsigned details=device_list_detail_count(&list);
            for (unsigned view=0;view<list.sheets+details;++view) {
                device_list_view layout;
                if (!device_list_read_view(&cursor,list.end,&layout)) goto finished;
                const bool valid_main=list.live_media && view>=details ?
                    live_media_view_valid(&list,&layout,view-details,&main_refs) :
                    main_views_validate_design(layout.main,layout.main_size,1,1,&main_refs);
                if (!valid_main ||
                    !button_views_validate_design(layout.buttons,layout.button_size,page,&decoded,&refs))
                    goto finished;
            }
        }
        for (unsigned i = 0; i < BUTTON_ASSET_COUNT; ++i) {
            record image = next->images[page][i];
            if (image.data && (page > core->count || !image_valid(image, page))) goto finished;
            if ((refs & (UINT32_C(1) << i)) && !image.data) goto finished;
        }
    }
    for (unsigned i = 0; i < DESIGN_ALTERNATE_MAX; ++i) {
        const record alternate = next->alternate[i];
        const record context = next->context_buttons[i];
        if (context.data && (!alternate.data || (context.size != 1 && context.size != 2) || !design_button_mask(context.data, context.size))) goto finished;
        if (alternate.data && !main_views_validate_design(alternate.data, alternate.size, 1, 1, &main_refs))
            goto finished;
    }
    for (unsigned i = 0; i < PANEL_MAX_PAGES; ++i) {
        const record links=next->device_links[i];
        if (links.data) {
            const unsigned stride=design_link_stride(links.size);
            if (i>=core->count || !stride ||
                    next->device_lists[i].data) goto finished;
            for (unsigned at=0;at<links.size;at+=stride) {
                const unsigned target=links.data[at];
                const unsigned device=stride==3?device_list_u16(links.data+at+1):links.data[at+1];
                if (!target && !device) continue;
                if (!target || target>core->count || target==i+1 || !device) goto finished;
                const record stored=next->device_lists[target-1];
                device_list list;
                if (!device_list_open(&list,stored.data,stored.size,target,core->count) || device>list.count) goto finished;
            }
        }
        const record actions = next->screen_actions[i];
        if (!actions.data) continue;
        const unsigned buttons = design_screen_button_count(actions.size);
        if (i >= core->count || !buttons) goto finished;
        for (unsigned j = 0; j < buttons * DESIGN_SCREEN_GESTURES; ++j) {
            const uint8_t slot = actions.data[j];
            if (!slot) continue;
            if (next->page_parts.data) {
                const uint8_t source_parts = next->page_parts.data[i];
                const uint8_t target = design_parts_target(slot);
                if (target) {
                    if (target > core->count || target == i + 1) goto finished;
                    const uint8_t target_parts = next->page_parts.data[target - 1];
                    if ((source_parts | target_parts) & DESIGN_PARTS_UNAVAILABLE ||
                            !(source_parts | target_parts))
                        goto finished;
                    continue;
                }
                if ((source_parts & DESIGN_PARTS_MASK) &&
                        !(source_parts & (1u << (j / DESIGN_SCREEN_GESTURES / 2))))
                    goto finished;
                if (slot == DESIGN_ROUTE_NEXT || slot == DESIGN_ROUTE_PREVIOUS) continue;
            }
            if (slot == DESIGN_ROUTE_BACK || slot == DESIGN_ROUTE_BASE) continue;
            if (slot == DESIGN_ROUTE_HOME) {
                if (j % DESIGN_SCREEN_GESTURES != 1) goto finished;
                continue;
            }
            if (slot & DESIGN_ROUTE_PAGE) {
                const uint8_t target = slot & ~DESIGN_ROUTE_PAGE;
                if (!target || target > core->count ||
                        (next->page_parts.data && (next->page_parts.data[target - 1] & DESIGN_PARTS_MASK)))
                    goto finished;
            } else if (slot && (slot > DESIGN_ALTERNATE_MAX || !next->alternate[slot - 1].data)) goto finished;
        }
    }
    for (unsigned i = 0; i < BUTTON_ASSET_COUNT; ++i)
        if ((main_refs & (UINT32_C(1) << i)) && !next->images[0][i].data) goto finished;
    valid = true;
finished:
    checking_design = NULL;
    return valid;
}

// A delta lists every record in the next revision. A zero-length record
// references the active revision, while an omitted record is removed.
esp_err_t panel_design_expand(uint8_t *staged, uint32_t staged_size, design_index *current,
    uint32_t current_token, uint8_t **blob, uint32_t *size) {
    *blob = staged;
    *size = staged_size;
    if (staged[4] != 2) return ESP_OK;
    if (staged_size < 6 || !current || design_read_u32(staged + 5) != current_token)
        return ESP_ERR_INVALID_ARG;
    const uint8_t *start = staged + 9, *end = staged + 4 + staged_size;
    size_t total = 1;
    for (const uint8_t *p = start; p < end;) {
        if (end - p < 7) return ESP_ERR_INVALID_ARG;
        const uint32_t count = design_read_u32(p + 3);
        size_t bytes = count;
        if (count > (size_t)(end - p - 7)) return ESP_ERR_INVALID_ARG;
        if (!count) {
            const record *entry = panel_design_index_record(current, p[0], p[1], p[2]);
            if (!entry || !entry->data) return ESP_ERR_INVALID_ARG;
            bytes = entry->size;
        }
        total += 7 + bytes;
        if (total > DESIGN_MAX_BYTES) return ESP_ERR_INVALID_ARG;
        p += 7 + count;
    }
    uint8_t *expanded = heap_caps_malloc(total + 4, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!expanded) return ESP_ERR_NO_MEM;
    memcpy(expanded, staged, 4);
    expanded[4] = 1;
    uint8_t *target = expanded + 5;
    for (const uint8_t *p = start; p < end;) {
        const uint32_t count = design_read_u32(p + 3);
        const record entry = count ? (record){p + 7, count} :
            *panel_design_index_record(current, p[0], p[1], p[2]);
        memcpy(target, p, 3);
        design_write_u32(target + 3, entry.size);
        memcpy(target + 7, entry.data, entry.size);
        target += 7 + entry.size;
        p += 7 + count;
    }
    *blob = expanded;
    *size = total;
    return ESP_OK;
}
