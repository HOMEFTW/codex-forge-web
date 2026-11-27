#!/bin/sh
# Use only for a deployment whose relay origin is already https://PUBLIC_IPV4.
set -eu
test "$(id -u)" -eq 0 || { echo 'Run with sudo.' >&2; exit 1; }
test "$#" -eq 1 || { echo 'Usage: sudo sh scripts/enable-ip-https.sh PUBLIC_IPV4' >&2; exit 1; }
FORGE_IP=$1
python3 -c 'import ipaddress,sys; ipaddress.IPv4Address(sys.argv[1])' "$FORGE_IP"
PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test -f /etc/letsencrypt/live/forge-web/fullchain.pem
test -x /opt/forge-web/certbot/bin/certbot
/opt/forge-web/runtime/bin/node -e 'const c=require("/opt/forge-web/config/relay.json");if(c.origin!=="https://"+process.argv[1])throw Error("Relay origin does not match the IP address")' "$FORGE_IP"
BACKUP=$(mktemp /opt/forge-web/backups/nginx-before-ip.XXXXXX)
cp /etc/nginx/sites-available/forge-web "$BACKUP"
sed "s/chat\.example\.com/$FORGE_IP/g" "$PROJECT_DIR/deploy/nginx-https.conf" > /etc/nginx/sites-available/forge-web
if ! nginx -t; then cp "$BACKUP" /etc/nginx/sites-available/forge-web; exit 1; fi
systemctl reload nginx
install -d /etc/letsencrypt/renewal-hooks/deploy
install -m 755 "$PROJECT_DIR/deploy/nginx-renew-hook.sh" /etc/letsencrypt/renewal-hooks/deploy/forge-web-nginx.sh
install -m 644 "$PROJECT_DIR/deploy/forge-web-certbot.service" /etc/systemd/system/forge-web-certbot.service
install -m 644 "$PROJECT_DIR/deploy/forge-web-certbot.timer" /etc/systemd/system/forge-web-certbot.timer
systemctl daemon-reload
systemctl enable --now forge-web-certbot.timer
/opt/forge-web/certbot/bin/certbot renew --cert-name forge-web --dry-run --run-deploy-hooks
curl --fail --silent --show-error "https://$FORGE_IP/healthz"
printf '\n'
systemctl list-timers forge-web-certbot.timer --no-pager
