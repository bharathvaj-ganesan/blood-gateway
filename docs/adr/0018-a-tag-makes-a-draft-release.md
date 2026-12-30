# 0018. A tag makes a draft release, with unsigned programs that run on older systems

- Status: Accepted
- Date: 2026-12-30

## Problem

Until now, using the gateway meant installing Blood and clang and building it. People should be able to download a program that runs. That raises three questions: who may publish, which machines it has to run on, and whether Apple checks it.

## Decision

A pushed tag such as `v0.1.0` tests and builds an archive for each platform and makes a **draft** release. A person reads it and publishes it.

- The version in `package.blood`, the constant in `src/main.blood`, what the built program reports, the changelog and the tag have to agree, or the build stops.
- Actions are pinned by commit, and Blood by checksum. Only the job that makes the draft may write, and it runs nothing from the repository.
- `tools/release.sh` is the whole build, so anyone can run it on their own machine. It publishes nothing.

There are three platforms, and the script checks what each program needs:

| Platform | Needs | How |
|---|---|---|
| macOS arm64 | macOS 15 | The oldest that Blood 0.0.25 supports by default. Built and tested on it. It links only to the system's own library |
| Linux x64 and arm64 | glibc 2.28 | Built and tested in AlmaLinux 8, because a program needs at least the glibc it was built with |

Linux programs are built with `BLOOD_CPU=generic`. Blood's own choice needs AVX2, or on ARM the instructions of 2016, which leaves out the Raspberry Pi 4 and many small home servers.

The programs aren't signed by an Apple developer or notarised. The release notes say so, and say what to do when macOS blocks one.

## Alternatives

- **Publish without a draft.** One step less, but a mistake would reach everyone who runs the install line.
- **Build on Ubuntu 24.04.** Simpler, but the program then needs glibc 2.38, which Debian 12 and Ubuntu 22.04 don't have.
- **Link to musl, with no needs at all.** Blood can cross-compile this, but doesn't test it.
- **Intel Macs.** Blood cross-compiles for them without a test of its own, and we have none either.
- **A Developer ID and notarisation.** macOS would open a download without the detour. It is the best upgrade, and needs a paid account.
- **A container image.** Useful on servers, and possible later from the same archives.

## Consequences

- Nobody needs Blood or clang to run the gateway.
- Alpine and other systems with musl are left out, as are Intel Macs and Windows.
- The generic build uses fewer of a newer processor's instructions. Blood's encryption still looks for them while it runs. The figures in the README are from a Mac, whose build is the same as before.
- A program downloaded with a browser is blocked on a Mac until someone allows it. We are asking people to override a protection.
- The checksum shows that a download arrived whole. It sits beside the archive, so whoever can replace one can replace both.

## Think again when

There is an Apple developer account, Blood tests musl, or AlmaLinux 8 stops getting updates in 2029.
