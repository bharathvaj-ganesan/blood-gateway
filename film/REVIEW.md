# Review, 30 December 2026

## Measured

- `ffprobe`: 2736 frames, 45.6 s, 1920 x 1080, 60 fps, H.264 High, yuv420p, bt709; AAC, 48 kHz, stereo. The index is before the picture data. 9.7 MB.
- -14.1 LUFS, highest true peak -1.0 dBTP.
- `hyperframes check`: passed. Contrast 9 of 9. Every caption stays long enough to read.
- No frame is empty. Every effect starts on the frame that causes it; its first loud moment comes 2 to 23 ms later.
- Flashes: large light-dark changes come only at scene changes, at most two within a second.

## Facts

- Every amount, name and state in the panel is what the panel drew. The script checks that its total is the sum of the log, that nightly-script spent the most, and that the three answers have the status shown.
- "$41.87" is invented, and is another month than the panel's $45.23.
- "It stops": the gateway refuses the next request with a 429. The last request before that may pass the budget by a little ([0007](../docs/adr/0007-hold-budget-for-running-requests.md)).
- "One binary": it links only to the system's own library on macOS (`otool -L`). "One SQLite file": [0003](../docs/adr/0003-one-process-one-sqlite-file.md). The film gives no size, because the README's 6.4 MB doesn't match this build (7.3 MB).
- The film ends with the address of a page that has to be published first.

## Looked at

A frame every half second, eight frames across each of 18 cuts, and a sheet at 360 px. Fixed on the way: a dollar sign cut off at the edge, a panel shining through the closed door, a scene hidden behind the one it should follow, two empty frames after the bill, an amount on top of a caption, a table cut off on the daughter's page, a red frame hidden under its picture, a refusal shown too briefly.

## Not checked

Nobody has heard the sound: it was measured. The film was seen as frames, not at speed. The script was not run against a panel that differs from this repository's.

## Later the same day: other names

People are now named by relation, and accounts got other names. The panel was filmed again from a55ff9f, which has new app logos. Story, timing, sound and amounts are the same: each key kept its random numbers. Longer names needed three changes: a smaller caption in the budget scene, wider pages for the daughter's keys and for the revoke, and a key name typed a letter every two frames. Looked at again: a frame of every scene, and the scenes with names closely.

## Warnings kept

- `content_overlap` at 7.6 s: five tags fall into one, as they should.
- `gsap_nested_visibility`: only the preview, when scrubbed backwards.

## Weakest shot

The first two seconds of the provider keys: the table is too small to read on a phone. The caption carries it until the camera comes closer.
