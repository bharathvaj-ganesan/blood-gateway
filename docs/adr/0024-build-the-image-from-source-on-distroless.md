# 0024. Build the container image from source, on Distroless with a shell

- Status: Accepted
- Date: 2026-12-30

## Problem

The image is the only thing a release contains ([0018](0018-a-tag-makes-a-draft-release.md)). Three things were open: where the program in it comes from, what it stands on, and how someone makes the first account. [0015](0015-people-sign-in-with-accounts.md) lets only the gateway's own machine do that, and a container sees every request as coming from outside.

## Decision

- **From source.** The `Dockerfile` builds the program in AlmaLinux 8 with `BLOOD_CPU=generic`. Blood's own choice needs AVX2, or on ARM the instructions of 2016, which leaves out the Raspberry Pi 4 and many small home servers. Anyone can build the image without a release, and so can a pull request.
- **On Distroless.** The final image is Google's `base-nossl-debian13`, in the variant with busybox. It has glibc, CA certificates and a user without rights. busybox adds a shell, which Coolify's terminal needs, and `wget` for the health check.
- **The first account by a command.** `blood-gateway users create NAME --role admin`, run in the container. The rule of 0015 stays as it is.
- A tag publishes the very image that was tested. Base images, actions and Blood are pinned by checksum.

## Alternatives

- **Copy in a program that was built outside.** A smaller `Dockerfile`, but then `docker build` alone isn't enough, and the two builds can differ.
- **Debian slim.** Familiar, but three times the size, with a package manager that nothing here uses.
- **Distroless without a shell.** 1 MB less, but no terminal in Coolify, and the health check would need a new command in the gateway.
- **Alpine.** Small, but it has musl, which Blood doesn't test.
- **The first admin's name and password in environment variables.** No command to run, but the password would stay readable in the container's settings for good.
- **Trust requests that come through the published port.** A container can't tell those of its host from others.

## Consequences

- The generic build uses fewer of a newer processor's instructions. Blood's encryption still looks for them while it runs. The figures in the README are from a Mac, whose build isn't generic.
- Fixes to glibc or to the certificates reach people only when someone raises the checksum of the base image and releases a version.
- The image publishes at once when a tag is pushed, while the release on GitHub waits as a draft.
- Someone who breaks into the gateway finds a shell. The user has no rights, and `compose.yaml` makes everything but `/data` read-only.

## Think again when

Blood tests musl, the gateway gets a health check of its own, or AlmaLinux 8 stops getting updates in 2029.
