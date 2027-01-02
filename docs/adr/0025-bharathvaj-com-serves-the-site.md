# 0025. bharathvaj.com serves the site

- Status: Accepted
- Date: 2027-01-02

Supersedes [0020](0020-a-static-site-in-docs.md) on where the site is served. The rest of 0020 still holds.

## Problem

GitHub Pages served `docs/` at a github.io address. The home page of each app should be on the author's own site, at `bharathvaj.com/apps/<name>/`, without GitHub Pages behind it.

## Decision

The site is at <https://bharathvaj.com/apps/blood-gateway/>. The pages stay in `docs/`. When [bharathvaj.com](https://github.com/bharathvaj-ganesan/bharathvaj.com) is built, its `scripts/apps.mjs` takes `docs/` from this repository's `main`, leaves out the Markdown files and these records, and publishes the rest. Cloudflare Pages hosts the result.

GitHub Pages stays on for now, so that old links keep working. A line of script at the top of each page sends visitors at the github.io address to the same page on the new one. GitHub Pages can't send a real redirect, so files such as the film and pictures are still served from both.

## Alternatives

- **Move the pages into the bharathvaj.com repository.** One place to publish from, but the demos and `connect.js` are made from the code here.
- **Let Cloudflare pass requests on to GitHub Pages.** Updates at once, but GitHub Pages would still serve the site.

## Consequences

- Merging to `main` no longer publishes. The change goes out with the next build of bharathvaj.com.
- Until GitHub Pages is off, the site is at two addresses. The pages name the new one as the real one, for search engines.
- Once it is off, the old address stops working.
- Links from the root, as in `404.html`, start with `/apps/blood-gateway/`. All others are relative.
- The last line of the film was replaced in the finished video, not by rendering it again. `film/index.html` has the new address for the next render.

## Think again when

The site changes so often that waiting for a build of bharathvaj.com is in the way.
