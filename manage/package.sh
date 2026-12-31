#!/bin/sh
# The server as one folder to copy to another machine: manage/package.sh [out.tar.gz]
set -eu
cd "$(dirname "$0")"
out=$(realpath -m "${1:-phucan-manage.tar.gz}")
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
mkdir "$t/phucan-manage"
cp -r server.py compose.yml static "$t/phucan-manage/"
cp ../LICENSE ../LICENSE.upstream-MIT ../NOTICE.md "$t/phucan-manage/static/"
cp ../web/src/design.css ../web/src/brand/phucan-logo-P.svg "$t/phucan-manage/static/"
tar czf "$out" --owner=0 --group=0 -C "$t" phucan-manage
echo "$out"
