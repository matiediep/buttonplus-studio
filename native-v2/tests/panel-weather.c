// Feed the production weather decoder a real Desktop record and provider replies.
#include "../main/panel_weather.c"
#include <assert.h>

// Load bounded fixtures into writable buffers for the production parsers.
static size_t load(const char *path,uint8_t *buffer,size_t cap) {
    FILE *f=fopen(path,"rb");
    assert(f);
    size_t size=fread(buffer,1,cap,f);
    assert(size<cap && !ferror(f));
    buffer[size]=0;
    fclose(f);
    return size;
}

// Pass the same UTC instant to both providers and report the resulting field values.
int main(int argc,char **argv) {
    assert(argc==5);
    uint8_t bytes[32768],body[RESPONSE+1];
    size_t length=load(argv[1],bytes,sizeof(bytes));
    weather w={0};
    assert(!panel_weather_valid(bytes,length-1));
    assert(decode(&w,bytes,length));
    time_t now=strtoll(argv[4],NULL,10);
    for (int i=0;i<w.config->count;i++) {
        site *s=&w.locations[i];
        report out;
        load(argv[s->rain?3:2],body,sizeof(body));
        if (!parse(&out,s,(char *)body,now)) return 2;
        for (unsigned j=0;j<s->count;j++) {
            reading r;
            format(&r,&w,s,&out,s->rows[j]);
            printf("%u=%s\n",r.id,r.text);
        }
    }
    return 0;
}
