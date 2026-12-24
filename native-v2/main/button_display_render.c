#include "media_art.h"
#include "display_render_internal.h"

#include <stdlib.h>

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "hardware.h"
#include "panel_core.h"
#include "panel_incidents.h"
#include "panel_pin.h"
#include "pixel_geometry.h"
#include "rgb565.h"
#include "texture_cache.h"

static const char *const TAG = "hardware";

enum { BUTTON_TEXT_COUNT = 4 };
static const button_view pin_digits, pin_erase;
static const font_rect pin_divider = {79,20,81,60};
static const font_rect pin_erase_box = {22,31,42,48};
static font_rect scene_bounds[HARDWARE_SLOT_COUNT][2];
static font_rect button_value_ink[HARDWARE_SLOT_COUNT][2];
static unsigned painted_page;

// Builds the existing text and icon jobs for a single button display.
static unsigned collect_mini_jobs(text_job *jobs, int slot, int side) {
    const unsigned button=2*slot+side+1;
    static const button_view blank;
    static char pin_labels[HARDWARE_SLOT_COUNT][2][24];
    if (panel_pin_active()) {
        char *label = pin_labels[slot][side];
        bool erase;
        if (panel_pin_button(button,label,&erase)) {
            const uint16_t white = view_color((panel_rgb){243,241,236});
            const uint16_t muted = view_color((panel_rgb){193,190,183});
            if (erase) {
                jobs[0]=(text_job){.box={48,15,104,50,label,white,0},.view=&pin_erase,
                    .slot=slot,.side=side,.size=32,.alignment=FONT_ALIGN_LEFT};
                return 1;
            }
            static const char digits[10][2] = {"0","1","2","3","4","5","6","7","8","9"};
            jobs[0]=(text_job){.box={14,8,34,64,digits[label[0]-'0'],view_color(PANEL_PIN_ACCENT),0},
                .slot=slot,.side=side,.view=&pin_digits,.size=46,.alignment=FONT_ALIGN_CENTER};
            jobs[1]=(text_job){.box={49,20,27,40,"1×",muted,0},
                .slot=slot,.side=side,.size=23,.alignment=FONT_ALIGN_CENTER};
            jobs[2]=jobs[0];
            jobs[2].box.x=84;
            jobs[2].box.text=digits[label[1]-'0'];
            jobs[3]=jobs[1];
            jobs[3].box.x=119;
            jobs[3].box.text="2×";
            return 4;
        }
    }
    const button_view *view=panel_pin_active()?&blank:panel_incidents_button(panel_core_page(),button);
    if(view && view->type==VIEW_ICON_LABEL) {
        const bool dismiss=view->size==INCIDENT_DISMISS_ICON_SIZE;
        jobs[0]=(text_job){.box={(MINI_WIDTH-view->size)/2,view->label_bottom?2:(dismiss?40:48),view->size,view->size,NULL,view_color(view->color),0},
                           .slot=slot,.side=side,.view=view};
        jobs[1]=(text_job){.box={4,view->label_bottom?(dismiss?42:34):0,152,dismiss?38:46,view->label,view_color(view->label_color),0},
                           .slot=slot,.side=side,.size=dismiss?35:28,
                           .alignment=FONT_ALIGN_CENTER,.incident_label=!dismiss};
        return 2;
    }
    if(!view)view=button_views_get(button);
    if (!view->type || view->type == VIEW_FREE) {
        *jobs = (text_job){.slot = slot, .side = side, .view = view};
        return 1;
    }
    const bool labeled = view->type >= VIEW_ICON_LABEL;
    const bool icon = view->type == VIEW_ICON || view->type == VIEW_ICON_LABEL;
    jobs[0] = (text_job){
        .box = {4, labeled ? (view->label_bottom ? 5 : 25) : 4, 152, labeled ? VIEW_LABELED_HEIGHT : VIEW_HEIGHT,
                icon ? NULL : view->text, view_color(view->color), 0},
        .slot = slot, .side = side, .view = view, .size = view->size,
    };
    if (labeled) {
        jobs[1] = (text_job){
            .box = {4, view->label_bottom ? 57 : 1, 152, 22, view->label, view_color(view->label_color), 0},
            .slot = slot, .side = side, .size = VIEW_LABEL_SIZE,
        };
    }
    return labeled ? 2 : 1;
}

// Classic labels, PIN entry and built-in controls share the small display font.
static unsigned mini_view_jobs(text_job *jobs, int slot, int side) {
    const unsigned count = collect_mini_jobs(jobs, slot, side);
    for (unsigned i = 0; i < count; ++i) jobs[i].font_family = PANEL_FONT_INTER_TIGHT;
    return count;
}

// Composes objects in their existing free-layout order into the borrowed region.
static esp_err_t compose_free_view(uint16_t *pixels, font_rect window, const button_view *view, uint8_t page) {
    const uint8_t *cursor = button_views_objects(view);
    for (unsigned i = 0; i < view->object_count; ++i) {
        view_object object;
        if (!button_views_next_object(view, &cursor, &object)) return ESP_ERR_INVALID_STATE;
        button_views_highlight_object(view, &object);
        if (object.type == SHARED_MEDIA_HIDDEN || (object.type == VIEW_OBJECT_TEXT && !object.text[0])) continue;
        if (object.type != VIEW_OBJECT_TEXT) {
            const esp_err_t error = display_compose_media(pixels, window, &object, page);
            if (error != ESP_OK) return error;
            continue;
        }
        const text_job job = {
            .box = {object.x, object.y, object.width, object.height, object.text, view_color(object.color), 0},
            .text_fit=object.text_fit, .size = object.size, .font_family = object.font_family ? PANEL_FONT_INTER_TIGHT : 0, .alignment = object.text_alignment, .highlighted = object.highlighted,
        };
        if (object.text_icon.position) {
            text_job combined = job;
            if (!combined.alignment) combined.alignment = FONT_ALIGN_CENTER;
            const esp_err_t error = display_compose_text_with_icon(pixels, window, combined, object.text_icon);
            if (error != ESP_OK) return error;
            continue;
        }
        text_result result = display_render_text(&job);
        if (result.error != ESP_OK) return result.error;
        const font_mask *mask = &result.mask;
        const font_rect ink = absolute_rect(&job.box, mask->ink);
        const unsigned stride = window.right - window.left;
        for (unsigned y = ink.top; y < ink.bottom; ++y) {
            uint16_t *out = pixels + (y - window.top) * stride + ink.left - window.left;
            const uint8_t *alpha = mask->alpha + (y - object.y) * mask->width + ink.left - object.x;
            for (unsigned x = ink.left; x < ink.right; ++x, ++out, ++alpha)
                *out = blend_rgb565(font_color(mask,alpha-mask->alpha,job.box.foreground), *out, *alpha);
        }
        font_mask_release(&result.mask);
    }
    return ESP_OK;
}

// Draws the backspace outline and cross beside the erase label.
static void draw_pin_erase(uint16_t *pixels, font_rect window, uint16_t color) {
    const unsigned stride=window.right-window.left;
    for (unsigned y=0;y<17;++y) for (unsigned x=0;x<20;++x) {
        const unsigned slope=y<8?8-y:y-8;
        const bool outline=x==19 || ((y==0 || y==16) && x>=8) || x==slope;
        const bool cross=x>=10 && x<=15 && (x==y+5 || x+y==20);
        if (outline || cross)
            pixels[(pin_erase_box.top+y-window.top)*stride+pin_erase_box.left+x-window.left]=color;
    }
}

// Composes the union of the previous and current scene bounds into a borrowed buffer.
static esp_err_t prepare_page_region(const text_job *jobs, const font_mask *masks, unsigned count,
                                     uint8_t page, uint16_t *pixels, button_display_frame *frame) {
    const int slot = jobs[0].slot;
    const int side = jobs[0].side;
    panel_rgb incident_color;
    const bool incident_button=!panel_pin_active() && panel_incidents_button_background(page,&incident_color);
    const uint16_t background=incident_button?view_color(incident_color):0;
    const button_view *view = jobs[0].view;
    const bool free_view = view && view->type == VIEW_FREE;
    const bool custom_icon = view && (view->type == VIEW_ICON || view->type == VIEW_ICON_LABEL);
    text_box icon_box = {0};
    if (custom_icon) {
        const text_box *content = &jobs[0].box;
        const unsigned size = view->size ? view->size : content->height;
        icon_box = (text_box){content->x + pixel_center_offset(content->width,size),
            content->y + pixel_center_offset(content->height,size), size, size, NULL,
            view_color(view->color), background};
    }
    const font_rect icon_area = absolute_rect(&icon_box, full_box(&icon_box));
    font_rect next=incident_button?(font_rect){0,0,MINI_WIDTH,MINI_HEIGHT}:icon_area;
    if (view==&pin_erase) next=font_rect_union(next,pin_erase_box);
    if (view==&pin_digits) next=font_rect_union(next,pin_divider);
    for (unsigned i = 0; i < count; ++i)
        next = font_rect_union(next, text_bounds(&jobs[i].box, masks[i].ink, background));
    if (free_view) {
        const uint8_t *cursor = button_views_objects(view);
        for (unsigned i = 0; i < view->object_count; ++i) {
            view_object object;
            if (!button_views_next_object(view, &cursor, &object)) return ESP_ERR_INVALID_STATE;
            next = font_rect_union(next, object_box(&object));
        }
    }

    const unsigned button=2*slot+side+1,source_page=panel_core_button_page(page,button);
    const bool live_art=!incident_button && !panel_pin_active() && media_art_target(source_page,button);
    if(live_art) next=(font_rect){0,0,MINI_WIDTH,MINI_HEIGHT};
    const font_rect window = font_rect_union(scene_bounds[slot][side], next);
    *frame = (button_display_frame){
        .slot = slot, .side = side, .window = window, .next = next, .ink = masks[0].ink,
        .pixels = pixels, .object_count = free_view ? view->object_count : 0,
    };
    const unsigned width = window.right - window.left;
    const unsigned height = window.bottom - window.top;
    if (!width || !height) return ESP_OK;

    for (unsigned i = 0; i < width * height; ++i) pixels[i] = background;
    esp_err_t error = ESP_OK;
    if (free_view) error = compose_free_view(pixels, window, view, panel_core_button_page(page, 2 * slot + side + 1));
    else for (unsigned i = 0; i < count; ++i)
        display_compose_text(pixels, window, &jobs[i].box, &masks[i], background);
    if (error != ESP_OK) return error;
    if (view==&pin_erase) draw_pin_erase(pixels,window,jobs[0].box.foreground);
    if (view==&pin_digits) {
        const uint16_t color=view_color((panel_rgb){112,108,100});
        for (unsigned y=pin_divider.top;y<pin_divider.bottom;++y)
            for (unsigned x=pin_divider.left;x<pin_divider.right;++x)
                pixels[(y-window.top)*width+x-window.left]=color;
    }

    if (custom_icon) {
        const unsigned id = view->icon;
        const unsigned size = icon_box.width;
        uint16_t *out = pixels + (icon_area.top - window.top) * width + icon_area.left - window.left;
        if (!(view->highlighted ? texture_draw_icon_highlight : texture_draw_icon)(id, size, icon_box.foreground, out, width, 0, 0, size, size))
            return ESP_ERR_NO_MEM;
    }
    if(live_art) media_art_draw(source_page,button,pixels,MINI_WIDTH);
    return ESP_OK;
}

// Presents a prepared region and updates the baseline only at the SPI owner.
esp_err_t button_display_present(const button_display_frame *frame) {
    const int slot = frame->slot, side = frame->side;
    const font_rect window = frame->window;
    const unsigned width = window.right - window.left;
    const unsigned height = window.bottom - window.top;
    if (!width || !height) return ESP_OK;
    if (!display_bus_acquire()) return ESP_ERR_TIMEOUT;
    esp_err_t error = display_select_mini(slot, side);
    if (error == ESP_OK) {
        const text_box box = {.x = window.left, .y = window.top, .width = width, .height = height};
        const font_mask dimensions = {.width = width, .height = height};
        error = display_region_update(slot, side, &box, &dimensions, full_box(&box), frame->pixels, false, true);
    }
    const esp_err_t deselect = display_deselect_mini(slot);
    if (error == ESP_OK) error = deselect;
    display_bus_release();

    // Include any pixels that may have been sent if a transfer fails halfway.
    scene_bounds[slot][side] = error == ESP_OK ? frame->next : window;
    if (error == ESP_OK) {
        button_value_ink[slot][side] = frame->ink;
        if (frame->object_count)
            ESP_LOGI("views", "Button %02d free layout: %u objects, %u RGB565 bytes",
                     2 * slot + side + 1, frame->object_count, width * height * 2);
    }
    ESP_LOGD(TAG, "J%d side=%d window=%u,%u %ux%u", slot, side, window.left, window.top, width, height);
    return error;
}

// Composes each display and either presents it immediately or hands off its buffer.
static esp_err_t draw_page_regions(const text_job *jobs, unsigned count, uint8_t page,
                                   const button_display_sink *sink) {
    if (!count) return ESP_OK;
    uint16_t *scratch = sink ? NULL : heap_caps_malloc(MINI_WIDTH * MINI_HEIGHT * sizeof(*scratch),
                                                        MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!sink && !scratch) return ESP_ERR_NO_MEM;
    const bool pipeline_text = !sink && display_font_worker_available();
    if (pipeline_text) display_font_submit(jobs);

    esp_err_t error = ESP_OK;
    for (unsigned first = 0; first < count && error == ESP_OK;) {
        const button_view *view = jobs[first].view;
        const bool free_view = view && view->type == VIEW_FREE;
        unsigned group_size = 1;
        while (first + group_size < count && jobs[first + group_size].slot == jobs[first].slot &&
               jobs[first + group_size].side == jobs[first].side)
            ++group_size;
        font_mask masks[BUTTON_TEXT_COUNT] = {0};
        for (unsigned i = 0; i < group_size; ++i) {
            const unsigned current = first + i;
            const text_result result = pipeline_text ? display_font_collect() : display_render_text(&jobs[current]);
            masks[i] = result.mask;
            error = result.error;
            if (error != ESP_OK) break;
            // Start the next mask before composing and sending this display.
            if (pipeline_text && !free_view && current + 1 < count) display_font_submit(&jobs[current + 1]);
        }
        first += group_size;
        if (error == ESP_OK) {
            uint16_t *pixels = sink ? sink->acquire(sink->context) : scratch;
            button_display_frame frame;
            error = prepare_page_region(jobs + first - group_size, masks, group_size, page, pixels, &frame);
            if (sink) {
                if (error == ESP_OK) sink->submit(sink->context, &frame);
                else sink->discard(sink->context);
            } else if (error == ESP_OK) {
                error = button_display_present(&frame);
            }
            if (pipeline_text && first < count) {
                if (free_view && error == ESP_OK) display_font_submit(&jobs[first]);
                if (!free_view && error != ESP_OK) {
                    text_result skipped = display_font_collect();
                    font_mask_release(&skipped.mask);
                }
            }
        }
        for (unsigned i = 0; i < group_size; ++i) font_mask_release(&masks[i]);
    }
    free(scratch);
    return error;
}

// Shows the existing setup icon or blank screen on initialized button bars.
esp_err_t hardware_draw_wifi_setup(bool show_icon) {
    painted_page = 0;
    unsigned bars = 0;
    for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot)
        if (display_mini_ready(slot)) bars |= 1u << slot;
    if (!bars) return ESP_OK;

    enum { ICON_SIZE = 56 };
    uint16_t *frame = heap_caps_malloc(MINI_WIDTH * MINI_HEIGHT * sizeof(*frame),
                                       MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!frame) return ESP_ERR_NO_MEM;
    for (unsigned i = 0; i < MINI_WIDTH * MINI_HEIGHT; ++i) frame[i] = 0;
    esp_err_t error = ESP_ERR_TIMEOUT;
    if (display_bus_acquire()) {
        const unsigned x = (MINI_WIDTH - ICON_SIZE) / 2, y = (MINI_HEIGHT - ICON_SIZE) / 2;
        const unsigned icon = texture_find_icon("wifi");
        const text_box box = {.width = MINI_WIDTH, .height = MINI_HEIGHT};
        const font_mask size = {.width = MINI_WIDTH, .height = MINI_HEIGHT};
        const font_rect area = full_box(&box);
        const panel_rgb icon_blue = {96, 200, 255};
        error = !show_icon || texture_draw_icon(icon, ICON_SIZE, view_color(icon_blue),
                                  frame + y * MINI_WIDTH + x, MINI_WIDTH, 0, 0, ICON_SIZE, ICON_SIZE) ?
            ESP_OK : ESP_ERR_NO_MEM;
        for (unsigned slot = 0; slot < HARDWARE_SLOT_COUNT && error == ESP_OK; ++slot) {
            if (!(bars & (1u << slot))) continue;
            for (int side = 0; side < 2 && error == ESP_OK; ++side) {
                error = display_select_mini(slot, side);
                if (error == ESP_OK) {
                    // Repaint the whole display when restoring its configured view.
                    scene_bounds[slot][side] = area;
                    error = display_region_update(slot, side, &box, &size, area, frame, true, true);
                }
                const esp_err_t deselect = display_deselect_mini(slot);
                if (error == ESP_OK) error = deselect;
            }
        }
        display_bus_release();
    }
    free(frame);
    return error;
}

// Updates the union of the previous and current ink of a single value.
esp_err_t hardware_draw_button_value(unsigned page, unsigned button, const char *text) {
    const unsigned slot = (button - 1) / 2;
    const unsigned side = (button - 1) % 2;
    if (panel_pin_active()) return ESP_OK;
    if (!page || painted_page != page || !display_mini_ready(slot))
        return ESP_ERR_INVALID_STATE;

    text_job jobs[BUTTON_TEXT_COUNT];
    mini_view_jobs(jobs, slot, side);
    text_job *value = &jobs[0];
    value->box.text = text;
    text_result result = display_render_text(value);
    if (result.error != ESP_OK) return result.error;

    font_rect *ink = &button_value_ink[slot][side];
    const font_rect area = font_rect_union(*ink, result.mask.ink);
    const unsigned bytes = 2u * (area.right - area.left) * (area.bottom - area.top);
    const esp_err_t error = bytes ? display_send_text_mask(slot, side, &value->box, &result.mask, area) : ESP_OK;
    *ink = error == ESP_OK ? result.mask.ink : area;
    const font_rect window = absolute_rect(&value->box, area);
    scene_bounds[slot][side] = font_rect_union(scene_bounds[slot][side], window);
    font_mask_release(&result.mask);
    ESP_LOGI("font", "P%02u button=%02u text-value y=%u..%u windows=%u pixel_bytes=%u result=%s",
             page, button, window.top, window.bottom, bytes ? 1u : 0u, bytes, esp_err_to_name(error));
    return error;
}

// Builds the existing text job groups in physical slot and side order.
esp_err_t button_display_prepare_page(unsigned page, const button_display_sink *sink) {
    text_job jobs[HARDWARE_SLOT_COUNT * 2 * BUTTON_TEXT_COUNT];
    unsigned count = 0;
    for (int slot = 0; slot < HARDWARE_SLOT_COUNT; ++slot) {
        if (!display_mini_ready(slot)) continue;
        for (int side = 0; side < 2; ++side)
            count += mini_view_jobs(jobs + count, slot, side);
    }
    return draw_page_regions(jobs, count, page, sink);
}

// Composes and synchronously presents the current page's button displays.
esp_err_t button_display_render_page(unsigned page) {
    return button_display_prepare_page(page, NULL);
}

// Records whether the whole page was successfully painted for subsequent text updates.
void button_display_set_painted_page(unsigned page) { painted_page = page; }
