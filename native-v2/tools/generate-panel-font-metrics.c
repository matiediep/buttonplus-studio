// cc -O2 -I native-v2/main native-v2/tools/generate-panel-font-metrics.c -o /tmp/panel-font-metrics
// /tmp/panel-font-metrics homey-app/settings/fonts/roboto_condensed_semibold.ttf homey-app/settings/fonts/roboto_semibold.ttf > homey-app/settings/panel-font-metrics.js
#include <stdio.h>
#include <stdlib.h>
#define STB_TRUETYPE_IMPLEMENTATION
#include "third_party/stb_truetype.h"

// Emits the metrics used for matching the panel's label wrapping in Studio.
static int print_metrics(const char *path) {
    static unsigned char data[256 * 1024];
    FILE *file = fopen(path, "rb");
    if (!file) return EXIT_FAILURE;
    const size_t size = fread(data, 1, sizeof(data), file);
    const int result = fclose(file);
    stbtt_fontinfo font;
    if (!size || size == sizeof(data) || result || !stbtt_InitFont(&font, data, 0)) return EXIT_FAILURE;

    int ascent, descent;
    stbtt_GetFontVMetrics(&font, &ascent, &descent, NULL);
    printf("span:%d,glyphs:{\n", ascent - descent);
    static unsigned codes[65536];
    unsigned count = 0;
    for (unsigned code = 32; code <= 0xffff; ++code) {
        const int glyph = stbtt_FindGlyphIndex(&font, code);
        if (!glyph) continue;
        int advance, left = 0, right = 0;
        stbtt_GetGlyphHMetrics(&font, glyph, &advance, NULL);
        stbtt_GetGlyphBox(&font, glyph, &left, NULL, &right, NULL);
        codes[count++] = code;
        printf(" %u:[%d,%d,%d],%s", code, advance, left, right, count % 8 ? "" : "\n");
    }
    puts("\n},positiveKern:{");
    unsigned pairs = 0;
    for (unsigned i = 0; i < count; ++i) {
        for (unsigned j = 0; j < count; ++j) {
            const int kern = stbtt_GetCodepointKernAdvance(&font, codes[i], codes[j]);
            if (kern > 0) printf(" %u:%d,%s", codes[i] * 65536u + codes[j], kern, ++pairs % 8 ? "" : "\n");
        }
    }
    fputs("\n}", stdout);
    return ferror(stdout) ? EXIT_FAILURE : EXIT_SUCCESS;
}

int main(int argc, char **argv) {
    if (argc != 3) return EXIT_FAILURE;
    fputs("/* Generated from Roboto Condensed SemiBold and Roboto SemiBold by native-v2/tools/generate-panel-font-metrics.c. */\n"
          "(function(root,metrics){\n"
          " if(typeof module==='object'&&module.exports)module.exports=metrics;\n"
          " else root.PanelFontMetrics=metrics;\n"
          "})(globalThis,{", stdout);
    if (print_metrics(argv[1]) != EXIT_SUCCESS) return EXIT_FAILURE;
    fputs(",roboto:{", stdout);
    if (print_metrics(argv[2]) != EXIT_SUCCESS) return EXIT_FAILURE;
    puts("}});");
    return ferror(stdout) ? EXIT_FAILURE : EXIT_SUCCESS;
}
