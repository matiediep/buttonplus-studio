#include <assert.h>
#include <string.h>
#include "panel_auth.h"
static unsigned outputs;
static void emit(uint8_t page,uint8_t button,uint8_t kind){(void)page;(void)button;(void)kind;++outputs;}
static void edge(unsigned button,unsigned now,bool down){hardware_button_edge e={.number=button,.ms=now,.down=down};assert(panel_auth_edge(&e,1,emit));}
static unsigned single(unsigned button,unsigned now){edge(button,now,true);edge(button,now+20,false);panel_auth_tick(now+371,emit);return now+371;}
static unsigned double_click(unsigned button,unsigned now){edge(button,now,true);edge(button,now+20,false);edge(button,now+70,true);edge(button,now+90,false);panel_auth_tick(now+441,emit);return now+441;}
int main(void){
 uint8_t wire[28]={1,255,0,3,10,0,0,0,255,0,0,0,255,0,0,0,3,PANEL_DOUBLE,0,0,1,PANEL_LONG,0x88,0x13,2,PANEL_SINGLE,0,0};
 assert(panel_auth_valid(wire,sizeof(wire)));assert(!panel_auth_valid(wire,sizeof(wire)-1));
 panel_auth_configure(wire,sizeof(wire));assert(!panel_auth_allow(3,0,false));
 edge(3,0,true);edge(3,20,false);assert(outputs==0);
 double_click(2,100);edge(1,1000,true);panel_auth_tick(5999,emit);assert(!panel_auth_allow(3,5999,false));
 edge(1,6000,false);unsigned unlocked=single(2,6500);assert(panel_auth_allow(3,unlocked,false));assert(outputs==0);
 assert(panel_auth_allow(3,unlocked+9999,false));assert(!panel_auth_allow(3,unlocked+10000,false));
 // Same sequence toggles immediately back to locked.
 double_click(1,18000);edge(1,19000,true);edge(1,24000,false);unlocked=single(2,24500);assert(panel_auth_allow(3,unlocked,false));
 double_click(2,25000);edge(1,26000,true);edge(1,31000,false);unsigned locked=single(2,31500);assert(!panel_auth_allow(3,locked,false));assert(outputs==0);
 // A hold shorter than the configured minimum is consumed and fails the sequence.
 double_click(1,34000);edge(1,35000,true);edge(1,39999,false);single(2,40500);assert(!panel_auth_allow(3,41000,false));assert(outputs==0);
 // Timeout discards a partial sequence; no partial input becomes a normal action.
 double_click(1,43000);panel_auth_tick(54000,emit);edge(1,55000,true);edge(1,60000,false);assert(!panel_auth_allow(3,60000,false));assert(outputs==0);
 // Only selected buttons are protected; unreserved main gestures still work.
 wire[1]=4;panel_auth_configure(wire,sizeof(wire));assert(panel_auth_allow(4,61000,false));single(1,62000);assert(outputs==3);
 // Overlapping physical presses never complete a sequence.
 outputs=0;edge(1,64000,true);edge(2,64010,true);edge(1,64020,false);edge(2,64030,false);panel_auth_tick(65000,emit);assert(outputs==0);
 // A long first step is evaluated only on release, including at the exact threshold.
 uint8_t hold[20]={1,255,0,1,1,0,0,0,255,0,0,0,255,0,0,0,3,PANEL_LONG,0x88,0x13};
 panel_auth_configure(hold,sizeof(hold));edge(2,70000,true);panel_auth_tick(75000,emit);assert(!panel_auth_allow(3,75000,false));edge(2,75000,false);assert(panel_auth_allow(3,75000,false));
 assert(!panel_auth_allow(3,76000,false));
 panel_auth_configure(hold,sizeof(hold));assert(!panel_auth_allow(3,77000,false));
 // Inter-step timeout does not reject a valid hold lasting more than 10 seconds.
 uint8_t slow[24]={1,255,0,2,2,0,0,0,255,0,0,0,255,0,0,0,3,PANEL_DOUBLE,0,0,3,PANEL_LONG,0x98,0x3a};
 panel_auth_configure(slow,sizeof(slow));double_click(1,80000);edge(2,81000,true);panel_auth_tick(95000,emit);edge(2,96000,false);assert(panel_auth_allow(3,96000,false));
 // Version 2 follows the page: one physical position may be free on one page.
 uint8_t paged[23]={2,6,0,1,3,0,0,0,255,0,0,0,255,0,0,0,3,PANEL_DOUBLE,0,0,2,2,4};
 assert(panel_auth_valid(paged,sizeof(paged)));paged[1]=7;assert(!panel_auth_valid(paged,sizeof(paged)));paged[1]=6;
 panel_auth_configure(paged,sizeof(paged));
 assert(panel_auth_allow_on_page(1,3,98000,false));assert(!panel_auth_allow_on_page(2,3,98000,false));
 assert(!panel_auth_allow_on_page(1,2,98000,false));assert(panel_auth_allow_on_page(2,2,98000,false));
 double_click(1,99000);assert(panel_auth_allow_on_page(1,2,99441,false));assert(panel_auth_allow_on_page(2,3,99441,false));
 assert(!panel_auth_allow_on_page(2,3,102441,false));
 paged[1]=paged[21]=paged[22]=0;assert(panel_auth_valid(paged,sizeof(paged)));
 panel_auth_configure(NULL,0);assert(panel_auth_allow(3,103000,false));
 return 0;
}
