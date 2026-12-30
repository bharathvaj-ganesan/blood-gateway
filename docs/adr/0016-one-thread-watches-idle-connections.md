# 0016. One thread watches idle connections

- Status: Accepted
- Date: 2026-12-30

## Problem

After an answer, a worker waited up to five seconds for the client's next request. When other work came in, it closed the connection to be free again, without telling the client. A client that was just sending its next request lost it, with `ECONNRESET`. In a test with 4 workers and 40 clients, more than 35 connections were closed after one request each.

## Decision

An idle connection leaves its worker and goes to one more thread, the porch. That thread watches all of them in one queue, and gives a connection back to the workers once its client sends something.

A connection may be idle for 150 seconds, which is longer than most clients and proxies keep one. So it is nearly always the client that closes it. When three quarters of `GATEWAY_CONNECTIONS` are in use, that becomes 5 seconds, to make room.

## Alternatives

- **Say `Connection: close` while busy.** Nothing is lost, but every client has to connect again, just when the gateway has the least time.
- **Let the four loops watch them.** No new thread, but their queue belongs to the HTTP client library and takes only its own sockets.

## Consequences

- Idle clients no longer take workers from others.
- Each request on a kept connection passes through one more thread.
- Idle connections count towards `GATEWAY_CONNECTIONS` for longer.
- A new connection that has not sent anything yet still takes a worker, for up to 15 seconds.

## Think again when

`gateway_refused_total{reason="too_many_connections"}` rises while few requests run.
