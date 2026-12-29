# 0005. Store only a hash of each gateway key

- Status: Accepted
- Date: 2026-12-29

## Problem

Each person or tool gets its own gateway key. It is checked on every request, and a copy of the database should not give anyone a working key.

## Decision

A key reads `bgw_<id>_<secret>`. The id has 8 characters and is public. The secret has 43 random letters and digits, about 256 bits. The database keeps the id and the SHA-256 of the secret. The full key is shown once, when it is made.

Hashes are compared in constant time. An unknown id is compared too, so the timing does not show which ids exist.

## Alternatives

- **Keep the keys as they are.** They could be shown again, but anyone with the file could use them.
- **bcrypt or Argon2.** Made to slow down guessing of short passwords. A random 256-bit secret can't be guessed, so this would only slow down each request.
- **Signed tokens such as JWT.** They can be checked without a list, but revoking one needs a list anyway.

## Consequences

- A lost key can't be recovered. Make a new one and revoke the old one.
- Logs and the admin page can name a key by its id.
- The `bgw_` prefix makes a leaked key easy to search for.

## Think again when

Something other than the gateway has to check keys.
