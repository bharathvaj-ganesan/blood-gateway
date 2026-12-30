#!/usr/bin/env bash
# Checks that the version is the same everywhere, and prints the text of its release: its section of
# CHANGELOG.md, and how to run the image.
#
# usage: tools/release.sh > notes.md
#
# It publishes nothing. A pushed tag such as v0.1.0 does: .github/workflows/release.yml makes the draft
# release with this text, and docker.yml publishes the image.
set -euo pipefail
cd "$(dirname "$0")/.."

repo=bharathvaj-ganesan/blood-gateway
die() { printf 'release.sh: %s\n' "$*" >&2; exit 1; }
[ "$#" = 0 ] || { sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//p;}' "$0"; [ "$1" = --help ] && exit 0; exit 2; }

# The version stands in three places, and a tag is the fourth. docker.yml asks the built program.
version=$(sed -n 's/^ *version: "\([0-9.]*\)"$/\1/p' package.blood)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "package.blood has no version such as 0.1.0"
constant=$(sed -n 's/^pub const VERSION: str = "\(.*\)"$/\1/p' src/main.blood)
[ "$constant" = "$version" ] || die "package.blood says $version, but VERSION in src/main.blood is '$constant'"
tag=v$version
if [ "${GITHUB_REF_TYPE:-}" = tag ] && [ "$GITHUB_REF_NAME" != "$tag" ]; then
  die "the tag is $GITHUB_REF_NAME, but package.blood says $version"
fi

# Its section of the changelog: "## 0.1.0 (2026-12-31)".
heading=$(grep -E "^## ${version//./\\.}( |\$)" CHANGELOG.md | head -n 1) || die "CHANGELOG.md has no section for $version"
if ! [[ $heading =~ \([0-9]{4}-[0-9]{2}-[0-9]{2}\)$ ]]; then
  undated="give the section for $version in CHANGELOG.md its date: ## $version ($(date +%F))"
  [ "${GITHUB_REF_TYPE:-}" != tag ] || die "$undated"
  printf 'Before the tag, %s\n' "$undated" >&2
fi
changes=$(awk -v heading="$heading" '$0 == heading { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md | sed '/./,$!d')
[ -n "$changes" ] || die "the section for $version in CHANGELOG.md is empty"

cat << END
$changes

### Run it

You need Docker on Linux, on x64 or 64-bit ARM. This makes a secret, starts the gateway and makes your admin account:

\`\`\`sh
(umask 077; set -C
 echo "GATEWAY_SECRET_KEY=\$(openssl rand -base64 32)" > blood-gateway.env)

docker run -d --name blood-gateway --restart unless-stopped --stop-timeout 35 \\
  --env-file blood-gateway.env -p 127.0.0.1:8080:8080 -v blood-gateway:/data \\
  --read-only --cap-drop ALL --security-opt no-new-privileges \\
  ghcr.io/$repo:$version

docker exec blood-gateway blood-gateway users create admin --role admin
\`\`\`

The last command prints the password once. Sign in with it at \`http://127.0.0.1:8080/backstage/\`. Keep a copy of \`blood-gateway.env\`: the provider keys you add can't be read without it.

[docs/docker.md](https://github.com/$repo/blob/$tag/docs/docker.md) has the steps for Compose and Coolify, for TLS, and for backups and updates.
END
