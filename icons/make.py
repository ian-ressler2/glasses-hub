# Draws the app icon (a pair of glasses) as PNG files, no extra libraries.
import pathlib, struct, zlib
here = pathlib.Path(__file__).parent

def inside(x, y, cx, cy, hw, hh, r):
    dx, dy = max(abs(x - cx) - (hw - r), 0), max(abs(y - cy) - (hh - r), 0)
    return dx * dx + dy * dy <= r * r

def pixel(x, y):
    for cx in (0.34, 0.66):
        if inside(x, y, cx, 0.52, 0.135, 0.10, 0.06):
            return (0, 0, 0) if inside(x, y, cx, 0.52, 0.095, 0.06, 0.035) else (255, 214, 10)
    if 0.46 < x < 0.54 and 0.465 < y < 0.505:
        return (255, 214, 10)
    return (0, 0, 0)

for size in (180, 192, 512):
    rows = b"".join(b"\0" + b"".join(bytes(pixel((i + .5) / size, (j + .5) / size)) for i in range(size)) for j in range(size))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")
    (here / f"icon-{size}.png").write_bytes(png)
