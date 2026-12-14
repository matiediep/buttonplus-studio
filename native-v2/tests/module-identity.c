#include <assert.h>
#include "module_identity.h"

int main(void) {
    assert(bp_classify(0x02,true)==BP_BAR);
    assert(bp_classify(0x03,true)==BP_BAR); // Bit 1 has priority over bit 0.
    assert(bp_classify(0x01,true)==BP_DISPLAY_V2);
    assert(bp_classify(0x00,true)==BP_DISPLAY_LEGACY);
    assert(bp_is_main_display(BP_DISPLAY_LEGACY));
    assert(bp_is_main_display(BP_DISPLAY_V2));
    assert(!bp_is_main_display(BP_BAR));
    assert(bp_rgb_count(BP_DISPLAY_LEGACY)==0);
    assert(bp_rgb_count(BP_DISPLAY_V2)==8);
    assert(bp_rgb_count(BP_BAR)==4);
    assert(bp_bar_uses_rgb_order(bp_classify(0x82,true),0x82));
    assert(!bp_bar_uses_rgb_order(bp_classify(0x02,true),0x02));
    assert(!bp_bar_uses_rgb_order(bp_classify(0x82,false),0x82));
    assert(!bp_bar_uses_rgb_order(BP_DISPLAY_V2,0x81));
    for(int s=0;s<256;s++) {
        assert(bp_classify(s,false)==BP_UNKNOWN);
        assert(bp_cs_outputs(bp_classify(s,false))==0);
        // Button states and LED-generation bits must not change module type.
        assert(bp_classify(s,true)==bp_classify(s&3,true));
        // Never drive the second-CS/identity pin on a detected main display.
        if(!(s&2))assert(!(bp_cs_outputs(bp_classify(s,true))&2));
        // Only GP1 and GP5 can ever be outputs.
        assert(!(bp_cs_outputs(bp_classify(s,true))&~0x22));
    }
}
