#!/usr/bin/env bash
# Bio-Planet: read the kiosk's programs into memory during boot, while the boot
# screen is animating, so the browser opens quickly when the kiosk starts.
#
# Reads: the browser and the libraries it uses, cage, the app files and the
# browser profile. Nothing is changed; it only warms the system's file cache.
set -u
start=$(date +%s.%N)

files=()
add_dir() { [ -d "$1" ] && while IFS= read -r -d '' f; do files+=("$f"); done < <(find "$1" -xdev -type f -print0 2>/dev/null); }
add_libs() { [ -x "$1" ] && while read -r lib; do [ -f "$lib" ] && files+=("$lib"); done < <(ldd "$1" 2>/dev/null | awk '/=>/ {print $3}'); }

# Browser: the wrapper in /usr/bin starts the real program in /usr/lib/chromium*
for dir in /usr/lib/chromium /usr/lib/chromium-browser; do add_dir "$dir"; done
for bin in /usr/lib/chromium/chromium /usr/lib/chromium-browser/chromium-browser /usr/lib/chromium-browser/chromium; do
  add_libs "$bin"
done
add_libs /usr/bin/cage
files+=(/usr/bin/cage)

# The app and the browser profile (cache, settings)
add_dir /var/www/bio-planet/vendor
add_dir /var/www/bio-planet/fonts
add_dir /var/www/bio-planet/Images
add_dir /var/www/bio-planet/products/thumbs
for f in /var/www/bio-planet/*.php /var/www/bio-planet/*.html /var/www/bio-planet/*.css \
         /var/www/bio-planet/*.js /var/www/bio-planet/data.json; do
  [ -f "$f" ] && files+=("$f")
done
add_dir /home/kiosk/.config/bioplanet-chromium

# Read everything once (in big chunks); the data stays in memory for the kiosk
printf '%s\0' "${files[@]}" | xargs -0 -r -P 4 -n 64 cat > /dev/null 2>&1

end=$(date +%s.%N)
echo "[bioplanet-preload] ${#files[@]} files read in $(awk "BEGIN {printf \"%.1f\", $end - $start}") s"
