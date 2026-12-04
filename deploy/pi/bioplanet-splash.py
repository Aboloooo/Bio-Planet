#!/usr/bin/env python3
"""Bio-Planet boot screen.

    bioplanet-splash build   prepare the image for this screen (size, colour format, rotation)
    bioplanet-splash show    bring console 1 to the front and draw the image (very early at boot)
    bioplanet-splash vt1     bring console 1 to the front (the kiosk runs there)

Boot messages go to console 3 (console=tty3) so they stay hidden; console 1 must be
the one on screen, for this image and for the kiosk.

The image (splash.png, the blue loading screen) is turned the same way as the kiosk
(storage/display.json) so it is never shown sideways, and centred on the logo blue.
"""
import json
import os
import struct
import sys
import time

FB = "/sys/class/graphics/fb0"
DEV = "/dev/fb0"
SRC = "/usr/local/share/bioplanet/splash.png"
OUT = "/var/lib/bioplanet/splash.raw"
META = "/var/lib/bioplanet/splash.meta"
DISPLAY = "/var/www/bio-planet/storage/display.json"
BLUE = (50, 86, 164)  # logo background #3256A4


def read(name):
    with open(os.path.join(FB, name)) as f:
        return f.read().strip()


def fb_info():
    vw, vh = (int(v) for v in read("virtual_size").split(","))
    w, h = vw, vh
    try:  # visible mode, e.g. "U:800x1280p-60"
        mode = read("modes").splitlines()[0].split(":")[1].split("p")[0].split("i")[0]
        w, h = (int(v) for v in mode.split("x"))
    except Exception:
        pass
    bpp = int(read("bits_per_pixel"))
    stride = int(read("stride")) if os.path.exists(os.path.join(FB, "stride")) else vw * bpp // 8
    return w, h, bpp, stride


def meta_string(info):
    return "%d,%d,%d,%d" % info


def rotation(w, h):
    allowed = [0, 180] if w >= h else [90, 270]  # kiosk is always horizontal
    try:
        with open(DISPLAY) as f:
            r = int(json.load(f).get("rotation", -1))
    except Exception:
        r = -1
    return r if r in allowed else allowed[0]


def build():
    from PIL import Image

    w, h, bpp, stride = info = fb_info()
    r = rotation(w, h)
    lw, lh = (h, w) if r in (90, 270) else (w, h)
    canvas = Image.new("RGB", (lw, lh), BLUE)
    src = Image.open(SRC).convert("RGB")
    k = min(lw / src.width, lh / src.height)
    src = src.resize((max(1, round(src.width * k)), max(1, round(src.height * k))), Image.LANCZOS)
    canvas.paste(src, ((lw - src.width) // 2, (lh - src.height) // 2))
    img = canvas.rotate(-r, expand=True)  # same direction as the kiosk's CSS rotation
    if img.size != (w, h):
        img = img.resize((w, h))

    if bpp == 32:
        rows = img.tobytes("raw", "BGRX")
        row_bytes = w * 4
    elif bpp == 16:
        try:
            import numpy as np
            a = np.asarray(img, dtype=np.uint16)
            px = ((a[..., 0] >> 3) << 11) | ((a[..., 1] >> 2) << 5) | (a[..., 2] >> 3)
            rows = px.astype("<u2").tobytes()
        except ImportError:
            data = img.tobytes()
            rows = b"".join(
                struct.pack("<H", ((data[i] >> 3) << 11) | ((data[i + 1] >> 2) << 5) | (data[i + 2] >> 3))
                for i in range(0, len(data), 3))
        row_bytes = w * 2
    else:
        sys.exit("unsupported colour depth: %d bits" % bpp)

    pad = b"\0" * max(0, stride - row_bytes)
    raw = b"".join(rows[y * row_bytes:(y + 1) * row_bytes] + pad for y in range(h)) if pad else rows
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "wb") as f:
        f.write(raw)
    os.replace(tmp, OUT)
    with open(META, "w") as f:
        f.write(meta_string(info) + "\n")
    print("splash ready: %dx%d, %d bit, rotation %d" % (w, h, bpp, r))


def vt1():
    """Make console 1 the one shown on screen (VT_ACTIVATE + VT_WAITACTIVE)."""
    import fcntl
    try:
        fd = os.open("/dev/tty0", os.O_RDWR | os.O_NOCTTY)
    except OSError:
        return
    try:
        fcntl.ioctl(fd, 0x5606, 1)
        fcntl.ioctl(fd, 0x5607, 1)
    except OSError:
        pass
    finally:
        os.close(fd)


def show():
    vt1()
    for _ in range(100):  # the screen driver can take a moment to appear
        if os.path.exists(DEV) and os.path.exists(os.path.join(FB, "virtual_size")):
            break
        time.sleep(0.05)
    else:
        return
    try:
        with open(os.path.join(FB, "..", "fbcon", "cursor_blink"), "w") as f:
            f.write("0")
    except OSError:
        pass
    try:
        current = meta_string(fb_info())
        with open(META) as f:
            ready = f.read().strip() == current
    except OSError:
        ready = False
    if not ready:
        build()
    with open(OUT, "rb") as src, open(DEV, "wb") as dev:
        dev.write(src.read())


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "build":
        build()
    elif cmd == "show":
        show()
    elif cmd == "vt1":
        vt1()
    else:
        sys.exit("usage: bioplanet-splash build|show|vt1")
