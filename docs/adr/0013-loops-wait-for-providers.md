# 0013. A few loops wait for providers, and workers do the rest

- Status: Accepted, but idle connections are handled by 0016
- Date: 2026-12-29

## Problem

With one thread per connection ([0004](0004-a-fixed-pool-of-threads.md)), an open stream kept a thread that did nothing but wait. Blood allows about 256 threads here, so at most 240 requests could run at once.

## Decision

Four threads, the loops, wait for providers on behalf of every request. Workers (64 by default) do the short parts: read the request, check the key and limits, choose a deployment, and translate an answer that is not a stream. A loop passes streams on itself.

Each connection is in one place at a time: with a worker, with a loop, or waiting for one. `GATEWAY_CONNECTIONS` limits how many are open, 4000 by default, or fewer when the process may not open enough files. Any more get a `503` at once.

## Alternatives

- **Everything in loops.** No workers at all, but then reading settings, looking up addresses and the admin page may never wait either.
- **More threads.** Blood does not allow many more, and each needs memory.

## Consequences

- 3,000 streams at once were tested on one machine. Each took about 40 KB.
- The code for one request no longer reads from top to bottom. The attempt loop is a value, `Flight`, that is put down at each wait and picked up again.
- Code in `loops.blood` and `relay.blood` must never wait, because it would hold up every request of that loop.
- A client that leaves is noticed while the provider has not answered yet, not only during a stream.
- Reading a request, looking up a provider's address and an idle connection still use a worker.

## Think again when

A loop uses a whole processor, or `gateway_refused_total{reason="too_many_connections"}` rises in normal use.
