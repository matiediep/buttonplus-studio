#include "panel_runtime.h"
#include "device_list.h"
#include "button_views.h"
#include "main_views.h"
#include "panel_design.h"

#include <string.h>

static uint8_t page_number = 1;
static uint8_t part_pages[PANEL_BUTTON_COUNT / 2];
static uint8_t part_route_pages[PANEL_BUTTON_COUNT][DESIGN_SCREEN_GESTURES];

// Clears partial module pages and gesture overrides.
static void clear_parts(void) {
    memset(part_pages, 0, sizeof(part_pages));
    memset(part_route_pages, 0, sizeof(part_route_pages));
}
typedef struct {
    uint8_t page, alternate;
} panel_location;
static panel_location page_history[PANEL_MAX_PAGES];
static uint8_t page_history_count;

// Releases input tied to the old alternate before showing another one.
static void show_alternate(uint8_t target);

// Returns the currently selected full page.
uint8_t panel_core_page(void) {
    return page_number;
}

// Resolves the page assigned to a button module.
uint8_t panel_core_button_page(uint8_t page, uint8_t button) {
    if (page != page_number || !button || button > PANEL_BUTTON_COUNT) return page;
    const uint8_t source = part_pages[(button - 1) / 2];
    return source ? source : page;
}

// Checks whether a page targets selected modules.
static bool is_parts_page(uint8_t page) {
    return panel_design_page_parts(page) & DESIGN_PARTS_MASK;
}

// Checks whether a page is available for whole-panel selection.
bool panel_core_page_selectable(uint8_t page) {
    return page > 0 && page <= panel_core_config()->count && !is_parts_page(page);
}

// Finds the next selectable page for a navigation action.
uint8_t panel_navigation_step_page(uint8_t page, uint8_t action) {
    if (!action) return page;
    uint8_t target = page;
    do {
        target = panel_page_step(target, panel_core_config()->count, action);
    } while (target != page && is_parts_page(target));
    return target;
}

// Changes the full page and resets its views, partial pages and rear override.
static void select_page(uint8_t page) {
    if (main_views_alternate()) show_alternate(0);
    else main_views_show(0);
    page_number = page;
    clear_parts();
    panel_core_refresh_device_list();
    panel_lights_clear_override();
    panel_lights_mark_dirty();
}

// Records the current page and optional alternate in bounded history.
static void remember_location(bool leaving_page) {
    if (page_history_count == PANEL_MAX_PAGES) {
        memmove(page_history, page_history + 1, sizeof(page_history) - sizeof(page_history[0]));
        --page_history_count;
    }
    uint8_t alternate = main_views_alternate();
    if (leaving_page)
        for (unsigned i = 0; i < sizeof(part_pages); ++i)
            if (part_pages[i]) alternate = 0;
    page_history[page_history_count++] = (panel_location){page_number, alternate};
}

// Selects a full page and remembers the previous location.
void panel_core_select(uint8_t requested) {
    const uint8_t page = panel_page_number(requested, panel_core_config()->count);
    if (page == page_number || is_parts_page(page)) return;
    remember_location(true);
    select_page(page);
}

// Updates history before showing another alternate.
static void select_alternate(uint8_t target) {
    const uint8_t current = main_views_alternate();
    if (target == current) return;
    if (!current) {
        remember_location(false);
    } else if (!target && page_history_count) {
        const panel_location parent = page_history[page_history_count - 1];
        if (parent.page == page_number && !parent.alternate) --page_history_count;
    }
    show_alternate(target);
}

// Pops the previous location or opens the supplied fallback.
void panel_navigation_return(uint8_t fallback) {
    if (page_history_count) {
        const panel_location previous = page_history[--page_history_count];
        if (previous.page != page_number) select_page(previous.page);
        show_alternate(previous.alternate);
    } else if (fallback) select_page(fallback);
    else show_alternate(0);
}

// Checks the configured initial page and its normal viewing state.
bool panel_core_at_home(void) {
    for (unsigned i = 0; i < sizeof(part_pages); ++i) if (part_pages[i]) return false;
    return page_number == panel_design_start_page() && !main_views_alternate() &&
        panel_device_at_home();
}

// Restores the configured initial page and cancels pending input.
void panel_core_go_home(void) {
    page_history_count = 0;
    select_page(panel_design_start_page());
    panel_core_cancel_clicks();
}

// Finds the alternate controlling a specific button.
uint8_t panel_navigation_button_context(uint8_t button) {
    const uint8_t alternate = main_views_alternate();
    if (!alternate || !button || button > PANEL_BUTTON_COUNT) return 0;
    size_t size;
    const uint8_t *mask = panel_design_record(DESIGN_CONTEXT_BUTTONS, 0, alternate, &size);
    return (design_button_mask(mask, size) & (1u << (button - 1))) ? alternate : 0;
}

// Changes the alternate and releases inputs that belonged to it.
static void show_alternate(uint8_t target) {
    if (target == main_views_alternate()) return;
    size_t size;
    const uint8_t *new_mask = panel_design_record(DESIGN_CONTEXT_BUTTONS, 0, target, &size);
    const unsigned mask = design_button_mask(new_mask, size);
    for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
        const uint8_t context = panel_navigation_button_context(b + 1);
        if (!context && !(mask & (1u << b))) continue;
        panel_buttons_release(b + 1, context);
    }
    main_views_show(target);
    panel_lights_mark_dirty();
}

// Finds a device-detail link for the requested button.
static const uint8_t *device_link(uint8_t page,uint8_t button,unsigned *stride) {
    size_t size;
    const uint8_t *links=panel_design_record(DESIGN_DEVICE_LINKS,page,0,&size);
    *stride=design_link_stride(size);
    if (!links || !*stride || button<1 || button>size/(*stride)) return NULL;
    const uint8_t *link=links+(button-1)*(*stride);
    return *link?link:NULL;
}

// Checks whether a button links to a device detail.
bool panel_navigation_has_device_link(uint8_t page,uint8_t button) {
    unsigned stride;
    return device_link(page,button,&stride)!=NULL;
}

// Reads a configured gesture target on a specific page.
static uint8_t route_on_page(uint8_t page, uint8_t button, unsigned gesture) {
    size_t size;
    const uint8_t *actions = panel_design_record(DESIGN_SCREEN_ACTIONS, page, 0, &size);
    if (!actions || button > design_screen_button_count(size)) return 0;
    return actions[(button - 1) * DESIGN_SCREEN_GESTURES + gesture];
}

// Resolves a gesture through partial and base pages.
uint8_t panel_navigation_screen_route(uint8_t page, uint8_t button, unsigned gesture) {
    const uint8_t override = page == page_number ? part_route_pages[button - 1][gesture] : 0;
    return route_on_page(override ? override : panel_core_button_page(page, button), button, gesture);
}

// Checks whether a button has partial-page gesture overrides.
bool panel_navigation_has_part_routes(uint8_t button) {
    for (unsigned gesture = 0; gesture < DESIGN_SCREEN_GESTURES; ++gesture)
        if (part_route_pages[button - 1][gesture]) return true;
    return false;
}

// Maps a recognized gesture to its wire slot.
int panel_navigation_gesture_index(uint8_t kind) {
    switch (kind) {
        case PANEL_SINGLE: return 0;
        case PANEL_DOUBLE: return 1;
        case PANEL_TRIPLE: return 2;
        case PANEL_LONG: return 3;
        default: return -1;
    }
}

// Applies a target page to selected modules and releases displaced inputs.
static void switch_parts(uint8_t target) {
    const uint8_t parts = panel_design_page_parts(target);
    if (!(parts & DESIGN_PARTS_MASK)) {
        if (target == page_number) {
            select_page(target);
            panel_core_cancel_clicks();
        } else panel_core_select(target);
        return;
    }
    for (unsigned slot = 0; slot < sizeof(part_pages); ++slot) {
        if (!(parts & (1u << slot))) {
            for (unsigned b = slot * 2; b < slot * 2 + 2; ++b)
                for (unsigned gesture = 0; gesture < DESIGN_SCREEN_GESTURES; ++gesture)
                    if (route_on_page(target, b + 1, gesture))
                        part_route_pages[b][gesture] = target;
            continue;
        }
        if (bp_is_main_display(hardware_module_type(slot)) && part_pages[slot] != target) show_alternate(0);
        for (unsigned b = slot * 2; b < slot * 2 + 2; ++b) {
            memset(part_route_pages[b], 0, sizeof(part_route_pages[b]));
            if (part_pages[slot] == target) continue;
            panel_buttons_release(b + 1, 0);
            panel_lights_clear_part_pulse(b);
        }
        part_pages[slot] = target;
    }
    panel_lights_mark_dirty();
}

// An alternate with a button face made entirely of hidden live objects cannot be opened.
static bool alternate_button_hidden(uint8_t button) {
    const button_view *view = button_views_get(button);
    if (view->type != VIEW_FREE || !view->object_count) return false;
    const uint8_t *cursor = button_views_objects(view);
    for (unsigned i = 0; i < view->object_count; ++i) {
        view_object object;
        if (!button_views_next_object(view, &cursor, &object) || object.type != SHARED_MEDIA_HIDDEN)
            return false;
    }
    return true;
}

// Only change the main view. The current button sheet, history and page stay independent.
bool panel_navigation_main_sheet(uint8_t page, uint8_t button) {
    if (!page || page != page_number || (button != 1 && button != 2)) return false;
    size_t size;
    const uint8_t *sheets = panel_design_record(DESIGN_MAIN_SHEETS, 0, 0, &size);
    const unsigned pages = panel_core_config()->count;
    if (!sheets || page > pages || size <= pages) return false;
    const unsigned start = page == 1 ? 0 : sheets[page - 2], end = sheets[page - 1];
    if (start >= end || end > size - pages) return false;
    const uint8_t *slots = sheets + pages + start;
    const unsigned count = end - start + 1;
    const uint8_t current = main_views_alternate();
    const uint8_t *found = current ? memchr(slots, current, count - 1) : NULL;
    const unsigned index = found ? (unsigned)(found - slots) + 1 : 0;
    const unsigned next = (index + (button == 1 ? count - 1 : 1)) % count;
    show_alternate(next ? slots[next - 1] : 0);
    return true;
}

// Follows the configured route for a gesture on the current page.
bool panel_navigation_route(uint8_t page, uint8_t button, uint8_t kind) {
    if (page != page_number || button < 1 || button > PANEL_BUTTON_COUNT) return false;
    const int gesture = panel_navigation_gesture_index(kind);
    if (gesture < 0) return false;
    if (!gesture) {
        unsigned stride;
        const uint8_t *link=device_link(page,button,&stride);
        if (link) {
            panel_core_select(link[0]);
            panel_device_open_link(page, button, stride==3?device_list_u16(link+1):link[1]);
            return true;
        }
    }
    const uint8_t target = panel_navigation_screen_route(page, button, gesture);
    if (!target && !gesture && panel_navigation_has_part_routes(button)) {
        const uint8_t step = panel_runtime_visible_button(page, button)->flags & 3;
        if (step) {
            panel_core_select(panel_navigation_step_page(page, step));
            return true;
        }
    }
    if (target == DESIGN_ROUTE_BACK) {
        panel_navigation_return(0);
        return true;
    }
    if (target == DESIGN_ROUTE_BASE) {
        select_alternate(0);
        return true;
    }
    if (target == DESIGN_ROUTE_NEXT || target == DESIGN_ROUTE_PREVIOUS) {
        panel_core_select(panel_navigation_step_page(page, target == DESIGN_ROUTE_NEXT ? PANEL_NEXT : PANEL_PREVIOUS));
        return true;
    }
    const uint8_t parts = design_parts_target(target);
    if (parts) {
        switch_parts(parts);
        return true;
    }
    if (target & DESIGN_ROUTE_PAGE) {
        panel_core_select(target & ~DESIGN_ROUTE_PAGE);
        return true;
    }
    if (target) {
        if (!gesture && alternate_button_hidden(button)) return true;
        select_alternate(target);
    }
    return false;
}

// Resets navigation for a replaced design or saved configuration.
void panel_navigation_reset(uint8_t page) {
    page_number = page;
    clear_parts();
    page_history_count = 0;
}

// Returns the originating partial page for a gesture, when one overrides the current route.
uint8_t panel_navigation_route_override(uint8_t page, uint8_t button, int gesture) {
    return page == page_number && gesture >= 0 ? part_route_pages[button - 1][gesture] : 0;
}
