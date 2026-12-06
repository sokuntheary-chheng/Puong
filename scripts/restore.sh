#!/bin/sh
# Restore a Puong backup into the RUNNING stack — run from the repository root.
#
#   scripts/restore.sh backups/db-20261206-020000.dump [backups/uploads-20261206-020000.tar.gz]
#
# This REPLACES what is in the database (and, if a photographs archive is
# given, adds those files back). It asks first. Stop the api while it runs if
# anybody could be writing:  docker compose stop api   …   docker compose start api
#
# Run it in Git Bash or WSL on Windows; the same commands, one at a time, are
# in docs/backup.md for PowerShell.
set -eu

DUMP="${1:-}"
UPLOADS="${2:-}"
if [ -z "$DUMP" ] || [ ! -f "$DUMP" ]; then
  echo "usage: scripts/restore.sh <db-….dump> [<uploads-….tar.gz>]" >&2
  exit 2
fi

printf 'This replaces the current database with %s. Type "restore" to continue: ' "$DUMP"
read -r answer
[ "$answer" = "restore" ] || { echo "cancelled"; exit 1; }

PGUSER="${POSTGRES_USER:-puong}"
PGDB="${POSTGRES_DB:-puong}"

docker compose exec -T db pg_restore \
  --username="$PGUSER" --dbname="$PGDB" \
  --clean --if-exists --no-owner < "$DUMP"
echo "database restored from $DUMP"

if [ -n "$UPLOADS" ]; then
  [ -f "$UPLOADS" ] || { echo "no such file: $UPLOADS" >&2; exit 2; }
  docker compose exec -T api sh -c 'tar -xzf - -C /app/uploads' < "$UPLOADS"
  echo "photographs restored from $UPLOADS"
fi
