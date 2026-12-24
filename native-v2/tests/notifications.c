#include <assert.h>
#include <math.h>
#include <time.h>

static time_t clock_utc = 1800000000;
static time_t test_time(time_t *out) {
    if (out) *out = clock_utc;
    return clock_utc;
}
#define time test_time
#include "panel_notifications.c"
#undef time

typedef struct {
    char key[NVS_KEY_NAME_MAX_SIZE];
    uint8_t bytes[sizeof(notification)];
    size_t size;
} record;
static record store[2 * EXTERNAL_SLOTS + COLOR_COUNT];
static bool fail_storage, fail_erase;
static unsigned writes;

/* Exercises namespace isolation and provides a durable store across simulated resets. */
esp_err_t nvs_open_from_partition(const char *partition, const char *name, int mode, nvs_handle_t *handle) {
    (void)mode;
    assert(!strcmp(partition, "bp_main") && !strcmp(name, "notifications"));
    *handle = 1;
    return ESP_OK;
}

static record *find_record(const char *key) {
    record *free_record = NULL;
    for (unsigned i = 0; i < sizeof(store) / sizeof(*store); ++i) {
        if (store[i].size && !strcmp(store[i].key, key)) return &store[i];
        if (!store[i].size && !free_record) free_record = &store[i];
    }
    return free_record;
}

esp_err_t nvs_get_blob(nvs_handle_t handle, const char *key, void *bytes, size_t *size) {
    assert(handle == 1);
    const record *row = find_record(key);
    if (!row || !row->size) return ESP_ERR_NVS_NOT_FOUND;
    assert(*size >= row->size);
    memcpy(bytes, row->bytes, row->size);
    *size = row->size;
    return ESP_OK;
}

esp_err_t nvs_set_blob(nvs_handle_t handle, const char *key, const void *bytes, size_t size) {
    assert(handle == 1 && size <= sizeof(store[0].bytes));
    if (fail_storage || (fail_erase && !size)) return ESP_FAIL;
    record *row = find_record(key);
    assert(row);
    strcpy(row->key, key);
    memcpy(row->bytes, bytes, size);
    row->size = size;
    ++writes;
    return ESP_OK;
}

esp_err_t nvs_commit(nvs_handle_t handle) { assert(handle == 1); return ESP_OK; }
void nvs_close(nvs_handle_t handle) { assert(handle == 1); }

/* Recreates the state that would be initialized from the panel's NVS on boot. */
static void reboot(void) {
    memset(external, 0, sizeof(external));
    memset(local, 0, sizeof(local));
    memset(blocked_until, 0, sizeof(blocked_until));
    initialized = showing = clock_checked = pairing_reset = false;
    count_visible = sequence = current_order = 0;
}

/* Checks the exact strip contents that are sent to the main display renderer. */
static void expect_banner(uint32_t now, const char *text, const char *position) {
    main_object objects[PANEL_NOTIFICATION_OBJECTS];
    panel_notifications_generation(true, now);
    const unsigned painted = panel_notifications_objects(objects);
    if (!text) {
        assert(!painted && !panel_notifications_visible());
        return;
    }
    assert(painted == PANEL_NOTIFICATION_OBJECTS && panel_notifications_visible());
    assert(!strcmp(objects[1].text, text) && !strcmp(objects[2].text, position));
}

static double channel(unsigned byte) {
    const double s = byte / 255.0;
    return s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4);
}

/* Reproduce popup priority, physical dismissal and recovery with both controller namespaces. */
static void check_popups(void) {
    const uint8_t banner[] = {UPSERT, 1, 'x', PANEL_NOTIFICATION_COLOR_green, 'G'};
    const uint8_t popup_command[] = {UPSERT_POPUP, 1, 'x', PANEL_NOTIFICATION_COLOR_blue, 0,0,0,0, 'B'};
    const uint32_t end = clock_utc + 15;
    uint8_t timed[] = {UPSERT_POPUP, 1, 'y', PANEL_NOTIFICATION_COLOR_red, end,end>>8,end>>16,end>>24, 'R'};
    main_object objects[PANEL_NOTIFICATION_OBJECTS];
    assert(panel_notifications_command(false, banner, sizeof(banner)) == NOTIFICATION_OK);
    assert(panel_notifications_command(true, popup_command, sizeof(popup_command)) == NOTIFICATION_OK);
    assert(panel_notifications_popup_pending(0));
    panel_notifications_generation(NOTIFY_HIDDEN, 0);
    assert(!panel_notifications_visible() && !panel_notifications_popup_order());
    panel_notifications_generation(NOTIFY_OTHER, 1);
    const uint32_t first = panel_notifications_popup_order();
    assert(first && panel_notifications_objects(objects)==2);
    assert(objects[0].width==320 && objects[0].height==240 && objects[1].text_fit);
    assert(objects[1].text_alignment==FONT_ALIGN_CENTER && !strcmp(objects[1].text,"B"));
    assert(panel_notifications_command(false, timed, sizeof(timed)) == NOTIFICATION_OK);
    panel_notifications_generation(NOTIFY_HOME, 2);
    assert(panel_notifications_popup_order()!=first && !dismiss_popup(first));
    assert(panel_notifications_objects(objects)==2 && !strcmp(objects[1].text,"R"));
    reboot();
    panel_notifications_generation(NOTIFY_OTHER, 3);
    assert(panel_notifications_objects(objects)==2 && !strcmp(objects[1].text,"R"));
    clock_utc=end;
    panel_notifications_generation(NOTIFY_OTHER, 15003);
    assert(panel_notifications_popup_order()==first);
    fail_storage=true;
    assert(panel_notifications_popup_press(first, 1, 4));
    assert(panel_notifications_popup_order()==first);
    fail_storage=false;
    assert(!panel_notifications_popup_press(first, 1, 2));
    assert(!panel_notifications_popup_press(first, -1, 1));
    assert(!panel_notifications_popup_press(0, 1, 3));
    assert(panel_notifications_popup_press(first, 1, 3));
    reboot();
    panel_notifications_generation(NOTIFY_OTHER, 15004);
    assert(!panel_notifications_visible());
    expect_banner(15005, "G", "1");
    assert(panel_notifications_command(false, timed, sizeof(timed))==NOTIFICATION_INVALID);
    assert(panel_notifications_command(false, timed, 8)==NOTIFICATION_INVALID);
    assert(panel_notifications_command(false, popup_command, sizeof(popup_command))==NOTIFICATION_OK);
    panel_notifications_generation(NOTIFY_HOME, 15006);
    const uint32_t replaced = panel_notifications_popup_order();
    assert(replaced);
    assert(panel_notifications_command(false, banner, sizeof(banner))==NOTIFICATION_OK);
    assert(panel_notifications_popup_press(replaced, 1, 4));
    expect_banner(15007, "G", "1");
    assert(panel_notifications_reset_for_pairing());
    reboot();
}

int main(void) {
    const uint8_t emoji[] = "Demo: 🎅🏻 testdata";
    assert(valid_text(emoji, sizeof(emoji)-1));
    assert(!valid_text(emoji, 9));
    check_popups();
    const uint8_t owner[] = {UPSERT, 1, 'x', PANEL_NOTIFICATION_COLOR_green, 'G'};
    const uint8_t shared[] = {UPSERT, 1, 'x', PANEL_NOTIFICATION_COLOR_blue, 'B'};
    const uint8_t newer[] = {UPSERT, 1, 'x', PANEL_NOTIFICATION_COLOR_green, 'N'};
    const uint8_t remove[] = {REMOVE, 1, 'x'};
    const uint8_t fault[PANEL_NOTIFICATION_LOCAL_ID_BYTES] = {1};
    assert(panel_notifications_command(false, owner, sizeof(owner)) == NOTIFICATION_OK);
    assert(panel_notifications_set_local(1, fault, "Storing", PANEL_NOTIFICATION_COLOR_red));
    assert(panel_notifications_command(true, shared, sizeof(shared)) == NOTIFICATION_OK);
    expect_banner(0, "G", "1/3");
    main_object hidden_objects[PANEL_NOTIFICATION_OBJECTS];
    const unsigned visible_generation = panel_notifications_generation(true, 10);
    const unsigned hidden_generation = panel_notifications_generation(false, 20);
    assert(hidden_generation != visible_generation);
    assert(!panel_notifications_visible() && !panel_notifications_objects(hidden_objects));
    assert(panel_notifications_generation(false, 50) == hidden_generation);
    expect_banner(100, "G", "1/3");
    expect_banner(3099, "G", "1/3");
    expect_banner(3100, "Storing", "2/3");
    expect_banner(6100, "B", "3/3");
    assert(panel_notifications_command(false, newer, sizeof(newer)) == NOTIFICATION_OK);
    const unsigned unchanged = writes;
    assert(panel_notifications_command(false, newer, sizeof(newer)) == NOTIFICATION_OK && writes == unchanged);
    expect_banner(9100, "B", "3/3");
    expect_banner(9101, "N", "1/3");

    const uint8_t green = PANEL_NOTIFICATION_COLOR_green;
    const uint8_t permanent[] = {BLOCK, green, 255, 255, 255, 255};
    const uint8_t unblock[] = {UNBLOCK, green};
    const uint8_t red[] = {BLOCK, PANEL_NOTIFICATION_COLOR_red, 255, 255, 255, 255};
    const uint8_t invalid_text[] = {UPSERT, 1, 'x', green, 0xf0, 0x80};
    assert(panel_notifications_command(true, red, sizeof(red)) == NOTIFICATION_INVALID);
    assert(panel_notifications_command(false, invalid_text, sizeof(invalid_text)) == NOTIFICATION_INVALID);
    assert(panel_notifications_command(true, permanent, sizeof(permanent)) == NOTIFICATION_OK);
    expect_banner(9102, "Storing", "1/2");
    reboot();
    expect_banner(10, "B", "1");
    assert(panel_notifications_command(true, unblock, sizeof(unblock)) == NOTIFICATION_OK);
    expect_banner(20, "B", "2/2");
    expect_banner(3010, "N", "1/2");

    const uint32_t deadline = clock_utc + 5;
    const uint8_t temporary[] = {BLOCK, green, deadline, deadline >> 8, deadline >> 16, deadline >> 24};
    assert(panel_notifications_command(false, temporary, sizeof(temporary)) == NOTIFICATION_OK);
    expect_banner(3020, "B", "1");
    reboot();
    clock_utc = 0;
    expect_banner(1, "B", "1");
    clock_utc = deadline;
    expect_banner(1001, "B", "2/2");
    assert(panel_notifications_command(false, remove, sizeof(remove)) == NOTIFICATION_OK);
    assert(panel_notifications_command(false, remove, sizeof(remove)) == NOTIFICATION_OK);
    expect_banner(1500, "B", "1");

    fail_storage = true;
    assert(panel_notifications_command(true, remove, sizeof(remove)) == NOTIFICATION_STORAGE);
    expect_banner(1501, "B", "1");
    fail_storage = false;
    assert(panel_notifications_command(true, remove, sizeof(remove)) == NOTIFICATION_OK);
    expect_banner(1502, NULL, NULL);

    for (unsigned color = 0; color < COLOR_COUNT; ++color) {
        assert(panel_notifications_set_local(1, fault, "Contrast", color));
        main_object objects[PANEL_NOTIFICATION_OBJECTS];
        panel_notifications_generation(true, 2000);
        assert(panel_notifications_objects(objects) == PANEL_NOTIFICATION_OBJECTS);
        const panel_rgb rgb = objects[0].color;
        const double luminance = 0.2126 * channel(rgb.red) + 0.7152 * channel(rgb.green) + 0.0722 * channel(rgb.blue);
        const double contrast = objects[1].color.red ? 1.05 / (luminance + 0.05) : (luminance + 0.05) / 0.05;
        assert(contrast >= 4.5);
    }
    panel_notifications_retain_local(1, NULL, 0);
    expect_banner(2001, NULL, NULL);
    const uint32_t expires = clock_utc + 10;
    const uint8_t expiring[] = {UPSERT_EXPIRING, 1, 'z', green, expires, expires >> 8,
        expires >> 16, expires >> 24, 'P', 'M', 'D'};
    assert(panel_notifications_command(false, expiring, sizeof(expiring)) == NOTIFICATION_OK);
    expect_banner(2100, "PMD", "1");
    assert(panel_notifications_set_local(1, fault, "Storing", PANEL_NOTIFICATION_COLOR_red));
    expect_banner(2101, "PMD", "1/2");
    expect_banner(5100, "Storing", "2/2");
    expect_banner(8100, "PMD", "1/2");
    clock_utc = expires;
    expect_banner(9100, "Storing", "1");
    panel_notifications_retain_local(1, NULL, 0);
    reboot();
    clock_utc = 0;
    expect_banner(1, NULL, NULL);
    clock_utc = expires - 1;
    expect_banner(1002, "PMD", "1");
    clock_utc = expires;
    expect_banner(2003, NULL, NULL);
    assert(panel_notifications_command(false, expiring, sizeof(expiring)) == NOTIFICATION_INVALID);

    for (unsigned i = 0; i <= EXTERNAL_SLOTS; ++i) {
        const uint8_t payload[] = {UPSERT, 1, 'a' + i, green, 'A'};
        assert(panel_notifications_command(false, payload, sizeof(payload)) ==
            (i < EXTERNAL_SLOTS ? NOTIFICATION_OK : NOTIFICATION_FULL));
    }
    assert(panel_notifications_command(true, shared, sizeof(shared)) == NOTIFICATION_OK);
    assert(panel_notifications_command(true, permanent, sizeof(permanent)) == NOTIFICATION_OK);
    const uint8_t blue_block[] = {BLOCK, PANEL_NOTIFICATION_COLOR_blue, deadline, deadline >> 8,
        deadline >> 16, deadline >> 24};
    clock_utc = deadline - 5;
    assert(panel_notifications_command(false, blue_block, sizeof(blue_block)) == NOTIFICATION_OK);
    assert(panel_notifications_set_local(1, fault, "Storing", PANEL_NOTIFICATION_COLOR_red));
    expect_banner(3100, "Storing", "1");
    fail_storage = true;
    assert(!panel_notifications_reset_for_pairing());
    expect_banner(3200, "Storing", "1");
    fail_storage = false;
    fail_erase = true;
    assert(panel_notifications_reset_for_pairing());
    expect_banner(3300, NULL, NULL);
    assert(panel_notifications_command(true, shared, sizeof(shared)) == NOTIFICATION_STORAGE);
    assert(!panel_notifications_set_local(1, fault, "Storing", PANEL_NOTIFICATION_COLOR_red));
    reboot();
    expect_banner(1, NULL, NULL);
    fail_erase = false;
    reboot();
    expect_banner(1, NULL, NULL);
    for (unsigned i = 0; i < sizeof(store) / sizeof(*store); ++i) assert(!store[i].size);
    assert(panel_notifications_command(false, owner, sizeof(owner)) == NOTIFICATION_OK);
    assert(panel_notifications_command(true, shared, sizeof(shared)) == NOTIFICATION_OK);
    reboot();
    expect_banner(2, "G", "1/2");
    assert(panel_notifications_reset_for_pairing());
    reboot();
    expect_banner(3, NULL, NULL);
    assert(panel_notifications_set_local(1, fault, "Nieuw", PANEL_NOTIFICATION_COLOR_red));
    expect_banner(4, "Nieuw", "1");
    puts("Notification rotation, palette contrast, persistence and source isolation pass.");
}
