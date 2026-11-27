#!/bin/sh
# First installation only. Run after npm ci/build and create-config.cjs.
set -eu
test "$(id -u)" -eq 0 || { echo 'Run with sudo.' >&2; exit 1; }
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
CONFIG_DIR=${1:-"$PROJECT_DIR/output/deployment"}
ROOT=/opt/forge-web
test -x "$ROOT/runtime/bin/node"
"$ROOT/runtime/bin/node" -e 'if(process.versions.node.split(".")[0]!=="22")process.exit(1)'
test -f "$PROJECT_DIR/dist/web/index.html"
test -f "$PROJECT_DIR/dist/relay/server.cjs"
test -f "$CONFIG_DIR/relay.local.json"
test -f "$CONFIG_DIR/password.local.json"
if test -e "$ROOT/config/relay.json" || test -e /var/lib/forge-web/password.json; then
  echo 'Existing deployment found. Use update-server.sh; credentials were not overwritten.' >&2
  exit 1
fi
id forge-web >/dev/null 2>&1 || useradd --system --home /nonexistent --shell /usr/sbin/nologin forge-web
install -d -m 755 "$ROOT/app/web" "$ROOT/app/relay" /var/lib/forge-web-acme
install -d -m 750 -o root -g forge-web "$ROOT/config"
install -d -m 700 -o forge-web -g forge-web /var/lib/forge-web
install -d -m 700 "$ROOT/backups"
install -m 644 "$PROJECT_DIR"/dist/web/* "$ROOT/app/web/"
install -m 644 "$PROJECT_DIR"/dist/relay/* "$ROOT/app/relay/"
install -m 640 -o root -g forge-web "$CONFIG_DIR/relay.local.json" "$ROOT/config/relay.json"
install -m 600 -o forge-web -g forge-web "$CONFIG_DIR/password.local.json" /var/lib/forge-web/password.json
install -m 644 "$PROJECT_DIR/deploy/forge-web.service" /etc/systemd/system/forge-web.service
systemctl daemon-reload
systemctl enable --now forge-web
curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:8787/healthz
printf '\nRelay installed. Continue with nginx and HTTPS in README.md.\n'
