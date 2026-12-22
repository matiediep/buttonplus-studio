#!/usr/bin/env python3
"""Generate offline glyph outlines for imported SVG text from our bundled font."""
from pathlib import Path
import json
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

root = Path(__file__).resolve().parents[2]
font = TTFont(root / 'homey-app/settings/fonts/inter_text_semibold.ttf')
glyphs = font.getGlyphSet()
result = {}
for code, name in sorted(font.getBestCmap().items()):
    if code < 32:
        continue
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
    result[chr(code)] = [font['hmtx'][name][0], pen.getCommands()]
data = {'family': 'Inter SemiBold', 'units': font['head'].unitsPerEm, 'glyphs': result}
source = "/* Generated from bundled Inter SemiBold (OFL-1.1); native-v2/tools/generate-icon-text.py. */\n(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StudioIconFont=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){return " + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';});\n'
(root / 'homey-app/settings/custom-icon-font.js').write_text(source)
print(f'{len(result)} glyphs, {len(source.encode())} bytes')
