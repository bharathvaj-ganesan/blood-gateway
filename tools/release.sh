#!/usr/bin/env bash
# Tests and builds the gateway on this machine, and packs what a release would hand out for it:
#   dist/blood-gateway-<macos|linux>-<arm64|x64>.tar.gz           the program and its licenses
#   dist/blood-gateway-<macos|linux>-<arm64|x64>.tar.gz.sha256    its checksum, for `shasum -c`
#   dist/notes.md                                                 the release's text, from CHANGELOG.md
#
# usage: tools/release.sh [--notes]
#
# With --notes it checks the version and writes only the text. Nothing leaves this machine either
# way. A pushed tag such as v0.1.0 makes the draft release: .github/workflows/release.yml runs this
# script on each platform.
#
# It needs Blood 0.0.25, clang, Node 20 or later and python3. A build for Linux also needs a system
# with glibc 2.28, as .github/workflows/archives.yml has it, to run on every Linux that we name.
set -euo pipefail
cd "$(dirname "$0")/.."

BLOOD_VERSION=0.0.25
MIN_MACOS=15.0
MIN_GLIBC=2.28
repo=bharathvaj-ganesan/blood-gateway
site=https://bharathvaj-ganesan.github.io/blood-gateway

say() { printf '%s\n' "$@"; }
die() { printf 'release.sh: %s\n' "$*" >&2; exit 1; }

only_notes=
case "$#:${1:-}" in
  0:) ;;
  1:--notes) only_notes=1 ;;
  *) sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//p;}' "$0"; [ "${1:-}" = --help ] && exit 0; exit 2 ;;
esac

# The version stands in three places, and a tag is the fourth. The built program is asked below.
version=$(sed -n 's/^ *version: "\([0-9.]*\)"$/\1/p' package.blood)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "package.blood has no version such as 0.1.0"
constant=$(sed -n 's/^pub const VERSION: str = "\(.*\)"$/\1/p' src/main.blood)
[ "$constant" = "$version" ] || die "package.blood says $version, but VERSION in src/main.blood is '$constant'"
tag=v$version
if [ "${GITHUB_REF_TYPE:-}" = tag ]; then
  [ "$GITHUB_REF_NAME" = "$tag" ] || die "the tag is $GITHUB_REF_NAME, but package.blood says $version"
fi

# Its section of the changelog: "## 0.1.0 (2026-12-31)".
heading=$(grep -E "^## ${version//./\\.}( |\$)" CHANGELOG.md | head -n 1) || die "CHANGELOG.md has no section for $version"
dated=
[[ $heading =~ \([0-9]{4}-[0-9]{2}-[0-9]{2}\)$ ]] && dated=1
if [ "${GITHUB_REF_TYPE:-}" = tag ] && [ -z "$dated" ]; then
  die "give the section for $version in CHANGELOG.md its date: ## $version ($(date +%F))"
fi
mkdir -p dist
changes=$(awk -v heading="$heading" '$0 == heading { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md | sed '/./,$!d')
[ -n "$changes" ] || die "the section for $version in CHANGELOG.md is empty"
{
  printf '%s\n' "$changes"
  cat << END

### Install

Paste this into a terminal, now or to update later. It checks the download against its checksum, needs no password and leaves your database and secret alone. [Read the script](https://github.com/$repo/blob/main/docs/install.sh) first.

\`\`\`sh
curl -fsSL $site/install.sh | sh
\`\`\`

### Or download an archive

| For | File | Needs |
|---|---|---|
| Mac with Apple silicon | \`blood-gateway-macos-arm64.tar.gz\` | macOS 15 or later |
| Linux on Intel or AMD | \`blood-gateway-linux-x64.tar.gz\` | glibc $MIN_GLIBC or later, CA certificates |
| Linux on 64-bit ARM | \`blood-gateway-linux-arm64.tar.gz\` | glibc $MIN_GLIBC or later, CA certificates |

There is no program for Macs with Intel processors, for Windows, or for Alpine and others that use musl. Debian 10, Ubuntu 20.04 and RHEL 8 are new enough. The package \`ca-certificates\` brings the CA certificates.

Put the archive and its \`.sha256\` file in one folder. This checks and unpacks it, here on a Mac:

\`\`\`sh
shasum -a 256 -c blood-gateway-macos-arm64.tar.gz.sha256
tar -xzf blood-gateway-macos-arm64.tar.gz
./blood-gateway-macos-arm64/blood-gateway version
\`\`\`

On Linux, use \`sha256sum -c\`. The checksum shows that a file arrived whole. It can't show that nobody tampered with the release. If a browser downloaded the archive on a Mac, read the next section before the last line.

Then follow the [README](https://github.com/$repo/blob/$tag/README.md#run-it) from "Make a secret". Where it writes \`./blood_gateway\`, which is the name of a build, write the path of \`blood-gateway\` instead.

### If your Mac blocks it

Apple hasn't checked this program, and it isn't signed with an Apple developer certificate. macOS therefore blocks a copy that a browser downloaded. A copy from the install line isn't blocked, because \`curl\` doesn't mark its downloads as coming from the internet.

If you trust the download, remove that mark from the unpacked program:

\`\`\`sh
xattr -d com.apple.quarantine blood-gateway-macos-arm64/blood-gateway
\`\`\`

Or run the program once, close the message without moving it to the Trash, then go to System Settings, Privacy & Security, and choose Open Anyway. A Mac that your work or school manages may not allow either.
END
} > dist/notes.md

if [ -n "$only_notes" ]; then
  say "wrote dist/notes.md for $version"
  exit
fi

case "$(uname -s)/$(uname -m)" in
  Darwin/arm64) platform=macos-arm64 ;;
  Linux/x86_64) platform=linux-x64 ;;
  Linux/aarch64) platform=linux-arm64 ;;
  *) die "there is no release for $(uname -s) on $(uname -m)" ;;
esac
name=blood-gateway-$platform

blood=$(command -v blood || true)
[ -n "$blood" ] || blood=$HOME/.blood/bin/blood
[ -x "$blood" ] || die "Blood $BLOOD_VERSION is not installed, see https://blood-lang.org"
found=$("$blood" --version | awk '{ print $2; exit }')
[ "$found" = "$BLOOD_VERSION" ] || die "needs Blood $BLOOD_VERSION, but $blood is $found"

dirty=$(git status --porcelain)
[ -z "$dirty" ] || [ "${GITHUB_ACTIONS:-}" != true ] || die "the build has changes that aren't committed: $dirty"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ "$platform" = macos-arm64 ]; then
  export MACOSX_DEPLOYMENT_TARGET=$MIN_MACOS
else
  # Blood's own choice leaves out processors that people have at home, such as the Raspberry Pi 4's
  # and Intel's without AVX2.
  export BLOOD_CPU=generic
  # Red Hat's clang makes programs that always load at the same address, unless it is asked.
  mkdir "$work/cc"
  printf '#!/bin/sh\nexec %q --start-no-unused-arguments -fPIE -pie --end-no-unused-arguments "$@"\n' "$(command -v clang)" > "$work/cc/clang"
  chmod +x "$work/cc/clang"
  export BLOOD_CC=$work/cc/clang
fi

"$blood" pkg fetch
"$blood" check
"$blood" lint
"$blood" test
"$blood" build
[ "$(./blood_gateway version)" = "blood-gateway $version" ] || die "the program says '$(./blood_gateway version)' instead of 'blood-gateway $version'"
./blood_gateway config check config.example.json
node tests/e2e.mjs ./blood_gateway
node tests/fuzz.mjs ./blood_gateway 15 1

# What the program needs has to be what the notes, the installer and the changelog promise.
if [ "$platform" = macos-arm64 ]; then
  needs=$(otool -l blood_gateway | awk '$1 == "minos" { print $2 }')
  [ "$needs" = "$MIN_MACOS" ] || die "the program needs macOS $needs instead of $MIN_MACOS"
  libraries=$(otool -L blood_gateway | sed 1d | awk '{ print $1 }')
  [ "$libraries" = /usr/lib/libSystem.B.dylib ] || die "the program links to more than the system: $libraries"
  codesign --verify --strict blood_gateway
  needs="macOS $needs"
else
  needs=$(objdump -T blood_gateway | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -n 1)
  needs=${needs#GLIBC_}
  [ "$(printf '%s\n' "$needs" "$MIN_GLIBC" | sort -V | tail -n 1)" = "$MIN_GLIBC" ] ||
    die "the program needs glibc $needs, and we promise $MIN_GLIBC. Build it on a system with glibc $MIN_GLIBC, as .github/workflows/archives.yml does"
  libraries=$(objdump -p blood_gateway | awk '$1 == "NEEDED" { print $2 }')
  for library in $libraries; do
    case $library in libc.so.6 | libm.so.6 | libdl.so.2 | libpthread.so.0 | ld-linux-*.so.*) ;; *) die "the program links to $library, which isn't part of glibc" ;; esac
  done
  readelf -h blood_gateway | grep -q 'Type: *DYN' || die "the program isn't position independent"
  needs="glibc $needs"
fi

mkdir -p "$work/$name/licenses"
cp blood_gateway "$work/$name/blood-gateway"
cp LICENSE "$work/$name/"
cp tools/licenses/* "$work/$name/licenses/"
chmod -R u=rwX,go=rX "$work/$name"
rm -f "dist/$name.tar.gz" "dist/$name.tar.gz.sha256"
# Without these, macOS adds files of its own, and the archive names the person who made it.
if tar --version | grep -q GNU; then owner=(--owner=0 --group=0 --numeric-owner); else owner=(--uid 0 --gid 0 --numeric-owner --no-xattrs --no-mac-metadata); fi
tar "${owner[@]}" -czf "dist/$name.tar.gz" -C "$work" "$name"
(
  cd dist
  if command -v sha256sum > /dev/null; then sha256sum "$name.tar.gz"; else shasum -a 256 "$name.tar.gz"; fi > "$name.tar.gz.sha256"
)

tools/try.sh "dist/$name.tar.gz" "$version"
tools/test-install.sh "dist/$name.tar.gz" "$version"

say "" "Release notes:" ""
sed 's/^/  /' dist/notes.md
say "" "Made for $platform, where the program needs ${needs:-nothing} or later and links to:" "$libraries" ""
ls -l "dist/$name.tar.gz" "dist/$name.tar.gz.sha256"
cat "dist/$name.tar.gz.sha256"
say "" "In the archive:"
tar -tzf "dist/$name.tar.gz"
say "" "Nothing was published. To make the draft release, with archives for the other platforms, push the tag:" \
  "  git tag $tag && git push origin $tag"
[ -z "$dirty" ] || say "" "This archive has changes in it that aren't committed:" "$dirty"
[ -n "$dated" ] || say "First give the section for $version in CHANGELOG.md its date: ## $version ($(date +%F))"
