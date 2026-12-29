# 0004. A fixed pool of threads, one connection each

- Status: Superseded by 0013
- Date: 2026-12-29

## Problem

A streamed answer can take minutes, and most of that time is spent waiting. The gateway must handle many at once without using unlimited memory.

## Decision

Start a fixed number of worker threads: 128 by default, set with `GATEWAY_WORKERS`, from 4 to 240. Each serves one connection at a time from start to finish. As many connections again may wait for a free worker. Any more get a `503` at once.

## Alternatives

- **An event loop.** Holds far more open streams, but every step has to be written so that it never waits.
- **A new thread per connection.** Just as simple, but without a limit a burst of clients could exhaust the machine.

## Consequences

- The code for one request reads from top to bottom.
- At most 240 requests run at the same time.
- An idle connection also uses a worker, so it is closed after five seconds.
- A client that opens connections and sends nothing can use up workers. A reverse proxy in front helps with that.

## Think again when

`gateway_refused_total{reason="no_worker"}` rises in normal use.
