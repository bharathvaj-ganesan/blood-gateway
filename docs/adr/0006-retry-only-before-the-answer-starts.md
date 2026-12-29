# 0006. Retry only before the answer starts

- Status: Accepted
- Date: 2026-12-29

## Problem

Providers fail often: rate limits, overload, timeouts, broken connections. The gateway can hide many of these by trying again. But once a client has part of an answer, a second try would repeat or contradict it.

## Decision

- Try again only while the client has received nothing. The client's `200` waits for the provider's first useful event, so an error at the start of a stream is still hidden.
- A try goes to another key or model of the same route, at most three times unless the route says otherwise. After that come the route's fallbacks: by default only for rate limits and outages, and a route can choose others.
- A request that the provider calls invalid is not retried.
- Five failures in a row pause that model on that key for 30 seconds. If it still fails, the pause doubles, up to 5 minutes.
- A 429 pauses the provider key for its `Retry-After`, at most 2 minutes. A refused key waits 5 minutes. A 403 pauses only that model.

## Alternatives

- **Send `200` at once.** The client sees a response sooner, but every early failure becomes the client's problem.
- **Start again in the middle of a stream.** The client would get two different answers in one.
- **Pause a whole provider after failures.** Simpler, but one overloaded model would take down the others.
- **Send test requests to check health.** Finds problems earlier, but costs money.

## Consequences

- A failure in the middle of a stream reaches the client as an error event.
- A failed try can cost money at the provider that the log doesn't show.
- A request can take longer before its first byte while other providers are tried.

## Think again when

Clients can resume a broken stream, or the retries themselves overload a provider.
