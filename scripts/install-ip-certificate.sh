#!/bin/sh
# nginx's HTTP challenge site must already be reachable on this public IPv4.
set -eu
test "$(id -u)" -eq 0 || { echo 'Run with sudo.' >&2; exit 1; }
test "$#" -eq 2 || { echo 'Usage: sudo sh scripts/install-ip-certificate.sh PUBLIC_IPV4 ACME_EMAIL' >&2; exit 1; }
FORGE_IP=$1
ACME_EMAIL=$2
python3 -c 'import ipaddress,sys; ipaddress.IPv4Address(sys.argv[1])' "$FORGE_IP"
test -d /var/lib/forge-web-acme
test -x /opt/forge-web/certbot/bin/python || python3 -m venv /opt/forge-web/certbot
/opt/forge-web/certbot/bin/python -m pip install --disable-pip-version-check certbot==5.10.0
/opt/forge-web/certbot/bin/certbot certonly --webroot -w /var/lib/forge-web-acme \
  --ip-address "$FORGE_IP" --required-profile shortlived --cert-name forge-web \
  --non-interactive --agree-tos --email "$ACME_EMAIL"
