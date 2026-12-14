#!/usr/bin/env python3
"""Prepare Roboto Condensed SemiBold for the panel; preserve the existing European glyph coverage."""
from argparse import ArgumentParser

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont


def prepare(inter_path, roboto_path, output):
    with TTFont(inter_path) as variable, TTFont(roboto_path) as roboto:
        inter = instantiateVariableFont(variable, {"wght": 600}, updateFontNames=True)
        expected = roboto.getBestCmap()
        missing = expected.keys() - inter.getBestCmap().keys()
        source_glyphs = roboto.getGlyphSet()
        factor = inter["head"].unitsPerEm / roboto["head"].unitsPerEm
        order = list(inter.getGlyphOrder())
        for codepoint in sorted(missing):
            original = expected[codepoint]
            name = f"robotoFallback{codepoint:04X}"
            source = DecomposingRecordingPen(source_glyphs)
            source_glyphs[original].draw(source)
            pen = TTGlyphPen(None)
            source.replay(TransformPen(pen, (factor, 0, 0, factor, 0, 0)))
            inter["glyf"][name] = pen.glyph()
            inter["hmtx"][name] = tuple(round(value * factor) for value in roboto["hmtx"][original])
            order.append(name)
            for table in inter["cmap"].tables:
                if table.isUnicode():
                    table.cmap[codepoint] = name
        inter.setGlyphOrder(order)
        options = subset.Options()
        options.name_IDs = ["*"]
        compact = subset.Subsetter(options=options)
        compact.populate(unicodes=expected.keys())
        compact.subset(inter)
        assert expected.keys() <= inter.getBestCmap().keys()
        inter.save(output)
        header = inter["hhea"]
        print(f"Roboto Condensed SemiBold: {len(expected)} codepoints, {inter['head'].unitsPerEm} units per em, "
              f"line span {header.ascent - header.descent}.")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("inter_variable")
    parser.add_argument("previous_roboto")
    parser.add_argument("output")
    args = parser.parse_args()
    prepare(args.inter_variable, args.previous_roboto, args.output)
