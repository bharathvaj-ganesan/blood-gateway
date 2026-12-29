# 0014. An admin may add provider keys in the panel

- Status: Accepted, but how an admin signs in is superseded by 0015
- Date: 2026-12-29

## Problem

[0008](0008-provider-keys-stay-in-the-environment.md) kept provider keys in environment variables only. Adding a provider then took a terminal and a restart, which the panel was meant to save.

## Decision

The form of a provider has a field for an API key. A key from there is encrypted with ChaCha20-Poly1305 and kept in a table of its own, apart from the configuration. The secret for that is `GATEWAY_SECRET_KEY`, which stays in the environment.

Only an admin can add or remove a key: `GATEWAY_ADMIN_TOKEN` must be set, and the browser signed in with it. The panel that opens without a token on a loopback address can't do it.

Environment variables work as before, and both kinds can be used together.

## Alternatives

- **Derive the secret from the admin token.** One variable less. But changing the token would lose every key, and a token people type is easier to guess.
- **Make the secret and store it in a file next to the database.** No setup, but a copy of the folder would hold both.
- **Store keys as they are.** Every copy of the database would contain them.

## Consequences

- A new key works at once, without a restart.
- The configuration, `config export` and the pages never contain a key. The panel shows its last four characters.
- Whoever loses `GATEWAY_SECRET_KEY` has to add the keys again. The gateway then shows those providers as a problem, and the others keep working.
- Someone with both the database and the secret can read the keys, and so can anyone who can read the memory of the process.
- An admin can change a provider's address, and its keys then go to the new one. There is one kind of admin, who is trusted with that.

## Think again when

Several people manage the gateway and not all of them should reach the keys.
