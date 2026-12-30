#!/bin/sh
# Installs blood-gateway, or updates it:
#   curl -fsSL https://bharathvaj-ganesan.github.io/blood-gateway/install.sh | sh
# To get one certain version:
#   curl -fsSL https://bharathvaj-ganesan.github.io/blood-gateway/install.sh | sh -s 0.1.0
#
# It downloads the release for this machine from GitHub, compares it with the checksum published
# beside it, and puts one file, blood-gateway, into ~/.local/bin. It needs no password. It starts
# nothing, changes no settings, and never writes to a database or a secret: it only tells you how to
# make your own.
#
# The checksum shows that the download arrived whole, not that nobody tampered with the release.
# Apple hasn't checked the program for Macs.
#
#   BLOOD_GATEWAY_FOLDER=/some/folder   puts the program there instead
#
# The structure follows Bloodnote's installer (MIT, https://github.com/bharathvaj-ganesan/bloodnote),
# which follows BloodQL's (MIT, https://github.com/UrosNikolic/bloodql).
set -eu

main() {
    [ "$#" -le 1 ] || stop "Give one version at most, such as 0.1.0."
    PATH="$PATH:/usr/bin:/bin:/usr/sbin:/sbin"

    # Someone who signs in as root, as in a container, may install it for root.
    [ "$(id -u)" != 0 ] || [ -z "${SUDO_USER:-}" ] || stop "Run this without sudo. It needs no password."
    for tool in curl tar mktemp; do
        command -v "$tool" > /dev/null || stop "This needs $tool, which isn't installed."
    done
    platform
    name="blood-gateway-$system-$chip"

    site=https://github.com
    protocol='=https'
    if [ -n "${BLOOD_GATEWAY_TEST_SITE:-}" ]; then
        # Only for tools/test-install.sh, so nothing but a port of this machine will do.
        port="${BLOOD_GATEWAY_TEST_SITE#http://127.0.0.1:}"
        case "$port" in "" | *[!0-9]*) stop "BLOOD_GATEWAY_TEST_SITE has to be http://127.0.0.1:PORT." ;; esac
        site="http://127.0.0.1:$port"
        protocol='=http'
    fi
    releases="$site/bharathvaj-ganesan/blood-gateway/releases"

    if [ "$#" = 1 ]; then
        version="${1#v}"
    else
        # GitHub sends releases/latest on to releases/tag/v0.1.0, or to releases if there is none.
        latest="$(fetch -sS -I -o /dev/null -w '%{redirect_url}' "$releases/latest")" || stop "GitHub could not be reached. Nothing was installed."
        [ "$latest" != "$releases" ] || stop "There is no release yet. Nothing was installed."
        version="${latest#"$releases/tag/v"}"
    fi
    case "$version" in "" | *[!0-9.]*) stop "'$version' is not a version such as 0.1.0. Nothing was installed." ;; esac

    folder="${BLOOD_GATEWAY_FOLDER:-$HOME/.local/bin}"
    case "$folder" in /*) ;; *) stop "BLOOD_GATEWAY_FOLDER has to be a whole path that starts with a slash." ;; esac
    program="$folder/blood-gateway"

    old=
    if [ -e "$program" ] || [ -L "$program" ]; then
        # Only blood-gateway makes room for blood-gateway. The text is the first line of its help, so
        # nothing else has to be run to find out.
        if [ -L "$program" ] || [ ! -f "$program" ] || ! LC_ALL=C grep -q 'blood-gateway: one API in front of' "$program"; then
            stop "$program is something else, so it was left alone. Nothing was installed."
        fi
        old="$(reported "$program")"
        if [ "$old" = "$version" ]; then echo "blood-gateway $version is already in $folder. Nothing to do."; return; fi
        if [ -n "$old" ] && [ "$#" = 0 ] && [ "$(printf '%s\n' "$old" "$version" | sort -V | tail -n 1)" = "$old" ]; then
            echo "blood-gateway $old in $folder is newer than the latest release, $version. Nothing to do."; return
        fi
    fi

    mkdir -p "$folder" 2> /dev/null || stop "$folder could not be made. Nothing was installed."
    # Beside the program's place, so that moving it there is only a change of name.
    work="$(mktemp -d "$folder/.blood-gateway.install.XXXXXX" 2> /dev/null)" || stop "You can't write to $folder. Nothing was installed."
    trap 'rm -rf "$work"' EXIT
    trap 'exit 1' HUP INT TERM

    echo "Getting blood-gateway $version for $system-$chip"
    fetch -sSL -o "$work/sum" "$releases/download/v$version/$name.tar.gz.sha256" || stop "Version $version could not be downloaded for $system-$chip. Nothing was installed."
    fetch -L --progress-bar -o "$work/archive" "$releases/download/v$version/$name.tar.gz" || stop "The download did not finish. Nothing was installed."
    wanted="$(cut -d ' ' -f 1 "$work/sum")"
    [ "${#wanted}" = 64 ] && [ "$(sum_of "$work/archive")" = "$wanted" ] || stop "The download doesn't match its checksum. Nothing was installed."

    # Only the program is unpacked. The licenses beside it are in the release's archive.
    tar -xzf "$work/archive" -C "$work" "$name/blood-gateway" 2> /dev/null || stop "The download could not be unpacked. Nothing was installed."
    new="$work/$name/blood-gateway"
    if [ -L "$new" ] || [ ! -f "$new" ]; then stop "The download holds no program. Nothing was installed."; fi
    chmod 755 "$new"
    found="$(reported "$new")"
    [ -n "$found" ] || stop "The program doesn't run on this machine. Nothing was installed."
    [ "$found" = "$version" ] || stop "The download is not blood-gateway $version. Nothing was installed."

    # One change of name, so there is always a whole program. A gateway that runs keeps its old one.
    mv -f "$new" "$program" || stop "$program could not be written. Nothing was installed."

    echo
    echo "blood-gateway $version is in $folder."
    if [ -n "$old" ]; then
        echo "It replaced version $old. If the gateway is running, stop it and start it again."
    else
        next_steps
    fi
}

# Sets system and chip, or stops where no release would run.
platform() {
    case "$(uname -s)" in
        Darwin)
            system=macos
            chip=arm64
            # In a terminal that runs under Rosetta, uname says x86_64 on Apple silicon too. sysctl doesn't.
            [ "$(sysctl -n hw.optional.arm64 2> /dev/null)" = 1 ] || stop "On a Mac, blood-gateway needs Apple silicon, and this one has an Intel processor."
            macos="$(SYSTEM_VERSION_COMPAT=0 sw_vers -productVersion)"
            [ "${macos%%.*}" -ge 15 ] || stop "blood-gateway needs macOS 15 or later, and this Mac has macOS $macos."
            ;;
        Linux)
            system=linux
            case "$(uname -m)" in
                x86_64 | amd64) chip=x64 ;;
                aarch64 | arm64) chip=arm64 ;;
                *) stop "There is no release for $(uname -m) processors." ;;
            esac
            # Such as "glibc 2.39". Alpine and others with musl have no answer.
            glibc="$(getconf GNU_LIBC_VERSION 2> /dev/null)" || glibc=
            case "$glibc" in "glibc "*) ;; *) stop "blood-gateway needs a Linux with glibc 2.28 or later, and this one has another C library." ;; esac
            glibc="${glibc#glibc }"
            [ "$(printf '%s\n' 2.28 "$glibc" | sort -V | head -n 1)" = 2.28 ] || stop "blood-gateway needs glibc 2.28 or later, and this Linux has $glibc."
            ;;
        *) stop "blood-gateway runs on macOS and Linux, and this is $(uname -s)." ;;
    esac
}

next_steps() {
    settings="$HOME/.config/blood-gateway"
    # The command as someone can type it here.
    command=blood-gateway
    if [ "$(command -v blood-gateway || true)" != "$program" ]; then command="\"$program\""; fi

    echo
    if [ -e "$settings/env" ]; then
        echo "Your secret is in ~/.config/blood-gateway/env already. It was left as it is."
    else
        echo "Make a secret, once. It encrypts provider keys:"
        echo
        echo "  mkdir -p ~/.config/blood-gateway"
        # shellcheck disable=SC2016 # this is for the reader to run
        echo '  (umask 077; set -C; echo "GATEWAY_SECRET_KEY=$(openssl rand -base64 32)" > ~/.config/blood-gateway/env)'
    fi
    echo
    echo "Then start it. Its database, blood-gateway.db, is in the folder it starts in:"
    echo
    echo "  (cd ~/.config/blood-gateway; set -a; . ./env; $command serve)"
    echo
    echo "Open http://127.0.0.1:8080/backstage/ on this machine and sign up. The first account is an admin."
    echo "Add a provider key under Providers, and make a key for your apps under Keys."
    echo
    if [ "$command" != blood-gateway ]; then
        echo "To write only blood-gateway, add this line to your shell's profile:"
        echo
        echo "  export PATH=\"$folder:\$PATH\""
        echo
    fi
    if [ "$system" = linux ] && [ ! -e /etc/ssl/certs/ca-certificates.crt ] && [ ! -e /etc/pki/tls/certs/ca-bundle.crt ] && [ ! -e /etc/ssl/ca-bundle.pem ] && [ ! -e /etc/ssl/cert.pem ]; then
        echo "This Linux seems to have no list of certificate authorities, and the gateway can't reach"
        echo "providers without one. Install the package ca-certificates."
        echo
    fi
    echo "To update it, run the line that installed it again. To remove it, delete $program."
    echo "How to use it: https://github.com/bharathvaj-ganesan/blood-gateway#readme"
}

fetch() { curl -f --proto "$protocol" --tlsv1.2 --connect-timeout 20 "$@"; }

# The version that a program reports, or nothing if it doesn't run or is something else.
reported() { "$1" version 2> /dev/null < /dev/null | sed -n '1s/^blood-gateway \([0-9][0-9.]*\)$/\1/p' || true; }

sum_of() {
    if command -v sha256sum > /dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d ' ' -f 1
}

stop() { echo "$1" >&2; exit 1; }

# Everything is in functions up to here, so a download of this script that was cut off runs nothing.
{ main "$@"; }
