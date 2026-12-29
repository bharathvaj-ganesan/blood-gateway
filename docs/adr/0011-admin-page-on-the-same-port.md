# 0011. The admin page shares the port and has one token

- Status: Accepted, but the token as a login is superseded by 0015
- Date: 2026-12-29

## Problem

The operator needs a page to make keys and change settings. It should work right after the first start, but it must not be open to everyone who can reach the gateway.

## Decision

Serve it under `/backstage/` on the same port as everything else. One token, `GATEWAY_ADMIN_TOKEN`, protects its data.

Without a token:

- On a network address, the admin side is off.
- On a loopback address such as `127.0.0.1`, it is open. A request must name `localhost` or `127.0.0.1` as its host and carry an extra header, so other websites in the same browser can't use it.

## Alternatives

- **A second port for the admin side.** Easier to keep private, but one more port to set up and forward.
- **User accounts and roles.** Useful for a team, but too much for one operator.
- **Always ask for a token.** Safer, but one more step before the first start.

## Consequences

- It works on your own machine without any setup.
- Every program on that machine can use it when there is no token.
- **Set the token before you put a proxy or tunnel in front.** The gateway sees such requests as local, and does not check for headers such as `X-Forwarded-For`.
- Everyone with the token can do everything.

## Think again when

More than one person needs to manage the gateway.
