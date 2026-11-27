#!/bin/sh
# Update an existing deployment from a tar.gz containing web/ and relay/.
set -eu
test "$(id -u)" -eq 0 || { echo 'Run with sudo.' >&2; exit 1; }
test "$#" -eq 1 || { echo 'Usage: sudo sh scripts/update-server.sh /path/to/forge-web-app.tar.gz' >&2; exit 1; }
ROOT=/opt/forge-web
test -f "$ROOT/config/relay.json"
test -f /var/lib/forge-web/password.json
STAGING=$(mktemp -d "$ROOT/update.XXXXXX")
tar -xzf "$1" -C "$STAGING"
test -f "$STAGING/web/index.html"
test -f "$STAGING/web/app.js"
"$ROOT/runtime/bin/node" --check "$STAGING/relay/server.cjs"
chown -R root:root "$STAGING"
chmod -R a+rX "$STAGING"
install -d -m 700 "$ROOT/backups"
BACKUP=$(mktemp -d "$ROOT/backups/web-update.XXXXXX")
systemctl stop forge-web
cp "$ROOT/config/relay.json" "$BACKUP/relay.json"
cp /var/lib/forge-web/password.json "$BACKUP/password.json"
mv "$ROOT/app" "$BACKUP/app"
mv "$STAGING" "$ROOT/app"
if systemctl start forge-web && curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:8787/healthz; then
  printf '\nUpdated. Previous application and credentials: %s\n' "$BACKUP"
else
  systemctl stop forge-web
  mv "$ROOT/app" "$BACKUP/failed-app"
  mv "$BACKUP/app" "$ROOT/app"
  systemctl start forge-web
  echo 'Health check failed; previous application restored.' >&2
  exit 1
fi
