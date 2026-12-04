#!/usr/bin/env python3
"""Bio-Planet Wi-Fi guard (root service): the kiosk is online only when someone
deliberately connects it, and never for long.

Rules (set by the store owner, 4 Dec 2026):
  1. 5 min after the backups have been sent, Wi-Fi goes off ("Rester connecté" cancels it)
  2. At most 15 min connected; a warning shows 2 min before; "Rester 15 min de plus"
  3. Never while backups are being sent
  4. Never while someone is logged in remotely (SSH); the 15 min count again after
  5. After a restart or power cut Wi-Fi stays off (saved networks don't auto-connect)

Writes /run/bioplanet/wifi-guard.json every few seconds for the kiosk banner.
Reads   /run/bioplanet/backup-status.json (written by bioplanet-backup)
        /run/bioplanet/wifi-request.json  (written by bioplanet-wifi when staff tap "stay")
"""
import json
import os
import re
import subprocess
import time

NMCLI = os.environ.get("BIOPLANET_TEST_NMCLI") or "/usr/bin/nmcli"
STATE_DIR = os.environ.get("BIOPLANET_RUN_DIR") or "/run/bioplanet"
GUARD = os.path.join(STATE_DIR, "wifi-guard.json")
REQUEST = os.path.join(STATE_DIR, "wifi-request.json")
BACKUP = os.path.join(STATE_DIR, "backup-status.json")
LIMIT = int(os.environ.get("BIOPLANET_WIFI_LIMIT", 15 * 60))
AFTER_SENT = int(os.environ.get("BIOPLANET_WIFI_AFTER_SENT", 5 * 60))
WARN = int(os.environ.get("BIOPLANET_WIFI_WARN", 120))
TICK = float(os.environ.get("BIOPLANET_GUARD_TICK", 3))


def nm(*args, timeout=15):
    try:
        p = subprocess.run([NMCLI, *args], capture_output=True, text=True, timeout=timeout)
        return p.returncode, p.stdout
    except Exception:
        return 1, ""


def fields(line):
    return [p.replace("\\:", ":").replace("\\\\", "\\") for p in re.split(r"(?<!\\):", line)]


def wifi_now():
    """(device, connected, ssid, signal)"""
    code, text = nm("-t", "-f", "DEVICE,TYPE,STATE", "device")
    dev, state = None, None
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 3 and f[1] == "wifi":
            dev, state = f[0], f[2]
            break
    if not dev or state != "connected":
        return dev, False, None, None
    code, text = nm("-t", "-f", "ACTIVE,SSID,SIGNAL", "device", "wifi", "list", "ifname", dev, "--rescan", "no")
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 3 and f[0] == "yes":
            return dev, True, f[1], int(f[2] or 0)
    return dev, True, None, None


def no_autoconnect():
    """Rule 5: saved Wi-Fi networks stay saved but never connect by themselves."""
    code, text = nm("-t", "-f", "NAME,TYPE,AUTOCONNECT", "connection", "show")
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 3 and f[1] in ("802-11-wireless", "wifi") and f[2] == "yes":
            nm("connection", "modify", "id", f[0], "connection.autoconnect", "no")


def ssh_active():
    try:
        p = subprocess.run(["ss", "-Htn", "state", "established", "( sport = :22 )"], capture_output=True, text=True, timeout=5)
        return bool(p.stdout.strip())
    except Exception:
        return False


def read_json(path):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return {}


def write_json(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def uptime():
    try:
        with open("/proc/uptime") as f:
            return float(f.read().split()[0])
    except Exception:
        return 9999


def main():
    os.makedirs(STATE_DIR, exist_ok=True)
    no_autoconnect()
    dev, connected, _, _ = wifi_now()
    if connected and uptime() < 180:
        # joined a saved network on its own while starting (before this rule existed)
        nm("device", "disconnect", dev)
    since = None          # when the current connection started
    limit_at = None       # 15-minute limit (moves with "stay" and SSH)
    stay_at = 0           # last "stay" tap
    last_request = 0
    last_auto_off = 0
    auto_off_reason = None
    was_ssh = False
    while True:
        now = time.time()
        dev, connected, ssid, signal = wifi_now()
        if connected and since is None:
            since, limit_at, stay_at = now, now + LIMIT, 0
            no_autoconnect()  # a network saved just now must not auto-connect at the next start
        if not connected:
            since = limit_at = None

        req = read_json(REQUEST)
        if req.get("at", 0) > last_request:
            last_request = req["at"]
            if connected and req.get("action") == "stay":
                stay_at = now
                limit_at = max(limit_at or now, now + LIMIT)

        ssh = connected and ssh_active()
        if ssh:
            limit_at = max(limit_at or now, now + LIMIT)  # counts again once SSH ends
        was_ssh = ssh

        backup = read_json(BACKUP)
        sending = backup.get("state") == "sending" and now - backup.get("at", 0) < 300
        sent_at = backup.get("at") if backup.get("state") == "sent" and since and backup.get("at", 0) >= since else None
        auto_off_at = sent_at + AFTER_SENT if sent_at and stay_at < sent_at else None

        deadline, reason = None, None
        if connected:
            deadline, reason = limit_at, "limit"
            if auto_off_at and auto_off_at < deadline:
                deadline, reason = auto_off_at, "sent"
            if now >= deadline and not sending and not ssh:
                nm("device", "disconnect", dev)
                last_auto_off, auto_off_reason = now, reason
                connected, ssid, signal, since, limit_at, deadline = False, None, None, None, None, None

        write_json(GUARD, {
            "now": now,
            "connected": connected,
            "ssid": ssid,
            "signal": signal,
            "since": since,
            "limitAt": limit_at,
            "autoOffAt": auto_off_at if connected else None,
            "deadline": deadline,
            "reason": reason,
            "warnBefore": WARN,
            "maintenance": bool(ssh),
            "lastAutoOff": last_auto_off,
            "lastAutoOffReason": auto_off_reason,
        })
        time.sleep(TICK)


if __name__ == "__main__":
    main()
