#!/usr/bin/env bash
# Bio-Planet — fresh Raspberry Pi 4 installer
#
#   curl -fsSL https://raw.githubusercontent.com/Aboloooo/Bio-Planet/main/deploy/pi/install.sh | sudo bash
#
# Works on Raspberry Pi OS Bookworm or Trixie (Lite or Desktop, 64-bit recommended).
# Safe to run again: every step is idempotent.
#
# What it does
#   1. Installs Apache + PHP and clones the app to /var/www/bio-planet
#   2. Turns the Pi into a kiosk: Chromium full screen on the touchscreen, no desktop,
#      started by systemd as soon as the web server answers (target: 6 s after kernel start)
#   3. Trims the boot (quiet boot, no splash, no wait-for-network, unused services off)
#   4. Sets up the nightly backup (00:00, works offline, pushed to GitHub when online)
#      and, if a backup exists, offers to restore it
set -euo pipefail

APP_REPO="${APP_REPO:-https://github.com/Aboloooo/Bio-Planet.git}"
APP_BRANCH="${APP_BRANCH:-main}"
APP_DIR="/var/www/bio-planet"
KIOSK_USER="kiosk"
TIMEZONE="${TIMEZONE:-Europe/Luxembourg}"
CONF_DIR="/etc/bioplanet"
BIN_DIR="/usr/local/bin"

say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*" >&2; }

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }

# Find the Pi boot partition files (Bookworm+ uses /boot/firmware)
BOOT_DIR=/boot/firmware; [ -f "$BOOT_DIR/config.txt" ] || BOOT_DIR=/boot

# ── 1. Packages ──────────────────────────────────────────────────────────────
say "Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  apache2 php libapache2-mod-php git curl ca-certificates openssh-client python3 \
  cage fonts-dejavu-core python3-pil
# Chromium package is "chromium" on Trixie, "chromium-browser" on Bookworm
if apt-cache show chromium >/dev/null 2>&1 && ! apt-cache show chromium-browser >/dev/null 2>&1; then
  apt-get install -y --no-install-recommends chromium
else
  apt-get install -y --no-install-recommends chromium-browser || apt-get install -y --no-install-recommends chromium
fi
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"

timedatectl set-timezone "$TIMEZONE" || warn "Could not set timezone"

# ── 2. App ───────────────────────────────────────────────────────────────────
say "Installing the app in $APP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  # Update to the newest version, keeping what the Pi wrote itself
  keep=$(mktemp -d)
  cp -a "$APP_DIR/missing_products_notes.txt" "$keep/" 2>/dev/null || true
  git -C "$APP_DIR" update-index --no-skip-worktree missing_products_notes.txt 2>/dev/null || true
  if [ -f "$APP_DIR/data.json" ] && ! git -C "$APP_DIR" diff --quiet HEAD -- data.json 2>/dev/null; then
    cp -a "$APP_DIR/data.json" "$keep/"   # product list edited on the Pi: keep it
  fi
  git -C "$APP_DIR" remote set-branches origin "$APP_BRANCH"
  git -C "$APP_DIR" fetch -q --depth 1 origin "$APP_BRANCH"
  git -C "$APP_DIR" checkout -q -f -B "$APP_BRANCH" FETCH_HEAD
  [ -f "$keep/missing_products_notes.txt" ] && cp -a "$keep/missing_products_notes.txt" "$APP_DIR/"
  if [ -f "$keep/data.json" ]; then
    cp -a "$keep/data.json" "$APP_DIR/"
    warn "data.json was edited on this Pi: kept the Pi's version"
  fi
  rm -rf "$keep"
  echo "App at $(git -C "$APP_DIR" log --oneline -1)"
else
  rm -rf "$APP_DIR"
  git clone --depth 1 --branch "$APP_BRANCH" "$APP_REPO" "$APP_DIR"
fi
# Files the PHP endpoints write to
mkdir -p "$APP_DIR/storage"
[ -f "$APP_DIR/storage/expiry_entries.json" ] || echo "[]" > "$APP_DIR/storage/expiry_entries.json"
chown -R www-data:www-data "$APP_DIR/storage"
chmod 750 "$APP_DIR/storage"
touch "$APP_DIR/missing_products_notes.txt"
chown www-data:www-data "$APP_DIR/missing_products_notes.txt"
# Keep `git pull` working although the app writes to this tracked file
git -C "$APP_DIR" update-index --skip-worktree missing_products_notes.txt || true

cat > /etc/apache2/sites-available/bio-planet.conf <<EOF
<VirtualHost *:80>
    DocumentRoot $APP_DIR
    DirectoryIndex index.php
    <Directory $APP_DIR>
        Options -Indexes +FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>
    <DirectoryMatch "^$APP_DIR/(\.git|deploy)">
        Require all denied
    </DirectoryMatch>
    # Scripts and styles change with every update: the kiosk must always check for a newer copy
    <IfModule mod_headers.c>
        <FilesMatch "\.(js|css|html)$">
            Header set Cache-Control "no-cache"
        </FilesMatch>
    </IfModule>
    # Photos and fonts rarely change: let the kiosk keep them in its cache
    <IfModule mod_expires.c>
        ExpiresActive On
        ExpiresByType image/jpeg "access plus 30 days"
        ExpiresByType image/png "access plus 30 days"
        ExpiresByType image/webp "access plus 30 days"
        ExpiresByType font/woff2 "access plus 1 year"
    </IfModule>
    ErrorLog \${APACHE_LOG_DIR}/bio-planet-error.log
    CustomLog \${APACHE_LOG_DIR}/bio-planet-access.log combined
</VirtualHost>
EOF
a2enmod -q expires headers >/dev/null 2>&1 || true
a2dissite -q 000-default >/dev/null 2>&1 || true
a2ensite -q bio-planet >/dev/null
systemctl enable apache2 >/dev/null
systemctl reload-or-restart apache2

# ── 3. Kiosk ─────────────────────────────────────────────────────────────────
say "Setting up the kiosk"
id "$KIOSK_USER" >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin "$KIOSK_USER"
usermod -aG video,render,input,audio "$KIOSK_USER"

mkdir -p "$CONF_DIR"
[ -f "$CONF_DIR/kiosk.conf" ] || cat > "$CONF_DIR/kiosk.conf" <<'EOF'
# Bio-Planet kiosk settings — edit, then: sudo systemctl restart bioplanet-kiosk
KIOSK_URL="http://localhost/kiosk.html"
# Earliest start, in seconds after the kernel started (0 = as soon as ready;
# the boot screen is shown until then)
KIOSK_START_AT=0
# Extra Chromium flags, e.g. "--force-device-scale-factor=1"
KIOSK_EXTRA_FLAGS=""
EOF

# kiosk.html adds the rotate / scale buttons around the app (older installs used "/")
sed -i 's|^KIOSK_URL="http://localhost/"$|KIOSK_URL="http://localhost/kiosk.html"|' "$CONF_DIR/kiosk.conf"
# The boot screen now covers the start: no fixed 6 s wait any more (older installs)
sed -i 's|^KIOSK_START_AT=6$|KIOSK_START_AT=0|' "$CONF_DIR/kiosk.conf"

cat > "$BIN_DIR/bioplanet-kiosk" <<EOF
#!/usr/bin/env bash
# Started by bioplanet-kiosk.service inside the cage compositor.
source $CONF_DIR/kiosk.conf
PROFILE="\$HOME/.config/bioplanet-chromium"
mkdir -p "\$PROFILE/Default"

# Wait for Apache (max 30 s), then for the start mark
for _ in \$(seq 1 60); do
  curl -fs -o /dev/null --max-time 1 "\$KIOSK_URL" && break
  sleep 0.5
done
up=\$(cut -d. -f1 /proc/uptime)
[ "\$up" -lt "\${KIOSK_START_AT:-0}" ] && sleep \$(( KIOSK_START_AT - up ))

# No "Chromium didn't shut down correctly" bar after a power cut
sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' \
  "\$PROFILE/Default/Preferences" 2>/dev/null || true

exec $CHROMIUM_BIN \\
  --kiosk "\$KIOSK_URL" \\
  --ozone-platform=wayland \\
  --user-data-dir="\$PROFILE" \\
  --no-first-run --noerrdialogs --disable-infobars \\
  --disable-session-crashed-bubble --disable-features=Translate,TranslateUI \\
  --overscroll-history-navigation=0 --disable-pinch \\
  --password-store=basic --check-for-update-interval=31536000 \\
  --touch-events=enabled \\
  --enable-gpu-rasterization --enable-zero-copy \\
  \$KIOSK_EXTRA_FLAGS
EOF
chmod 755 "$BIN_DIR/bioplanet-kiosk"

# Invisible pointer for the kiosk, for the screen system and the browser alike
# (many touchscreens also report as a mouse). The desktop mode keeps its own pointer.
CURSOR_DIR=/usr/local/share/bioplanet-cursors
python3 - "$CURSOR_DIR/default/cursors" <<'CURSORS'
import os, struct, sys
d = sys.argv[1]; os.makedirs(d, exist_ok=True)
size = 24  # 1x1 fully transparent Xcursor image
image = struct.pack("<9I", 36, 0xFFFD0002, size, 1, 1, 1, 0, 0, 0) + struct.pack("<I", 0)
data = b"Xcur" + struct.pack("<3I", 16, 0x10000, 1) + struct.pack("<3I", 0xFFFD0002, size, 28) + image
names = ["left_ptr", "default", "arrow", "top_left_arrow", "pointer", "hand1", "hand2", "text", "xterm",
         "watch", "wait", "progress", "left_ptr_watch", "crosshair", "move", "grab", "grabbing",
         "not-allowed", "all-scroll", "col-resize", "row-resize", "e-resize", "w-resize", "n-resize",
         "s-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize", "ew-resize", "ns-resize", "help"]
for n in names:
    open(os.path.join(d, n), "wb").write(data)
open(os.path.join(os.path.dirname(d), "index.theme"), "w").write("[Icon Theme]\nName=default\n")
CURSORS

cat > /etc/systemd/system/bioplanet-kiosk.service <<EOF
[Unit]
Description=Bio-Planet kiosk (Chromium in cage)
After=systemd-user-sessions.service plymouth-quit-wait.service apache2.service bioplanet-preload.service
Wants=apache2.service bioplanet-preload.service
Conflicts=getty@tty1.service
After=getty@tty1.service

[Service]
User=$KIOSK_USER
PAMName=login
TTYPath=/dev/tty1
TTYReset=yes
TTYVHangup=yes
StandardInput=tty
StandardOutput=journal
StandardError=journal
UtmpIdentifier=tty1
UtmpMode=user
Environment=XDG_SESSION_TYPE=wayland
Environment=XCURSOR_PATH=$CURSOR_DIR
Environment=XCURSOR_THEME=default
Environment=XCURSOR_SIZE=24
# Stop the boot screen's moving bar, then make sure console 1 (the kiosk's) is on
# screen: boot messages live on console 3
ExecStartPre=+-/bin/systemctl stop bioplanet-splash.service
ExecStartPre=+-$BIN_DIR/bioplanet-splash vt1
ExecStart=/usr/bin/cage -s -- $BIN_DIR/bioplanet-kiosk
Restart=always
RestartSec=2

[Install]
WantedBy=graphical.target
EOF

# The kiosk replaces the desktop: stop any display manager from grabbing the screen
for dm in lightdm gdm3 sddm greetd; do systemctl disable "$dm" >/dev/null 2>&1 || true; done
systemctl disable getty@tty1.service >/dev/null 2>&1 || true
systemctl set-default graphical.target >/dev/null
systemctl daemon-reload
systemctl enable bioplanet-kiosk.service >/dev/null

# Never blank the screen (Raspberry Pi OS setting + kernel console)
command -v raspi-config >/dev/null && raspi-config nonint do_blanking 1 >/dev/null 2>&1 || true
for f in /etc/xdg/autostart/*swayidle* /etc/xdg/autostart/*light-locker*; do
  [ -e "$f" ] && mv "$f" "$f.disabled-by-bioplanet"
done

# ── 4. Faster, quieter boot ──────────────────────────────────────────────────
say "Trimming the boot"
CMDLINE="$BOOT_DIR/cmdline.txt"
if [ -f "$CMDLINE" ]; then
  cp -n "$CMDLINE" "$CMDLINE.bioplanet.bak"
  line=$(tr -d '\n' < "$CMDLINE")
  line=$(echo "$line" | sed 's/ splash//g; s/ plymouth\.ignore-serial-consoles//g')
  # Boot messages go to a hidden console (tty3): nothing but the boot screen is shown
  line=$(echo "$line" | sed -E 's/(^| )console=tty1( |$)/\1console=tty3\2/')
  for opt in quiet loglevel=3 consoleblank=0 logo.nologo vt.global_cursor_default=0 \
             systemd.show_status=false rd.udev.log_level=3 udev.log_level=3; do
    key=${opt%%=*}
    k=$(printf '%s' "$key" | sed 's/\./\\./g')
    if echo "$line" | grep -qE "(^| )$k(=[^ ]*)?( |$)"; then
      line=$(echo "$line" | sed -E "s/(^| )$k(=[^ ]*)?( |$)/\1$opt\3/")
    else
      line="$line $opt"
    fi
  done
  echo "$line" > "$CMDLINE"
fi
CONFIG="$BOOT_DIR/config.txt"
if [ -f "$CONFIG" ] && ! grep -q "# bioplanet-kiosk" "$CONFIG"; then
  cp -n "$CONFIG" "$CONFIG.bioplanet.bak"
  printf '\n[all]\n# bioplanet-kiosk\ndisable_splash=1\nboot_delay=0\n' >> "$CONFIG"
fi
# Boot screen: the blue loading screen, drawn as soon as the system starts
mkdir -p /usr/local/share/bioplanet /var/lib/bioplanet
install -m 644 "$APP_DIR/deploy/pi/splash.png" /usr/local/share/bioplanet/splash.png
install -m 644 "$APP_DIR/deploy/pi/splash.json" /usr/local/share/bioplanet/splash.json
install -m 755 "$APP_DIR/deploy/pi/bioplanet-splash.py" "$BIN_DIR/bioplanet-splash"
install -m 755 "$APP_DIR/deploy/pi/bioplanet-preload.sh" "$BIN_DIR/bioplanet-preload"
for unit in bioplanet-splash.service bioplanet-splash-update.service bioplanet-splash-update.path \
            bioplanet-preload.service; do
  install -m 644 "$APP_DIR/deploy/pi/$unit" /etc/systemd/system/
done
systemctl daemon-reload
systemctl enable bioplanet-splash.service bioplanet-splash-update.path bioplanet-preload.service >/dev/null
"$BIN_DIR/bioplanet-splash" build || warn "Boot screen not prepared yet (it will be at the next boot)"

# Nothing at boot should wait for the network (backups and NTP catch up later)
for unit in NetworkManager-wait-online.service systemd-networkd-wait-online.service \
            plymouth-quit-wait.service ModemManager.service cups.service cups-browsed.service \
            triggerhappy.service avahi-daemon.service; do
  systemctl disable "$unit" >/dev/null 2>&1 || true
done
systemctl mask plymouth-start.service >/dev/null 2>&1 || true

# ── 5. Nightly backup ────────────────────────────────────────────────────────
say "Installing the nightly backup"
SRC="$APP_DIR/deploy/pi"
install -m 755 "$SRC/bioplanet-backup.sh"  "$BIN_DIR/bioplanet-backup"
install -m 755 "$SRC/bioplanet-restore.sh" "$BIN_DIR/bioplanet-restore"
install -m 755 "$SRC/bioplanet-mode.sh"    "$BIN_DIR/bioplanet-mode"

# Small copies of the product photos (the full photos are too heavy for smooth scrolling)
install -m 755 "$SRC/bioplanet-thumbs.py" "$BIN_DIR/bioplanet-thumbs"
"$BIN_DIR/bioplanet-thumbs" "$APP_DIR" || warn "Small photo copies not made; the app uses the full photos"

# Live state shared between the backup, the Wi-Fi guard and the kiosk banner
install -m 644 "$SRC/bioplanet-tmpfiles.conf" /etc/tmpfiles.d/bioplanet.conf
systemd-tmpfiles --create /etc/tmpfiles.d/bioplanet.conf

# Wi-Fi guard: automatic disconnection rules (5 min after sending, 15 min max,
# never while sending or during SSH, off after a restart)
install -m 755 "$SRC/bioplanet-wifi-guard.py" "$BIN_DIR/bioplanet-wifi-guard"
install -m 644 "$SRC/bioplanet-wifi-guard.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable bioplanet-wifi-guard.service >/dev/null
systemctl restart bioplanet-wifi-guard.service

# Wi-Fi from the kiosk screen: the web server may run this one helper as root
# (it accepts only status / scan / connect / disconnect and checks its input)
install -m 755 "$SRC/bioplanet-wifi.py" "$BIN_DIR/bioplanet-wifi"
SUDOERS=/etc/sudoers.d/bioplanet-wifi
printf 'www-data ALL=(root) NOPASSWD: %s\n' "$BIN_DIR/bioplanet-wifi" > "$SUDOERS.tmp"
chmod 440 "$SUDOERS.tmp"
if visudo -cf "$SUDOERS.tmp" >/dev/null; then mv "$SUDOERS.tmp" "$SUDOERS"; else rm -f "$SUDOERS.tmp"; warn "Wi-Fi rule not installed"; fi
if [ -f "$CONF_DIR/backup.conf" ]; then
  # Upgrade older settings: 14-day retention, always keep the 7 newest
  sed -i '/^# Snapshot folders older than/,/^RETENTION_DAYS=/d; /^RETENTION_DAYS=/d' "$CONF_DIR/backup.conf"
  grep -q '^KEEP_DAYS=' "$CONF_DIR/backup.conf" || printf '%s\n' \
    '# Delete snapshots older than KEEP_DAYS, but always keep the KEEP_MIN newest' \
    'KEEP_DAYS=14' 'KEEP_MIN=7' >> "$CONF_DIR/backup.conf"
else
  install -m 644 "$SRC/backup.conf" "$CONF_DIR/backup.conf"
fi
for unit in bioplanet-backup.service bioplanet-backup.timer \
            bioplanet-backup-push.service bioplanet-backup-push.timer; do
  install -m 644 "$SRC/$unit" /etc/systemd/system/
done
systemctl daemon-reload
systemctl enable --now bioplanet-backup.timer bioplanet-backup-push.timer >/dev/null
systemctl disable systemd-time-wait-sync.service >/dev/null 2>&1 || true

"$BIN_DIR/bioplanet-backup" --setup-key

if [ -t 0 ] || [ -r /dev/tty ]; then
  echo
  read -r -p "Added the key on GitHub? Press Enter to test the connection (or type 'skip'): " answer </dev/tty || answer=skip
  if [ "$answer" != "skip" ] && "$BIN_DIR/bioplanet-backup" --check; then
    if "$BIN_DIR/bioplanet-restore" --has-snapshot; then
      read -r -p "A backup exists on GitHub. Restore the latest one onto this Pi? [Y/n] " r </dev/tty || r=n
      [[ "$r" =~ ^[Nn] ]] || "$BIN_DIR/bioplanet-restore" --yes || warn "Restore failed"
    fi
    "$BIN_DIR/bioplanet-backup" && echo "First backup pushed."
  fi
fi

# The kiosk browser may still hold files from the previous version: clear its cache
KIOSK_RUNNING=0
systemctl is-active --quiet bioplanet-kiosk && KIOSK_RUNNING=1 && systemctl stop bioplanet-kiosk
rm -rf "/home/$KIOSK_USER/.config/bioplanet-chromium/Default/Cache" \
       "/home/$KIOSK_USER/.config/bioplanet-chromium/Default/Code Cache" \
       "/home/$KIOSK_USER/.config/bioplanet-chromium/Default/GPUCache" \
       "/home/$KIOSK_USER/.cache/bioplanet-chromium" 2>/dev/null || true
[ "$KIOSK_RUNNING" = 1 ] && systemctl start bioplanet-kiosk

say "Done"
cat <<EOF
  App:      $APP_DIR  (http://$(hostname -I 2>/dev/null | awk '{print $1}')/ from another device)
  Kiosk:    starts on boot — settings in $CONF_DIR/kiosk.conf
  Desktop:  sudo bioplanet-mode desktop   (until reboot; back: sudo bioplanet-mode kiosk)
  Backup:   every night at 00:00, also offline (pushed when back online)
            keeps 14 days, never fewer than the 7 newest
            run now:  sudo bioplanet-backup     state:  sudo bioplanet-backup --status
  Restore:  sudo bioplanet-restore            (latest)
            sudo bioplanet-restore 2026-12-01 (a given day)

  Reboot to start the kiosk:  sudo reboot
EOF
