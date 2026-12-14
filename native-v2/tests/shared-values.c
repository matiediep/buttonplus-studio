#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "button_views.h"
#include "main_views.h"
#include "panel_core.h"
#include "shared_values.h"

static size_t load(const char *folder, const char *name, uint8_t *bytes, size_t capacity) {
    char path[1024];
    snprintf(path, sizeof(path), "%s/%s", folder, name);
    FILE *f = fopen(path, "rb");
    assert(f);
    const size_t size = fread(bytes, 1, capacity, f);
    assert(feof(f));
    fclose(f);
    return size;
}

static void check_pair(unsigned index, uint8_t id, const char *text, panel_rgb color) {
    main_object object;
    assert(main_views_object(index, &object) && object.type == 1 && object.value_id == id);
    assert(strcmp(object.text, text) == 0 && memcmp(&object.color, &color, sizeof(color)) == 0);
    assert(main_views_object(index + 1, &object) && object.type == 2 && object.color_value_id == id);
    assert(memcmp(&object.color, &color, sizeof(color)) == 0);
}

static void expected_media(uint8_t *type, uint8_t *asset) {
    static const char *const icons[] = {
#include "studio_icon_ids.inc"
#include "studio_color_icon_ids.inc"
    };
    const char *value = shared_value_get(50);
    const char *icon = "cloud";
    if (value && strcmp(value, "zonnig") == 0) icon = "weather-clear-day";
    if (value && strcmp(value, "bewolkt") == 0) icon = "partly-cloudy";
    if (value && strcmp(value, "regen") == 0) icon = "rain";
    if (value && strcmp(value, "zware_regen") == 0) icon = "weather-heavy-rain";
    if (value && strcmp(value, "voorbeeld_afbeelding") == 0) {
        *type = SHARED_MEDIA_IMAGE;
        *asset = VIEW_IMAGE_landscape;
        return;
    }
    *type = SHARED_MEDIA_ICON;
    for (unsigned i = 0; i < sizeof(icons) / sizeof(icons[0]); ++i) {
        if (strcmp(icons[i], icon) == 0) {
            *asset = i;
            return;
        }
    }
    assert(false);
}

static void check_rule(uint8_t type, const char *text, panel_rgb color) {
    const char *value = shared_value_get(51);
    if (value && (!strcmp(value, "ok") || !strcmp(value, "alarm"))) {
        assert(type == SHARED_MEDIA_ICON);
        const bool alarm = !strcmp(value, "alarm");
        assert(color.red == (alarm ? 255 : 0) && color.green == (alarm ? 0 : 255) && color.blue == 0);
    } else if (value && !strcmp(value, "uit")) {
        assert(type == SHARED_MEDIA_HIDDEN);
    } else {
        assert(type == SHARED_MEDIA_TEXT);
        assert(!strcmp(text, !value ? "" : !strcmp(value, "stop") ? "Storing" : value));
    }
}

static void check_page(uint8_t page, const char *expected, panel_rgb color) {
    button_views_select(page);
    main_views_select(page);
    check_pair(0, 42, expected, color);
    const char *humidity = shared_value_get(43);
    const char *power = shared_value_get(44);
    const panel_rgb white = {255, 255, 255};
    check_pair(3, 43, humidity ? "60 %" : "—", humidity ? (panel_rgb){0, 128, 128} : white);
    check_pair(6, 44, power ? "1500 W" : "—", power ? (panel_rgb){255, 80, 0} : white);
    uint8_t type, asset;
    expected_media(&type, &asset);
    main_object weather;
    assert(main_views_object(9, &weather) && weather.value_id == 50 &&
           weather.type == type && weather.icon == asset);
    main_object rule;
    assert(main_views_object(10, &rule) && rule.value_id == 51);
    check_rule(rule.type, rule.text, rule.color);
    for (uint8_t button = 3; button <= 4; ++button) {
        const button_view *view = button_views_get(button);
        const uint8_t *cursor = button_views_objects(view);
        view_object object;
        assert(button_views_next_object(view, &cursor, &object) && object.type == VIEW_OBJECT_TEXT);
        assert(object.value_id == 42 && strcmp(object.text, expected) == 0);
        assert(object.color.red == 255 && object.color.green == 255 && object.color.blue == 255);
        assert(button_views_next_object(view, &cursor, &object) && object.type == VIEW_OBJECT_ICON);
        assert(object.color_value_id == 42 && memcmp(&object.color, &color, sizeof(color)) == 0);
        assert(button_views_next_object(view, &cursor, &object) && object.type == VIEW_OBJECT_TEXT);
        assert(strcmp(object.text, expected) == 0 && memcmp(&object.color, &color, sizeof(color)) == 0);
        assert(button_views_next_object(view, &cursor, &object));
        if (button == 3) {
            assert(object.value_id == 50 && object.type == type && object.asset == asset);
        } else {
            assert(object.value_id == 51);
            check_rule(object.type, object.text, object.color);
        }
    }
    main_object label;
    assert(main_views_object(2, &label) && strcmp(label.text, "Temperatuur") == 0);
    assert(label.color.red == 255 && label.color.green == 255 && label.color.blue == 255);
}

static unsigned batch_notifications;

static bool batch_allow(uint16_t id, const void *context) {
    return !context || id == 200;
}

static void batch_notify(uint16_t id, bool changed) {
    assert(id == 200 || id == 258);
    assert(changed);
    assert(!strcmp(shared_value_get(200), "a") && !strcmp(shared_value_get(258), "b"));
    batch_notifications++;
}

static void check_batch(void) {
    const uint8_t values[] = {200, 1, 'a', 0, 2, 1, 1, 'b'};
    assert(shared_value_set_batch(values, sizeof(values) - 1, 2, batch_allow, NULL, batch_notify) == ESP_ERR_INVALID_ARG);
    assert(shared_value_set_batch(values, sizeof(values), 2, batch_allow, values, batch_notify) == ESP_ERR_NOT_ALLOWED);
    assert(!shared_value_get(200) && !shared_value_get(258) && !batch_notifications);
    assert(shared_value_set_batch(values, sizeof(values), 2, batch_allow, NULL, batch_notify) == ESP_OK);
    assert(batch_notifications == 2);
    shared_value_clear(200);
    shared_value_clear(258);
}

int main(int argc, char **argv) {
    check_batch();
    assert(argc == 2);
    assert(panel_core_init("test", 35) == ESP_OK);
    assert(button_views_init(true) == ESP_OK);
    assert(main_views_init() == ESP_OK);
    panel_config config = *panel_core_config();
    config.count = 2;
    config.pages[1] = config.pages[0];
    assert(panel_core_save(&config, panel_config_size(&config)) == ESP_OK);
    for (unsigned page = 1; page <= 2; ++page) {
        char name[32];
        uint8_t wire[MAIN_WIRE_MAX];
        snprintf(name, sizeof(name), "buttons%u.bin", page);
        size_t size = load(argv[1], name, wire, sizeof(wire));
        assert(button_views_save(wire, size, 2) == ESP_OK);
        snprintf(name, sizeof(name), "main%u.bin", page);
        size = load(argv[1], name, wire, sizeof(wire));
        assert(main_views_save(wire, size, 2) == ESP_OK);
    }
    check_page(1, "—", (panel_rgb){255, 255, 255});
    check_page(2, "—", (panel_rgb){255, 255, 255});
    const char *texts[] = {"21,6 °C", "21,6 °C", "21,6 °C", "23,7 °C", "-5 °C", "16 °C", "Onbekend", "Onbekend", "Onbekend"};
    const panel_rgb colors[] = {
        {255,112,0}, {255,112,0}, {255,112,0}, {255,0,0}, {0,0,255}, {0,255,0}, {255,255,255},
        {255,255,255}, {255,255,255},
    };
    uint8_t packet[256];
    int count;
    unsigned received = 0;
    while ((count = getchar()) != EOF) {
        assert(fread(packet, 1, count, stdin) == (size_t)count);
        bool changed;
        const esp_err_t error = shared_value_set(packet, count, &changed);
        assert(received < sizeof(texts) / sizeof(texts[0]) + 12);
        if (received == 0 || received > 2) {
            assert(error == ESP_OK && changed);
        } else if (received == 1) {
            assert(error == ESP_OK && !changed);
        } else {
            assert(error == ESP_ERR_INVALID_ARG && !changed);
        }
        const unsigned index = received < sizeof(texts) / sizeof(texts[0]) ? received : 8;
        check_page(1, texts[index], colors[index]);
        check_page(2, texts[index], colors[index]);
        ++received;
    }
    assert(received == sizeof(texts) / sizeof(texts[0]) + 12);
    puts("Firmwarecode: MQTT-waarde op twee pagina’s, RGB-interpolatie, grenskleuren, vaste tekstkleur en icoonwissels, afbeeldingskeuze en terugval op beide schermtypen gecontroleerd.");
}
