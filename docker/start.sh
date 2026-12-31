#!/bin/sh
# Starts SideOffice on this machine, and makes docker/.env with fresh secrets the first time. Run it again after an
# update or a changed setting. `--tunnel` adds a public https address for trying it out (docs/SELF-HOSTING.md).
set -eu
cd "$(dirname "$0")"

port=${WEB_PORT:-3000}
case $port in *[!0-9]*) echo "WEB_PORT is not a port: $port" >&2; exit 1 ;; esac
setting() { sed -n "s/^$1=//p" .env | tail -1 | sed 's/[[:space:]]*#.*//'; }
secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

if [ ! -f .env ]; then
  email=${SELF_HOST_ADMIN_EMAIL:-}
  if [ -z "$email" ]; then
    printf 'Your email address, to sign in with: '
    read -r email
  fi
  case $email in *[!A-Za-z0-9.@_+-]*|@*|*@|"") echo "That is not an email address." >&2; exit 1 ;; *@*) ;; *) echo "That is not an email address." >&2; exit 1 ;; esac
  password=$(secret | cut -c1-24)
  umask 077
  # Written beside it and moved, so an interrupted first start leaves no half a file behind.
  cat > .env.new <<SETTINGS
# Settings of this SideOffice. Keep a copy somewhere safe and never commit this file.
SELF_HOST_ADMIN_EMAIL=$email
# At least 12 characters. To change it: write a new one here and run docker/start.sh again.
SELF_HOST_ADMIN_PASSWORD=$password
# The address you open it under. Without https only for this machine or your own network.
APP_URL=http://localhost:$port
WEB_PORT=$port
SESSION_SECRET=$(secret)
# Opens what is sealed in the database. Never change it, and back it up: without it that data is lost.
SECRETS_KEY=$(secret)
# Set when the database is first made; changing it here alone locks the server out.
POSTGRES_PASSWORD=$(secret)
# A public address with https: your domain, pointing at this machine, whose ports 80 and 443 are open.
# DOMAIN=office.example.com
# COMPOSE_PROFILES=https
# WEB_BIND=0.0.0.0     # to reach it from other machines in your network
# ADVISOR_KEY=         # a key of your own for the advisor; every other setting is in docker/.env.example
SETTINGS
  mv .env.new .env
  first=1
  echo "Your email address and password to sign in with, and the secrets of this server, are in docker/.env."
fi

# The image says which version it is; without git (a downloaded archive) it does not know.
BUILD_COMMIT=$(git -C .. rev-parse HEAD 2>/dev/null) || BUILD_COMMIT=
export BUILD_COMMIT

started=
if [ "${1:-}" = "--tunnel" ]; then
  docker compose --profile tunnel up -d --build --wait || started=no
else
  docker compose up -d --build --wait || started=no
fi
if [ -n "$started" ]; then
  {
    echo
    echo "SideOffice did not start. What it says, inside the folder docker/: docker compose logs web"
    echo "Then run docker/start.sh again. The email address and password to sign in with are in docker/.env."
  } >&2
  exit 1
fi

echo
echo "SideOffice is running: $(setting APP_URL)"
if [ -n "${first:-}" ]; then
  echo "Sign in with:          $email"
  echo "Password:              $password"
  echo "Both are in docker/.env. Keep a copy of that file: without its SECRETS_KEY a backup cannot be read."
else
  echo "Sign in with the email address and password in docker/.env."
fi
# The port may have been changed later than the address.
port=${WEB_PORT:-$(setting WEB_PORT)}
case $(setting APP_URL) in
  http://localhost:"${port:-3000}"*) ;;
  http://localhost*) echo "Note: it listens on port ${port:-3000}. Set APP_URL=http://localhost:${port:-3000} in docker/.env and run docker/start.sh again." ;;
esac
if [ "${1:-}" = "--tunnel" ]; then
  tries=0
  while [ $tries -lt 30 ]; do
    url=$(docker compose logs tunnel 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1) || true
    [ -n "$url" ] && break
    tries=$((tries + 1)); sleep 1
  done
  echo "Public address:        ${url:-not there yet, see: docker compose logs tunnel}"
  [ -n "$url" ] && echo "For your AI:           $url/api/mcp"
fi
exit 0
