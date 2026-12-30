# 0022. Make the launch film with HyperFrames

- Status: Accepted
- Date: 2026-12-30

## Problem

The README and website need a short film that says what the gateway is for. It has to be easy to change, because the panel still changes.

## Decision

Make it with [HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.81, as bloodnote's film was. It renders HTML, CSS and JavaScript to video, frame by frame. The sources are in `film/`, and `film/build.sh` renders `docs/media/film.mp4` and `film.jpg`. The version is fixed in that script. Music and effects are CC0 recordings, named in `film/README.md`.

## Alternatives

- **Record the screen and cut it in an editor.** Quick once, but every change to the panel means doing it all again by hand.
- **Remotion.** Similar, but it brings React and packages into a repository that has none, and its license asks some companies to pay.
- **No film, only screenshots.** Less to keep up to date. But screenshots don't show why someone wants a key for each person.

## Consequences

- The film is text that can be reviewed, and anyone can render it again.
- Rendering needs Node, ffmpeg and the network. Nothing else here depends on them, and CI doesn't render the film.
- When the panel changes, the film is out of date until someone renders it again.
- Each new version adds about 10 MB to the Git history for good.

## Think again when

HyperFrames 0.10.81 can't be installed any more, or the film changes so often that the video should live in releases instead.
