// Build with: cc generate-font-hints.c $(pkg-config --cflags --libs freetype2) -o generate-font-hints
// Usage: ./generate-font-hints assets/inter_text_semibold.ttf assets/inter_text_small.hints
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ft2build.h>
#include FT_FREETYPE_H
#include FT_TRUETYPE_TABLES_H

enum { FIRST_SIZE = 8, LAST_SIZE = 22 };

static void put_le(FILE *file, uint32_t value, unsigned bytes) {
    for (unsigned i = 0; i < bytes; ++i) fputc((value >> (8 * i)) & 255, file);
}

static unsigned coverage(const FT_Bitmap *bitmap, unsigned position) {
    const unsigned y = position / bitmap->width, x = position % bitmap->width;
    return (bitmap->buffer[y * bitmap->pitch + x] + 8) / 17;
}

int main(int argc, char **argv) {
    if (argc != 3) return EXIT_FAILURE;
    FT_Library library;
    FT_Face face;
    if (FT_Init_FreeType(&library) || FT_New_Face(library, argv[1], 0, &face)) return EXIT_FAILURE;
    const TT_HoriHeader *metrics = FT_Get_Sfnt_Table(face, ft_sfnt_hhea);
    if (!metrics || face->num_glyphs < 1 || face->num_glyphs > UINT16_MAX) return EXIT_FAILURE;
    const unsigned glyphs = face->num_glyphs;
    const unsigned count = glyphs * (LAST_SIZE - FIRST_SIZE + 1);
    uint8_t *selected = calloc(glyphs, sizeof(*selected));
    uint32_t *offsets = calloc(count, sizeof(*offsets));
    FILE *file = fopen(argv[2], "wb");
    if (!selected || !offsets || !file) return EXIT_FAILURE;
    // European text and common punctuation, units and symbols. Other glyphs
    // continue to render from the same TrueType file on the panel.
    for (unsigned ch = 0x20; ch <= 0x24f; ++ch) selected[FT_Get_Char_Index(face, ch)] = 1;
    for (unsigned ch = 0x2000; ch <= 0x22ff; ++ch) selected[FT_Get_Char_Index(face, ch)] = 1;

    fwrite("BPH1", 1, 4, file);
    fputc(FIRST_SIZE, file);
    fputc(LAST_SIZE, file);
    put_le(file, glyphs, 2);
    for (unsigned i = 0; i < count; ++i) put_le(file, 0, 4);
    const long data_start = ftell(file);
    const unsigned span = metrics->Ascender - metrics->Descender;
    unsigned previous_em_size = 0;
    for (unsigned size = FIRST_SIZE; size <= LAST_SIZE; ++size) {
        // Match stb_truetype's line height, which includes ascenders and descenders.
        const unsigned em_size = (size * face->units_per_EM + span / 2) / span;
        uint32_t *row = offsets + (size - FIRST_SIZE) * glyphs;
        if (em_size == previous_em_size) {
            memcpy(row, row - glyphs, glyphs * sizeof(*row));
            continue;
        }
        previous_em_size = em_size;
        if (FT_Set_Pixel_Sizes(face, 0, em_size)) return EXIT_FAILURE;
        for (unsigned glyph = 0; glyph < glyphs; ++glyph) {
            if (!selected[glyph]) {
                row[glyph] = UINT32_MAX;
                continue;
            }
            if (FT_Load_Glyph(face, glyph, FT_LOAD_RENDER | FT_LOAD_TARGET_NORMAL |
                              FT_LOAD_FORCE_AUTOHINT | FT_LOAD_NO_BITMAP)) return EXIT_FAILURE;
            const FT_GlyphSlot slot = face->glyph;
            const FT_Bitmap *bitmap = &slot->bitmap;
            if (slot->bitmap_left < -128 || slot->bitmap_left > 127 ||
                slot->bitmap_top < -127 || slot->bitmap_top > 128 ||
                bitmap->width > 255 || bitmap->rows > 255 || bitmap->pitch < 0 ||
                (bitmap->width && bitmap->pixel_mode != FT_PIXEL_MODE_GRAY)) return EXIT_FAILURE;
            row[glyph] = ftell(file) - data_start;
            fputc((uint8_t)slot->bitmap_left, file);
            fputc((uint8_t)-slot->bitmap_top, file);
            fputc(bitmap->width, file);
            fputc(bitmap->rows, file);
            const unsigned pixels = bitmap->width * bitmap->rows;
            for (unsigned i = 0; i < pixels; i += 2)
                fputc((coverage(bitmap, i) << 4) | (i+1 < pixels ? coverage(bitmap, i+1) : 0), file);
        }
    }
    if (fseek(file, 8, SEEK_SET)) return EXIT_FAILURE;
    for (unsigned i = 0; i < count; ++i) put_le(file, offsets[i], 4);
    free(selected);
    free(offsets);
    FT_Done_Face(face);
    FT_Done_FreeType(library);
    const int error = ferror(file);
    return fclose(file) || error ? EXIT_FAILURE : EXIT_SUCCESS;
}
