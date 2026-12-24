#include "font_fit.h"
#include "pixel_geometry.h"
#include "text_scroll.h"
#include "clock_text.h"
#include <assert.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Checks that the PIN labels render at their requested sizes in the compact button groups.
static void check_pin_labels(const unsigned char *font) {
    font_mask mask;
    for (char digit='0';digit<='9';++digit) {
        const char text[]={digit,0};
        assert(font_fit_render_size(&mask,font,text,34,64,46)==0);
        assert(mask.pixel_height==46 && mask.ink.right<=34 && mask.ink.bottom<=64);
        font_mask_release(&mask);
    }
    const char *const clicks[]={"1×","2×"};
    for (unsigned i=0;i<2;++i) {
        assert(font_fit_render_size(&mask,font,clicks[i],27,40,23)==0);
        assert(mask.pixel_height==23 && mask.ink.right<=27 && mask.ink.bottom<=40);
        font_mask_release(&mask);
    }
}

static void check_left(const unsigned char *font, unsigned size) {
    font_mask centered, left;
    assert(font_fit_render_size(&centered, font, "640 W", 296, 36, size) == 0);
    assert(font_fit_render_size_left(&left, font, "640 W", 296, 36, size) == 0);
    assert(left.ink.left <= 8 && left.ink.left < centered.ink.left);
    assert(left.pixel_height == centered.pixel_height);
    assert(left.ink.top == centered.ink.top && left.ink.bottom == centered.ink.bottom);
    assert(left.ink.right - left.ink.left == centered.ink.right - centered.ink.left);
    font_mask_release(&left);
    font_mask_release(&centered);
}

static void check_scroll(const unsigned char *font) {
    font_mask still, current;
    const unsigned viewport=220, large=30;
    assert(font_fit_render_size(&still,font,"Radio 2",viewport,41,large)==0);
    assert(font_fit_render_scroll(&current,font,"Radio 2",viewport,41,large,FONT_ALIGN_CENTER)==0);
    assert(still.width==current.width && still.height==current.height);
    assert(!memcmp(still.alpha,current.alpha,still.width*still.height));
    assert(!text_scroll_offset(current.width,viewport,20000000));
    font_mask_release(&still);
    font_mask_release(&current);

    const char *title="NPO Radio 2 — Een bijzonder lange muziektitel die volledig passeert";
    assert(font_fit_render_scroll(&current,font,title,viewport,41,large,FONT_ALIGN_CENTER)==0);
    assert(current.pixel_height==large && current.width>viewport && current.ink.right>viewport);
    assert(text_scroll_offset(current.width,viewport,900000)==0);
    assert(text_scroll_offset(current.width,viewport,940000)==1);
    const int64_t end=(TEXT_SCROLL_PAUSE_MS+(current.width+TEXT_SCROLL_GAP)*TEXT_SCROLL_MS_PER_PIXEL)*1000;
    assert(text_scroll_offset(current.width,viewport,end)==0);
    assert(text_scroll_offset(current.width,viewport,end-40000)==current.width+TEXT_SCROLL_GAP-1);
    assert(text_scroll_alpha(&current,0,current.ink.top,current.width)==0);
    for (unsigned y=current.ink.top; y<current.ink.bottom; ++y)
        for (unsigned x=0; x<viewport; ++x)
            assert(text_scroll_alpha(&current,x,y,current.width+TEXT_SCROLL_GAP)==current.alpha[y*current.width+x]);
    font_mask_release(&current);

    char max_title[193];
    memset(max_title,'W',sizeof(max_title)-1);
    max_title[sizeof(max_title)-1]=0;
    assert(font_fit_render_scroll(&current,font,max_title,viewport,41,large,FONT_ALIGN_CENTER)==0);
    assert(current.width>viewport && current.ink.right<=current.width);
    font_mask_release(&current);
}

static void check_two_lines(const unsigned char *font) {
    font_mask label;
    assert(font_fit_render_two_lines(&label,font,"Draadloze schakelaar Zigbee 2 groepen",
                                     110,44,18,FONT_ALIGN_LEFT)==0);
    bool first=false,second=false;
    for(unsigned y=0;y<label.height;++y)for(unsigned x=0;x<label.width;++x) {
        if(!label.alpha[y*label.width+x])continue;
        if(y<22)first=true;
        else second=true;
    }
    assert(first && second && label.pixel_height>=14);
    assert(label.ink.right<=110 && label.ink.bottom<=44);
    font_mask_release(&label);
    assert(font_fit_render_two_lines(&label,font,"Gezinskamer-TV",150,44,18,FONT_ALIGN_LEFT)==0);
    assert(label.pixel_height==18 && label.ink.top>4 && label.ink.bottom<40);
    font_mask_release(&label);
    for (unsigned i=0;i<2;++i) {
        const char *names[]={"Onbeschikbaar","Batterij laag"};
        assert(font_fit_render_two_lines(&label,font,names[i],152,42,24,FONT_ALIGN_CENTER)==0);
        assert(label.pixel_height >= 20 && label.ink.top >= 10 && label.ink.bottom <= 32);
        assert(abs((int)label.ink.left - (152 - (int)label.ink.right)) <= 1);
        font_mask_release(&label);
    }
    assert(font_fit_render_two_lines(&label,font,"Draadloze schakelaar Zigbee 2 groepen",
                                     152,42,24,FONT_ALIGN_CENTER)==0);
    assert(label.ink.top<21 && label.ink.bottom>21 && label.pixel_height>=19);
    font_mask_release(&label);
    assert(font_fit_render_two_lines(&label,font,"Onbeschikbaar",126,37,22,FONT_ALIGN_CENTER)==0);
    assert(label.pixel_height>=19 && label.ink.top>=8 && label.ink.bottom<=30);
    font_mask_release(&label);
    const char *categories[]={"Nicht verfügbar", "Niveau de batterie faible", "Dispositivo no disponible"};
    for (unsigned i=0;i<sizeof(categories)/sizeof(*categories);++i) {
        assert(font_fit_render_two_lines(&label,font,categories[i],126,37,22,FONT_ALIGN_CENTER)==0);
        assert(label.ink.right<=126 && label.ink.bottom<=37);
        assert(label.ink.left<label.ink.right && label.ink.top<label.ink.bottom);
        font_mask_release(&label);
    }
}

static void check_button_label(const unsigned char *font, bool condensed) {
    const char *names[]={"Onbeschikbaar","Batterij laag"};
    font_mask label;
    if(condensed) {
        // Use the physical dismissal button's 152 × 34 text box and existing font size.
        assert(font_fit_render_size_aligned(&label,font,"Nooit meer",152,34,29,FONT_ALIGN_CENTER)==0);
        assert(label.pixel_height==29 && label.ink.right<152 && label.ink.bottom<=34);
        font_mask_release(&label);
    }

    for(unsigned i=0;i<2;++i) {
        assert(font_fit_render_button_label(&label,font,names[i],152,35,20,0,false)==0);
        assert(label.height==35 && label.ink.top<label.ink.bottom && label.ink.bottom<=17);
        for(unsigned pixel=152*17;pixel<152*35;++pixel)assert(label.alpha[pixel]==0);
        font_mask_release(&label);
    }
    for(unsigned i=0;condensed && i<2;++i) {
        assert(font_fit_render_button_label(&label,font,names[i],152,42,30,28,true)==0);
        assert(label.pixel_height==(i==0?25:28) && label.ink.top<label.ink.bottom);
        assert(label.ink.bottom<=(i==0?42:28));
        font_mask_release(&label);
    }
    assert(font_fit_render_button_label(&label,font,"Draadloze schakelaar Zigbee 2 groepen",152,35,20,0,false)==0);
    assert(label.height==35 && label.ink.top<17 && label.ink.bottom>17 && label.ink.bottom<=35);
    font_mask_release(&label);
}

// Confirms the same font size and baseline for single-line and wrapped incident labels.
static void check_incident_label(const unsigned char *font) {
    font_mask short_label, long_label;
    assert(font_fit_render_incident_label(&short_label,font,"Batterij laag",152,46,28,FONT_ALIGN_CENTER)==0);
    assert(font_fit_render_incident_label(&long_label,font,"Batterij laag verantwoordelijkheidswijziging",152,46,28,FONT_ALIGN_CENTER)==0);
    assert(short_label.pixel_height==28 && long_label.pixel_height==28);
    assert(short_label.ink.bottom<=23 && long_label.ink.bottom>23);
    assert(!memcmp(short_label.alpha,long_label.alpha,152*23));
    font_mask_release(&short_label);
    font_mask_release(&long_label);
    const char *accented="ÑñàÉé apparaatstatus";
    assert(font_fit_render_incident_label(&long_label,font,accented,122,36,18,FONT_ALIGN_CENTER)==0);
    assert(font_fit_render_incident_label(&short_label,font,accented,122,40,18,FONT_ALIGN_CENTER)==0);
    unsigned ink[2]={0};
    for(unsigned i=0;i<122*36;++i)ink[0]+=long_label.alpha[i];
    for(unsigned i=0;i<122*40;++i)ink[1]+=short_label.alpha[i];
    assert(ink[0]>0 && ink[0]==ink[1]);
    font_mask_release(&long_label);
    font_mask_release(&short_label);
}

static void check_clock(const unsigned char *font) {
    assert(clock_blink_phase(0) == 0);
    assert(clock_blink_phase(1999999) == 0);
    assert(clock_blink_phase(2000000) == 1);
    assert(clock_blink_phase(3999999) == 1);
    assert(clock_blink_phase(4000000) == 2);
    assert(!clock_separator_mask(""));
    assert(!clock_separator_mask("—"));
    assert(!clock_separator_mask("3:"));
    assert(!clock_separator_mask("3:6"));
    assert(!clock_separator_mask("13:60"));
    assert(!clock_separator_mask("12:34 kW"));
    assert(!clock_separator_mask("31.12.24"));
    assert(!clock_separator_mask("12.11.24"));
    assert(!clock_separator_mask("23:00 PM"));
    assert(clock_separator_mask("3:02") == (1u << 1));
    assert(clock_separator_mask("13.02") == (1u << 2));
    assert(clock_separator_mask("12:30:05") == ((1u << 2) | (1u << 5)));
    assert(clock_separator_mask("7:02\xe2\x80\xaf" "PM") == (1u << 1));
    const char *clocks[] = {"12:34", "12.34"};
    for (unsigned i=0; i<2; ++i) {
        font_mask visible, hidden;
        const char *clock = clocks[i];
        assert(font_fit_render_size_aligned(&visible,font,clock,160,80,0,FONT_ALIGN_CENTER)==0);
        assert(font_fit_render_clock(&hidden,font,clock,160,80,0,FONT_ALIGN_CENTER,clock_separator_mask(clock))==0);
        assert(visible.pixel_height==hidden.pixel_height);
        assert(!memcmp(&visible.ink,&hidden.ink,sizeof(font_rect)));
        unsigned removed = 0;
        for (unsigned y=0; y<80; ++y) for (unsigned x=0; x<160; ++x) {
            const unsigned pixel = y*160+x;
            if (visible.alpha[pixel] == hidden.alpha[pixel]) continue;
            assert(x>65 && x<95 && visible.alpha[pixel]>0 && hidden.alpha[pixel]==0);
            ++removed;
        }
        assert(removed);
        font_mask_release(&hidden);
        font_mask_release(&visible);
    }
}

static void check_sleep_clock(const unsigned char *font) {
    const char *text = "08:43";
    font_mask visible, hidden;
    assert(font_fit_render_size_aligned(&visible,font,text,128,44,32,FONT_ALIGN_CENTER)==0);
    assert(font_fit_render_clock(&hidden,font,text,128,44,32,FONT_ALIGN_CENTER,clock_separator_mask(text))==0);
    assert(!memcmp(&visible.ink,&hidden.ink,sizeof(font_rect)));
    unsigned removed = 0;
    for (unsigned y=0; y<44; ++y) for (unsigned x=0; x<128; ++x) {
        const unsigned pixel = y*128+x;
        if (visible.alpha[pixel] == hidden.alpha[pixel]) continue;
        assert(x>54 && x<74 && visible.alpha[pixel]>0 && hidden.alpha[pixel]==0);
        ++removed;
    }
    assert(removed);
    font_mask_release(&hidden);
    font_mask_release(&visible);
}

static void check_pixel_alignment(const unsigned char *font) {
    font_mask text;
    assert(font_fit_render_size(&text,font,"VERWARMING",152,22,20)==0);
    bool antialias=false;
    for (unsigned i=0; i<text.width*text.height; ++i) {
        assert(text.alpha[i]%17==0);
        antialias |= text.alpha[i]>0 && text.alpha[i]<255;
    }
    assert(antialias && text.ink.right<=152 && text.ink.bottom<=22);
    font_mask_release(&text);
    assert(pixel_center_offset(160,43)==58);
    assert(pixel_center_offset(42,45)==-2);
    assert(pixel_scaled_dimension(7,3,5)==4);
    assert(pixel_sample(0,5,3)==0 && pixel_sample(1,5,3)==2 && pixel_sample(2,5,3)==4);
    assert(pixel_sample(0,3,1)==1);
    for (unsigned i=0; i<80; ++i) assert(pixel_sample(i,80,80)==i);
}

static void check_small_letter_spacing(const unsigned char *font) {
    for (unsigned size = 16; size <= 22; size += 2) {
        unsigned previous_weighted=0, previous_sum=0, smallest=100, largest=0;
        for (unsigned i = 0; i < 8; ++i) {
            font_mask mask;
            // Isolate each i while retaining its position in the same text run.
            assert(font_fit_render_clock(&mask, font, "iiiiiiii", 100, 22, size,
                FONT_ALIGN_LEFT, 0xffu ^ (1u << i)) == 0);
            unsigned sum = 0, weighted = 0;
            for (unsigned y = 0; y < mask.height; ++y) for (unsigned x = 0; x < mask.width; ++x) {
                const unsigned alpha = mask.alpha[y * mask.width + x];
                sum += alpha;
                weighted += x * alpha;
            }
            assert(sum);
            if (i) {
                assert(sum==previous_sum && weighted>previous_weighted);
                const unsigned delta=weighted-previous_weighted;
                assert(delta%sum==0);
                const unsigned step=delta/sum;
                assert(step>=2);
                if (step < smallest) smallest = step;
                if (step > largest) largest = step;
            }
            previous_weighted=weighted;
            previous_sum=sum;
            font_mask_release(&mask);
        }
        assert(largest - smallest <= 1);
    }
}

static font_rect isolated_letter(const unsigned char *font, const char *text, unsigned size, unsigned index) {
    font_mask mask;
    assert(font_fit_render_clock(&mask, font, text, 175, 28, size, FONT_ALIGN_LEFT,
        UINT16_MAX ^ (1u << index)) == 0);
    const font_rect ink = mask.ink;
    font_mask_release(&mask);
    return ink;
}

static void check_condensed_label_spacing(const unsigned char *font) {
    const char *solar = "Zonnepanelen";
    const font_rect e = isolated_letter(font, solar, 22, 4);
    const font_rect p = isolated_letter(font, solar, 22, 5);
    const font_rect a = isolated_letter(font, solar, 22, 6);
    assert(p.left - e.right == 1 && a.left == p.right);

    const char *lighting = "Verlichting";
    const font_rect l = isolated_letter(font, lighting, 16, 3);
    const font_rect i = isolated_letter(font, lighting, 16, 4);
    const font_rect c = isolated_letter(font, lighting, 16, 5);
    assert(i.left - l.right == 1 && c.left == i.right);
}

// A descender must not move the common initial glyph, even across a live update.
static void check_row_baseline(const unsigned char *font) {
    font_mask a, b;
    for (unsigned mode=0; mode<4; ++mode) {
        const unsigned policy=(12<<5)|(2<<2)|mode;
        assert(font_fit_layout(&a,font,"HH",100,32,24,FONT_ALIGN_LEFT,policy)==0);
        assert(font_fit_layout(&b,font,"Hg",100,32,24,FONT_ALIGN_LEFT,policy)==0);
        assert(a.ink.top==b.ink.top && a.ink.bottom<b.ink.bottom);
        for(unsigned row=0;row<32;++row)
            assert(!memcmp(a.alpha+row*100,b.alpha+row*100,10));
        font_mask_release(&a);
        font_mask_release(&b);
    }
}

// Compare the entire fitted block for all nine placements on both font families.
static void check_vertical_alignment(const unsigned char *font) {
    for (unsigned lines=1; lines<=2; ++lines) {
        for (unsigned h=1; h<=3; ++h) {
            font_rect bounds[3];
            for (unsigned v=0; v<3; ++v) {
                font_mask block={0};
                assert(font_fit_layout(&block,font,lines==1?"Test":"Test\nTest",120,80,20,h|(v<<2),9)==0);
                bounds[v]=block.ink;
                font_mask_release(&block);
            }
            assert(bounds[1].left==bounds[2].left && bounds[0].right==bounds[1].right);
            assert(bounds[0].top-bounds[1].top==40-10*(int)lines);
            assert(bounds[2].bottom-bounds[0].bottom==40-10*(int)lines);
            assert(h==1 ? bounds[0].left<5 : h==2 ? bounds[0].left>30 && bounds[0].right<90 : bounds[0].right>115);
        }
    }
}

// Render the popup at both extremes of its text budget with the panel fonts.
static void check_popup_text(const unsigned char *font) {
    char long_text[89];
    memset(long_text, 'W', 88);
    long_text[88] = 0;
    font_mask brief, full;
    const unsigned policy=(12<<5)|2;
    assert(!font_fit_layout(&brief,font,"Welkom",296,216,64,FONT_ALIGN_CENTER,policy));
    assert(!font_fit_layout(&full,font,long_text,296,216,64,FONT_ALIGN_CENTER,policy));
    assert(brief.pixel_height>full.pixel_height && full.pixel_height>=12);
    assert(full.ink.bottom<=216 && full.ink.right<=296 && full.ink.bottom-full.ink.top>full.pixel_height);
    assert(brief.ink.top>60 && brief.ink.bottom<156);
    font_mask_release(&brief);
    font_mask_release(&full);
}

int main(int argc,char **argv) {
    assert(argc==3);FILE *f=fopen(argv[1],"rb");assert(f);
    fseek(f,0,SEEK_END);long n=ftell(f);rewind(f);unsigned char *font=malloc(n);assert(font);
    assert(fread(font,1,n,f)==(size_t)n);fclose(f);
    char text[97];memset(text,'i',96);text[96]=0;
    check_row_baseline(font);
    check_vertical_alignment(font);
    check_popup_text(font);
    font_mask mask={0};
    assert(font_fit_render_size(&mask,font,text,320,240,0)==0);
    assert(mask.alpha && mask.ink.right<=320 && mask.ink.bottom<=240);
    font_mask_release(&mask);
    assert(font_fit_render_size(&mask,font,"W",20,240,320)==0);
    assert(mask.alpha && mask.ink.right<=20 && mask.ink.bottom<=240);
    font_mask_release(&mask);
    // Explicit line breaks, overflow, Unicode and extreme live strings on all fonts.
    for(unsigned mode=0;mode<4;++mode) {
        const unsigned policy=(12<<5)|(2<<2)|mode;
        assert(font_fit_layout(&mask,font,"Één\nTwee",120,52,24,FONT_ALIGN_CENTER,policy)==0);
        if(mode==1 || mode==2)assert(mask.ink.bottom-mask.ink.top>24 && mask.pixel_height==24);
        assert(mask.ink.right<=120 && mask.ink.bottom<=52);
        font_mask_release(&mask);
        assert(font_fit_layout(&mask,font,"élève woonkamerverlichting 123456789",66,40,20,FONT_ALIGN_RIGHT,policy)==0);
        assert(mask.pixel_height==(mode==0||mode==2?12:20));
        assert(mask.ink.right<=66 && mask.ink.bottom<=40);
        font_mask_release(&mask);
    }
    char breaks[193];
    memset(breaks,'\n',192);breaks[192]=0;
    assert(font_fit_layout(&mask,font,breaks,3,240,1,FONT_ALIGN_LEFT,33)==0);
    font_mask_release(&mask);
    // Unsupported scalars occupy exactly one fallback glyph each.
    font_mask emoji, fallback;
    assert(!font_fit_render_size(&emoji,font,"A🎅🏻é",180,48,24));
    assert(!font_fit_render_size(&fallback,font,"A??é",180,48,24));
    assert(emoji.width == fallback.width && emoji.height == fallback.height);
    assert(!memcmp(emoji.alpha,fallback.alpha,emoji.width*emoji.height));
    font_mask_release(&emoji);
    font_mask_release(&fallback);
    check_pin_labels(font);
    check_left(font, 0);
    check_left(font, 27);
    check_scroll(font);
    font_mask baseline, hinted, large_before, large_after;
    assert(font_fit_render_size_left(&baseline, font, "Woonkamer", 106, 26, 16) == 0);
    assert(font_fit_render_size(&large_before, font, "640 W", 296, 36, 27) == 0);
    f = fopen(argv[2], "rb");
    assert(f);
    fseek(f, 0, SEEK_END);
    const size_t hint_size = ftell(f);
    rewind(f);
    unsigned char *hint_data = malloc(hint_size);
    assert(hint_data && fread(hint_data, 1, hint_size, f) == hint_size);
    fclose(f);
    font_fit_use_hints(font, hint_data, hint_size);
    check_row_baseline(font);
    check_vertical_alignment(font);
    check_popup_text(font);
    assert(font_fit_render_size_left(&hinted, font, "Woonkamer", 106, 26, 16) == 0);
    assert(hinted.pixel_height == baseline.pixel_height && hinted.ink.left == baseline.ink.left);
    assert(memcmp(baseline.alpha, hinted.alpha, 106 * 26));
    for (unsigned i = 0; i < hinted.width * hinted.height; ++i)
        assert(hinted.alpha[i] % 17 == 0);
    assert(hinted.peak_bytes < baseline.peak_bytes);
    assert(font_fit_render_size(&large_after, font, "640 W", 296, 36, 27) == 0);
    assert(!memcmp(large_before.alpha, large_after.alpha, 296 * 36));
    assert(font_fit_render_left(&mask, font, "21,6 °C", 48, 16, 20) == 0);
    assert(mask.ink.right <= 46 && mask.ink.bottom <= 14);
    font_mask_release(&mask);
    font_mask_release(&baseline);
    font_mask_release(&hinted);
    font_mask_release(&large_before);
    font_mask_release(&large_after);
    check_left(font, 16);
    check_small_letter_spacing(font);
    if (strstr(argv[1], "inter_tight_semibold.ttf")) check_condensed_label_spacing(font);
    check_pixel_alignment(font);
    check_clock(font);
    check_two_lines(font);
    const bool condensed=strstr(argv[1],"inter_tight_semibold.ttf")!=NULL;
    check_button_label(font,condensed);
    if(condensed)check_incident_label(font);
    check_sleep_clock(font);
    font_fit_use_hints(NULL, NULL, 0);
    free(hint_data);
    free(font);
    puts("Main font: sizing, clipping, alignment, small-text hinting and unchanged large text: OK");
}
