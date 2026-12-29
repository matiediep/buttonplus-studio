#include "panel_design.h"
#include "wifi_maintenance.h"
#include "panel_http_design.h"
#include "panel_core.h"
#include "panel_sleep.h"
#include "panel_media_overview.h"
#include "panel_pin.h"
#include "main_views.h"
#include "button_views.h"
#include "shared_values.h"
#include "font_fit.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void test_design_store_fail_next_save(void);
const panel_page *test_led_frame(void);
void test_module_bars(unsigned count);

static uint8_t button_event[3];
static uint8_t device_event[5];
static uint8_t pin_event[181];
static size_t pin_event_size;
static uint32_t pin_time;

// Captures replies from the real PIN runtime, after the simulated transport boundary.
bool panel_http_send(const char *path,const void *data,size_t size) {
    if (strcmp(path,"core/pin/ack") && strcmp(path,"core/pin/result")) return true;
    assert(size <= sizeof(pin_event));
    memcpy(pin_event,data,size);
    pin_event_size=size;
    return true;
}

static void record_device_event(uint8_t page,uint8_t button,uint8_t kind,uint16_t index) {
    device_event[0]=page;
    device_event[1]=button;
    device_event[2]=kind;
    device_event[3]=index;
    device_event[4]=index>>8;
}
static void record_event(uint8_t page, uint8_t button, uint8_t kind, uint8_t context) {
    page |= (context >> 4) << 5;
    button |= context << 4;
    button_event[0] = page;
    button_event[1] = button;
    button_event[2] = kind;
}

static unsigned status(esp_err_t error) {
    return error == ESP_OK ? 0 : error == ESP_ERR_INVALID_ARG ? 1 : 2;
}

static void reply(const uint8_t *bytes, size_t size) {
    for (unsigned i = 0; i < size; ++i) printf("%02x", bytes[i]);
    putchar('\n');
    fflush(stdout);
}

static const char *expected_design_reply;

// Returns the real placement adapter's reply to the host client.
static bool reply_design(const char *path, const void *data, size_t size) {
    assert(expected_design_reply && !strcmp(path, expected_design_reply));
    expected_design_reply = NULL;
    reply(data, size);
    return true;
}

// Dispatches a command after the transport's authentication step.
static void design_command(const char *path, const char *reply_path, const uint8_t *data,
                           size_t size, bool firmware_trial) {
    assert(panel_http_design_accepts(path));
    expected_design_reply = reply_path;
    const panel_http_design_result result = panel_http_design_dispatch(
        path, data, size, firmware_trial, reply_design);
    assert(result != PANEL_HTTP_DESIGN_UNHANDLED);
    if (expected_design_reply) {
        expected_design_reply = NULL;
        reply(data, 0);
    }
}

// Load a complete panel font or hint atlas into a bounded host-test buffer.
static size_t read_asset(const char *path, unsigned char *buffer, size_t capacity) {
    FILE *file = fopen(path, "rb");
    assert(file);
    const size_t bytes = fread(buffer, 1, capacity, file);
    assert(bytes && fgetc(file) == EOF && !ferror(file));
    fclose(file);
    return bytes;
}

// Compare the panel's fitted glyphs with the original line to detect any ellipsis or shrinkage.
static void check_button_line(const view_object *object) {
    static unsigned char tight[128 * 1024], hints[256 * 1024];
    static size_t bytes;
    if (!bytes) {
        read_asset("assets/inter_tight_semibold.ttf", tight, sizeof(tight));
        bytes = read_asset("assets/inter_tight_small.hints", hints, sizeof(hints));
    }
    assert(object->font_family == 3 && object->text_fit);
    font_fit_use_hints(tight, hints, bytes);
    font_mask fitted, full;
    assert(font_fit_layout(&fitted, tight, object->text, object->width, object->height,
        object->size, object->text_alignment, object->text_fit) == 0);
    assert(font_fit_render_size_aligned(&full, tight, object->text, object->width, object->height,
        object->size, object->text_alignment) == 0);
    assert(fitted.pixel_height == object->size && !memcmp(fitted.alpha, full.alpha, object->width * object->height));
    font_mask_release(&full);
    font_mask_release(&fitted);
}

int main(void) {
    static unsigned char font[128 * 1024], hints[256 * 1024];
    read_asset("assets/inter_text_semibold.ttf", font, sizeof(font));
    const size_t hint_bytes = read_asset("assets/inter_text_small.hints", hints, sizeof(hints));
    font_fit_use_hints(font, hints, hint_bytes);
    assert(panel_core_init("test", 35) == ESP_OK);
    panel_core_set_device_input(record_device_event);
    assert(button_views_init(true) == ESP_OK && main_views_init() == ESP_OK && panel_design_init() == ESP_OK);
    static char line[(DESIGN_MAX_BYTES + 4) * 2 + 4];
    while (fgets(line, sizeof(line), stdin)) {
        static uint8_t data[DESIGN_MAX_BYTES + 4];
        uint8_t response[9] = {0};
        unsigned size = 0;
        for (size_t i = 2; line[i] && line[i] != '\n'; i += 2) {
            unsigned n;
            assert(size < sizeof(data) && sscanf(line + i, "%2x", &n) == 1);
            data[size++] = n;
        }
        if (line[0] == 'w') {
            // Exercise station scheduling and the active design without an ESP radio.
            assert(!wifi_check_due(-1,0,0));
            assert(!wifi_check_due(299,20261222,0));
            assert(wifi_check_due(300,20261222,0));
            assert(!wifi_check_due(300,20261222,20261222));
            assert(!wifi_check_due(301,20261222,0));
            assert(wifi_check_due(300,20261223,20261222));
            assert(!wifi_better_signal(-74,-50));
            assert(!wifi_better_signal(-75,-66));
            assert(wifi_better_signal(-75,-65));
            assert(!wifi_better_signal(-128,-60));
            assert(!wifi_better_signal(-80,0));
            const uint8_t current[6]={1}, other[6]={2};
            assert(!wifi_matching_alternative("A",current,"A",current,true,-50));
            assert(!wifi_matching_alternative("A",current,"B",other,true,-50));
            assert(!wifi_matching_alternative("A",current,"A",other,false,-50));
            assert(wifi_matching_alternative("A",current,"A",other,true,-50));
            assert(wifi_recovery_step(19,20,false)==WIFI_WAIT);
            assert(wifi_recovery_step(20,20,false)==WIFI_RESTORE_ORIGINAL);
            assert(wifi_recovery_step(40,40,true)==WIFI_RESUME_NORMAL);
            assert(wifi_recovery_step(30,-1,false)==WIFI_RESUME_NORMAL);
            size_t bytes;
            const uint8_t *setting = panel_design_record(DESIGN_WIFI_AUTO_RECONNECT, 0, 0, &bytes);
            response[0] = setting ? setting[0] : 1;
            reply(response, 1);
        } else if (line[0] == 'G') {
            design_command("core/design/get", "core/design/state", data, size, false);
        } else if (line[0] == 'g') {
            design_command("core/design/archive/get", "core/design/archive/state", data, size, false);
        } else if (line[0] == 'L') {
            uint32_t progress;
            assert(size >= 4);
            memcpy(response, data, 4);
            response[4] = status(panel_design_chunk(data, size, &progress));
            for (unsigned i = 0; i < 4; ++i) response[5+i] = progress >> (i*8);
            reply(response, 9);
        } else if (line[0] == 'S') {
            assert(size > 4);
            const uint32_t total = size - 4;
            uint32_t offset = 0, progress = 0;
            uint8_t chunk[4108];
            memcpy(chunk, data, 4);
            esp_err_t error = ESP_OK;
            for (; offset < total && error == ESP_OK; offset += 4096) {
                const size_t count = total - offset > 4096 ? 4096 : total - offset;
                for (unsigned i = 0; i < 4; ++i) {
                    chunk[4+i] = total >> (8*i);
                    chunk[8+i] = offset >> (8*i);
                }
                memcpy(chunk + 12, data + 4 + offset, count);
                error = panel_design_chunk(chunk, count + 12, &progress);
            }
            response[0] = status(error);
            reply(response, 1);
        } else if (line[0] == 's') {
            // Reproduce ownership transfer from the bulk transport to placement.
            uint8_t *body = malloc(size);
            assert(body);
            memcpy(body, data, size);
            const char *error = panel_design_stage_bulk(&body, size);
            assert((body == NULL) == (error == NULL));
            free(body);
            response[0] = error != NULL;
            reply(response, 1);
        } else if (line[0] == 'X') {
            panel_design_tick(false);
            panel_http_design_expire_archive(0, false);
            response[0] = 0;
            reply(response, 1);
        } else if (line[0] == 'z') {
            assert(size == 0);
            test_design_store_fail_next_save();
            reply(response, 1);
        } else if (line[0] == 'C' || line[0] == 'c') {
            design_command("core/design/commit", "core/design/ack", data, size, line[0] == 'c');
        } else if (line[0] == 'Q') {
            uint8_t *source; size_t bytes;
            assert(panel_design_copy_source(&source, &bytes) == ESP_OK);
            reply(source, bytes); free(source);
        } else if (line[0] == 'K') {
            uint8_t *icons;
            size_t bytes;
            assert(panel_design_copy_icons(&icons, &bytes) == ESP_OK);
            reply(icons, bytes);
            free(icons);
        } else if (line[0] == 'V') {
            bool changed;
            const uint8_t *cursor=data;
            uint16_t id;
            assert(shared_value_read_id(&cursor,data+size,&id));
            const size_t id_size=cursor-data;
            memcpy(response,data,id_size);
            response[id_size]=status(shared_value_set(data,size,&changed));
            if (!response[id_size]) {
                main_views_confirm_adjustment(id);
                button_views_confirm_playback(id);
                if (changed) {
                    panel_media_overview_value_changed(id);
                    button_views_shared_value_changed(id);
                }
            }
            reply(response,id_size+1);
        } else if (line[0] == '@') {
            response[0]=panel_core_scene_fragment(data,size);
            reply(response,1);
        } else if (line[0] == 'j') {
            reply(device_event,sizeof(device_event));
            memset(device_event,0,sizeof(device_event));
        } else if (line[0] == 'R') {
            assert(panel_design_init() == ESP_OK);
            reply(response, 1);
        } else if (line[0] == 'W') {
            assert(size == 0 && panel_design_init() == ESP_OK);
            response[0] = panel_core_page();
            reply(response, 1);
        } else if (line[0] == '~') {
            // Select every placed layout twice, including after reload, without allocating a cache.
            extern unsigned test_preferred_allocations;
            const unsigned before = test_preferred_allocations;
            assert(panel_design_active());
            for (unsigned pass = 0; pass < 2; ++pass)
                for (unsigned page = 1; page <= panel_core_config()->count; ++page) {
                    main_views_select(page);
                    assert(main_views_count() > 0);
                }
            assert(test_preferred_allocations == before);
            response[0] = panel_core_config()->count;
            reply(response, 1);
        } else if (line[0] == 'P') {
            if (size) panel_core_select(data[0]);
            else response[0] = panel_core_page();
            reply(response, 1);
        } else if (line[0] == 'h') {
            // Advance an awake panel after a button release, with a Flow keeping it awake.
            assert(size == 1);
            const int64_t now = data[0] * INT64_C(1000000);
            if (!data[0]) panel_sleep_activity(now);
            else if (data[0] % 20 == 0) assert(panel_sleep_control(3, now));
            assert(!panel_sleep_tick(now, true, false));
            if (panel_home_timer_due(now, true) && !panel_core_at_home()) panel_core_go_home();
            response[0] = panel_core_page();
            reply(response, 1);
        } else if (line[0] == 'O') {
            assert(size <= 1);
            if (size) main_views_show(data[0]);
            response[0] = panel_core_at_home();
            panel_core_go_home();
            response[1] = panel_core_page();
            response[2] = panel_core_at_home();
            reply(response, 3);
        } else if (line[0] == '!') {
            // Read the applied levels after a real page switch and ambient sensor change.
            extern unsigned ambient_scale;
            assert(size == 2);
            ambient_scale = data[1];
            panel_core_finish_startup();
            panel_core_select(data[0]);
            panel_core_tick(5000, record_event);
            panel_core_dim_state(response);
            response[3] = panel_core_front();
            reply(response, 4);
        } else if (line[0] == 'B') {
            if (size) assert(panel_core_set_led_brightness(data[0]) == ESP_OK);
            response[0] = panel_core_front();
            reply(response, 1);
        } else if (line[0] == 'A') {
            assert(size == 1);
            font_mask mask;
            uint8_t align;
            if (data[0] == 0) {
                main_views_select(panel_core_page());
                main_object object;
                assert(main_views_object(0, &object) && object.value_id);
                align = object.text_alignment;
                assert(font_fit_render_size_aligned(&mask, font, object.text, object.width, object.height,
                    object.size, align ? align : FONT_ALIGN_LEFT) == 0);
            } else {
                button_views_select(panel_core_page());
                const button_view *view = button_views_get(data[0]);
                const uint8_t *cursor = button_views_objects(view);
                view_object object;
                assert(view->type == VIEW_FREE && button_views_next_object(view, &cursor, &object) && object.value_id);
                align = object.text_alignment;
                assert(font_fit_render_size_aligned(&mask, font, object.text, object.width, object.height,
                    object.size, align) == 0);
            }
            const uint8_t result[] = {align, mask.ink.left, mask.ink.right};
            reply(result, sizeof(result));
            font_mask_release(&mask);
        } else if (line[0] == 'T') {
            assert(size == 1);
            main_views_select(panel_core_page());
            main_object object;
            font_mask mask;
            assert(main_views_object(data[0], &object) && object.type == 1 && !object.value_id);
            assert(font_fit_render_size_aligned(&mask, font, object.text, object.width, object.height,
                object.size, object.text_alignment ? object.text_alignment : FONT_ALIGN_LEFT) == 0);
            const uint8_t fields[] = {object.text_alignment, object.underline, object.color.red,
                object.color.green, object.color.blue, mask.ink.left, mask.ink.right,
                object.text_icon.position, object.text_icon.asset, object.text_icon.color.red,
                object.text_icon.color.green, object.text_icon.color.blue};
            reply(fields, sizeof(fields));
            font_mask_release(&mask);
        } else if (line[0] == 'F') {
            assert(size >= 1 && size <= 3);
            button_views_select(panel_core_page());
            const button_view *view = button_views_get(data[0]);
            const uint8_t *cursor = button_views_objects(view);
            view_object object;
            const unsigned index = size >= 2 ? data[1] : 0;
            assert(view->type == VIEW_FREE && index < view->object_count);
            for (unsigned i = 0; i <= index; ++i) assert(button_views_next_object(view, &cursor, &object));
            if (size == 3) {
                check_button_line(&object);
                font_fit_use_hints(font, hints, hint_bytes);
                uint8_t result[51] = {object.size, object.y};
                memcpy(result + 2, object.text, strlen(object.text));
                reply(result, strlen(object.text) + 2);
                continue;
            }
            uint8_t field[52] = {object.color.red, object.color.green, object.color.blue};
            const size_t length = strlen(object.text);
            memcpy(field + 3, object.text, length);
            reply(field, length + 3);
        } else if (line[0] == 'I') {
            assert(size == 1);
            button_views_select(panel_core_page());
            const button_view *view = button_views_get(data[0]);
            const uint8_t *cursor = button_views_objects(view);
            view_object object;
            assert(view->type == VIEW_FREE && view->object_count == 2);
            assert(button_views_next_object(view, &cursor, &object) && button_views_next_object(view, &cursor, &object));
            const uint8_t fields[] = {object.text_icon.position, object.text_icon.asset, object.text_icon.color.red,
                object.text_icon.color.green, object.text_icon.color.blue, object.height};
            reply(fields, sizeof(fields));
        } else if (line[0] == 'l') {
            assert(size == 1 && data[0] && data[0]<=PANEL_BUTTON_COUNT);
            panel_page frame={0};
            button_views_apply_leds(panel_core_page(),&frame);
            const panel_rgb front=frame.buttons[data[0]-1].front;
            const uint8_t rgb[]={front.red,front.green,front.blue};
            reply(rgb,sizeof(rgb));
        } else if (line[0] == 'M') {
            assert(size == 1);
            button_views_select(panel_core_page());
            const button_view *view = button_views_get(data[0]);
            response[0] = view->type;
            reply(response, 1);
        } else if (line[0] == 'i') {
            main_views_select(panel_core_page());
            main_object object;
            assert(size == 1 && main_views_object(data[0], &object) && object.type == SHARED_MEDIA_IMAGE);
            size_t bytes;
            const uint8_t *image = object.icon >= DESIGN_MAIN_IMAGE_FIRST ?
                panel_design_main_image(object.icon, &bytes) : panel_design_record(DESIGN_IMAGE, 0, object.icon, &bytes);
            assert(image && bytes >= 6);
            const uint8_t fields[] = {object.icon, object.icon >> 8, image[4], image[5]};
            reply(fields, sizeof(fields));
        } else if (line[0] == 'y') {
            main_object object={0};
            assert(size==1 && main_views_object(data[0],&object));
            const uint8_t fields[]={object.x,object.y,object.height,object.text_alignment};
            reply(fields,sizeof(fields));
        } else if (line[0] == 'b') {
            assert(!size);
            const panel_rgb background=main_views_background();
            const uint8_t rgb[]={background.red,background.green,background.blue};
            reply(rgb,sizeof(rgb));
        } else if (line[0] == 'a') {
            assert(!size);
            unsigned edge, top;
            const uint8_t *art=main_views_artwork(&edge,&top);
            if (art) reply(art,edge*edge*2);
            else reply(response,0);
        } else if (line[0] == 'q') {
            assert(size == 0);
            response[0]=main_views_count();
            reply(response,1);
        } else if (line[0] == 'N') {
            main_object object = {0};
            assert(size == 1 && main_views_object(data[0], &object));
            const uint8_t fields[] = {object.type, object.icon, object.width, object.height, object.size,
                object.color.red, object.color.green, object.color.blue, object.font_family};
            reply(fields, sizeof(fields));
        } else if (line[0] == 'Z') {
            assert(size == 1);
            main_views_select(panel_core_page());
            main_object object = {0};
            assert(main_views_object(data[0], &object));
            uint8_t fields[2 + sizeof(object.text)] = {object.type, object.value_id};
            const size_t length = strlen(object.text);
            memcpy(fields + 2, object.text, length);
            reply(fields, length + 2);
        } else if (line[0] == 't') {
            assert(size == 0);
            const unsigned view = main_views_view_generation();
            const uint8_t bytes[] = {view, view >> 8, view >> 16, view >> 24};
            reply(bytes, sizeof(bytes));
        } else if (line[0] == 'J') {
            reply(button_event, sizeof(button_event));
            if (size) memset(button_event, 0, sizeof(button_event));
        } else if (line[0] == 'u') {
            /* The optional second byte requests the label colour in addition to the face. */
            assert(size == 1 || size == 2);
            button_views_select(panel_core_page());
            const button_view *view = button_views_get(data[0]);
            const uint8_t fields[] = {view->type,view->icon,view->size,
                view->color.red,view->color.green,view->color.blue,view->label[0],
                view->label_color.red,view->label_color.green,view->label_color.blue};
            reply(fields,size == 2 ? sizeof(fields) : 7);
        } else if (line[0] == 'U') {
            assert(size >= 1 && size <= 3);
            button_views_select(panel_core_page());
            const button_view *view = button_views_get(data[0]);
            const uint8_t *cursor = button_views_objects(view);
            view_object object;
            assert(view->type == VIEW_FREE && view->object_count);
            const unsigned object_index = size == 3 ? data[2] : view->object_count - 1;
            assert(object_index < view->object_count);
            for (unsigned i=0; i<=object_index; ++i) assert(button_views_next_object(view, &cursor, &object));
            const uint8_t fields[] = {object.type, object.asset, object.color.red, object.color.green, object.color.blue,
                                      view->object_count, object.y, object.height, object.size, object.x, object.width};
            reply(fields, size == 3 ? sizeof(fields) : size == 2 ? 9 : 5);
        } else if (line[0] == '%') {
            panel_core_finish_startup();
            panel_core_tick(pin_time, record_event);
            const panel_page *frame = test_led_frame();
            uint8_t fields[3 + PANEL_BUTTON_COUNT * 6] = {
                panel_pin_attention(), frame->front_percent, frame->rear_percent
            };
            for (unsigned b = 0; b < PANEL_BUTTON_COUNT; ++b) {
                memcpy(fields+3+6*b, &frame->buttons[b].front, 3);
                memcpy(fields+6+6*b, &frame->buttons[b].rear, 3);
            }
            reply(fields, sizeof(fields));
        } else if (line[0] == 'p') {
            assert(panel_pin_receive("core/pin/open",data,size,pin_time));
            reply(pin_event,pin_event_size);
            pin_event_size=0;
        } else if (line[0] == 'r') {
            reply(pin_event,pin_event_size);
            pin_event_size=0;
        } else if (line[0] == 'm') {
            assert(size == 1 && data[0] < PANEL_SLOT_COUNT);
            test_module_bars(data[0]);
            reply(NULL,0);
        } else if (line[0] == 'k') {
            assert(size == 1);
            char text[24];
            bool erase;
            const bool drawn = panel_pin_button(data[0],text,&erase);
            reply(drawn ? (const uint8_t *)text : NULL,drawn ? strlen(text) : 0);
        } else if (line[0] == 'o') {
            static main_object prompt[PANEL_PIN_OBJECTS];
            panel_rgb background;
            const unsigned count=panel_pin_objects(prompt,&background);
            if (size) {
                uint8_t slots[3]={0};
                for (unsigned i=0; i<count; ++i) if (prompt[i].type==PANEL_PIN_SLOT) {
                    slots[0]++;
                    if (prompt[i].size==3 && prompt[i].color.red>prompt[i].color.green) slots[1]++;
                    slots[2]=prompt[i].width;
                }
                reply(slots,sizeof(slots));
                continue;
            }
            uint8_t fields[1+sizeof(prompt[0].text)] = {count};
            const size_t length=count?strlen(prompt[0].text):0;
            if (count)memcpy(fields+1,prompt[0].text,length);
            reply(fields,1+length);
        } else if (line[0] == 'E') {
            assert(size == 0 || size == 6);
            if (size) {
                const uint32_t now = (uint32_t)data[2] | (uint32_t)data[3] << 8 |
                    (uint32_t)data[4] << 16 | (uint32_t)data[5] << 24;
                const hardware_button_edge edge = {.number=data[0], .down=data[1] == 0, .ms=now};
                if (data[1] < 2) panel_core_edge(&edge, record_event);
                panel_core_tick(now, record_event);
                panel_pin_tick(now);
                pin_time=now;
            }
            const uint8_t page = panel_core_page();
            main_views_select(panel_core_button_page(page,1));
            main_object object = {0};
            for (unsigned i = 0; i < main_views_count(); ++i) {
                assert(main_views_object(i, &object));
                if (object.text[0]) break;
            }
            uint8_t fields[1 + sizeof(object.text)] = {page};
            const size_t length = strlen(object.text);
            memcpy(fields + 1, object.text, length);
            reply(fields, length + 1);
        } else if (line[0] == 'H') {
            assert(size == 6);
            const uint32_t now = (uint32_t)data[2] | (uint32_t)data[3] << 8 | (uint32_t)data[4] << 16 | (uint32_t)data[5] << 24;
            const hardware_button_edge edge = {.number=data[0], .down=data[1] == 0, .ms=now};
            if (data[1] < 2) panel_core_edge(&edge, record_event);
            panel_core_tick(now, record_event);
            const button_view *view = button_views_get(data[0]);
            view_object object = {0};
            if (view->type == VIEW_FREE) {
                const uint8_t *cursor = button_views_objects(view);
                assert(button_views_next_object(view, &cursor, &object));
                button_views_highlight_object(view, &object);
            }
            const uint8_t fields[] = {view->highlighted, view->color.red, view->color.green, view->color.blue,
                object.color.red, object.color.green, object.color.blue};
            reply(fields, sizeof(fields));
        } else if (line[0] == 'D') {
            const uint8_t page = panel_core_page();
            size_t bytes;
            const uint8_t *image = panel_design_record(DESIGN_IMAGE, 0, 128, &bytes);
            main_views_select(page);
            bool found = false, temperature = false;
            for (unsigned i = 0; i < main_views_count(); ++i) {
                main_object object;
                assert(main_views_object(i, &object));
                found |= object.type == SHARED_MEDIA_IMAGE && object.icon == 128;
                temperature |= strcmp(object.text, "21,6 °C") == 0;
            }
            response[0] = page;
            response[1] = found && image && bytes > 4;
            response[2] = temperature;
            response[3] = panel_core_config()->count;
            reply(response, 4);
        } else assert(false);
    }
    return 0;
}
