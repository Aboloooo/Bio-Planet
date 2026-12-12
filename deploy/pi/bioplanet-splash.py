#!/usr/bin/env python3
"""Bio-Planet boot screen.

    bioplanet-splash build   prepare the image for this screen (size, colour format, rotation)
    bioplanet-splash show    bring console 1 to the front, draw the image and animate its bar
                             (very early at boot; stopped when the kiosk starts, max 90 s)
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
SRC_INFO = "/usr/local/share/bioplanet/splash.json"   # where the bar is in splash.png
FRAMES = "/var/lib/bioplanet/splash.frames"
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


def to_pixels(img, bpp):
    """Image -> framebuffer bytes (rows packed, no padding), and bytes per row."""
    w = img.width
    if bpp == 32:
        return img.tobytes("raw", "BGRX"), w * 4
    if bpp == 16:
        try:
            import numpy as np
            a = np.asarray(img, dtype=np.uint16)
            px = ((a[..., 0] >> 3) << 11) | ((a[..., 1] >> 2) << 5) | (a[..., 2] >> 3)
            return px.astype("<u2").tobytes(), w * 2
        except ImportError:
            data = img.tobytes()
            return b"".join(
                struct.pack("<H", ((data[i] >> 3) << 11) | ((data[i + 1] >> 2) << 5) | (data[i + 2] >> 3))
                for i in range(0, len(data), 3)), w * 2
    sys.exit("unsupported colour depth: %d bits" % bpp)


def build_frames(canvas, k, ox, oy, r, w, h, bpp):
    """Moving-bar animation: the bar area only, one small image per frame, already
    turned and converted, so the boot animation is just copying bytes."""
    from PIL import Image, ImageDraw

    try:
        with open(SRC_INFO) as f:
            info = json.load(f)
    except OSError:
        return
    bx, by, bw, bh = info["bar"]
    lw, lh = canvas.size
    # bar area on the (unturned) screen, with a small margin for smoothing
    x0 = max(0, int(ox + bx * k) - 2)
    y0 = max(0, int(oy + by * k) - 2)
    x1 = min(lw, int(ox + (bx + bw) * k + 0.999) + 2)
    y1 = min(lh, int(oy + (by + bh) * k + 0.999) + 2)
    base = canvas.crop((x0, y0, x1, y1))
    S = 4  # draw 4x larger, then shrink: smooth rounded ends
    tx, ty, tw, th = (ox + bx * k - x0) * S, (oy + by * k - y0) * S, bw * k * S, bh * k * S
    seg = tw * info.get("segment", 0.38)
    period = info.get("period", 1.3)
    fps = 60  # the screen's own refresh rate
    count = max(1, int(round(period * fps)))
    frames = []
    for i in range(count):
        t = i / count
        e = t * t * (3 - 2 * t)  # ease-in-out, like the browser's bar
        sx = -seg + e * (tw + seg)  # from just left of the track to just right of it
        big = base.resize((base.width * S, base.height * S))
        bar = Image.new("RGB", (int(tw) + 1, int(th) + 1), tuple(info["track"]))
        d = ImageDraw.Draw(bar)
        d.rounded_rectangle((sx, 0, sx + seg, th), radius=th / 2, fill=tuple(info["fill"]))
        mask = Image.new("L", bar.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, tw, th), radius=th / 2, fill=255)
        big.paste(bar, (int(tx), int(ty)), mask)
        frame = big.resize(base.size, Image.LANCZOS).rotate(-r, expand=True)
        frames.append(to_pixels(frame, bpp)[0])
    # where the bar area lands on the real (turned) screen
    fw, fh = (y1 - y0, x1 - x0) if r in (90, 270) else (x1 - x0, y1 - y0)
    fx, fy = {0: (x0, y0), 90: (lh - y1, x0), 180: (lw - x1, lh - y1), 270: (y0, lw - x1)}[r]
    header = json.dumps({"x": fx, "y": fy, "w": fw, "h": fh, "bpp": bpp, "count": count, "fps": fps}).encode()
    tmp = FRAMES + ".tmp"
    with open(tmp, "wb") as f:
        f.write(struct.pack("<I", len(header)) + header + b"".join(frames))
    os.replace(tmp, FRAMES)


def animate(limit=90):
    """Redraw the moving bar until stopped (the kiosk stops this service) or `limit` s."""
    try:
        with open(FRAMES, "rb") as f:
            n = struct.unpack("<I", f.read(4))[0]
            h = json.loads(f.read(n))
            data = f.read()
    except (OSError, ValueError):
        return
    import mmap

    stride = fb_info()[3]
    px = h["bpp"] // 8
    row = h["w"] * px
    size = row * h["h"]
    count, fps = h["count"], h["fps"]
    frames = [data[i * size:(i + 1) * size] for i in range(count)]
    # where each row of the bar area starts in screen memory
    offsets = [(h["y"] + y) * stride + h["x"] * px for y in range(h["h"])]
    fd = os.open(DEV, os.O_RDWR)
    try:
        length = offsets[-1] + row
        try:
            fb = mmap.mmap(fd, length, mmap.MAP_SHARED, mmap.PROT_WRITE | mmap.PROT_READ)
        except (OSError, ValueError):
            fb = None  # fall back to plain writes
        start = time.monotonic()
        end = start + limit
        last = -1
        while True:
            now = time.monotonic()
            if now >= end:
                break
            # pick the frame from the clock: steady speed even when the Pi is busy booting
            i = int((now - start) * fps) % count
            if i != last:
                frame = frames[i]
                for y, off in enumerate(offsets):
                    chunk = frame[y * row:(y + 1) * row]
                    if fb is not None:
                        fb[off:off + row] = chunk
                    else:
                        os.pwrite(fd, chunk, off)
                last = i
            next_tick = start + (int((now - start) * fps) + 1) / fps
            time.sleep(max(0.0, next_tick - time.monotonic()))
        if fb is not None:
            fb.close()
    finally:
        os.close(fd)


def build():
    from PIL import Image

    w, h, bpp, stride = info = fb_info()
    r = rotation(w, h)
    lw, lh = (h, w) if r in (90, 270) else (w, h)
    canvas = Image.new("RGB", (lw, lh), BLUE)
    src = Image.open(SRC).convert("RGB")
    k = min(lw / src.width, lh / src.height)
    src = src.resize((max(1, round(src.width * k)), max(1, round(src.height * k))), Image.LANCZOS)
    ox, oy = (lw - src.width) // 2, (lh - src.height) // 2
    canvas.paste(src, (ox, oy))
    img = canvas.rotate(-r, expand=True)  # same direction as the kiosk's CSS rotation
    if img.size != (w, h):
        img = img.resize((w, h))

    rows, row_bytes = to_pixels(img, bpp)
    pad = b"\0" * max(0, stride - row_bytes)
    raw = b"".join(rows[y * row_bytes:(y + 1) * row_bytes] + pad for y in range(h)) if pad else rows
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "wb") as f:
        f.write(raw)
    os.replace(tmp, OUT)
    build_frames(canvas, k, ox, oy, r, w, h, bpp)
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
    animate()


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
