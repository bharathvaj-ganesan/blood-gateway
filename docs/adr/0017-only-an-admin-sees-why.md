# 0017. Only an admin sees why a provider failed

- Status: Accepted
- Date: 2026-12-30

## Problem

Error messages were written to help whoever reads them. But many readers are not admins. A client could learn the names of environment variables and internal hosts, every provider and route, and parts of the provider key or organization, which providers like to quote. Without any key, someone could try out which providers exist. The login page named a command to run on the server.

## Decision

- Without a key or a login, every answer is the same whatever the setup is.
- A client is told what happened, but not the details: "could not connect to the provider". `Failure.told` decides that in one place. Keys, organizations and projects are cut out of what a provider says.
- The whole message is kept with the failed tries of the request. Only admins see it there.
- Members see only the models that their own keys may use.
- What helps whoever runs the server is printed when it starts, and is in the README.

## Alternatives

- **One fixed text for every error.** Tells even less, but "the prompt is too long" helps the client and gives nothing away.

## Consequences

- When someone reports an error, an admin looks it up by its request id.
- When a provider refuses the gateway's key, a passthrough request gets a 502 instead of the provider's own 401.
- Answers still name the provider and model that served a request, in `X-Gateway-Provider` and `X-Gateway-Model`.
- With sign-up open, someone can find out which user names are taken.

## Think again when

People often ask an admin about errors they could have solved themselves.
