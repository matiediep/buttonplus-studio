#!/usr/bin/env python3
"""Losslessly pack BPH1 atlases for firmware (u32 LE length + zlib stream)."""
from pathlib import Path
import struct
import zlib
for name in ('roboto_small', 'roboto_condensed_small'):
    source = Path(__file__).resolve().parents[1] / 'assets' / (name + '.hints')
    data = source.read_bytes()
    assert data[:4] == b'BPH1'
    packed = zlib.compress(data, 9)
    assert zlib.decompress(packed) == data
    source.with_suffix('.hints_z').write_bytes(struct.pack('<I', len(data)) + packed)
