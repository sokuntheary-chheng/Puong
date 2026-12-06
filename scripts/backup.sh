#!/bin/sh
# Puong backups — the database (pg_dump, custom format) and the photographs.
#
#   backup.sh once    one backup, then exit
#   backup.sh loop    a backup now, then one every BACKUP_EVERY_HOURS (default)
#
# Runs inside the `backup` service in docker-compose.yml, where the PG*
# variables point at the db service and /backups is the ./backups folder.
#
# Each run writes
#   db-YYYYmmdd-HHMMSS.dump          pg_dump --format=custom (restore with pg_restore)
#   uploads-YYYYmmdd-HHMMSS.tar.gz   every uploaded photograph
# into BACKUP_DIR, checks that pg_restore can read the dump back, and deletes
# files older than BACKUP_KEEP_DAYS. A file is written under a dot-name and
# renamed only when complete, so a crash never leaves a half-written backup
# that looks real.
#
# Off-site copy (optional). The backups sit on the same disk as the database,
# so set OFFSITE_COMMAND to copy them somewhere else after every run. It is
# run with `sh -c`, with these variables set:
#   BACKUP_DIR      the folder above
#   DB_FILE         the dump that was just written
#   UPLOADS_FILE    the photograph archive (empty when there are no photographs)
# OFFSITE_APK names Alpine packages to install first (e.g. "rclone", or
# "openssh-client rsync"). A failing copy is reported loudly but does not
# undo the local backup. Examples are in docs/backup.md.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
EVERY_HOURS="${BACKUP_EVERY_HOURS:-24}"
UPLOADS="${UPLOAD_PATH:-/uploads}"
OFFSITE_COMMAND="${OFFSITE_COMMAND:-}"
OFFSITE_APK="${OFFSITE_APK:-}"

if [ -n "$OFFSITE_COMMAND" ] && [ -n "$OFFSITE_APK" ]; then
  # shellcheck disable=SC2086  # a list of package names, split on purpose
  apk add --no-cache $OFFSITE_APK > /dev/null
fi

offsite() {
  [ -n "$OFFSITE_COMMAND" ] || return 0
  if BACKUP_DIR="$BACKUP_DIR" DB_FILE="$1" UPLOADS_FILE="$2" sh -c "$OFFSITE_COMMAND"; then
    echo "off-site copy ok"
  else
    echo "off-site copy FAILED — the backup is only on this machine" >&2
    return 1
  fi
}

backup_once() {
  stamp="$(date -u +%Y%m%d-%H%M%S)"
  mkdir -p "$BACKUP_DIR"

  partial="$BACKUP_DIR/.db-$stamp.partial"
  pg_dump --format=custom --no-owner --file="$partial"
  pg_restore --list "$partial" > /dev/null   # fails if the dump is unreadable
  mv "$partial" "$BACKUP_DIR/db-$stamp.dump"

  uploads_file=""
  if [ -d "$UPLOADS" ] && [ -n "$(ls -A "$UPLOADS" 2>/dev/null)" ]; then
    partial="$BACKUP_DIR/.uploads-$stamp.partial"
    tar -czf "$partial" -C "$UPLOADS" .
    mv "$partial" "$BACKUP_DIR/uploads-$stamp.tar.gz"
    uploads_file="$BACKUP_DIR/uploads-$stamp.tar.gz"
  fi

  echo "backup ok: db-$stamp.dump ($(wc -c < "$BACKUP_DIR/db-$stamp.dump") bytes)"
  offsite "$BACKUP_DIR/db-$stamp.dump" "$uploads_file" || true

  find "$BACKUP_DIR" -maxdepth 1 -type f \
    \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) \
    -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/pruned: /'
}

case "${1:-loop}" in
  once)
    backup_once
    ;;
  loop)
    while true; do
      backup_once || echo "backup FAILED — will try again next time" >&2
      sleep $((EVERY_HOURS * 3600))
    done
    ;;
  *)
    echo "usage: backup.sh once|loop" >&2
    exit 2
    ;;
esac
