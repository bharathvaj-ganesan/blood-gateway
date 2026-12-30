# 0023. Film the real panel with a script

- Status: Accepted
- Date: 2026-12-30

## Problem

The film must show the panel as it is, without anyone's real data. The panel will change after the film is made, and the pictures then have to be taken again.

## Decision

`film/tools/capture.mjs` runs a built gateway with a temporary database, a throwaway secret and a mock provider. It uses the panel in a headless Chrome: it signs up, adds keys, fills in forms, presses the buttons, and keeps a picture of each step. A month of invented requests is written into the database while the gateway is stopped.

With the pictures it saves where each button and row is, and what the gateway answered. The film reads its places, amounts and answers from there. The pictures aren't in Git.

## Alternatives

- **Draw the panel again in HTML for the film.** Easier to animate, but it would show an interface that doesn't exist.
- **Take the pictures by hand.** No script to maintain, but no two times are alike, and one slip shows real data.
- **Send a month of requests through the mock.** Nothing would be written into the database directly, but all of them would carry today's date.
- **Playwright or Puppeteer.** They do more, but would be the first packages here. Chrome's own protocol needs about 90 lines.

## Consequences

- One command makes the film again after a change to the panel.
- The script depends on labels and form names, and on the tables `requests`, `spend` and `keys`. When those change, it stops with an error or has to be changed too.
- A panel with a very different layout still needs someone to look at the framing.
- Letters look the same only on a Mac, because the panel uses the system's font.

## Think again when

The panel gets a demo mode of its own, which could make the same data.
