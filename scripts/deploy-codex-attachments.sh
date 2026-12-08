#!/bin/sh
set -eu
# The existing SSH deployment helper runs as the server administrator account.
if [ "$(id -u)" -eq 0 ]; then
  admin() { sh; }
else
  admin() { sudo -n sh; }
fi
admin <<'FORGE_ATTACHMENTS'
set -eu
base=/opt/forge-web
state=/var/lib/forge-web-codex
owner=forge-web-codex
cli=/opt/forge-web-codex/cli/node_modules/.bin/codex
bundle=/home/ubuntu/.forge-web-attachments-20261203.tar.gz
PATH="$base/runtime/bin:$PATH"
export PATH
stage=$(mktemp -d /tmp/forge-web-attachments.XXXXXX)
trap 'rm -rf -- "$stage"' EXIT
chmod 755 "$stage"
tar -xzf "$bundle" -C "$stage" --no-same-owner --no-same-permissions
chmod -R a+rX "$stage/smoke"
node --check "$stage/relay/codex-runner.cjs"
test -x "$cli" && test -f "$base/app/relay/codex-runner.cjs" && test -d "$state/workspace"
install -d -m 700 -o "$owner" -g "$owner" "$stage/output"
# The service user cannot spawn child processes from the SSH user's home.
(cd "$stage" && runuser -u "$owner" -- env PATH="$PATH" HOME="$state" FORGE_RUNNER_CODEX="$cli" node smoke/codex-runner.test.cjs)
echo LINUX_CLI_SMOKE_PASSED
for dest in "$state/workspace/AGENTS.md" "$state/workspace/output" "$state/workspace/cygenix-imagegen.local.json" "$state/.codex/skills" "$state/.codex/skills/cygenix-imagegen"; do test ! -L "$dest"; done
backup=$(mktemp -d "$base/backups/attachments.XXXXXX")
for relative in web/app.js web/app.css relay/codex-runner.cjs; do
  mkdir -p "$backup/$(dirname "$relative")"
  cp -p "$base/app/$relative" "$backup/$relative"
  install -m 644 "$stage/$relative" "$base/app/$relative.next"
done
if ! (systemctl stop forge-web-codex &&
  for relative in web/app.js web/app.css relay/codex-runner.cjs; do mv -f "$base/app/$relative.next" "$base/app/$relative" || exit 1; done &&
  systemctl start forge-web-codex && curl --max-time 8 -fsS http://127.0.0.1:8787/healthz && systemctl is-active --quiet forge-web-codex); then
  for relative in web/app.js web/app.css relay/codex-runner.cjs; do cp -p "$backup/$relative" "$base/app/$relative"; done
  systemctl restart forge-web-codex
  echo 'Previous web files restored after a failed service start.' >&2
  exit 1
fi
printf '\nATTACHMENTS_DEPLOYED backup=%s\n' "$backup"
if test -f "$state/workspace/AGENTS.md"; then cp -p "$state/workspace/AGENTS.md" "$backup/AGENTS.md"; fi
install -m 644 -o "$owner" -g "$owner" "$stage/AGENTS.md" "$state/workspace/AGENTS.md"
install -d -m 755 -o "$owner" -g "$owner" "$state/.codex/skills"
skill=$(mktemp -d "$state/.codex/skills/.cygenix-imagegen.XXXXXX")
cp -a "$stage/skill/." "$skill/"
chown -R "$owner:$owner" "$skill"
chmod 755 "$skill"
if test -d "$state/.codex/skills/cygenix-imagegen"; then mv "$state/.codex/skills/cygenix-imagegen" "$backup/previous-skill"; fi
mv "$skill" "$state/.codex/skills/cygenix-imagegen"
install -d -m 700 -o "$owner" -g "$owner" "$state/workspace/output"
script="$state/.codex/skills/cygenix-imagegen/scripts/generate_sunburst.py"
runuser -u "$owner" -- python3 "$script" --help >/dev/null
cmp "$stage/AGENTS.md" "$state/workspace/AGENTS.md"
cmp "$stage/skill/SKILL.md" "$state/.codex/skills/cygenix-imagegen/SKILL.md"
echo AGENTS_AND_SKILL_INSTALLED
check=0
runuser -u "$owner" -- sh -c 'umask 077; python3 "$1" --workspace "$2" --check-config' sh "$script" "$state/workspace" >/dev/null 2>&1 || check=$?
case "$check" in 0) echo IMAGE_CONFIG_READY;; 2) echo IMAGE_CONFIG_REQUIRED;; *) printf 'IMAGE_CONFIG_CHECK_FAILED status=%s\n' "$check";; esac
systemctl restart forge-web-codex
systemctl is-active forge-web-codex
for relative in web/app.js web/app.css relay/codex-runner.cjs; do cmp "$stage/$relative" "$base/app/$relative"; done
sha256sum "$base/app/web/app.js" "$base/app/web/app.css"
FORGE_ATTACHMENTS
