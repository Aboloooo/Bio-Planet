#!/usr/bin/env bash
# Bio-Planet nightly backup → GitHub (Aboloooo/Bio-Planet-backup-repo)
#
#   sudo bioplanet-backup              take a snapshot and push it
#   sudo bioplanet-backup --setup-key  create the deploy key and print it
#   sudo bioplanet-backup --check      test that GitHub accepts the key
#
# Snapshot layout in the backup repo (plain files, so they can be read on GitHub
# and restored onto a new Pi with `bioplanet-restore`):
#
#   snapshots/YYYY-MM-DD/
#     data.json                    product catalogue
#     expiry_entries.json          tracked expiry dates (staff input)
#     missing_products_notes.txt   "missing product" notes (staff input)
#     manifest.json                date, app version, counts, SHA-256 of each file
#   LATEST                         date of the newest snapshot
set -euo pipefail

source /etc/bioplanet/backup.conf
SSH_HOST_ALIAS="github-bioplanet-backup"
REMOTE="${BACKUP_REMOTE/github.com/$SSH_HOST_ALIAS}"
export GIT_SSH_COMMAND="ssh -F /root/.ssh/config"

log() { echo "[bioplanet-backup] $*"; }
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

wait_for_github() {
  # The Pi does not wait for the network at boot, so give it up to 3 minutes
  for _ in $(seq 1 36); do
    timeout 10 git ls-remote "$REMOTE" >/dev/null 2>&1 && return 0
    sleep 5
  done
  return 1
}

check() {
  if timeout 15 git ls-remote "$REMOTE" >/dev/null 2>&1; then
    log "GitHub connection OK"
  else
    die "GitHub refused the key. Add it as a deploy key with write access (see above)."
  fi
}

ensure_repo() {
  if [ ! -d "$BACKUP_REPO_DIR/.git" ]; then
    rm -rf "$BACKUP_REPO_DIR"
    git clone -q --branch "$BACKUP_BRANCH" "$REMOTE" "$BACKUP_REPO_DIR"
  fi
  git -C "$BACKUP_REPO_DIR" config user.name  "Bio-Planet Pi ($(hostname))"
  git -C "$BACKUP_REPO_DIR" config user.email "bioplanet-pi@localhost"
  git -C "$BACKUP_REPO_DIR" fetch -q origin "$BACKUP_BRANCH"
  git -C "$BACKUP_REPO_DIR" reset -q --hard "origin/$BACKUP_BRANCH"
}

valid_json() { python3 -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$1" 2>/dev/null; }

snapshot() {
  local date dest tmp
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

  local app_commit
  app_commit=$(git -C "$APP_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)
  python3 - "$tmp" "$date" "$app_commit" "$(hostname)" <<'PY'
import hashlib, json, os, sys, datetime
d, date, commit, host = sys.argv[1:5]
def sha(p): return hashlib.sha256(open(os.path.join(d, p), "rb").read()).hexdigest()
products = json.load(open(os.path.join(d, "data.json"), encoding="utf-8"))
entries  = json.load(open(os.path.join(d, "expiry_entries.json"), encoding="utf-8"))
notes    = [l for l in open(os.path.join(d, "missing_products_notes.txt"), encoding="utf-8", errors="replace") if l.strip()]
active   = [e for e in entries if not e.get("removed")]
manifest = {
    "format": "bioplanet-backup/2",
    "date": date,
    "createdAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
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
  echo "$date" > "$BACKUP_REPO_DIR/LATEST"
  SUMMARY=$(cat "$tmp/summary")
  DATE="$date"
}

prune() {
  local cutoff
  cutoff=$(date -d "-${RETENTION_DAYS:-365} days" +%F)
  for d in "$BACKUP_REPO_DIR"/snapshots/*/; do
    [ -d "$d" ] || continue
    name=$(basename "$d")
    if [[ "$name" < "$cutoff" ]]; then
      rm -rf "$d"; log "pruned $name (still in Git history)"
    fi
  done
}

case "${1:-}" in
  --setup-key) setup_key; exit 0 ;;
  --check)     check; exit 0 ;;
  "" )         ;;
  *)           die "unknown option $1" ;;
esac

exec 9>/run/bioplanet-backup.lock
flock -n 9 || die "another backup is running"

[ -f "$BACKUP_KEY" ] || die "no deploy key yet — run: sudo bioplanet-backup --setup-key"
wait_for_github || die "GitHub not reachable (network down or key not added)"
ensure_repo
snapshot
prune

cd "$BACKUP_REPO_DIR"
git add -A
if git diff --cached --quiet; then
  log "nothing changed since the last backup"
  exit 0
fi
git commit -q -m "Backup $DATE — $SUMMARY"
for attempt in 1 2 3; do
  git push -q origin "HEAD:$BACKUP_BRANCH" && { log "pushed $DATE ($SUMMARY)"; exit 0; }
  sleep $((attempt * 20))
  git fetch -q origin "$BACKUP_BRANCH" && git rebase -q "origin/$BACKUP_BRANCH" || true
done
die "push failed — snapshot kept locally in $BACKUP_REPO_DIR, it will go up with the next backup"
