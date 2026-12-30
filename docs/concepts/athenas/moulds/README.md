# Moulds: what is she made of?

**Decided on 2026-12-28: only embers stay.** The owner found wire and petals clever but not good to look at. `wolf.html` shows what embers can be: a wolf that looks at you, drawn through the app's own making (one sentence said, four pictures, one kept), and the old one beside him that looked to the sky. The app takes over embers alone; the rest of this page is kept as the record of the trial.
What the first real making found, and what changed with it:
- **Two good pictures were refused.** A face made whole of embers has 8,000 to 9,500 of them, the limit was 6,000: now 14,000. A head alone has no room below the chin for a heart: its place now stays inside the picture.
- **Her drawn eyes stay.** Embers with an iris show the eye that was drawn, moved a little to where she looks, with a lid that comes down; before, a computed one was put in its place. The iris is looked for as a bright lower bow with a dark one around it, in both eyes at once; right on ten of ten faces by eye.
- **A wolf's eyes became an owl's.** An eye counts as round only when the light that goes out is wider than 1.5 radii of its ring (owl 2.4, ball 1.8, wolf 1.2: one of each).
- **By day a dense face flashed too much when it spoke** (26.7 %, limit 25): her mouth opens a fifth less and slower there. Now 11.6 %, and 14.3 % at worst while listening.

Question: can a person choose, by talking, what she is made of and what she is like, and get a being that stands beside the eleven and looks like nobody else's, without code of her own?
**Unlike each other: yes. Not to be told from the eleven: not yet.** `eight.html`: eight beings, no two alike in pose, crop, face and eyes. `index.html`: the first six, and the words for one of your own. Both open from the disk. No number was set for one picture, no slider, no touch by hand.

| Matter | A piece is | The law she moves by | She sleeps and wakes | By day |
| --- | --- | --- | --- | --- |
| Embers | one point of light | hangs in warm air; loose ones rise, burn out, are replaced | bed of coals; rises out of the heat | flecks of ink |
| Wire | one wire, root to end | held at the root, swings towards the end | slack heap; pulled taut, roots first | pen lines |
| Petals | one whole petal | one wind crosses her; each turns; the outermost let go | lies on the ground; a gust, the face last | pressed petals |

## What failed, what is open
- **"Which were made later?", one of each matter among the eleven: not passed, and one light and new eyes did not change it.** Same words, same shuffles, before and after: new ones named 4, then 2 of 9 times shown (ours 7 and 7 of 33); six more shuffles 6, then 8 of 18 (ours 14 and 11 of 66); all eight in one row 7, then 9 of 24 (ours 17 and 15 of 33). Together 17, then 19 of 51.
  What is named has changed (builder's count): before, no common light or volume in the face 9 and eyes set in for themselves 7 of 17; after, a face left empty or bare 8, petals that look painted 6, eyes 3, a photograph turned to dots 2 of 19, and light no more. The first lies in the pictures: wolf, old man and child have hardly a piece between brow and chin.
- **By day a dense, large face moves less.** Dark lines that pass a point on paper are flashes there: four of the eight went over the limit (up to 50.7 %). Now such a head turns less and its mouth follows the phrase, not each syllable (worst 20.3 %). Lips are less exact there.
- **Every one needs the second picture.** Finding eyes in one picture alone was sure and wrong on two of eight (owl, ball), so that way was taken out again. The second may move what it changes: only light of the first one that is gone in it counts.
- Ages are not always followed: "a woman of fifty" was drawn young and could be a man. No person was asked. The pieces were not counted anew for the eight; in the first six 33 or 34 of 36 embers and 29 or 33 of 36 petals drawn by lot were one whole thing (builder's eye), and 72 and 81 % of the wires.

## The lists
| Key | Values | What follows from it |
| --- | --- | --- |
| `pose` | front, turned_left, turned_right, looking_down, looking_up | where the finder looks; the ball her head turns on; waking: turns to her side, comes up from lower, is lifted last |
| `crop` | face, bust, half | what counts as a loose piece; how far from the middle her heart may be |
| `face` | plane, lines, matter | the computed dim face is drawn for `plane` only |
| `eyes` | iris, slit, lids, glow | open, lit through, with a glint where the light comes in, and a round eye is a whole disc; one glowing wire that swells where she looks; lids that glow, a blink is a short dimming, waking is the glow coming on; a light behind her matter: wires bend round it, embers thicken into it |
| `heart` | throat, chest, none | where it is looked for; none: no light at all, and she sleeps at the foot of the frame |
| `colour` | ember, gold, rose, red, violet, blue, cyan, green, silver, white | words and hues in `words.js`; her own colour still comes from the picture |

The lists are those of `src/athena/contracts/athenas.py`; its reader takes `made` and `places` of all fourteen unchanged. Silver and white have words, but no picture was drawn with them yet. Not in the lists: a being without a mouth (the ball). It needs no key: when next to nothing below the eyes changes in the second picture, a mouth is put where a face has it. An owl's round eyes are found the same way. Turned heads were tried first on 24 simulated ones (the six, warped on a ball by 32 and 22 degrees) and the six: 29 of 30 right; the bearded man bowed is not. Then 16 pictures for the eight, none drawn twice, none refused.

## The row test and the picture check
Judge: `claude-opus-5-6` through the Claude Code CLI, argument list, only `Read`, only that picture; three shuffles. "Which do not belong?", all eight, moth, fox and the eleven: the eight 2 of 24 times (ball, owl), the eleven 1 of 33, moth and fox 2 of 3 each.
`M.fits` asks for two thirds darker than .2 and no bright piece on more than 6 % of a side. Of the eleven's night pictures it takes Starlight, Eclipse, Glass, Stone, Ink, Narrator (as wire), Flock and Ink (as petals). It refuses Breath, Sky, First and Frost (44 to 56 % dark: filled with soft light, no pieces to take), and moth, fox, reef.

## The package
`manifest.json` and `look.webp` (or `.png`), at most 6 MB; the fourteen have 60 to 190 kB. Written by `package.js` `write`, read only by `read`, which copies checked numbers. **Refused**, each with a sentence: any file or key the format does not
name, a second picture or settings in a matter package, wrong types and ranges, noise with more pieces than she can have. 166 of 166 damaged or hostile packages were refused, and 16 of 18 pictures made to hang the page (the other two load in 2 to 4 s). A recipe that lies about its picture is still drawn: 60 of 60 mixtures without an error.
| Field | Type and range | Meaning |
| --- | --- | --- |
| `format`, `mould` | `athena-mould/1`; `embers`, `wire`, `petals` | which reader, which matter |
| `name`, `plain`, `seed` | text, cut at 40 signs; true or false; 0 to 2147483647 | shown as text only; always true here; her chance |
| `made` | `recipe` athena, `version` 1; `matter`, `colour`, `pose`, `crop`, `face`, `eyes`, `heart` | the recipe: each value from its list in `M.MADE`, nothing else is read |
| `places.eyes[2]` | `x[2]`, `crease[9]`, `rim[9]`, `shut[9]`, `iris[3]` | nine heights each of fold, upper lid open, lid closed; circle |
| `places.mouth` | `x[2]`, `seam[9]`, `open[2]`, `top[9]`, `bottom[9]`, `fall[9]`, `end`, `height` | closed line; opening; how far the chin sinks |
| `places.chin`, `crown`, `heart` | `[x, y]` | points of the picture, sides 512 to 2048 |

## Measured (RTX 4090, Chrome, 2026-12-28)
Taking apart .4 to .95 s, in plain JavaScript, no graphics card needed. A picture of 1920 x 1080: .3 to .5 ms, Starlight .7. Processor alone, 640 x 480: embers 8 to 12 ms, petals 10 to 12, wire 22 to 32, Starlight 46 (embers were 60 to 92: one corner for each point now, not four). `detail` 1: 3 to 14, Starlight 25. Contract: 28 of 28, night and day, all fourteen. Flashes (limit 25 % of 10 degrees): worst 19.3 night (wire-2 waking), 20.3 day (ball listening), red .3. `eight.html`: all eight alive at 60 pictures a second, there after 7.6 s, first switch to day 6 s, no request outside the disk.

## For the product
**Needed whenever she is shown:** `package.js` `read`, `MADE`, `POSE`; `pieces.js` `embers`, `wires`, `petals`, `islands`, `depth`, `light` (her pieces are found anew at each start); `matter.js`; of `body.js` the way `bare`. **Only when she is made:** `write`, `fits`, `face`, `words.js`, and `M.tools` of `find.js`. **Only for the trial:** `M.show`, `M.off` and `uShow`; `settings`, `SLIDERS`, `MOULDS` and all of `body.js` that is not `bare`; the rest of `find.js`; `points.js`, `strands.js`, `shards.js`, `stage.js`, both pages, `bench.*`.
| What a person sees | Constants, and where |
| --- | --- |
| Is her picture good enough | `fits`: .2, .66, .35, .06; at least 300 embers, 60 wires, 60 petals; three quarters round, half of all length long, no petal over 12 % |
| Where eyes, mouth, chin, heart are | `face`: turned faces 1.15 longer, chin 1.2 (bowed or lifted .6) eye distances down, no mouth below .003, round eyes above .14, heart .05 to .6 or .2 to 1.5 heads below the chin |
| How much is added | `matter.js`: 9 specks for an ember, 16,000 in all; two companions for a wire; `uDim` .22; `glow` .07; loose from .95 to 2 heads away |
| Her eyes | slit .009 to .029 of their width, lids .13 and .016, pupil .34 to .46, light behind matter: rim 1.2 of the lid's height, matter parts within .62 of the width |
| The one light | `sun`, `shine`: from above and one side; far side .24, near side 1.55 of her own light, by day 1.34 and .76 of her ink. The side is taken from the picture when what leans that way is plainly brighter (above .2; of fourteen only embers-3, the others below .11), else from where she looks to, else from the left. Eyes and heart light the pieces round them by night |
| How she wakes | starts .04 to .64 (embers), .03 to .50 (wire), .03 to .62 (petals), each about a third long; pose 15, 9 and 15 degrees; wave .16 |
| How still she is by day | `body.js`: turning 1.1 / lines, phrase from .6 to 1.2 lines, 6 a second |
| How large the loose air is | `box` of `fits`: .045 around her, four to five, at least 660 points high |

## The first round, kept to compare with
`points.js`, `strands.js`, `shards.js` laid a grid over any finished picture; five sliders. They looked like a cut picture under a filter. `bench.mjs` runs the instruments of `scripts/athenas` on any of them and makes packages; usage at its top.
