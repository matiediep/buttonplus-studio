#include <assert.h>
#include <string.h>
#include "rain_chart.h"
#include "range_chart.h"
#include "position_marker.h"
int main(void) {
    uint16_t frame[320*240];memset(frame,0,sizeof(frame));
    rain_chart_draw(frame,320,30,40,288,114,"0000z000-000000000000000",1,2,3);
    assert(frame[42*320+30]==2); // upper grid line
    assert(frame[50*320+30+4*12+2]==1); // full-height peak
    assert(frame[140*320+30+2]==0); // zero reading is empty
    unsigned missing=0;for(unsigned y=40;y<154;++y)for(unsigned x=30+8*12;x<30+9*12;++x)missing+=frame[y*320+x]==3;
    assert(missing>0);
    memset(frame,0,sizeof(frame));rain_chart_draw(frame,320,0,0,320,240,NULL,1,2,3);
    unsigned blue=0,crosses=0;for(unsigned i=0;i<320*240;++i){blue+=frame[i]==1;crosses+=frame[i]==3;}assert(!blue&&crosses);
    for(unsigned width=1;width<=320;++width)for(unsigned height=1;height<=240;height+=7){
        memset(frame,0,sizeof(frame));rain_chart_draw(frame,320,320-width,240-height,width,height,"z-----------------------",1,2,3);
    }
    assert(rain_chart_level('z')==35&&rain_chart_level('0')==0&&rain_chart_level('-')==-1);
    memset(frame,0,sizeof(frame));
    range_chart_draw(frame,320,20,10,101,8,"r02500750",0x001f,0xf800,0x0841);
    assert(frame[13*320+44]==0x0841 && frame[13*320+96]==0x0841);
    assert(frame[13*320+45]==range_chart_color(0x001f,0xf800,25,100));
    assert(frame[13*320+95]==range_chart_color(0x001f,0xf800,75,100));
    assert(frame[9*320+45]==0 && frame[18*320+45]==0);
    range_chart_draw(frame,320,20,10,101,8,"r09000100",0x001f,0xf800,0x0841);
    assert(frame[13*320+45]==0x0841 && frame[13*320+95]==0x0841);
    range_chart_draw(frame,320,296,232,24,8,"r10001000",0x001f,0xf800,0x0841);
    assert(frame[236*320+319]==0xf800);

    // The baseline, positive and negative bars, and a missing interval coexist.
    char day[102];
    memset(day, 'W', sizeof(day) - 1);
    day[1] = '-';
    day[2] = '0';
    day[3] = '.';
    for (unsigned count = 92; count <= 100; count += 4) {
        day[count + 1] = 0;
        memset(frame, 0, sizeof(frame));
        day_chart_draw(frame, 320, 0, 3, count * 3, 128, day, 1, 2, 3, 4);
        assert(frame[4 * 320] == 1);
        assert(frame[120 * 320 + 3] == 2);
        assert(frame[65 * 320 + 6] == 4);
        assert(frame[65 * 320 + 9] == 3);
        day[count + 1] = 'W';
    }
    memset(frame, 0, sizeof(frame));
    day_marker_draw(frame, 320, 46, 78, 260, 97, "500", 5);
    for (unsigned y = 78; y < 175; ++y) {
        assert(frame[y * 320 + 176] == 5);
        assert(frame[y * 320 + 175] == 0 && frame[y * 320 + 177] == 0);
    }
    assert(frame[77 * 320 + 176] == 0 && frame[175 * 320 + 176] == 0);
    day_marker_draw(frame, 320, 46, 78, 260, 97, "0", 6);
    day_marker_draw(frame, 320, 46, 78, 260, 97, "1000", 7);
    day_marker_draw(frame, 320, 46, 78, 260, 97, "—", 8);
    assert(frame[78 * 320 + 46] == 6 && frame[174 * 320 + 305] == 7);
}
