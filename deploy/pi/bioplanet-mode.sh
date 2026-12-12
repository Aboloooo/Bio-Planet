#!/usr/bin/env bash
# Switch the screen between the Bio-Planet kiosk and the Raspberry Pi desktop.
#
#   sudo bioplanet-mode desktop   leave the kiosk and open the desktop (until the next reboot)
#   sudo bioplanet-mode kiosk     close the desktop and go back to the kiosk
#   bioplanet-mode                show which mode is running
#
# After any reboot or power cut the Pi always starts as a kiosk.
set -euo pipefail

dm_unit() {
  for dm in lightdm gdm3 sddm greetd; do
    if systemctl cat "$dm.service" >/dev/null 2>&1; then echo "$dm.service"; return 0; fi
  done
  return 1
}

status() {
  if systemctl is-active --quiet bioplanet-kiosk 2>/dev/null; then echo "Mode: kiosk"
  elif DM=$(dm_unit) && systemctl is-active --quiet "$DM"; then echo "Mode: desktop ($DM)"
  else echo "Mode: none (screen not in use)"; fi
}

case "${1:-}" in
  "" | status) status; exit 0 ;;
  desktop|kiosk) ;;
  *) echo "Usage: sudo bioplanet-mode desktop|kiosk" >&2; exit 2 ;;
esac
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }

if [ "$1" = desktop ]; then
  DM=$(dm_unit) || {
    echo "No desktop is installed on this Pi (Raspberry Pi OS Lite)."
    echo "Use the 'Raspberry Pi OS (64-bit)' image with desktop instead of Lite to have one."
    exit 1
  }
  systemctl stop bioplanet-kiosk
  systemctl start "$DM"
  echo "Desktop started. It stays until the next reboot; back to the kiosk: sudo bioplanet-mode kiosk"
else
  if DM=$(dm_unit); then systemctl stop "$DM" || true; fi
  systemctl start bioplanet-kiosk
  echo "Kiosk started."
fi
