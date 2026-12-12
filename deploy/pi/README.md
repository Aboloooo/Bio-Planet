# Bio-Planet on a Raspberry Pi 4 (kiosk + nightly backup)

## 1. Prepare the SD card
Raspberry Pi Imager → **Raspberry Pi OS Lite (64-bit)** (Desktop also works, but Lite boots faster).
In the Imager settings: hostname `bioplanet`, a user, Wi-Fi, time zone *Europe/Luxembourg*, enable SSH.

## 2. Install (on the Pi, once)
```bash
curl -fsSL https://raw.githubusercontent.com/Aboloooo/Bio-Planet/main/deploy/pi/install.sh | sudo bash
```
Near the end it prints a **backup key**. On GitHub: *Bio-Planet-backup-repo → Settings → Deploy keys →
Add deploy key*, paste it, tick **Allow write access**, save, then press Enter on the Pi.
If the backup repo already holds a snapshot, the installer offers to restore it. Then `sudo reboot`.

## What you get
| | |
|---|---|
| App | `/var/www/bio-planet`, served by Apache + PHP on port 80 |
| Kiosk | Chromium full screen in `cage` (no desktop), opens as soon as the system is ready (the boot screen covers the start). Restarts itself if it crashes. Settings: `/etc/bioplanet/kiosk.conf` |
| Backup | Every night at **00:00** (or right after boot if the Pi was off) → `snapshots/YYYY-MM-DD/` in the backup repo |
| No internet | The snapshot is still taken and kept on the Pi (`/var/lib/bioplanet-backup`); it is pushed automatically within 15 min of the connection coming back |
| Retention | Snapshots older than **14 days** are deleted, but the **7 newest are always kept** (e.g. after a long power-off). Deleted ones stay in the Git history. Settings: `KEEP_DAYS` / `KEEP_MIN` in `/etc/bioplanet/backup.conf` |
| Restore | `sudo bioplanet-restore` (latest), `sudo bioplanet-restore 2026-12-01`, `sudo bioplanet-restore --list` |

## What is backed up
| File in snapshot | From the app | What |
|---|---|---|
| `data.json` | `data.json` | Product catalogue |
| `expiry_entries.json` | `storage/expiry_entries.json` | Expiry dates entered by staff |
| `missing_products_notes.txt` | `missing_products_notes.txt` | "Missing product" notes from staff |
| `manifest.json` | — | Date, app commit, counts, SHA-256 of each file (checked before a restore) |

Plain files, not a zip: readable on GitHub, and Git only stores what changed.
Product photos (`products/`) are in the app repo, so they are not copied again.

## Boot screen
From the moment the system starts, the screen shows the blue Bio-Planet loading screen
(logo, moving bar, "Démarrage…"), with the bar moving from the start; boot messages go to a
hidden console (tty3), so no text appears. When the browser opens it shows the same screen for
**at least 6 seconds**, then fades into the app. The boot image is turned the same way as the kiosk and is prepared again
automatically when the screen is turned around.
- While it is shown, the browser and the app are read into memory (`bioplanet-preload`), so
  the kiosk opens quickly; the loading screen stays until the app has fully loaded.
- Change the minimum time: `MIN_LOADING_MS` in `kiosk.html`.
- Only the first 3–5 s after power-on stay black: that is the Pi 4's own start-up.

## Wi-Fi (header, kiosk only)
Tap the Wi-Fi icon to see the networks in range, enter a password with the on-screen keyboard
and connect; waiting backups are sent right after connecting. Grey icon = not connected, which is
normal in the shop. **Infos techniques** (closed by default) shows the Pi's IP address.
Only the kiosk screen itself can change the Wi-Fi (`wifi.php` refuses other devices); the work is
done by `/usr/local/bin/bioplanet-wifi` through a sudo rule limited to that one program.

### Automatic disconnection (security) — `bioplanet-wifi-guard`
The kiosk is online only when someone connects it, and never for long:
1. **5 min after the backups are sent**, Wi-Fi turns off ("Rester connecté" cancels it).
2. **At most 15 min connected**; a warning shows 2 min before ("Rester 15 min de plus").
3. **Never while backups are being sent.**
4. **Never while someone is logged in by SSH**; the 15 min count again after logout.
5. **After a restart or power cut, Wi-Fi stays off**: saved networks never connect by themselves.
   To work on the Pi over SSH after a restart, first connect it from the Wi-Fi panel on the screen.

While connected, the Wi-Fi icon is orange and a banner under the header shows the state:
connected (time left), sending backups (percentage + moving bar), sent (countdown), failed,
15-minute warning, maintenance (SSH). Live state: `/run/bioplanet/wifi-guard.json` and
`/run/bioplanet/backup-status.json`, served to the kiosk by `kiosk_status.php`.

## Power icon (header, kiosk only)
| Icon | Meaning |
|---|---|
| Plug (blue) | Running on mains power, no battery found |
| Warning (orange) | Power supply too weak (Pi under-voltage): use the official 5.1 V / 3 A supply. Also shown as a message |
| Battery + % (blue) | Battery fitted, level in % |
| Battery + % + bolt (green) | Charging or full |
| Battery + % (red) | 20 % or less on battery; a message appears at 15 % and 5 % |

Tap the icon to see the status in words. It refreshes every 30 s.

**Adding a battery later** (UPS HAT): nothing to change in the app if either
- the HAT has a Linux driver: it appears in `/sys/class/power_supply/` (check with
  `ls /sys/class/power_supply/`), or
- the HAT's own tool writes this file at least every 5 minutes:
  ```json
  /run/bioplanet/power.json
  {"battery": {"percent": 84, "charging": true}, "external": true}
  ```
  (`external` = charger / mains connected). Tell Claude which HAT you bought and it can write that small script.

## Useful commands
```bash
sudo bioplanet-backup                          # back up now
sudo bioplanet-backup --status                 # last snapshot, how many wait to be pushed
systemctl list-timers bioplanet-backup.timer   # next run
journalctl -u bioplanet-backup -n 20           # last backup log
sudo systemctl restart bioplanet-kiosk         # reload the screen
systemd-analyze                                # boot time
```

## Notes
- **Clock**: the Pi has no clock battery. If it starts without internet, the date may be wrong until it
  reconnects; each `manifest.json` records `clockSynced` so such snapshots can be spotted.
- **Restore offline** works from the snapshots stored on the Pi.
- **Boot time**: the Pi 4 firmware alone takes ~3–5 s before Linux starts, so power-on to app is
  typically 15–20 s on Lite. `KIOSK_START_AT=6` is counted from kernel start.
- Works fully offline: jQuery (`vendor/`) and the fonts (`fonts/`) are stored with the app.
- The kiosk opens `kiosk.html`, which shows the app with two buttons in the header:
  **turn around** (flips between the two horizontal positions; the kiosk is always horizontal)
  and **display size** ("100 %" = 80 % zoom, range 70–150 %). The choice is saved in
  `storage/display.json`, so it survives reboots, browser resets and restores.
- The search bar opens the on-screen keyboard when tapped (the kiosk has no system keyboard).
- **Desktop for maintenance**: keyboard on the Pi → **Ctrl+Alt+F2** → log in → `sudo bioplanet-mode desktop`.
  The desktop stays until the next reboot; `sudo bioplanet-mode kiosk` (or a reboot) brings the kiosk back.
  Needs the Raspberry Pi OS image *with desktop* (Lite has none).
