# The blood-gateway film

45.6 seconds, 1920 x 1080 at 60 fps, made with [HyperFrames](https://github.com/heygen-com/hyperframes) 0.10.81: HTML that is rendered frame by frame. The result is `../docs/media/film.mp4`, with `film.jpg` as its still.

The panel in it is the real one. A script builds an invented household on a gateway of its own, uses the panel in a browser, and takes a picture of each step. The film moves over those pictures and draws only the ground, the captions, the pointer, the red frame around one row, and the answers under the panel. The words of those answers are what the gateway said.

## Render it again

You need a built gateway, Node 22.19 or later, ffmpeg and the network. In the repository:

```sh
blood pkg fetch && blood build
film/build.sh --capture
```

Do this after a change to the panel. Without `--capture` it uses the pictures from the last time. It writes the film and the still, and a sheet with a frame of every half second in `film/.build/sheet.png`. Look at that before you commit.

| Setting | What it does |
|---|---|
| `GATEWAY=path` | Films another build of the gateway |
| `CHROME=path` | Takes the pictures with another Chrome |
| `POSTER=28.8` | Takes the still from another second |
| `CRF=22` | Makes a smaller file |

HyperFrames and its Chrome go into their own caches, and the page loads GSAP from jsDelivr. Telemetry is switched off in the script. Text in the panel uses the system's font, so render on a Mac to get the same letters.

To try things out: `./build.sh` once, then `npx hyperframes@0.10.81 preview .build/project`. That folder is a copy, so make your changes here.

## The invented household

`tools/household.mjs` starts the gateway with a new database in a temporary folder, a secret made for the occasion, a free port near 8787 (never 8080) and no variables from your shell. The only provider it calls is a mock on the same machine. The people (karthik, lakshmi, kavya, arjun), the provider keys and the requests are made up; the 30 days of requests are written into the database, and the panel does all the sums. The folder is deleted at the end, so the `bgw_` key in the film opens nothing.

`tools/capture.mjs` finds buttons and fields by what they say or by their form name, and writes down where they are. The film's camera and pointer aim at those places, so a panel with another layout still works. If a label is renamed, the script stops and names it. It also stops if the script isn't the biggest spender, or if a key isn't refused when it should be.

The days are the last 30 before you run it. Late in a month, "Spent this month" on the Keys page then matches the overview.

## What is where

| | |
|---|---|
| `index.html` | what each scene says and where; the sound |
| `assets/scenes.js` | what happens on which beat |
| `assets/film.js`, `assets/film.css` | captions, the camera, the pointer, the doorway |
| `tools/capture.mjs`, `tools/household.mjs`, `tools/chrome.mjs` | the pictures of the panel |
| `tools/sound-track.mjs`, `tools/make-audio.sh` | which effect sounds when; how the sounds are cut |
| `SPEC.md`, `STORYLINES.md`, `REVIEW.md` | the shot plan, the stories not told, what was checked |

## Sources

The drop is `../docs/logo.svg`. App names and logos appear only as the panel's Connect page shows them, and belong to their owners.

Fonts, cut down to the characters used, both under the SIL Open Font License 1.1: [Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk) (`assets/fonts/FamiljenGrotesk-OFL.txt`) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (`assets/fonts/JetBrainsMono-OFL.txt`).

GSAP 3.15 is loaded, not included, under its [standard licence](https://gsap.com/standard-license).

All sound is CC0 (public domain) from Freesound, cut by `tools/make-audio.sh`:

| Used for | Recording |
|---|---|
| music | code_box, [Rabbit Bop](https://freesound.org/s/575759/) |
| coins | Jace, [Coin dropping](https://freesound.org/s/17502/) |
| stamp | I.fekry, [traditional stamp](https://freesound.org/s/470710/) |
| keys | WeeJee_vdH, [Picking Up Keys](https://freesound.org/s/267711/); Lightnessko, [Keys jingling](https://freesound.org/s/390324/) |
| lock, latch, door | DesignDean, [double door lock](https://freesound.org/s/397314/); mhtaylor67, [Gate Latch](https://freesound.org/s/126041/); N-RAZM, [Door_Close](https://freesound.org/s/400330/) |
| thump, knock | mpuffenbarger, [Thump](https://freesound.org/s/683031/); wjtaylor, [door_knock](https://freesound.org/s/268500/) |
| slide | eyesonlegs, [PaperSlide](https://freesound.org/s/464302/) |
| cash drawer | kalisemorrison, [cash drawer and receipt](https://freesound.org/s/202531/) |
| click, typing | Breviceps, [Normal click](https://freesound.org/s/448086/); bigmonmulgrew, [378085](https://freesound.org/s/378085/) |
