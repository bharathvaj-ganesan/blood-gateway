# 0019. Install with one line, into the home folder

- Status: Accepted
- Date: 2026-12-30

## Problem

With the archives of [0018](0018-a-tag-makes-a-draft-release.md), someone has to choose the right one, check it, unpack it, put it somewhere and, on a Mac, get it past macOS. Every update repeats that, so people would stay on old versions.

## Decision

`docs/install.sh`, served by the website, does it in one line and also updates:

```sh
curl -fsSL https://bharathvaj-ganesan.github.io/blood-gateway/install.sh | sh
```

- It stops, and says why, where no release would run: Intel Macs, macOS before 15, glibc before 2.28, musl.
- It compares the download with its checksum and asks the new program for its version before anything is replaced.
- It writes one file, `~/.local/bin/blood-gateway`, and refuses to run with `sudo`. It replaces only an earlier blood-gateway.
- It never writes a database or a secret, starts nothing and edits no shell profile. It prints the next steps instead.
- The printed steps start the gateway in `~/.config/blood-gateway`, because the database is made in the folder where the program starts.

The structure follows [Bloodnote's installer](https://github.com/bharathvaj-ganesan/bloodnote/blob/main/docs/install.sh).

## Alternatives

- **Only the archives.** They stay as the second way, and as the only way for people who don't want to run a script from the internet.
- **`/usr/local/bin`.** In everyone's `PATH`, but it needs a password on most machines.
- **Make the secret and start a service.** Fewer steps, but a script that people run without reading shouldn't create keys or things that run in the background.
- **Homebrew or a Linux package.** Familiar, but each covers only some of the machines and is one more thing to keep up to date.

## Consequences

- Files that `curl` downloads aren't marked as coming from the internet, so macOS doesn't ask before the first start. The script says that Apple hasn't checked the program.
- People run code from our website. Whoever can change `main` can change what the line does, without a new release.
- The script depends on the names of the release files and on where `releases/latest` leads.
- `~/.local/bin` isn't in `PATH` on every machine. The script then prints the line that adds it.
- `tools/test-install.sh` tries updates, refusals and damaged downloads with made-up releases. It can't tell whether GitHub still answers the same way.

## Think again when

Blood-gateway gets a package that people already know how to install, or an installed gateway should start by itself.
