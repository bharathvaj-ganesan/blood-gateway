# 0012. The admin panel is written on the server, in Blood

- Status: Accepted
- Date: 2026-12-29

## Problem

The first admin page was one HTML string with a script that did everything. It grew into a panel with nine sections, and that way of writing it no longer worked: every value had to be escaped by hand, and none of it was checked before it ran.

## Decision

Blood writes every page, with the `html` package. Its templates escape each value they are given. Forms are plain HTML forms, and an address holds all that a page shows, so links and the back button work.

About 30 lines of script copy snippets and refresh live pages every five seconds. The panel works without them.

A browser signs in at `/backstage/login` with the token from [0011](0011-admin-page-on-the-same-port.md) once. It then holds a random cookie for a week, and the gateway keeps only the cookie's hash, in memory. A form is taken only from the panel's own pages, which the browser confirms with `Sec-Fetch-Site` or `Origin`.

The JSON API under `/backstage/api/` stays, and still takes the token itself.

## Alternatives

- **A React app, as in tiny-ai-gateway.** Smoother to use, but it needs Node and a second build, and most of the project would no longer be Blood.
- **Blood compiled to WebAssembly.** One language in the browser too, but a much larger download for pages that are mostly tables.
- **Keep the script and split it up.** Less work now, with the same manual escaping.

## Consequences

- One binary, one language, and nothing to build besides it.
- The strict `Content-Security-Policy` allows no inline script or style, so sizes in charts are SVG attributes.
- Every change of a filter loads a page. On the same machine that takes a few milliseconds.
- A restart signs everyone out.
- A form changes only the fields it shows. The few without a form, such as names for passthrough, are changed in the JSON on the Settings page.

## Think again when

The panel needs something that a page load can't do well, such as a chat to try models in.
