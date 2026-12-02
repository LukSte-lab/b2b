#!/usr/bin/env python3
"""Draw the home-screen icons. No third-party image library."""

import struct
import zlib
from pathlib import Path

INK = (37, 99, 235, 255)
CREAM = (255, 255, 255, 255)
LIME = (254, 240, 138, 255)
TEAL = (191, 219, 254, 255)


def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path: Path, size: int, paint) -> None:
    rows = bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            rows.extend(paint(x, y, size))
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(rows), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def inside_round(x, y, size, radius):
    if radius <= x < size - radius or radius <= y < size - radius:
        return 0 <= x < size and 0 <= y < size
    corners = (
        (radius, radius),
        (size - radius - 1, radius),
        (radius, size - radius - 1),
        (size - radius - 1, size - radius - 1),
    )
    for cx, cy in corners:
        if (x - cx) ** 2 + (y - cy) ** 2 <= radius**2:
            return True
    return False


# 5x7 bitmaps for B, 2
GLYPH = {
    "B": [
        "11110",
        "10001",
        "10001",
        "11110",
        "10001",
        "10001",
        "11110",
    ],
    "2": [
        "11111",
        "00001",
        "00001",
        "11111",
        "10000",
        "10000",
        "11111",
    ],
}


def paint(x, y, size, maskable=False, opaque=False):
    margin = int(size * (0.08 if maskable else 0))
    if not opaque and not maskable and not inside_round(x, y, size, int(size * 0.18)):
        return (0, 0, 0, 0)
    if (maskable or opaque) and margin and (x < margin or y < margin or x >= size - margin or y >= size - margin):
        return INK
    # sun
    cx, cy, r = int(size * 0.72), int(size * 0.30), int(size * 0.11)
    if (x - cx) ** 2 + (y - cy) ** 2 <= r**2:
        return LIME
    # two towers
    for left in (0.22, 0.40):
        x0, x1 = int(size * left), int(size * (left + 0.08))
        y0, y1 = int(size * 0.34), int(size * 0.62)
        if x0 <= x < x1 and y0 <= y < y1:
            return CREAM
    # ground
    if int(size * 0.60) <= y < int(size * 0.64) and int(size * 0.18) <= x < int(size * 0.82):
        return TEAL
    # wordmark
    scale = max(1, size // 64)
    origin_x = int(size * 0.22)
    origin_y = int(size * 0.70)
    letters = "B2B"
    cursor = origin_x
    for letter in letters:
        bitmap = GLYPH[letter]
        for row, bits in enumerate(bitmap):
            for col, bit in enumerate(bits):
                if bit == "1":
                    px0 = cursor + col * scale
                    py0 = origin_y + row * scale
                    if px0 <= x < px0 + scale and py0 <= y < py0 + scale:
                        return CREAM
        cursor += (5 + 1) * scale
    return INK


def main():
    out = Path("public/icons")
    out.mkdir(parents=True, exist_ok=True)
    write_png(out / "icon-192.png", 192, lambda x, y, s: paint(x, y, s))
    write_png(out / "icon-512.png", 512, lambda x, y, s: paint(x, y, s))
    write_png(out / "icon-512-maskable.png", 512, lambda x, y, s: paint(x, y, s, True))
    write_png(out / "apple-touch-icon.png", 180, lambda x, y, s: paint(x, y, s, opaque=True))


if __name__ == "__main__":
    main()
