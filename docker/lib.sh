# Shared by backup.sh and restore.sh.
[ -f .env ] || { echo "There is no docker/.env. Run docker/start.sh first, or put your saved copy there." >&2; exit 1; }
setting() { sed -n "s/^$1=//p" .env | tail -1; }
sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }
# Says which SECRETS_KEY a backup needs, and nothing about the key.
keymark() { printf 'sideoffice-backup:%s' "$(setting SECRETS_KEY)" | sha | cut -c1-16; }
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U sideoffice -d postgres -At -c "$1"; }
