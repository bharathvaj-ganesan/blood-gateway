# 0003. One process and one SQLite file, with requests served from memory

- Status: Accepted
- Date: 2026-12-29

## Problem

The gateway needs keys, settings, spend and a request log to survive a restart. It should be simple to run for one person or a family, and storage must not slow down answers.

## Decision

Run one process with one SQLite file.

- Keys, settings, prices and this month's spend are loaded into memory at the start. A request uses only those.
- A finished request goes into a queue. One background task, the keeper, writes the queue to SQLite in batches.
- Each change to keys or settings raises a `revision` number. The keeper checks it every second, so commands such as `keys create` work while the server runs.

## Alternatives

- **Postgres and Redis.** Needed to share limits between several gateways, but two more things to run.
- **Write each request to SQLite before answering.** Nothing would be lost in a crash, but a slow disk would delay every client.
- **A settings file only.** Easy to read, but it can't hold spend or a log, and the admin page couldn't edit it safely.

## Consequences

- A backup is one database. While the server runs, that includes its `-wal` file.
- Requests still in the queue are lost if the process is killed, and so is their spend.
- If the queue fills because the database can't be written, rows are dropped and counted in `gateway_log_rows_dropped_total`.
- Rate limits start fresh after a restart. Monthly spend does not.
- Two gateways must not share a database: each would apply the limits on its own.

## Think again when

One machine is not enough, or the gateway must stay up while a machine is down.
