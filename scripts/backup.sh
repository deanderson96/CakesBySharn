#!/usr/bin/env bash
# Run on a private computer with a verified database certificate and a .pgpass file.
# Never run this against the live database in public CI.
set -euo pipefail
umask 077
: "${PGHOST:?Set PGHOST to the database host}"
: "${PGUSER:?Set PGUSER to the backup user}"
: "${BACKUP_DIR:?Choose a private destination outside this repository}"
: "${BACKUP_RECIPIENT:?Set the trusted GPG encryption key fingerprint}"
[[ "$BACKUP_RECIPIENT" =~ ^[a-fA-F0-9]{40}$|^[a-fA-F0-9]{64}$ ]] || {
  echo "Use a full, verified key fingerprint." >&2; exit 2;
}
[[ "$PGHOST" =~ ^[a-zA-Z0-9.-]+$ ]] || exit 2
export PGSSLMODE=verify-full PGCONNECT_TIMEOUT=15 PGDATABASE=postgres
repo=$(cd "$(dirname "$0")/.." && pwd -P)
dest=$(cd "$BACKUP_DIR" && pwd -P)
case "$dest/" in
  "$repo/"*) echo "Choose a private backup destination outside the repository." >&2; exit 2;;
esac
command -v pg_dump >/dev/null
command -v gpg >/dev/null
tmp=$(mktemp "$dest/.cakes.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
archive="$dest/cakes-$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}.dump.gpg"
pg_dump --no-password --format=custom --lock-wait-timeout=10s \
  --schema=public --schema=accounting --schema=audit |
  gpg --batch --no-tty --trust-model always --encrypt --recipient "$BACKUP_RECIPIENT" > "$tmp"
test -s "$tmp"
mv -- "$tmp" "$archive"
echo "Encrypted application backup written. Check independent storage and test recovery separately."
