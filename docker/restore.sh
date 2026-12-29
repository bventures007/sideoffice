#!/bin/sh
# Puts an archive of docker/backup.sh back. Everything in this SideOffice is replaced by it. Usage:
#   docker/restore.sh <archive> [--yes]
# Nothing is touched before the archive was read and checked, and if SideOffice does not start with it, what was there
# before comes back.
set -eu
umask 077
from=$(pwd)
[ -n "${1:-}" ] || { echo "Usage: docker/restore.sh <archive> [--yes]" >&2; exit 1; }
case $1 in /*) archive=$1 ;; *) archive=$from/$1 ;; esac
[ -f "$archive" ] || { echo "There is no file $archive" >&2; exit 1; }
cd "$(dirname "$0")"
. ./lib.sh

work=$(mktemp -d "${TMPDIR:-/tmp}/sideoffice.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM
tar -C "$work" -xf "$archive" database.dump files.tar key checksums 2>/dev/null || { echo "This is not an archive of docker/backup.sh." >&2; exit 1; }
(cd "$work" && sha -c checksums >/dev/null 2>&1) || { echo "The archive is damaged. Nothing was changed." >&2; exit 1; }
if [ "$(cat "$work/key")" != "$(keymark)" ]; then
  echo "This backup was made with another SECRETS_KEY than the one in docker/.env, so its sealed parts could never be read." >&2
  echo "Put the SECRETS_KEY saved with it into docker/.env and try again. Nothing was changed." >&2
  exit 1
fi

if [ "${2:-}" != "--yes" ]; then
  printf 'This replaces everything in this SideOffice with the backup. Type yes to go on: '
  read -r answer
  [ "$answer" = "yes" ] || { echo "Nothing was changed."; exit 1; }
fi

files() { docker compose run --rm --no-deps -T --entrypoint sh web -c "$1"; }
start() { docker compose up -d --wait web; }

docker compose up -d --wait db
# A run cut off half way left its own: the company of before counts, not what was being put in.
if [ -n "$(sql "select 1 from pg_database where datname = 'sideoffice_before'")" ]; then
  echo "An earlier restore was cut off, and what was there before it still lies in the database sideoffice_before. See docs/SELF-HOSTING.md." >&2
  exit 1
fi
# All of it is read in beside what is there, while that goes on running.
sql "drop database if exists sideoffice_new"
sql "create database sideoffice_new"
docker compose exec -T db pg_restore --exit-on-error --no-owner -U sideoffice -d sideoffice_new < "$work/database.dump" || { sql "drop database sideoffice_new"; echo "The database in the archive could not be read. Nothing was changed." >&2; exit 1; }
files 'rm -rf /data/files/.new && mkdir /data/files/.new && tar -C /data/files/.new -xf -' < "$work/files.tar" || { sql "drop database sideoffice_new"; echo "The files in the archive could not be read. Nothing was changed." >&2; exit 1; }

# $1 is put in place, and what is there goes to $2.
swap() {
  docker compose stop web
  sql "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('sideoffice', 'sideoffice_$1')" >/dev/null
  sql "alter database sideoffice rename to sideoffice_$2"
  sql "alter database sideoffice_$1 rename to sideoffice"
  files "cd /data/files && mkdir -p .$2 && find . -mindepth 1 -maxdepth 1 ! -name .$1 ! -name .$2 -exec mv {} .$2/ \; && find .$1 -mindepth 1 -maxdepth 1 -exec mv {} . \; && rmdir .$1"
}
swap new before
if start; then
  sql "drop database sideoffice_before"
  files 'rm -rf /data/files/.before'
  echo "Put back: $archive"
  echo "Sign in with the address and password of docker/.env."
else
  echo "SideOffice did not start with this backup (docker compose logs web says why). Going back to what was there." >&2
  docker compose logs --tail 20 web >&2 || true
  swap before failed
  sql "drop database sideoffice_failed"
  files 'rm -rf /data/files/.failed'
  start
  echo "What was there before runs again." >&2
  exit 1
fi
