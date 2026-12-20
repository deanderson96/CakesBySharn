#!/usr/bin/env bash
# Only synthetic text is passed through this test. No network or database.
set -euo pipefail
umask 077
tmp=$(mktemp -d)
export GNUPGHOME="$tmp/keys" BACKUP_DIR="$tmp/output" PGHOST=unused.invalid PGUSER=fixture
mkdir "$GNUPGHOME" "$BACKUP_DIR"
trap 'gpgconf --kill gpg-agent >/dev/null 2>&1 || true; rm -rf -- "$tmp"' EXIT
gpg --batch --no-tty --passphrase '' --quick-generate-key 'Disposable <test@example.invalid>' rsa2048 encr 1d
BACKUP_RECIPIENT=$(gpg --with-colons --list-keys | awk -F: '$1=="fpr"{print $10;exit}')
export BACKUP_RECIPIENT
cat > "$tmp/pg_dump" <<'DUMP'
#!/usr/bin/env bash
set -eu
test "$PGSSLMODE" = 'verify-full'
printf 'Synthetic archive'
exit "${TEST_STATUS:-0}"
DUMP
chmod 700 "$tmp/pg_dump"
export PATH="$tmp:$PATH"
bash scripts/backup.sh
test "$(gpg --batch --decrypt "$BACKUP_DIR"/*.gpg)" = 'Synthetic archive'
if TEST_STATUS=1 bash scripts/backup.sh; then exit 1; fi
if BACKUP_DIR="$PWD" bash scripts/backup.sh; then exit 1; fi
test "$(find "$BACKUP_DIR" -type f | wc -l)" -eq 1
echo 'PASS encrypted round trip, destination guard and partial file cleanup'
