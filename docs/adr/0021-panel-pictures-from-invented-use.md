# 0021. Pictures of the real panel, with rows written into a new database

- Status: Accepted
- Date: 2026-12-30

## Problem

The README and the site need pictures of the panel after a month of use. The panel changes often, and a real person's gateway shows private things.

## Decision

`tools/screenshots/make.mjs` builds the gateway, makes keys and people with its own commands, and writes 30 days of invented requests straight into the SQLite file. Then it starts the gateway and photographs its pages in a headless Chrome, light and dark. A fixed seed gives the same numbers each time; only the dates move.

## Alternatives

- **Send the requests through the gateway to a mock provider.** Tests more, but every request would be from today, and the charts would be empty.
- **Take pictures by hand.** No script to keep, but they get old, and something private can slip in.
- **Draw the panel for the site.** It could show what the panel doesn't do.

## Consequences

- One command remakes everything after a change to the panel.
- The script knows the tables. It fills new columns with nothing, and stops with a message when one it uses is gone.
- It replaces the random port with 8080 in the page before the picture is taken.
- Text uses the system's font, so pictures made on Linux look different.

## Think again when

The log is no longer in SQLite.
