// Exercise access-unit bounds before allocating a decoder. No camera footage required.
#include <cassert>
#include <cstdlib>
#include <cstddef>
static size_t heap_caps_get_free_size(unsigned){return 0;}
#include "../main/camera_h264.cpp"

// Reject any attempt to allocate a raster in these preflight checks.
void *heap_caps_malloc(size_t,unsigned){abort();}

// Check SPS dimensions, slice ordering, partial uploads and memory pressure.
int main(){
    uint8_t sample[]={0,0,0,1,0x67,77,0,30,233,65,64,95,242,194,0,0,1,0x68,238,60,128,0,0,1,0x65,128};
    bool key=false;
    assert(valid_unit(sample,sizeof sample,640,360,key)&&key);
    assert(!valid_unit(sample,sizeof sample,320,180,key));
    assert(!valid_unit(sample,sizeof sample,640,368,key));
    assert(!valid_unit(sample,65537,640,360,key));
    for(unsigned i=0;i<sizeof sample;i++)assert(!valid_unit(sample,i,640,360,key));
    unsigned w=640,h=360;
    assert(!camera_h264_decode(sample,sizeof sample,1,&w,&h));
    sample[5]=100;
    assert(!valid_unit(sample,sizeof sample,640,360,key));
    uint8_t delta[]={0,0,1,0x41,128};
    assert(valid_unit(delta,sizeof delta,w,h,key)&&!key);
    assert(!camera_h264_decode(delta,sizeof delta,1,&w,&h));
    camera_h264_reset(0);
}
