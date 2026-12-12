#!/usr/bin/env python3
"""Bio-Planet Wi-Fi helper (runs as root through a narrow sudo rule for www-data).

    bioplanet-wifi status              current connection, IP address, device name (JSON)
    bioplanet-wifi scan                networks in range (JSON)
    bioplanet-wifi connect <ssid>      connect; the password, if any, is read from stdin
    bioplanet-wifi disconnect          disconnect Wi-Fi (until reconnected or rebooted)
    bioplanet-wifi stay                "Rester connecté": tells the Wi-Fi guard to wait 15 min more
    bioplanet-wifi push                send the waiting backups now ("Réessayer")

Everything it receives is checked here: the web page can only ask for these four
actions, with a valid network name and password.
"""
import json
import os
import re
import socket
import subprocess
import sys

NMCLI = os.environ.get("BIOPLANET_TEST_NMCLI") or "/usr/bin/nmcli"  # sudo resets the environment


def out(data, code=0):
    print(json.dumps(data, ensure_ascii=False))
    sys.exit(code)


def nm(*args, stdin=None, timeout=20):
    p = subprocess.run([NMCLI, *args], input=stdin, capture_output=True, text=True, timeout=timeout)
    return p.returncode, p.stdout, p.stderr


def fields(line):
    """Split an `nmcli -t` line: ':' separates fields, '\\:' is a literal colon."""
    parts = re.split(r"(?<!\\):", line)
    return [p.replace("\\:", ":").replace("\\\\", "\\") for p in parts]


def wifi_device():
    code, text, _ = nm("-t", "-f", "DEVICE,TYPE,STATE", "device")
    if code != 0:
        return None, None
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 3 and f[1] == "wifi":
            return f[0], f[2]
    return None, None


def saved_wifi():
    """Names of saved Wi-Fi connections (they can reconnect without a password)."""
    code, text, _ = nm("-t", "-f", "NAME,TYPE", "connection", "show")
    names = set()
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 2 and f[1] in ("802-11-wireless", "wifi"):
            names.add(f[0])
    return names


def ip_address(dev):
    try:
        p = subprocess.run(["ip", "-4", "-o", "addr", "show", "dev", dev], capture_output=True, text=True, timeout=5)
        m = re.search(r"inet (\d+\.\d+\.\d+\.\d+)", p.stdout)
        return m.group(1) if m else None
    except Exception:
        return None


def status():
    dev, state = wifi_device()
    if not dev:
        out({"available": False})
    ssid, signal = None, None
    code, text, _ = nm("-t", "-f", "ACTIVE,SSID,SIGNAL", "device", "wifi", "list", "ifname", dev, "--rescan", "no")
    for line in text.splitlines():
        f = fields(line)
        if len(f) >= 3 and f[0] == "yes":
            ssid, signal = f[1], int(f[2] or 0)
    st = "connected" if state == "connected" and ssid else "connecting" if state and state.startswith("connecting") else "disconnected"
    out({
        "available": state != "unavailable",
        "state": st,
        "ssid": ssid,
        "signal": signal,
        "ip": ip_address(dev),
        "hostname": socket.gethostname(),
    })


def scan():
    dev, state = wifi_device()
    if not dev:
        out({"available": False, "networks": []})
    subprocess.run([NMCLI, "radio", "wifi", "on"], capture_output=True, timeout=10)
    code, text, err = nm("-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list", "ifname", dev, "--rescan", "yes", timeout=30)
    if code != 0:
        out({"available": True, "networks": [], "error": "scan_failed"})
    saved = saved_wifi()
    best = {}
    for line in text.splitlines():
        f = fields(line)
        if len(f) < 4 or not f[1]:
            continue  # hidden networks have no name
        ssid, signal, security = f[1], int(f[2] or 0), f[3].strip()
        item = {"ssid": ssid, "signal": signal, "secure": security not in ("", "--"), "inUse": f[0] == "*", "saved": ssid in saved}
        if ssid not in best or signal > best[ssid]["signal"]:
            best[ssid] = item
    nets = sorted(best.values(), key=lambda n: (not n["inUse"], -n["signal"]))
    out({"available": True, "networks": nets[:30]})


def valid_ssid(ssid):
    return 0 < len(ssid.encode("utf-8")) <= 32 and not any(ord(c) < 32 or ord(c) == 127 for c in ssid)


def connect(ssid):
    if not valid_ssid(ssid):
        out({"success": False, "error": "invalid_network"}, 2)
    password = sys.stdin.readline().rstrip("\n") if not sys.stdin.isatty() else ""
    if password and not (8 <= len(password) <= 63 and all(32 <= ord(c) < 127 for c in password)):
        out({"success": False, "error": "wrong_password"})
    dev, _ = wifi_device()
    if not dev:
        out({"success": False, "error": "no_wifi"})
    subprocess.run([NMCLI, "radio", "wifi", "on"], capture_output=True, timeout=10)

    if not password and ssid in saved_wifi():
        code, text, err = nm("--wait", "30", "connection", "up", "id", ssid, "ifname", dev, timeout=45)
    else:
        before = saved_wifi()
        args = ["--wait", "30", "device", "wifi", "connect", ssid, "ifname", dev]
        if password:
            args += ["password", password]
        code, text, err = nm(*args, timeout=45)
        if code != 0:
            # don't keep a half-made profile with a wrong password
            for name in saved_wifi() - before:
                nm("connection", "delete", "id", name)
    if code == 0:
        # rule 5: this network stays saved but must not connect by itself at the next start
        c2, active = nm("-t", "-f", "NAME,DEVICE", "connection", "show", "--active")
        for line in active.splitlines():
            f = fields(line)
            if len(f) >= 2 and f[1] == dev:
                nm("connection", "modify", "id", f[0], "connection.autoconnect", "no")
        # send the backups waiting on the Pi now, instead of at the next 15-minute check
        subprocess.run(["systemctl", "start", "--no-block", "bioplanet-backup-push.service"], capture_output=True)
        out({"success": True})
    msg = (text + err).lower()
    if "secrets were required" in msg or "802-11-wireless-security" in msg or "password" in msg or "psk" in msg:
        out({"success": False, "error": "wrong_password"})
    if "no network with ssid" in msg or "not found" in msg:
        out({"success": False, "error": "not_found"})
    out({"success": False, "error": "failed"})


RUN_DIR = os.environ.get("BIOPLANET_RUN_DIR") or "/run/bioplanet"


def stay():
    import time
    os.makedirs(RUN_DIR, exist_ok=True)
    path = os.path.join(RUN_DIR, "wifi-request.json")
    with open(path + ".tmp", "w") as f:
        json.dump({"action": "stay", "at": time.time()}, f)
    os.replace(path + ".tmp", path)
    out({"success": True})


def push():
    subprocess.run(["systemctl", "start", "--no-block", "bioplanet-backup-push.service"], capture_output=True)
    out({"success": True})


def disconnect():
    dev, _ = wifi_device()
    if dev:
        nm("device", "disconnect", dev)
    out({"success": True})


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "status" and len(sys.argv) == 2:
        status()
    elif cmd == "scan" and len(sys.argv) == 2:
        scan()
    elif cmd == "connect" and len(sys.argv) == 3:
        connect(sys.argv[2])
    elif cmd == "disconnect" and len(sys.argv) == 2:
        disconnect()
    elif cmd == "stay" and len(sys.argv) == 2:
        stay()
    elif cmd == "push" and len(sys.argv) == 2:
        push()
    out({"success": False, "error": "usage"}, 2)
