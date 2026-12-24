"""Read only the requested tile from Studio's offline v1 library."""
from pathlib import Path


def emoji_reply(header):
    """Return a bounded reply for a supported design and library version."""
    if len(header) != 15 or not any(header[:4]) or header[12] != 1:
        return None
    tile = int.from_bytes(header[13:15], "little")
    if not 1 <= tile <= 3963:
        return None
    with Path(__file__).with_name("emoji-v1.bin").open("rb") as atlas:
        atlas.seek(64745 + (tile - 1) * 560)
        data = atlas.read(560)
        return header + data if len(data) == 560 else None
