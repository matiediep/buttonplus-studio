#include <assert.h>

#include "main_static_layer.h"

int main(void) {
    const uint8_t literal[] = {1, 1};
    const uint8_t fixed_icon[] = {2, 2};
    const uint8_t fixed_image[] = {3, 5};
    const uint8_t live_text[] = {4, 3};
    const uint8_t clock[] = {5, MAIN_CLOCK_VALUE_TYPE};
    const uint8_t live_media[] = {6, 4};
    const uint8_t scaled[] = {7, 1 | SHARED_SCALE_FLAG};
    const uint8_t badge[] = {8, SHARED_TEXT_ICON_FLAG};
    assert(main_static_record(literal));
    assert(main_static_record(fixed_icon));
    assert(main_static_record(fixed_image));
    assert(!main_static_record(live_text));
    assert(!main_static_record(clock));
    assert(!main_static_record(live_media));
    assert(!main_static_record(scaled));
    assert(!main_static_record(badge));

    main_static_plan plan = {0};
    const font_rect card = {0, 0, 150, 100};
    const font_rect value = {20, 10, 100, 30};
    const font_rect touching_label = {100, 10, 125, 22};
    const font_rect above_value = {90, 12, 103, 23};
    const font_rect above_deferred_label = {102, 11, 120, 22};
    assert(main_static_add(&plan, true, card));
    assert(!main_static_add(&plan, false, value));
    assert(main_static_add(&plan, true, touching_label));
    assert(!main_static_add(&plan, true, above_value));
    assert(!main_static_add(&plan, true, above_deferred_label));
    assert(main_static_contains(&plan.baked, 0));
    assert(!main_static_contains(&plan.baked, 1));
    assert(main_static_contains(&plan.baked, 2));
    assert(!main_static_contains(&plan.baked, 3));
    assert(!main_static_contains(&plan.baked, 4));

    const main_object underlined = {.x=20, .y=10, .width=30, .height=8, .underline=true,
                                    .underline_x=14, .underline_y=19, .underline_width=42};
    const font_rect bounds = main_static_bounds(&underlined);
    assert(bounds.left == 14 && bounds.right == 56 && bounds.top == 10 && bounds.bottom == 20);
    assert(main_static_overlaps(bounds, (font_rect){54, 19, 62, 24}));
    assert(!main_static_contains(&plan.baked, MAIN_STATIC_OBJECTS));
    return 0;
}
