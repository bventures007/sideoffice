#!/bin/sh
# Saves this whole SideOffice, database and files, into one archive; it keeps running meanwhile. Usage:
#   docker/backup.sh [folder]      (docker/backups without one)
# SECRETS_KEY is not in it: keep a copy of docker/.env somewhere else (docs/SELF-HOSTING.md).
set -eu
umask 077
from=$(pwd)
cd "$(dirname "$0")"
. ./lib.sh
case ${1:-} in "") to=$(pwd)/backups ;; /*) to=$1 ;; *) to=$from/$1 ;; esac
mkdir -p "$to"
work=$(mktemp -d "$to/.backup.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' INT TERM

# The database first: every file it names was stored before it was read.
docker compose exec -T db pg_dump -U sideoffice -Fc sideoffice > "$work/database.dump"
docker compose exec -T web tar -C /data/files --exclude=./.new --exclude=./.before --exclude=./.failed -cf - . > "$work/files.tar"
docker compose exec -T db pg_restore --list < "$work/database.dump" > /dev/null
tar -tf "$work/files.tar" > /dev/null
keymark > "$work/key"
(cd "$work" && sha database.dump files.tar key > checksums)

name=sideoffice-$(date -u +%Y-%m-%d-%H%M%S).tar
tar -C "$work" -cf "$work/$name" database.dump files.tar key checksums
mv "$work/$name" "$to/$name"
echo "Saved: $to/$name"
echo "It opens only with the SECRETS_KEY of docker/.env. Keep a copy of that file, and not beside this one."
