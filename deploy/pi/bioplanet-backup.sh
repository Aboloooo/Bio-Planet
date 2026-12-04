#!/usr/bin/env bash
# Bio-Planet nightly backup → GitHub (Aboloooo/Bio-Planet-backup-repo)
#
#   sudo bioplanet-backup                take a snapshot now (works offline) and push it
#   sudo bioplanet-backup --push-pending push snapshots taken while offline (run every 15 min)
#   sudo bioplanet-backup --status       last snapshot, snapshots waiting to be pushed
#   sudo bioplanet-backup --setup-key    create the deploy key and print it
#   sudo bioplanet-backup --check        test that GitHub accepts the key
#
# Offline: the snapshot is always taken and committed in the local copy of the backup
# repo (/var/lib/bioplanet-backup). It is pushed automatically once the Pi is online.
#
# Retention: snapshots older than KEEP_DAYS (14) are deleted, but the KEEP_MIN (7)
# newest are always kept, whatever their age.
#
# Snapshot layout in the backup repo:
#   snapshots/YYYY-MM-DD/
#     data.json                    product catalogue
#     expiry_entries.json          tracked expiry dates (staff input)
#     missing_products_notes.txt   "missing product" notes (staff input)
#     manifest.json                date, app version, counts, SHA-256 of each file
#   LATEST                         date of the newest snapshot
set -euo pipefail

source /etc/bioplanet/backup.conf
KEEP_DAYS="${KEEP_DAYS:-14}"
KEEP_MIN="${KEEP_MIN:-7}"
SSH_HOST_ALIAS="github-bioplanet-backup"
REMOTE="${BACKUP_REMOTE/github.com/$SSH_HOST_ALIAS}"
export GIT_SSH_COMMAND="ssh -F /root/.ssh/config -o ConnectTimeout=10"

log() { echo "[bioplanet-backup] $*"; }

# Progress for the kiosk banner (read by kiosk_status.php and the Wi-Fi guard)
STATUS_DIR="${BIOPLANET_RUN_DIR:-/run/bioplanet}"
bstatus() { # state percent pending
  mkdir -p "$STATUS_DIR" 2>/dev/null || return 0
  printf '{"state":"%s","percent":%s,"pending":%s,"at":%s}\n' "$1" "$2" "${3:-0}" "$(date +%s)" > "$STATUS_DIR/backup-status.json.tmp" 2>/dev/null \
    && chmod 644 "$STATUS_DIR/backup-status.json.tmp" && mv "$STATUS_DIR/backup-status.json.tmp" "$STATUS_DIR/backup-status.json"
  return 0
}
die() { echo "[bioplanet-backup] ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run with sudo"

setup_key() {
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  [ -f "$BACKUP_KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "bioplanet-pi-$(hostname)" -f "$BACKUP_KEY"
  touch /root/.ssh/config
  if ! grep -q "Host $SSH_HOST_ALIAS" /root/.ssh/config; then
    cat >> /root/.ssh/config <<EOF

Host $SSH_HOST_ALIAS
    HostName github.com
    User git
    IdentityFile $BACKUP_KEY
    IdentitiesOnly yes
    StrictHostKeyChecking accept-new
EOF
  fi
  chmod 600 /root/.ssh/config
  cat <<EOF

────────────────────────────────────────────────────────────────────────────
 Backup key for GitHub. Add it ONCE:
   github.com/Aboloooo/Bio-Planet-backup-repo → Settings → Deploy keys →
   Add deploy key → paste the line below → tick "Allow write access" → Add key

$(cat "$BACKUP_KEY.pub")
────────────────────────────────────────────────────────────────────────────
EOF
}

online() { timeout 20 git ls-remote -q "$REMOTE" HEAD >/dev/null 2>&1; }

check() {
  if online; then log "GitHub connection OK"
  else die "GitHub not reachable or key refused (deploy key with write access?)"; fi
}

git_b() { git -C "$BACKUP_REPO_DIR" "$@"; }

ensure_repo() {
  if [ ! -d "$BACKUP_REPO_DIR/.git" ]; then
    # First run ever: clone if we can, otherwise start an empty local repo and
    # join it to GitHub's history once online.
    if online; then
      git clone -q --branch "$BACKUP_BRANCH" "$REMOTE" "$BACKUP_REPO_DIR"
    else
      git init -q -b "$BACKUP_BRANCH" "$BACKUP_REPO_DIR"
      git_b remote add origin "$REMOTE"
      log "offline: started a local backup copy, it will be joined to GitHub later"
    fi
  fi
  git_b remote set-url origin "$REMOTE"
  git_b config user.name  "Bio-Planet Pi ($(hostname))"
  git_b config user.email "bioplanet-pi@localhost"
}

# Bring the local copy up to date with GitHub, keeping local (unpushed) snapshots.
sync_down() {
  timeout 60 git -C "$BACKUP_REPO_DIR" fetch -q origin "$BACKUP_BRANCH" 2>/dev/null || return 1
  if ! git_b rev-parse -q --verify HEAD >/dev/null; then
    git_b reset -q --hard "origin/$BACKUP_BRANCH"; return 0
  fi
  git_b merge-base --is-ancestor "origin/$BACKUP_BRANCH" HEAD && return 0
  if [ "$(git_b rev-list --count "origin/$BACKUP_BRANCH..HEAD")" -eq 0 ]; then
    git_b reset -q --hard "origin/$BACKUP_BRANCH"
  elif git_b merge-base "origin/$BACKUP_BRANCH" HEAD >/dev/null 2>&1; then
    git_b rebase -q -X theirs "origin/$BACKUP_BRANCH" >/dev/null 2>&1 \
      || { git_b rebase --abort 2>/dev/null || true; git_b merge -q -X ours --no-edit "origin/$BACKUP_BRANCH" >/dev/null; }
  else
    # Local repo was started offline: put local snapshots on top of GitHub's history
    git_b merge -q -X ours --no-edit --allow-unrelated-histories "origin/$BACKUP_BRANCH" >/dev/null
  fi
}

pending() {
  if git_b rev-parse -q --verify "origin/$BACKUP_BRANCH" >/dev/null; then
    git_b rev-list --count "origin/$BACKUP_BRANCH..HEAD"
  else
    git_b rev-list --count HEAD 2>/dev/null || echo 0
  fi
}

push_with_progress() { # pending-count; shows 40..95 % while git writes
  local n=$1
  timeout 120 git -C "$BACKUP_REPO_DIR" push --progress origin "HEAD:$BACKUP_BRANCH" 2>&1 \
    | tr '\r' '\n' | while IFS= read -r line; do
        p=$(printf '%s' "$line" | grep -o '[0-9]\{1,3\}%' | head -1 | tr -d '%')
        [ -n "$p" ] || continue
        case "$line" in
          *"Compressing objects"*) bstatus sending $((20 + p / 5)) "$n" ;;
          *"Writing objects"*)     bstatus sending $((40 + p * 55 / 100)) "$n" ;;
        esac
      done
}

push_pending() {
  local n
  n=$(pending)
  [ "$n" -gt 0 ] || return 0
  bstatus sending 5 "$n"
  # Right after a Wi-Fi connection the network can need a few seconds: keep trying for 45 s
  local tries=0
  until sync_down; do
    tries=$((tries + 1))
    if [ "$tries" -ge 9 ]; then
      bstatus failed 0 "$n"
      log "offline: $n backup(s) waiting on the Pi, will retry automatically"; return 1
    fi
    sleep 5
  done
  n=$(pending)
  [ "$n" -gt 0 ] || return 0
  bstatus sending 15 "$n"
  for attempt in 1 2 3; do
    if push_with_progress "$n"; then
      git_b fetch -q origin "$BACKUP_BRANCH" 2>/dev/null || true
      bstatus sent 100 "$n"
      log "pushed $n backup(s) to GitHub"; return 0
    fi
    sleep $((attempt * 10))
    sync_down || true
  done
  bstatus failed 0 "$n"
  log "push failed: $n backup(s) waiting on the Pi, will retry automatically"; return 1
}

valid_json() { python3 -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$1" 2>/dev/null; }

snapshot() {
  local date dest tmp synced
  date=$(date +%F)
  dest="$BACKUP_REPO_DIR/snapshots/$date"
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' RETURN

  # Copy first, check, then move into place (the app writes its files atomically)
  cp "$APP_DIR/data.json" "$tmp/data.json"
  if [ -f "$APP_DIR/storage/expiry_entries.json" ]; then
    cp "$APP_DIR/storage/expiry_entries.json" "$tmp/expiry_entries.json"
  else
    echo "[]" > "$tmp/expiry_entries.json"
  fi
  if [ -f "$APP_DIR/missing_products_notes.txt" ]; then
    cp "$APP_DIR/missing_products_notes.txt" "$tmp/missing_products_notes.txt"
  else
    : > "$tmp/missing_products_notes.txt"
  fi
  valid_json "$tmp/data.json"           || die "data.json is not valid JSON — backup skipped"
  valid_json "$tmp/expiry_entries.json" || die "expiry_entries.json is not valid JSON — backup skipped"

  # No clock battery on the Pi: record whether the time came from the network
  synced=$(timedatectl show -p NTPSynchronized --value 2>/dev/null || echo unknown)

  local app_commit
  app_commit=$(git -C "$APP_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)
  python3 - "$tmp" "$date" "$app_commit" "$(hostname)" "$synced" <<'PY'
import hashlib, json, os, sys, datetime
d, date, commit, host, synced = sys.argv[1:6]
def sha(p): return hashlib.sha256(open(os.path.join(d, p), "rb").read()).hexdigest()
products = json.load(open(os.path.join(d, "data.json"), encoding="utf-8"))
entries  = json.load(open(os.path.join(d, "expiry_entries.json"), encoding="utf-8"))
notes    = [l for l in open(os.path.join(d, "missing_products_notes.txt"), encoding="utf-8", errors="replace") if l.strip()]
entries  = entries if isinstance(entries, list) else []
active   = [e for e in entries if isinstance(e, dict) and not e.get("removed")]
manifest = {
    "format": "bioplanet-backup/2",
    "date": date,
    "createdAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "clockSynced": synced == "yes",
    "host": host,
    "appCommit": commit,
    "counts": {
        "products": len(products),
        "productsWithoutId": sum(1 for p in products if str(p.get("id")) == "#"),
        "expiryEntries": len(entries),
        "expiryEntriesActive": len(active),
        "expiryEntriesToCollect": sum(1 for e in active if not e.get("collected")),
        "missingProductNotes": len(notes),
    },
    "files": {f: {"sha256": sha(f), "bytes": os.path.getsize(os.path.join(d, f)), "restoreTo": t}
              for f, t in [("data.json", "data.json"),
                           ("expiry_entries.json", "storage/expiry_entries.json"),
                           ("missing_products_notes.txt", "missing_products_notes.txt")]},
}
json.dump(manifest, open(os.path.join(d, "manifest.json"), "w", encoding="utf-8"), indent=2, ensure_ascii=False)
open(os.path.join(d, "summary"), "w").write(
    f'{manifest["counts"]["products"]} products, {manifest["counts"]["expiryEntriesActive"]} tracked dates, '
    f'{manifest["counts"]["missingProductNotes"]} notes')
PY

  rm -rf "$dest"; mkdir -p "$dest"
  cp "$tmp"/data.json "$tmp"/expiry_entries.json "$tmp"/missing_products_notes.txt "$tmp"/manifest.json "$dest/"
  SUMMARY=$(cat "$tmp/summary")
  DATE="$date"
}

# Keep: everything from the last KEEP_DAYS days, and always the KEEP_MIN newest.
prune() {
  local cutoff i=0 name
  cutoff=$(date -d "-${KEEP_DAYS} days" +%F)
  while read -r name; do
    i=$((i + 1))
    if [ "$i" -gt "$KEEP_MIN" ] && [[ "$name" < "$cutoff" ]]; then
      rm -rf "${BACKUP_REPO_DIR:?}/snapshots/$name"
      log "deleted $name (older than $KEEP_DAYS days)"
    fi
  done < <(find "$BACKUP_REPO_DIR/snapshots" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' -printf '%f\n' 2>/dev/null | sort -r)
  find "$BACKUP_REPO_DIR/snapshots" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' -printf '%f\n' \
    | sort | tail -1 > "$BACKUP_REPO_DIR/LATEST"
}

status() {
  ensure_repo
  echo "Last snapshot:        $(cat "$BACKUP_REPO_DIR/LATEST" 2>/dev/null || echo none)"
  echo "Snapshots kept:       $(find "$BACKUP_REPO_DIR/snapshots" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' 2>/dev/null | wc -l)"
  echo "Waiting to be pushed: $(pending)"
  if online; then echo "GitHub:               reachable"
  else echo "GitHub:               not reachable (retry every 15 min)"; fi
}

case "${1:-}" in
  --setup-key)    setup_key; exit 0 ;;
  --check)        ensure_repo; check; exit 0 ;;
  --status)       status; exit 0 ;;
  --push-pending)
    [ -f "$BACKUP_KEY" ] && [ -d "$BACKUP_REPO_DIR/.git" ] || exit 0
    exec 9>/run/bioplanet-backup.lock
    flock -n 9 || exit 0
    ensure_repo
    push_pending || true
    exit 0 ;;
  "" ) ;;
  *) die "unknown option $1" ;;
esac

exec 9>/run/bioplanet-backup.lock
flock -w 600 9 || die "another backup is running"

ensure_repo
sync_down || log "offline: the snapshot stays on the Pi and is pushed later"
snapshot
prune

git_b add -A
if git_b diff --cached --quiet; then
  log "nothing changed since the last backup"
else
  git_b commit -q -m "Backup $DATE — $SUMMARY"
  log "snapshot $DATE saved on the Pi ($SUMMARY)"
fi
[ -f "$BACKUP_KEY" ] || { log "no deploy key yet — run: sudo bioplanet-backup --setup-key"; exit 0; }
push_pending || true
exit 0
