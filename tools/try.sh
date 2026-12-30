#!/usr/bin/env bash
# Tries a release archive the way a person would: checks it against its checksum, unpacks it, starts
# the program and opens its panel.
#
# usage: tools/try.sh dist/blood-gateway-macos-arm64.tar.gz 0.1.0
#
# The gateway gets a folder, a database, a secret and a port of its own, and ends with the script. It
# has no provider and asks the internet for nothing.
set -euo pipefail

[ "$#" = 2 ] || { sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//p;}' "$0"; exit 2; }
archive=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
version=$2
name=$(basename "$archive" .tar.gz)

work=$(mktemp -d)
server=
finish() {
  [ -z "$server" ] || { kill "$server"; wait "$server"; } 2> /dev/null || true
  rm -rf "$work"
}
trap finish EXIT
die() { echo "try.sh: $*" >&2; [ ! -s "$work/log" ] || sed 's/^/  /' "$work/log" >&2; exit 1; }
sum_of() { if command -v sha256sum > /dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1; }

# The checksum file has the archive's bare name in it, for `shasum -a 256 -c`.
[ "$(cat "$archive.sha256")" = "$(sum_of "$archive")  $name.tar.gz" ] || die "$archive.sha256 doesn't fit the archive"
tar -xzf "$archive" -C "$work"
[ "$(ls -A "$work")" = "$name" ] || die "the archive holds more than the folder $name"
for file in LICENSE licenses/README.md licenses/Blood-LICENSE.txt; do
  [ -s "$work/$name/$file" ] || die "$file is missing"
done
program=$work/$name/blood-gateway
[ "$("$program" version)" = "blood-gateway $version" ] || die "the program says '$("$program" version)' instead of 'blood-gateway $version'"

port=$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
env -i PATH="$PATH" HOME="$work" GATEWAY_ADDR="127.0.0.1:$port" GATEWAY_DB="$work/try.db" GATEWAY_PRICES=off \
  GATEWAY_SECRET_KEY="only for this try, thrown away after it" "$program" serve > "$work/log" 2>&1 &
server=$!
base=http://127.0.0.1:$port
get() { curl -fsSL --noproxy '*' --max-time 10 "$@"; }
for _ in $(seq 100); do
  if get "$base/health" > "$work/health" 2> /dev/null; then break; fi
  kill -0 "$server" 2> /dev/null || die "the gateway ended"
  sleep 0.1
done
[ "$(cat "$work/health")" = '{"status":"ok"}' ] || die "/health says '$(cat "$work/health")'"
# With no account yet, the panel leads to its sign-up page.
get "$base/backstage/" > "$work/page" || die "the panel doesn't open"
grep -Eqi 'type=.?password' "$work/page" || die "the panel doesn't show its sign-up page: $(head -c 300 "$work/page")"
kill "$server"
wait "$server" || die "the gateway didn't stop cleanly"
server=

echo "ok: $name $version runs on $(uname -sr) and shows its panel"
