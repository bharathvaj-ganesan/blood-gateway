# 0018. Release only a Docker image, and let a tag make a draft release

- Status: Accepted
- Date: 2026-12-30

## Problem

Until now, using the gateway meant installing Blood and clang and building it. People should be able to run it without them. That raises three questions: what a release contains, which machines it has to run on, and who may publish.

## Decision

A release is **one Docker image for Linux**, on x64 and arm64: `ghcr.io/bharathvaj-ganesan/blood-gateway`. The gateway is a server program that runs all day, and people run those in Docker, with Compose or with Coolify. [0024](0024-build-the-image-from-source-on-distroless.md) says how the image is made.

A pushed tag such as `v0.1.0` does two things:

- `docker.yml` builds and tests the image on both platforms and publishes it.
- `release.yml` makes a **draft** release on GitHub, with its section of the changelog and how to run the image. A person reads it and publishes it.

The version in `package.blood`, the constant in `src/main.blood`, the changelog and the tag have to agree, or there is no draft. The image isn't published when the built program reports another version than the tag. `tools/release.sh` checks the files and writes the text, so anyone can see it before the tag. It publishes nothing.

Actions in the release workflows are pinned by commit. Only the jobs that publish may write, and they run nothing from the repository. A release that exists already is left alone.

## Alternatives

- **Archives with the program, for Mac and Linux.** No Docker needed. But each platform needs its own build and tests, every release waits for macOS runners, and the Linux programs need a glibc that is new enough. A Mac program that Apple hasn't checked is blocked when a browser downloaded it, so we would either pay for a developer account or ask people to override a protection.
- **An install script, run with one line.** It hides the choice of archive and makes updates easy. But it needs those archives, and people would run code from our website that changes without a release. It would also still leave starting the gateway at boot to them, which Docker does.
- **Homebrew or a Linux package.** Familiar, but each covers only some of the machines and is one more thing to keep up to date.
- **Publish the GitHub release without a draft.** One step less, but a mistake in the text would reach everyone who watches the repository.

## Consequences

- There is one thing to build, test and update, and nothing to sign.
- People need Docker. Whoever doesn't want it builds from source, on Linux or a Mac.
- On a Mac, Docker runs the Linux image in a virtual machine. That works for a try, but isn't what we release for.
- The image is public minutes after the tag, before anyone has read the draft.

## Think again when

Many people ask for the program without Docker, or it should run on computers that aren't servers.
