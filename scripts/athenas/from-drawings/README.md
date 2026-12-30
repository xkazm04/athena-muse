# From a drawing to a form

How Battoulah and Stitches were taken out of their drawings: the scripts that read a picture and write the data a being
is drawn from. For a change to one of them that goes deeper than her `being.js`, and as an example for the next form.

```bash
python scripts/athenas/from-drawings/make.py battoulah             # about 4 minutes, into runs/from-drawings/battoulah/data
python scripts/athenas/from-drawings/make.py battoulah --out apps/desktop/public/athenas/beings/battoulah/data
```

They need numpy, scipy, opencv-python and Pillow, and `stitches` also torch (the processor is enough); none of these is a
dependency of the app. The coordinates in them are points of the drawing (1122 x 1402), read off by hand: they fit this
drawing and no other.

**Compare before you replace.** `node scripts/athenas/same.mjs keep` and `compare` say how far she moved. The repo keeps
the drawings small, not as they came, so what is made again is close to what the app has and not the same file. On 28
December 2026, over twenty moments, of 255: Battoulah 0.8 by night and 0.9 by day on average (at most 1.3), Stitches 1.9
and 3.3 (at most 5.8). Then she needs new films (`scripts/athenas/films.mjs`).

## Battoulah

| Script | What it does |
| --- | --- |
| `curves.py` | the edges of cloth, face and mask as curves, pulled onto the nearest edge of the drawing |
| `strips.py` | the 55 strips of cloth between them, and which lies over which |
| `braid.py` | the plait along the hem |
| `cloth.py` | each strip laid out flat, with its colours |
| `face.py` | face, lids, mask and ridge as pictures with exact edges; `face.py areas` first marks where each of them is |
| `pack.py` | writes `data/` |
| `tile.py` | a crop with a grid of points on it, for reading coordinates |

`drawn/` holds four more drawings, made with OpenAI's image model through Codex: her without the mask, and with her eyes
closed, by night and by day.

## Stitches

She was in the app for a morning and was taken out on 28 December 2026: the first drawing of Battoulah looked better. How she
worked stands in [her notes](stitches/README.md); her `being.js` and her data are in git, in the commit before the one that
added this page (`git show bd1af1f9:apps/desktop/public/athenas/beings/stitches/being.js`).

| Script | What it does |
| --- | --- |
| `ridge.py`, `trace.py` | finds rows of thread with a line filter, and follows them |
| `hem.py`, `hemline.py` | the same for the hem: `hem.json.gz` |
| `rows.py`, by day also `body.py`, `dayrows.py` | joins and cleans the rows |
| `split.py`, `hand.py`, `handday.py` | cuts them where two were one, and adds those that were read off by hand: `stitches-clean.json.gz`, `stitches-day-clean.json.gz` |
| `cuts.py` | where one stitch ends and the next begins |
| `hemcuts.py`, `unroll.py`, `turns.py` | the hem laid out straight, and its seams |
| `fit.py` | moves every stitch until it lies on the drawing |
| `pack.py`, `hands.py` | the last corrections by hand, and `data/` |

`make.py stitches` (about 6 minutes) begins at `cuts.py`, with the three files above. What comes before them is here to be
read: the corrections by hand name rows by their number, and another tracing numbers them differently.

## Paper, Constellation and Ridge

`three/` has one script for each of them, and `common.py` for what they share. They need numpy, scipy and Pillow, take up to
a minute each and write straight into the being's `data/`. The drawings are the owner's and not in the repository:
`ATHENA_IDEAS=<folder> python scripts/athenas/from-drawings/three/paper.py`. Helm, City and Storm were made with them on 30
December 2026 and not chosen: `git show 384cfd89` has all three.
