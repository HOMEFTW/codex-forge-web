#!/bin/sh
set -eu
test "$(id -u)" -eq 0 && test "$#" -eq 1 || {
  echo 'Usage: sudo sh deploy-codex-runner.sh /path/to/forge-web-codex.tar.gz' >&2
  exit 1
}
ROOT=/opt/forge-web
CLI=/opt/forge-web-codex/cli
CONF=/etc/forge-web-codex
STATE=/var/lib/forge-web-codex
UNIT=/etc/systemd/system/forge-web-codex.service
VERSION=0.172.0
export PATH="$ROOT/runtime/bin:$PATH"
test -f "$ROOT/config/relay.json" && test -f "$ROOT/app/relay/server.cjs"
STAGE=$(mktemp -d "$ROOT/codex-update.XXXXXX")
tar -xzf "$1" -C "$STAGE"
chown -R root:root "$STAGE"
chmod -R u=rwX,go=rX "$STAGE"
test -f "$STAGE/web/app.js" && test -f "$STAGE/web/index.html"
test -f "$STAGE/relay/codex-models.json"
node --check "$STAGE/relay/server.cjs"
node --check "$STAGE/relay/codex-runner.cjs"
systemd-analyze verify "$STAGE/forge-web-codex.service"

if ! getent passwd forge-web-codex >/dev/null; then
  useradd --system --user-group --home-dir "$STATE" --shell /usr/sbin/nologin forge-web-codex
fi
install -d -m 755 "$CLI"
if ! test -x "$CLI/node_modules/.bin/codex" ||
   ! "$CLI/node_modules/.bin/codex" --version 2>/dev/null | grep -Fxq "codex-cli $VERSION"; then
  npm install --prefix "$CLI" --ignore-scripts --no-audit --no-fund --save-exact --registry=https://registry.npmjs.org "@openai/codex@$VERSION"
fi
install -d -m 700 "$CONF"
install -d -m 700 -o forge-web-codex -g forge-web-codex "$STATE" "$STATE/.codex" "$STATE/workspace"
if ! test -s "$CONF/relay-token"; then
  (umask 077; node -p "require('node:crypto').randomBytes(32).toString('hex')" > "$CONF/relay-token")
fi
if ! test -f "$STATE/.codex/config.toml"; then
  install -m 600 -o forge-web-codex -g forge-web-codex /dev/null "$STATE/.codex/config.toml"
  cat > "$STATE/.codex/config.toml" <<'EOF'
sandbox_mode = "workspace-write"
approval_policy = "on-request"
cli_auth_credentials_store = "file"
model_catalog_json = "/var/lib/forge-web-codex/.codex/models.json"

[shell_environment_policy]
exclude = ["FORGE_CODEX_PROVIDER_KEY"]
EOF
fi
runuser -u forge-web-codex -- env HOME="$STATE" CODEX_HOME="$STATE/.codex" "$CLI/node_modules/.bin/codex" --version

install -d -m 700 "$ROOT/backups"
BACKUP=$(mktemp -d "$ROOT/backups/codex-runtime.XXXXXX")
cp -p "$ROOT/config/relay.json" "$BACKUP/relay.json"
if test -f "$UNIT"; then cp -p "$UNIT" "$BACKUP/forge-web-codex.service"; fi
if test -f "$STATE/.codex/config.toml"; then cp -p "$STATE/.codex/config.toml" "$BACKUP/codex-config.toml"; fi
if test -f "$STATE/.codex/models.json"; then cp -p "$STATE/.codex/models.json" "$BACKUP/codex-models.json"; fi
install -m 600 -o forge-web-codex -g forge-web-codex "$STAGE/relay/codex-models.json" "$STATE/.codex/models.json"
if grep -Eq '^[[:space:]]*model_catalog_json[[:space:]]*=' "$STATE/.codex/config.toml"; then
  sed -i -E 's|^[[:space:]]*model_catalog_json[[:space:]]*=.*$|model_catalog_json = "/var/lib/forge-web-codex/.codex/models.json"|' "$STATE/.codex/config.toml"
elif grep -Eq '^\[' "$STATE/.codex/config.toml"; then
  sed -i '0,/^\[/s|^\[|model_catalog_json = "/var/lib/forge-web-codex/.codex/models.json"\n[|' "$STATE/.codex/config.toml"
else
  printf '\nmodel_catalog_json = "/var/lib/forge-web-codex/.codex/models.json"\n' >> "$STATE/.codex/config.toml"
fi
export FORGE_UPDATE_RELAY="$ROOT/config/relay.json"
export FORGE_UPDATE_TOKEN="$CONF/relay-token"
node -e '
const fs = require("node:fs"), file=process.env.FORGE_UPDATE_RELAY;
const config=JSON.parse(fs.readFileSync(file,"utf8"));
config.serverDeviceToken=fs.readFileSync(process.env.FORGE_UPDATE_TOKEN,"utf8").trim();
fs.writeFileSync(file+".codex-next",JSON.stringify(config,null,2)+"\n",{mode:0o600});
'
chown root:forge-web "$ROOT/config/relay.json.codex-next"
chmod 640 "$ROOT/config/relay.json.codex-next"
install -m 644 "$STAGE/forge-web-codex.service" "$UNIT"
systemctl stop forge-web-codex 2>/dev/null || :
systemctl stop forge-web
mv "$ROOT/app" "$BACKUP/app"
mv "$STAGE" "$ROOT/app"
mv "$ROOT/config/relay.json.codex-next" "$ROOT/config/relay.json"

if systemctl daemon-reload && systemctl start forge-web &&
   curl --fail --silent --show-error --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:8787/healthz &&
   systemctl start forge-web-codex && systemctl is-active --quiet forge-web-codex; then
  systemctl enable forge-web-codex
  printf '\nPrevious deployment: %s\n' "$BACKUP"
  exit 0
fi

systemctl stop forge-web-codex forge-web || :
mv "$ROOT/app" "$BACKUP/failed-app"
mv "$BACKUP/app" "$ROOT/app"
cp -p "$BACKUP/relay.json" "$ROOT/config/relay.json"
if test -f "$BACKUP/forge-web-codex.service"; then
  cp -p "$BACKUP/forge-web-codex.service" "$UNIT"
else
  rm -f "$UNIT"
fi
if test -f "$BACKUP/codex-config.toml"; then
  cp -p "$BACKUP/codex-config.toml" "$STATE/.codex/config.toml"
fi
if test -f "$BACKUP/codex-models.json"; then
  cp -p "$BACKUP/codex-models.json" "$STATE/.codex/models.json"
else
  rm -f "$STATE/.codex/models.json"
fi
systemctl daemon-reload
systemctl start forge-web
if test -f "$UNIT"; then systemctl start forge-web-codex; fi
echo 'New deployment failed; previous web application restored.' >&2
exit 1
