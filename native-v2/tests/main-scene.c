#include <assert.h>

#include "main_scene.h"

int main(void) {
    static main_scene displayed = {
        .token = 2,
        .display_revision = 3,
        .slot = 1,
        .count = 2,
        .objects = {
            {.type = SHARED_MEDIA_TEXT, .text = "12:15", .clock_blink = true},
            {.type = SHARED_MEDIA_ICON, .icon = 1},
        },
    };
    static main_scene candidate;
    candidate = displayed;
    assert(main_scene_equal(&displayed, &candidate));

    candidate.objects[0].text[4] = '6';
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    candidate.objects[0].color.red = 3;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    candidate.objects[0].underline = true;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    candidate.clock_hidden = true;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    candidate.sync_icon = true;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    ++candidate.display_revision;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    ++candidate.slot;
    assert(!main_scene_equal(&displayed, &candidate));
    candidate = displayed;
    candidate.objects[0] = displayed.objects[1];
    candidate.objects[1] = displayed.objects[0];
    assert(!main_scene_equal(&displayed, &candidate));

    main_object text = displayed.objects[0];
    assert(main_scene_object_supported(&text));
    text.audio_title = true;
    assert(!main_scene_object_supported(&text));
    text.audio_title = false;
    text.text_icon.position = 1;
    text.text_icon.asset = CUSTOM_ICON_BASE;
    assert(!main_scene_object_supported(&text));
    main_object icon = displayed.objects[1];
    assert(main_scene_object_supported(&icon));
    icon.icon = CUSTOM_ICON_BASE;
    assert(!main_scene_object_supported(&icon));
    main_object banner = {.type = MAIN_OVERLAY_RECT, .width = 320, .height = 25};
    assert(main_scene_object_supported(&banner));
    main_object changed_banner = banner;
    changed_banner.color.blue = 7;
    assert(!main_scene_object_equal(&banner, &changed_banner));
    return 0;
}
