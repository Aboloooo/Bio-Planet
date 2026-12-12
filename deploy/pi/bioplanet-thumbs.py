#!/usr/bin/env python3
"""Bio-Planet: small copies of the product photos, so the kiosk stays smooth.

    bioplanet-thumbs [APP_DIR]     (default /var/www/bio-planet)

Writes products/thumbs/<name> (max 400 px, for the product cards) and
products/medium/<name> (max 900 px, for the product popup). Only photos that are
new or changed are processed; the originals are never modified.
"""
import os
import sys

from PIL import Image, ImageOps

APP = sys.argv[1] if len(sys.argv) > 1 else "/var/www/bio-planet"
SRC = os.path.join(APP, "products")
SIZES = {"thumbs": 400, "medium": 900}
EXT = (".jpg", ".jpeg", ".png", ".webp")


def main():
    made = 0
    for sub in SIZES:
        os.makedirs(os.path.join(SRC, sub), exist_ok=True)
    for name in sorted(os.listdir(SRC)):
        src = os.path.join(SRC, name)
        if not os.path.isfile(src) or not name.lower().endswith(EXT):
            continue
        for sub, size in SIZES.items():
            dst = os.path.join(SRC, sub, name)
            if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
                continue
            try:
                with Image.open(src) as im:
                    im = ImageOps.exif_transpose(im)
                    im.thumbnail((size, size), Image.LANCZOS)
                    fmt = "PNG" if name.lower().endswith(".png") else "WEBP" if name.lower().endswith(".webp") else "JPEG"
                    if fmt == "JPEG" and im.mode not in ("RGB", "L"):
                        im = im.convert("RGB")
                    tmp = dst + ".tmp"
                    im.save(tmp, fmt, **({"quality": 82, "optimize": True, "progressive": True} if fmt == "JPEG" else {"optimize": True}))
                    os.replace(tmp, dst)
                    made += 1
            except Exception as error:  # a broken photo must not stop the others
                print("skip %s (%s): %s" % (name, sub, error), file=sys.stderr)
    print("[bioplanet-thumbs] %d small copies written" % made)


if __name__ == "__main__":
    main()
