# Athenas, alive

Fourteen looks for Athena, each one a living being that sleeps, wakes up, speaks, listens and thinks. All fourteen are
kept: in the first meeting a person chooses one, from a row that shows them all (ADR 0109). Every being has a form
for the dark app, for dusk and for the light app. They live in the app, in
[`apps/desktop/public/athenas/`](../../../apps/desktop/public/athenas/); this folder keeps what only a developer
needs: the contract, the viewer, the bench, the drawings and the notes.

Open [index.html](index.html) in a current Chromium-based browser; it works from the disk, without a server and
without the network. Touch a sleeper and she wakes, comes forward and says hello. `Night`, `Dusk` and `Day` change the
light, `Compare with the picture` lays the original drawing beside her. Keys: 1 to 9, arrows, `c` compare, Esc back;
scroll to look closer.

| | What she is made of | By day |
| --- | --- | --- |
| [Flock](notes/flock.md), the default | a few thousand swallows that fly as one | the same birds in ink |
| [Breath](notes/breath.md) | smoke that decides to be her | ink in water |
| [Narrator](notes/narrator.md) | brush and wet ink, a circle for a mouth | black ink and a petrol circle |
| [Stone](notes/stone.md) | dark stone, light in the cracks | white marble |
| [Sky](notes/sky.md) | northern light wound into a hood | colour that rains |
| [Glass](notes/glass.md) | splinters of sapphire that line up | clear crystal |
| [Eclipse](notes/eclipse.md) | the first second of light after an eclipse | the moon stays dark, the corona is metal |
| [Frost](notes/frost.md) | hoarfrost grown into a face | drawn in graphite |
| [Ink](notes/ink.md) | magnetic ink that rises from a pool | garnet that daylight shines through |
| [Battoulah](notes/battoulah.md) | indigo cloth, folded and burnished until it shines like gold | the same cloth in daylight, matt indigo and gold |
| [First Athena](notes/first.md) | currents of light from one star | deep water with the light still in it |
| [Paper](notes/paper.md) | nine cut sheets with a light behind the last | white paper with real shadows, petrol where it is deep |
| [Constellation](notes/constellation.md) | fourteen thousand stars, forty of them a face | the same stars printed in indigo, as in an old atlas |
| [Ridge](notes/ridge.md) | hills whose outline is somebody lying on her back | a winter morning, the sun in a ring of ice crystals |

The last three came on 30 December 2026, out of six that were tried. They have a drawing for the night only: their day was
made from it, so by day there is nothing to compare them with.

Three more wait as pictures behind "Not alive yet", and [nine for the Emirates](emirates/README.md) as drawings.
Battoulah came from there.

## How it is built

- **One set of signals for all.** [signal.js](../../../apps/desktop/public/athenas/signal.js) turns time, a line of speech, a listening level and the states
  into one small set of numbers. Every being gets the same ones ([CONTRACT.md](CONTRACT.md)), so any of them can take
  another's place without a change around her.
- **A being is one folder**, `apps/desktop/public/athenas/beings/<name>/`: `being.js` draws her with WebGL2, `data/` is what she is made of. Nobody
  is a bent photograph; each was taken apart into real things (curves, points, birds, stiff pieces) that move.
- **Two forms, one being.** What is light by night is something light falls on by day: ink, marble, water, garnet. Only
  the form for the current light is loaded. The change is a daybreak ([dawn.js](dawn.js)).
- **A short film of each, in each light**, `apps/desktop/public/athenas/films/<name>-<light>.webp`: 36 moments from
  nothing to awake, taken from the living being. The row of the first meeting
  ([Seats.tsx](../../../apps/desktop/src/lumen/meeting/Seats.tsx)) plays them, so all of them can be shown without waking
  them. **A being that changes needs a new film.**
- [kit.js](../../../apps/desktop/public/athenas/kit.js) and [signal.js](../../../apps/desktop/public/athenas/signal.js) go into the app with the beings. [host.js](host.js) is the stage of these pages (the app has
  its own), [show.js](show.js) and [results.js](results.js) this page and its texts, [bench.html](bench.html) the workbench.
  [example](example/being.js) is the smallest being that keeps the contract.
- **Her voice here is recorded**: six lines (Kokoro-82M, voice "heart") in `tracks.js`. No model and no microphone runs on this page.

## Instruments

They stand in [`scripts/athenas/`](../../../scripts/athenas/) and need Chrome and Playwright; `PLAYWRIGHT_FROM` is the `package.json` of a folder that has it.

| | |
| --- | --- |
| `node scripts/athenas/bench.mjs check <name> --light day` | does she keep the contract; also `shot`, `strip`, `sheet`, `motion`, `like`, `cost` |
| `node scripts/athenas/flashes.mjs <name> [--light day] [--red]` | flicker by WCAG 2.3.1; `--red` is the separate rule for saturated red |
| `node scripts/athenas/same.mjs keep\|compare <folder> <name>` | has anything about her changed |
| `node scripts/athenas/crowded.mjs <name>` | does she load the same on a page that keeps drawing |
| `node scripts/athenas/frame.mjs <folder>` | the page inside a sealed frame |
| `node scripts/athenas/films.mjs [<name> ...] [--light day] [--look <folder>]` | takes the films: all 42, or those of one being |
| `python scripts/athenas/from-drawings/make.py <name>` | the data of a form made from her drawings again, for [two of them](../../../scripts/athenas/from-drawings/README.md) |
| `node scripts/athenas/row.mjs <folder> [--stage]` | pictures of the row she is chosen from, in three windows and three lights |

## Measured

One computer (NVIDIA RTX Spark N1X, Windows 11, Chrome), 25 to 27 December 2026. **Integrated graphics, other
browsers and the battery are not measured.** Flicker is the share of any ten degrees of sight that flashes more than
three times in a second; 25 % is the limit. Over the first eleven, by night and by day, the worst is 18.6 % (Flock by day),
counted at 960 x 540. At 2880 x 1620 Flock reaches 24 % (waking, dusk).

The first four, in full:

<!-- measured -->
| **By night** | Flock | Breath | Narrator | Stone |
| --- | --- | --- | --- | --- |
| Fine detail against the picture, at rest | 100 % | 95 % | 90 % | 95 % |
| the same, speaking | 105 % | 96 % | 97 % | 100 % |
| the same, listening | 86 % | 89 % | 103 % | 95 % |
| the same, thinking | 96 % | 88 % | 88 % | 96 % |
| One frame, 1920 × 1080, awake (slowest twentieth) | 1.0 ms (1.6) | 0.7 ms (1.4) | 0.4 ms (0.9) | 0.6 ms (1.2) |
| the same, waking | 1.0 ms (2.3) | 1.0 ms (2.1) | 0.4 ms (1.2) | 0.8 ms (1.8) |
| Without a graphics card, 1280 × 720, least detail | 13 ms | 21 ms | 11 ms | 11 ms |
| Worst flicker by night and at dusk, limit 25 % | 17.8 %, waking | 0.9 %, waking | 9.2 %, listening | 11.0 %, waking |
| To load | 0.2 MB | 2.1 MB | 2.0 MB | 5.0 MB |
| Memory on the card | 31 MB | 34 MB | 78 MB | 111 MB |

| **By day** | Flock | Breath | Narrator | Stone |
| --- | --- | --- | --- | --- |
| Fine detail against the picture, at rest | 92 % | 98 % | 90 % | 96 % |
| the same, speaking | 95 % | 99 % | 95 % | 96 % |
| the same, listening | 81 % | 88 % | 95 % | 91 % |
| the same, thinking | 89 % | 89 % | 88 % | 103 % |
| One frame, 1920 × 1080, awake (slowest twentieth) | 0.8 ms (1.4) | 2.0 ms (3.3) | 1.0 ms (2.2) | 0.8 ms (2.0) |
| the same, waking | 1.2 ms (2.7) | 3.6 ms (7.1) | 1.2 ms (4.4) | 1.4 ms (3.4) |
| Without a graphics card, 1280 × 720, least detail | 13 ms | 40 ms | 15 ms | 12 ms |
| Worst flicker, limit 25 % | 18.6 %, falling asleep | 7.9 %, waking | 14.6 %, listening | 7.2 %, speaking |
| To load | 0.2 MB | 2.5 MB | 2.1 MB | 3.1 MB |
| Memory on the card | 31 MB | 52 MB | 79 MB | 137 MB |
<!-- /measured -->

| The other ten, 1920 x 1080 | Night | Flicker | Day | Flicker |
| --- | --- | --- | --- | --- |
| Sky | 1.1 ms | 6 % | 1.0 ms | 5 % |
| Glass | 0.9 ms | 5 % | 0.8 ms | 12 % |
| Eclipse | 1.0 ms | 7 % | 1.2 ms | 15 % |
| Frost | 1.0 ms | 7 % | 0.8 ms | 6 % |
| Ink | 0.5 ms | 4 % | 0.6 ms | 16 % |
| First Athena | 1.2 to 2 ms | 6 % | 1.2 to 1.4 ms | 5 % |
| Battoulah | 0.4 ms | 16 % | 0.4 ms | 15 % |
| Paper | 0.9 ms | 9 % | 1.9 ms | 22 % |
| Constellation | 1.1 ms | 17 % | 1.3 ms | 20 % |
| Ridge | 0.9 ms | 3 % | 1.2 ms | 4 % |

Taken while other work ran on the same computer, so they are rather too high than too low. Battoulah was
measured on 28 December 2026 with a GeForce RTX 4090, so her times do not compare with the others.
The last three were measured on 30 December 2026.

## What is not here

The originals without loss, the first tries and the steps from picture to data stay outside the repository; where a note
names `prep/`, `shots/` or a brief, it means those. The pictures here are lighter copies (WebP, quality 95) for
comparing by eye, so `bench.mjs like` gives slightly other numbers than the notes. The drawings were made with OpenAI's
image model through Codex; its terms are to be read again before a release.

Open: whether the colour of the app follows the being, and her live voice.
