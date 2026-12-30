#!/usr/bin/env bash
# Tests docs/install.sh against made-up releases on a port of this machine.
#
# usage: tools/test-install.sh [ARCHIVE VERSION]
#
# The installer runs with a home folder of its own and never sees yours, so your own gateway, its
# database and its secret are left alone. Nothing comes from the internet. With an archive that
# tools/release.sh made, such as dist/blood-gateway-macos-arm64.tar.gz 0.1.0, it installs that too.
# shellcheck disable=SC2010,SC2012,SC2016 # the names here are plain, and the stand-ins expand their own words
set -euo pipefail
real=
if [ "$#" = 2 ]; then
  real=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
  real_version=$2
elif [ "$#" != 0 ]; then
  sed -n '2,/^# shell/{/^# shell/d;s/^# \{0,1\}//p;}' "$0"; exit 2
fi
cd "$(dirname "$0")/.."

installer=$PWD/docs/install.sh
work=$(cd "$(mktemp -d)" && pwd -P)
server=
finish() {
  [ -z "$server" ] || { kill "$server"; wait "$server"; } 2> /dev/null || true
  chmod -R u+w "$work"
  rm -rf "$work"
}
trap finish EXIT

sum_of() { if command -v sha256sum > /dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1; }

# make_program FILE VERSION: a stand-in that reports its version and has the first line of the help.
make_program() {
  printf '#!/bin/sh\n# blood-gateway: one API in front of nothing\n[ "$1" = version ] && echo "blood-gateway %s"\n' "$2" > "$1"
  chmod +x "$1"
}

platforms="macos-arm64 linux-x64 linux-arm64"
web=$work/web/bharathvaj-ganesan/blood-gateway/releases/download

# pack VERSION PLATFORM: puts what is in $work/made on the server as that version's archive.
pack() {
  local name=blood-gateway-$2 to=$web/v$1
  mkdir -p "$to"
  rm -rf "${work:?}/pack"
  mkdir "$work/pack"
  cp -RP "$work/made" "$work/pack/$name"
  tar -czf "$to/$name.tar.gz" -C "$work/pack" "$name"
  echo "$(sum_of "$to/$name.tar.gz")  $name.tar.gz" > "$to/$name.tar.gz.sha256"
}

# release VERSION [REPORTED]: archives for every platform.
release() {
  rm -rf "$work/made"
  mkdir "$work/made"
  make_program "$work/made/blood-gateway" "${2:-$1}"
  echo MIT > "$work/made/LICENSE"
  local platform
  for platform in $platforms; do pack "$1" "$platform"; done
}

# stub NAME LINE: a stand-in for a program, until the next case.
stub() { printf '#!/bin/sh\n%s\n' "$2" > "$work/stubs/$1"; chmod +x "$work/stubs/$1"; }

# begin NAME: a case with a home folder that already has a secret and a database in it, on a Mac with
# Apple silicon and macOS 15, whatever this machine is.
begin() {
  name=$1
  [ ! -d "$work/home" ] || chmod -R u+w "$work/home"
  rm -rf "${work:?}/stubs" "${work:?}/home" "${work:?}/other"
  home=$work/home
  bin=$home/.local/bin
  mkdir -p "$work/stubs" "$home/.config/blood-gateway" "$bin" "$work/other"
  echo "GATEWAY_SECRET_KEY=mine" > "$home/.config/blood-gateway/env"
  echo "my database" > "$home/.config/blood-gateway/blood-gateway.db"
  echo "my database" > "$bin/blood-gateway.db"
  echo "my database" > "$work/other/blood-gateway.db"
  echo 0.2.0 > "$work/web/latest"
  path=$work/stubs:/usr/bin:/bin:/usr/sbin:/sbin
  settings=("BLOOD_GATEWAY_TEST_SITE=$site")
  mac
}

mac() {
  stub uname 'case "$1" in -m) echo arm64 ;; *) echo Darwin ;; esac'
  stub sysctl 'echo 1'
  stub sw_vers 'echo 15.0'
}

# linux [MACHINE] [GLIBC]
linux() {
  stub uname "case \"\$1\" in -m) echo ${1:-x86_64} ;; *) echo Linux ;; esac"
  stub getconf "echo 'glibc ${2:-2.28}'"
  stub sysctl 'exit 1'
  stub sw_vers 'exit 1'
}

# install [VERSION]: runs the installer as `curl | sh` does. Sets status and said.
install() {
  status=0
  said=$(cd "$work/other" && env -i PATH="$path" HOME="$home" TMPDIR="$work" NO_PROXY=127.0.0.1 \
    "${settings[@]}" "$shell" -s "$@" < "$installer" 2>&1) || status=$?
}

bad() { printf 'not ok: %s: %s\n--- status %s, it said:\n%s\n' "$name" "$1" "$status" "$said" >&2; exit 1; }
fails() { [ "$status" != 0 ] || bad "it should have failed"; says "$1"; }
works() { [ "$status" = 0 ] || bad "it failed"; says "$1"; }
says() { case $said in *"$1"*) ;; *) bad "it should say: $1" ;; esac; }
quiet() { case $said in *"$1"*) bad "it should not say: $1" ;; esac; }
asked() { grep -q "$1" "$work/web/log" || bad "it didn't ask for $1"; }

# ends VERSION [FOLDER]: what is there afterwards. An empty version means no program at all.
ends() {
  local in=${2:-$bin} files
  files=$(ls -A "$in" 2> /dev/null | grep -v '^blood-gateway\.db$' || true)
  if [ -z "$1" ]; then
    [ -z "$files" ] || bad "something is left: $files"
  else
    [ "$files" = blood-gateway ] || bad "wrong files in the folder: $files"
    [ "$("$in/blood-gateway" version)" = "blood-gateway $1" ] || bad "not version $1"
  fi
  kept
  count=$((count + 1))
  echo "ok: ${shell##*/}: $name"
}

# Nothing of the person's own has changed.
kept() {
  local file
  for file in "$bin" "$home/.config/blood-gateway" "$work/other"; do
    [ ! -d "$file" ] || [ "$(cat "$file/blood-gateway.db")" = "my database" ] || bad "a database changed"
  done
  if [ -d "$home/.config" ]; then
    [ "$(cat "$home/.config/blood-gateway/env")" = "GATEWAY_SECRET_KEY=mine" ] || bad "the secret changed"
    [ "$(ls -A "$home/.config/blood-gateway" | tr '\n' ' ')" = "blood-gateway.db env " ] || bad "new files beside the secret"
  fi
}

mkdir "$work/web"
for version in 0.1.0 0.2.0; do release "$version"; done
release 0.3.0
for file in "$web"/v0.3.0/*.sha256; do echo "$(printf '%064d' 0)  wrong" > "$file"; done
release 0.4.0
release 0.5.0
for file in "$web"/v0.5.0/*.sha256; do : > "$file"; done
release 0.6.0 0.1.0
# An archive with a link where the program should be, and one with something that doesn't run.
rm "$work/made/blood-gateway"; ln -s /bin/sh "$work/made/blood-gateway"
for platform in $platforms; do pack 0.7.0 "$platform"; done
rm "$work/made/blood-gateway"; echo "not a program" > "$work/made/blood-gateway"
for platform in $platforms; do pack 0.8.0 "$platform"; done

# Answers like GitHub: releases/latest leads to the tag's page. Version 0.4.0 breaks off halfway.
cat > "$work/server.py" <<'P'
import http.server, os, sys
root = sys.argv[1]
log = open(root + "/log", "a")
class Handler(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self): self.answer(False)
    def do_GET(self): self.answer(True)
    def log_message(self, *a): pass
    def answer(self, body):
        print(self.path, file=log, flush=True)
        if self.path.endswith("/releases/latest"):
            self.send_response(302)
            tag = open(root + "/latest").read().strip()
            self.send_header("Location", self.path[:-len("/latest")] + ("/tag/v" + tag if tag else ""))
            return self.end_headers()
        try: data = open(root + self.path, "rb").read()
        except OSError: return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if body: self.wfile.write(data[:len(data) // 2] if "v0.4.0" in self.path and self.path.endswith(".gz") else data)
server = http.server.HTTPServer(("127.0.0.1", 0), Handler)
with open(root + "/port.new", "w") as file: print(server.server_port, file=file)
os.rename(root + "/port.new", root + "/port")
server.serve_forever()
P
python3 "$work/server.py" "$work/web" & server=$!
for _ in $(seq 100); do [ -e "$work/web/port" ] && break; sleep 0.1; done
site=http://127.0.0.1:$(cat "$work/web/port")

count=0
cases() {
  begin "fresh install, with a secret and a database there"
  install; works "blood-gateway 0.2.0 is in $bin."; says "already. It was left as it is"; quiet "mkdir"
  says "\"$bin/blood-gateway\" serve"; says "export PATH=\"$bin:"; says "/backstage/"; ends 0.2.0

  begin "empty home folder"
  rm -rf "$home"; mkdir "$home"; mkdir "$home/x"
  install; works "0.2.0 is in $bin."; says "Make a secret, once"
  says '(umask 077; set -C; echo "GATEWAY_SECRET_KEY=$(openssl rand -base64 32)" > ~/.config/blood-gateway/env)'
  [ ! -e "$home/.config" ] || bad "it made a settings folder"
  [ "$("$bin/blood-gateway" version)" = "blood-gateway 0.2.0" ] || bad "not version 0.2.0"
  [ "$(ls -A "$home" | tr '\n' ' ')" = ".local x " ] || bad "it left something else in the home folder"
  count=$((count + 1)); echo "ok: ${shell##*/}: $name"

  begin "the printed steps work and keep a secret that is there"
  rm "$home/.config/blood-gateway/env"
  install; works "Make a secret, once"
  steps=$(printf '%s\n' "$said" | sed -n '/umask/p')
  if [ -x /usr/bin/openssl ]; then
    for _ in 1 2; do env -i PATH=/usr/bin:/bin HOME="$home" "$shell" -c "$steps" 2> /dev/null || true; done
    [ "$(grep -c '^GATEWAY_SECRET_KEY=.\{44\}$' "$home/.config/blood-gateway/env")" = 1 ] || bad "no secret was made"
    first=$(cat "$home/.config/blood-gateway/env")
    env -i PATH=/usr/bin:/bin HOME="$home" "$shell" -c "$steps" 2> /dev/null && bad "the step replaced a secret"
    [ "$(cat "$home/.config/blood-gateway/env")" = "$first" ] || bad "the secret changed"
  fi
  echo "GATEWAY_SECRET_KEY=mine" > "$home/.config/blood-gateway/env"
  ends 0.2.0

  begin "folder in PATH already"
  path=$bin:$path; install; works "; blood-gateway serve)"; quiet "export PATH"; ends 0.2.0

  begin "folder of your choice, with a space in its name"
  settings+=("BLOOD_GATEWAY_FOLDER=$work/other/my programs")
  install; works "0.2.0 is in $work/other/my programs."; ends 0.2.0 "$work/other/my programs"

  begin "folder that isn't a whole path"
  settings+=(BLOOD_GATEWAY_FOLDER=here); install; fails "starts with a slash"; ends ""

  begin "a version of your choice"
  install 0.1.0; works "0.1.0 is in"; ends 0.1.0

  begin "a version written as a tag"
  install v0.1.0; works "0.1.0 is in"; ends 0.1.0

  begin "update"
  make_program "$bin/blood-gateway" 0.1.0; install; works "It replaced version 0.1.0."; says "start it again"; quiet "openssl"; ends 0.2.0

  begin "same version"
  make_program "$bin/blood-gateway" 0.2.0; install; works "already in"; ends 0.2.0

  begin "newer than the latest release"
  make_program "$bin/blood-gateway" 0.10.0; install; works "newer than the latest"; ends 0.10.0

  begin "an older version when asked for"
  make_program "$bin/blood-gateway" 0.10.0; install 0.1.0; works "0.1.0 is in"; ends 0.1.0

  begin "damaged program is replaced"
  printf '\0blood-gateway: one API in front of' > "$bin/blood-gateway"; chmod +x "$bin/blood-gateway"
  install; works "0.2.0 is in"; ends 0.2.0

  begin "wrong checksum"
  make_program "$bin/blood-gateway" 0.1.0; install 0.3.0; fails "doesn't match its checksum"; ends 0.1.0

  begin "empty checksum"
  install 0.5.0; fails "doesn't match its checksum"; ends ""

  begin "download cut off"
  make_program "$bin/blood-gateway" 0.1.0; install 0.4.0; fails "did not finish"; ends 0.1.0

  begin "another version in the release"
  install 0.6.0; fails "is not blood-gateway 0.6.0"; ends ""

  begin "link in the release"
  install 0.7.0; fails "holds no program"; ends ""

  begin "program that doesn't run"
  make_program "$bin/blood-gateway" 0.1.0; install 0.8.0; fails "doesn't run on this machine"; ends 0.1.0

  begin "no such version"
  install 9.9.9; fails "could not be downloaded"; ends ""

  begin "not a version"
  install ../0.1.0; fails "is not a version"; ends ""

  begin "two versions"
  install 0.1.0 0.2.0; fails "one version at most"; ends ""

  begin "no release yet"
  : > "$work/web/latest"; install; fails "There is no release yet"; ends ""

  begin "nobody answers"
  settings=(BLOOD_GATEWAY_TEST_SITE=http://127.0.0.1:1); install; fails "could not be reached"; ends ""

  # Root may write anywhere.
  if [ "$(id -u)" != 0 ]; then
    begin "folder that can't be written"
    chmod a-w "$bin"; install; fails "You can't write to"; ends ""

    begin "folder that can't be made"
    settings+=("BLOOD_GATEWAY_FOLDER=$bin/in/it"); chmod a-w "$bin"; install; fails "could not be made"; ends ""
  fi

  begin "something else in the way"
  echo "echo hello" > "$bin/blood-gateway"; install; fails "left alone"
  [ "$(cat "$bin/blood-gateway")" = "echo hello" ] || bad "the file changed"
  rm "$bin/blood-gateway"; ends ""

  begin "link in the way"
  make_program "$work/other/real" 0.1.0; ln -s "$work/other/real" "$bin/blood-gateway"
  install; fails "left alone"; [ -L "$bin/blood-gateway" ] || bad "the link is gone"; ends 0.1.0

  begin "folder in the way"
  mkdir "$bin/blood-gateway"; install; fails "left alone"; rmdir "$bin/blood-gateway"; ends ""

  begin "the earlier program stays when the new one won't go in"
  make_program "$bin/blood-gateway" 0.1.0; stub mv 'exit 1'
  install; fails "could not be written"; ends 0.1.0

  begin "the earlier program stays after Control-C"
  make_program "$bin/blood-gateway" 0.1.0; stub mv 'kill -INT "$PPID"; exit 1'
  install; [ "$status" != 0 ] || bad "it should have stopped"; ends 0.1.0

  for pair in "x86_64 x64" "amd64 x64" "aarch64 arm64" "arm64 arm64"; do
    begin "Linux on ${pair% *}"
    : > "$work/web/log"
    linux "${pair% *}"; install; works "0.2.0 for linux-${pair#* }"; asked "blood-gateway-linux-${pair#* }.tar.gz"; ends 0.2.0
  done

  begin "Mac under Rosetta"
  : > "$work/web/log"
  stub uname 'case "$1" in -m) echo x86_64 ;; *) echo Darwin ;; esac'
  install; works "for macos-arm64"; asked blood-gateway-macos-arm64.tar.gz; ends 0.2.0

  begin "newer Linux"
  linux x86_64 2.41; install; works "0.2.0 is in"; ends 0.2.0

  begin "older Linux"
  linux x86_64 2.17; install; fails "needs glibc 2.28 or later, and this Linux has 2.17"; ends ""

  begin "Linux with another C library"
  linux; stub getconf 'exit 1'; install; fails "another C library"; ends ""

  begin "Linux on another processor"
  linux armv7l; install; fails "no release for armv7l"; ends ""

  begin "Intel Mac"
  stub sysctl "exit 1"; install; fails "Apple silicon"; ends ""

  begin "macOS 14"
  stub sw_vers "echo 14.7.1"; install; fails "macOS 15 or later"; ends ""

  begin "another system"
  stub uname "echo FreeBSD"; install; fails "this is FreeBSD"; ends ""

  begin "sudo"
  stub id "echo 0"; settings+=(SUDO_USER=me); install; fails "without sudo"; ends ""

  begin "signed in as root"
  stub id "echo 0"; install; works "0.2.0 is in"; ends 0.2.0

  for other in https://example.com http://127.0.0.1 http://127.0.0.1:80@example.com http://127.0.0.1.example.com:80; do
    begin "test address $other"
    settings=("BLOOD_GATEWAY_TEST_SITE=$other"); install; fails "has to be http://127.0.0.1:PORT"; ends ""
  done
}

for shell in /bin/sh /bin/dash /bin/bash; do [ ! -x "$shell" ] || cases; done

# A script that arrives in part does nothing, wherever it breaks off.
shell=/bin/sh
begin "script cut off"
whole=$installer
installer=$work/part.sh
size=$(($(wc -c < "$whole")))
for at in $(seq 1 211 "$size") $(seq $((size - 20)) $((size - 2))); do
  head -c "$at" "$whole" > "$installer"
  install
  [ -z "$(ls -A "$bin" | grep -v '\.db$' || true)" ] || bad "it ran after $at bytes"
done
ends ""
installer=$whole

if [ -n "$real" ]; then
  to=$web/v$real_version
  rm -rf "$to"; mkdir -p "$to"
  cp "$real" "$real.sha256" "$to/"
  begin "the real archive, on this machine as it is"
  rm "$work"/stubs/*
  install "$real_version"; works "blood-gateway $real_version is in"; asked "$(basename "$real")"; ends "$real_version"
fi

echo "$count cases passed"
