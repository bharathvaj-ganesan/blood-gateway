# 0020. A static site in `docs/`, with demos of its own

- Status: Accepted, with the hosting superseded by [0025](0025-bharathvaj-com-serves-the-site.md)
- Date: 2026-12-30

## Problem

The project needs a home page that shows what the gateway does to someone who hasn't installed it. A gateway has little to look at, so words and pictures alone say less than trying it.

## Decision

Plain HTML, CSS and JavaScript in `docs/`, served by GitHub Pages from `main`. No build step, no trackers and nothing from other sites; the fonts are in the repository. Layout and the way the demos take turns follow the site of [bloodnote](https://github.com/bharathvaj-ganesan/bloodnote), by the same author.

The demos run a small gateway in the page, `docs/gateway.js`. It sends nothing. Its status codes and messages are copied from the source. The settings for each tool are not copied by hand: `tools/screenshots/make.mjs` reads them from the panel's Connect page.

## Alternatives

- **A public gateway to try.** The real thing, but it needs a server, provider keys that cost money, and care against abuse.
- **The gateway compiled for the browser.** No second version of the rules, but Blood's network and file code doesn't run there.
- **A site generator.** Shares parts between pages, but there are only two.

## Consequences

- Merging to `main` publishes, once Pages is on.
- Everything in `docs/` is public, these records too.
- A changed limit or message has to be changed in `docs/gateway.js` as well.

## Think again when

The demos and the gateway are found to disagree, or the site needs more than a few pages.
