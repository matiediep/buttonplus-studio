#include "camera_jpeg.h"
#include "esp32s3/rom/tjpgd.h"
#include "esp_heap_caps.h"
#include <stdlib.h>
#include <string.h>

typedef struct {
    const uint8_t *input;
    size_t remaining;
    uint8_t *pixels;
    unsigned width,height,written;
} camera_frame;

// ROM requests a skip with a NULL destination. Never advance past authenticated bytes.
static UINT read_jpeg(JDEC *decoder,BYTE *dest,UINT count) {
    camera_frame *frame=decoder->device;
    if(count>frame->remaining)count=frame->remaining;
    if(dest)memcpy(dest,frame->input,count);
    frame->input+=count;
    frame->remaining-=count;
    return count;
}

// Convert one RGB888 block directly into bottom-up columns, without a full RGB888 copy.
static UINT paint_jpeg(JDEC *decoder,void *block,JRECT *area) {
    camera_frame *frame=decoder->device;
    const uint8_t *rgb=block;
    if(area->right>=frame->width || area->bottom>=frame->height ||
       area->left>area->right || area->top>area->bottom)return 0;
    for(unsigned y=area->top;y<=area->bottom;y++) {
        for(unsigned x=area->left;x<=area->right;x++,rgb+=3) {
            unsigned k=2*(x*frame->height+frame->height-1-y);
            frame->pixels[k]=(rgb[0]&248)|(rgb[1]>>5);
            frame->pixels[k+1]=((rgb[1]&28)<<3)|(rgb[2]>>3);
            frame->written++;
        }
    }
    return 1;
}

// Use the S3 ROM decoder at the smallest reduction fitting the normal artwork budget.
uint8_t *camera_jpeg_decode(const uint8_t *data,size_t size,unsigned *width,unsigned *height) {
    if(size<4 || size>230400 || data[0]!=255 || data[1]!=216 ||
       data[size-2]!=255 || data[size-1]!=217 || !*width || !*height ||
       *width>1280 || *height>1280 || *width * *height>1280*960)return NULL;
    camera_frame frame={.input=data,.remaining=size};
    JDEC decoder={0};
    unsigned scale=0;
    frame.width=*width;
    frame.height=*height;
    while(frame.width>320 || frame.height>320 || frame.width*frame.height>76800) {
        frame.width/=2;
        frame.height/=2;
        scale++;
    }
    if(!frame.width || !frame.height || scale>3)return NULL;
    void *work=heap_caps_malloc(4096,MALLOC_CAP_8BIT|MALLOC_CAP_SPIRAM);
    if(!work)return NULL;
    if(jd_prepare(&decoder,read_jpeg,work,4096,&frame)==JDR_OK &&
       decoder.width==*width && decoder.height==*height) {
        frame.pixels=heap_caps_malloc(2*frame.width*frame.height,MALLOC_CAP_8BIT|MALLOC_CAP_SPIRAM);
        if(frame.pixels && (jd_decomp(&decoder,paint_jpeg,scale)!=JDR_OK ||
            frame.written!=frame.width*frame.height)) {
            free(frame.pixels);
            frame.pixels=NULL;
        }
    }
    free(work);
    *width=frame.width;
    *height=frame.height;
    return frame.pixels;
}
