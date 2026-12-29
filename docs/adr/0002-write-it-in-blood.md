# 0002. Write the gateway in Blood

- Status: Accepted
- Date: 2026-12-29

## Problem

The gateway holds provider keys, keeps many streams open and should be easy to run at home. The language decides which libraries it can use and how far it can be trusted.

## Decision

Write all of it in [Blood](https://github.com/anomalyco/blood), with Blood's own packages for HTTP, TLS and SQLite. Treat the result as an experiment, and say so at the top of the README.

<!-- Owner: add the reason for choosing Blood here. The repository doesn't record it. -->

## Alternatives

- **Go.** Mature HTTP and TLS, and also a single binary. The safer choice for a gateway that others depend on.
- **Rust.** Mature libraries and strict memory safety, with more code to write.
- **Node or Python.** Quick to write, but the user needs a runtime.

## Consequences

- It builds to one program with no runtime to install.
- Blood is pre-alpha and its TLS library has not been audited. The gateway should not carry keys or traffic that matter.
- A new Blood version can break the build, so the README names the version to use.
- An overflow or a bad index ends the whole process. Numbers from outside are therefore limited where they come in, and `tests/fuzz.mjs` checks this with damaged input.

## Think again when

People depend on the gateway before Blood is stable and its TLS is audited.
