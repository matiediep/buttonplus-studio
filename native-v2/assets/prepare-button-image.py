"""Convert an image to the Button+ RGB565 asset format."""
import argparse
from pathlib import Path
import re
from struct import pack
import sys

from PIL import Image


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path)
parser.add_argument("name", nargs="?", help="Asset name to use in the button layout")
parser.add_argument("--mqtt", action="store_true", help="Write dimensions and RGB565 pixels to stdout")
args = parser.parse_args()
if not args.mqtt and not re.fullmatch(r"[a-z][a-z0-9_]*", args.name or ""):
    parser.error("Use a name with a lowercase initial letter, digits and underscores.")
with Image.open(args.source) as source:
    image = source.convert("RGB")
    image.thumbnail((160, 80 if args.mqtt else 160), Image.Resampling.LANCZOS)
rotated = image.transpose(Image.Transpose.ROTATE_270)
pixels = iter(rotated.tobytes())
rgb565 = b"".join(pack(">H", ((red >> 3) << 11) | ((green >> 2) << 5) | (blue >> 3))
                  for red, green, blue in zip(pixels, pixels, pixels))
if args.mqtt:
    sys.stdout.buffer.write(bytes(image.size) + rgb565)
else:
    target = Path(__file__).with_name(args.name + ".rgb565")
    with target.open("xb") as output:
        output.write(rgb565)
    print(f"BUTTON_IMAGE({args.name}, {image.width}, {image.height})")
