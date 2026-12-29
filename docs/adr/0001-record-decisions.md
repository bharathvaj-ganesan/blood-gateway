# 0001. Record decisions in short files

- Status: Accepted
- Date: 2026-12-29

## Problem

The code shows what the gateway does, and its comments give some reasons. Neither says what else was possible, or when a choice should be reopened. The README is for people who use the gateway, so it isn't the place for this.

## Decision

Keep one short Markdown file per decision in `docs/adr/`, numbered in order and listed in its [README](README.md).

## Alternatives

- **Comments only.** Good for one function, but a decision that spans several files has no natural home.
- **A wiki or a separate document.** It isn't reviewed with the code, so it goes out of date sooner.
- **One long design document.** It gets edited in place, which loses the earlier reasoning.

## Consequences

- A change to a recorded decision needs a new record as well as new code.
- Small choices stay in comments.

## Think again when

Records are regularly out of date or nobody reads them.
