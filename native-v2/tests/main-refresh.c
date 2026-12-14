#include "main_refresh.h"
#include <assert.h>
#include <stdio.h>
int main(void) {
    main_refresh_state state={0};
    const font_rect old={8,10,304,150},next={20,20,280,140};
    font_rect w=main_refresh_scene_window(&state,old,next,320,166);
    assert(w.left==8 && w.top==10 && w.right==304 && w.bottom==150);
    unsigned footer_cached_generation=state.footer_generation;
    main_refresh_free_canvas(&state);
    assert(footer_cached_generation!=state.footer_generation);
    w=main_refresh_scene_window(&state,old,next,320,166);
    assert(w.left==0 && w.top==0 && w.right==320 && w.bottom==166);
    // Retrying a failed scene still clears the full content region.
    w=main_refresh_scene_window(&state,next,next,320,166);
    assert(w.right==320 && w.bottom==166);
    state.free_canvas_painted=false;
    footer_cached_generation=state.footer_generation;
    // Every subsequent free-canvas write invalidates identical footer strings too.
    main_refresh_free_canvas(&state);
    assert(footer_cached_generation!=state.footer_generation);
    puts("Main refresh: full scene clearing, footer invalidation and retry: OK");
}
