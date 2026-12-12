#!/usr/bin/env bash
# Bio-Planet restore from the GitHub backup
#
#   sudo bioplanet-restore               restore the latest snapshot
#   sudo bioplanet-restore 2026-12-01    restore a given day
#   sudo bioplanet-restore --list        list the snapshots
#   add --yes to skip the confirmation
#
# The files that are replaced are first copied to /var/lib/bioplanet-restore-previous/<time>/
set -euo pipefail

source /etc/bioplanet/backup.conf
REMOTE="${BACKUP_REMOTE/github.com/github-bioplanet-backup}"
export GIT_SSH_COMMAND="ssh -F /root/.ssh/config"
die() { echo "[bioplanet-restore] ERROR: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "run with sudo"

YES=0; DATE=""; MODE=restore
for a in "$@"; do
  case "$a" in
    --yes|-y) YES=1 ;;
    --list) MODE=list ;;
    --has-snapshot) MODE=has ;;
    20??-??-??) DATE="$a" ;;
    *) die "unknown option $a" ;;
  esac
done

if [ ! -d "$BACKUP_REPO_DIR/.git" ]; then
  git clone -q --branch "$BACKUP_BRANCH" "$REMOTE" "$BACKUP_REPO_DIR" || die "cannot reach the backup repo"
elif timeout 60 git -C "$BACKUP_REPO_DIR" fetch -q origin "$BACKUP_BRANCH" 2>/dev/null; then
  # Update from GitHub only if no snapshot is waiting to be pushed (never lose local ones)
  if [ "$(git -C "$BACKUP_REPO_DIR" rev-list --count "origin/$BACKUP_BRANCH..HEAD" 2>/dev/null || echo 1)" -eq 0 ]; then
    git -C "$BACKUP_REPO_DIR" reset -q --hard "origin/$BACKUP_BRANCH"
  fi
else
  echo "Offline: using the snapshots stored on this Pi."
fi
SNAPS="$BACKUP_REPO_DIR/snapshots"

case "$MODE" in
  has)  ls -d "$SNAPS"/20??-??-??/ >/dev/null 2>&1; exit $? ;;
  list) for d in "$SNAPS"/20??-??-??/; do
          [ -d "$d" ] || { echo "No snapshots yet."; exit 0; }
          n=$(basename "$d"); c=$(python3 -c 'import json,sys;c=json.load(open(sys.argv[1]))["counts"];print(f"{c[\"products\"]} products, {c[\"expiryEntriesActive\"]} tracked dates, {c[\"missingProductNotes\"]} notes")' "$d/manifest.json" 2>/dev/null || echo "")
          echo "$n  $c"
        done
        echo "Older days are in the Git history of the backup repo."; exit 0 ;;
esac

[ -n "$DATE" ] || DATE=$(cat "$BACKUP_REPO_DIR/LATEST" 2>/dev/null || ls "$SNAPS" | sort | tail -1)
SRC="$SNAPS/$DATE"
[ -f "$SRC/manifest.json" ] || die "no snapshot for $DATE (try --list)"

# Verify checksums before touching anything
python3 - "$SRC" <<'PY' || die "snapshot $DATE is damaged (checksum mismatch)"
import hashlib, json, os, sys
d = sys.argv[1]; m = json.load(open(os.path.join(d, "manifest.json")))
for f, info in m["files"].items():
    if hashlib.sha256(open(os.path.join(d, f), "rb").read()).hexdigest() != info["sha256"]:
        sys.exit(f"bad checksum: {f}")
PY

echo "Restore snapshot $DATE onto $APP_DIR:"
python3 -c 'import json,sys;print("  ", json.load(open(sys.argv[1]))["counts"])' "$SRC/manifest.json"
if [ "$YES" -ne 1 ]; then
  read -r -p "This replaces the current products, expiry dates and notes. Continue? [y/N] " r </dev/tty
  [[ "$r" =~ ^[Yy] ]] || { echo "Cancelled."; exit 0; }
fi

PREV="/var/lib/bioplanet-restore-previous/$(date +%F_%H%M%S)"
mkdir -p "$PREV/storage"
cp -a "$APP_DIR/data.json" "$PREV/" 2>/dev/null || true
cp -a "$APP_DIR/storage/expiry_entries.json" "$PREV/storage/" 2>/dev/null || true
cp -a "$APP_DIR/missing_products_notes.txt" "$PREV/" 2>/dev/null || true

mkdir -p "$APP_DIR/storage"
install -m 644 -o root     -g root     "$SRC/data.json"                  "$APP_DIR/data.json"
install -m 640 -o www-data -g www-data "$SRC/expiry_entries.json"        "$APP_DIR/storage/expiry_entries.json"
install -m 644 -o www-data -g www-data "$SRC/missing_products_notes.txt" "$APP_DIR/missing_products_notes.txt"
# The kiosk browser keeps its own copy of the expiry dates and pushes it back to the
# server when it is newer. Clear it so the restored file is what the kiosk shows.
systemctl stop bioplanet-kiosk 2>/dev/null || true
rm -rf ~kiosk/.config/bioplanet-chromium/Default/"Local Storage" 2>/dev/null || true
systemctl start bioplanet-kiosk 2>/dev/null || true

echo "Restored $DATE. Previous files saved in $PREV"
