#include "camera_h264.h"
#include "codec_api.h"
#include "esp_heap_caps.h"
#include <cstring>

static ISVCDecoder *decoder;
static unsigned owner;

// Release reference pictures before a different source can use the decoder.
void camera_h264_reset(unsigned slot) {
    if(!decoder || (slot && slot!=owner))return;
    decoder->Uninitialize();
    WelsDestroyDecoder(decoder);
    decoder=nullptr;
    owner=0;
}

// Read only the bounded initial SPS fields, rejecting truncated or extended codes.
struct Bits {
    const uint8_t *p;
    unsigned bit,limit;
    bool valid;
    // Read a single raw bit from the SPS prefix.
    unsigned one() {
        if(bit>=limit){valid=false;return 1;}
        unsigned i=bit++;
        return (p[i/8]>>(7-i%8))&1;
    }
    // Parse a small unsigned Exp-Golomb integer.
    unsigned ue() {
        unsigned n=0,v=1;
        while(!one())if(++n>12){valid=false;return 0;}
        while(n--)v=v*2+one();
        return v-1;
    }
};

// Accept progressive Main/Baseline with a bounded reference pool and exact crop.
static bool sequence(const uint8_t *p,size_t n,unsigned w,unsigned h) {
    if(n<6 || n>256 || (p[1]!=77 && p[1]!=66) || p[3]>31)return false;
    Bits b{p,32,unsigned(n*8),true};
    if(b.ue()>31 || b.ue()>12)return false;
    unsigned order=b.ue();
    if((order==0 && b.ue()>12) || (order!=0 && order!=2) || b.ue()>3)return false;
    b.one();
    unsigned width=(b.ue()+1)*16,height=(b.ue()+1)*16;
    if(width>640 || height>368 || !b.one())return false;
    b.one();
    if(b.one()){
        unsigned left=b.ue(),right=b.ue(),top=b.ue(),bottom=b.ue();
        width-=2*(left+right);
        height-=2*(top+bottom);
    }
    return b.valid && width==w && height==h;
}

// Return the Annex B prefix size without reading beyond this upload.
static unsigned prefix(const uint8_t *p,size_t n) {
    if(n<3 || p[0] || p[1])return 0;
    return p[2]==1?3:(n>=4 && !p[2] && p[3]==1?4:0);
}

// Limit each access unit to SPS/PPS/IDR or a single predictive slice.
static bool valid_unit(const uint8_t *p,size_t n,unsigned w,unsigned h,bool &key) {
    if(n>65536 || !w || !h || (w|h)&1 || w>640 || h>360)return false;
    unsigned stage=0;
    while(n){
        unsigned start=prefix(p,n);
        if(!start || n<=start+1)return false;
        p+=start;n-=start;
        size_t end=1;
        while(end<n && !prefix(p+end,n-end))end++;
        unsigned type=p[0]&31;
        if(p[0]&128)return false;
        if(!stage && type==7 && sequence(p,end,w,h))stage=1;
        else if(stage==1 && type==8 && end<=256)stage=2;
        else if(end==n && ((stage==2 && type==5) || (!stage && type==1))){
            key=type==5;
            return true;
        }else return false;
        p+=end;n-=end;
    }
    return false;
}

// Clamp a YUV conversion to eight bits.
static inline int channel(int v){return v<0?0:v>65535?255:v>>8;}

// Sample I420 directly into the same rotated RGB565 raster as the ROM JPEG path.
static uint8_t *paint(uint8_t **planes,const SBufferInfo &info,unsigned *w,unsigned *h) {
    const auto &s=info.UsrData.sSystemBuffer;
    if(info.iBufferStatus!=1 || !planes[0] || !planes[1] || !planes[2] ||
       s.iWidth!=int(*w) || s.iHeight!=int(*h) || s.iStride[0]<s.iWidth || s.iStride[1]<s.iWidth/2)return nullptr;
    unsigned step=*w>320 || *h>240?2:1;
    *w/=step;*h/=step;
    auto out=static_cast<uint8_t*>(heap_caps_malloc(2*(*w)*(*h),MALLOC_CAP_8BIT|MALLOC_CAP_SPIRAM));
    if(!out)return nullptr;
    for(unsigned y=0;y<*h;y++)for(unsigned x=0;x<*w;x++){
        unsigned uv=(step*y/2)*s.iStride[1]+step*x/2;
        int l=298*(planes[0][step*(y*s.iStride[0]+x)]-16)+128,u=planes[1][uv]-128,v=planes[2][uv]-128;
        unsigned r=channel(l+409*v),g=channel(l-100*u-208*v),b=channel(l+516*u);
        unsigned i=2*(x*(*h)+*h-1-y);
        out[i]=(r&248)|(g>>5);out[i+1]=((g&28)<<3)|(b>>3);
    }
    return out;
}

// A fresh key picture starts a bounded session. Never display concealed frames.
uint8_t *camera_h264_decode(const uint8_t *p,size_t n,unsigned slot,unsigned *w,unsigned *h) {
    bool key=false;
    if(!valid_unit(p,n,*w,*h,key))return nullptr;
    if(key){
        camera_h264_reset(0);
        if(heap_caps_get_free_size(MALLOC_CAP_SPIRAM)<4*1024*1024 || WelsCreateDecoder(&decoder)!=0 || !decoder)return nullptr;
        SDecodingParam params{};
        params.uiTargetDqLayer=255;
        params.eEcActiveIdc=ERROR_CON_DISABLE;
        params.sVideoProperty.size=sizeof(params.sVideoProperty);
        params.sVideoProperty.eVideoBsType=VIDEO_BITSTREAM_AVC;
        if(decoder->Initialize(&params)){camera_h264_reset(0);return nullptr;}
        owner=slot;
    }
    if(!decoder || owner!=slot)return nullptr;
    uint8_t *planes[3]={};
    SBufferInfo info{};
    auto result=decoder->DecodeFrameNoDelay(p,n,planes,&info);
    if(!info.iBufferStatus){
        int eos=1;
        decoder->SetOption(DECODER_OPTION_END_OF_STREAM,&eos);
        decoder->FlushFrame(planes,&info);
        eos=0;
        decoder->SetOption(DECODER_OPTION_END_OF_STREAM,&eos);
    }
    auto pixels=result==dsErrorFree?paint(planes,info,w,h):nullptr;
    if(!pixels)camera_h264_reset(slot);
    return pixels;
}
