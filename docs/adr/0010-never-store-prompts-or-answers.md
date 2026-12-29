# 0010. Never store prompts or answers

- Status: Accepted
- Date: 2026-12-29

## Problem

The gateway sees everything its users write to a model, and it is meant to be shared with family. The person who runs it needs to know who used what and what it cost, not what was said.

## Decision

Log the key, model, tokens, cost, times, result and failed tries of each request. Never log the prompt or the answer, and have no setting that turns it on.

## Alternatives

- **Let each key opt in.** Useful for finding out why an app got a bad answer, but then the database can hold private text, and it needs its own size limits and deletion rules.
- **Store everything.** The easiest to debug, and the least private.

## Consequences

- People can use a shared gateway without the operator reading along.
- The database stays small.
- A bad answer has to be looked into in the app that asked.
- Error messages from providers are logged, up to 300 characters. A provider could quote a piece of the request in one.

## Think again when

A problem comes up that can't be solved without seeing a request.
