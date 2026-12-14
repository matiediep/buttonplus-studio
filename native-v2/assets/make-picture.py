"""Build a bright, asymmetric landscape in ST7789V native RGB565 byte order."""
from pathlib import Path
import math
import struct

WIDTH, HEIGHT = 320, 240
pixels = bytearray()
for y in range(HEIGHT):
    for x in range(WIDTH):
        ridge = 163 - 79 * max(0, 1 - abs(x - 108) / 116)
        distant = 173 - 70 * max(0, 1 - abs(x - 244) / 103)
        if x < 5 or x >= WIDTH - 5 or y < 5 or y >= HEIGHT - 5:
            color = (255, 255, 255)
        elif (x - 236) ** 2 + (y - 57) ** 2 < 32 ** 2:
            color = (255, 235, 35)
        elif y > 181 + 6 * math.sin(x / 22):
            color = (65, 216, 100)
        elif y > ridge:
            color = (235, 76, 57) if y > ridge + 24 else (255, 230, 215)
        elif y > distant:
            color = (150, 87, 235)
        else:
            color = (30, 128 + y // 5, 255)
        r, g, b = color
        pixels += struct.pack(">H", ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3))
# Rotate the logical landscape clockwise into the native portrait raster.
native = bytearray()
for x in range(WIDTH):
    for y in range(HEIGHT - 1, -1, -1):
        pixel = (y * WIDTH + x) * 2
        native += pixels[pixel:pixel + 2]
Path(__file__).with_name("landscape.rgb565").write_bytes(native)
