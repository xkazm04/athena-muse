# Stone

She has two forms: the one for the night, which also stands at dusk, and the one for the light page. This first part is about the night; the day has its own part at the end.

**How she works.** She is her own picture, taken apart into what moves and what does not.
- *Stone.* The bust, five shells and the chin move only as stiff pieces. The bust turns on a relief of itself. The grain sticks to the stone.
- *Light.* Every point of light knows its distance from the root of the break at her chest, measured along the veins. It shows what the chest sent out that long ago. A breath climbs slowly, a syllable quickly: chest, throat, lips, eye, hair.
- *Stone lit from inside* is a mix of two pictures, weakly and strongly lit. No glow is painted over it.
- *Speaking.* The slit between the lips fills with light and the chin sinks by up to 12 points. On m, b and p the slit is closed and dark.
- *Listening:* the light goes calm, warm light falls on the stone, the shells come closer. *Thinking:* new fine veins grow and fade, and a line of light appears under the stone lid.
- *Waking* depends on one number only, so falling asleep is the same scene backwards.

Four pictures were drawn for the night (six allowed): the closed statue, the light without shells, the strong light, a depth map. `prep/all.sh` makes the night's `data/` again, `prep/shots.sh` its `shots/`.

**Signals she does not show:** `voice.wave`, `eyes.right` (the stone eye never opens) and `mouth.teeth`.

**Kept.** Held still, she is the picture: `same` 0.993, mean difference 1.2 of 255. Grain, veins, black and colours are the original's. Enlarged, she is sharper than the enlarged picture.

**Lost or changed, and why**
- Alive, `same` is 0.88 to 0.92, below the 0.95 of the brief. The shells float, the hair waves and the light breathes, so points are not where the picture has them.
- The 14 free strands of hair are drawn anew as curves, because they have to move. They are a little more even than the drawn ones.
- What the shells hide was invented; you see it only when they move.
- She turns her head half as far as the signal asks. Further, you would see that the relief has no other side.
- The right corner of her mouth stays closed. Open, it looked like a cut in the stone.
- In the closed statue some shells carry combed hair; in flight they become smooth, as in the picture.
- Her gaze is a white core that wanders in the eye: clear at face size, but only four or five pixels to each side when she is 200 points wide.

**What it costs** (RTX Spark N1X, median / slowest twentieth, others working at the same time)

| 1920x1080 | ms |
| --- | --- |
| empty page | 0.4 |
| at rest, detail 0 | 0.6 / 1.0 |
| speaking, detail 0 | 0.6 / 1.0 |
| detail 1; detail 2 | 0.5 / 1.0; 0.5 / 1.0 |
| waking | 1.0 / 2.1 |

At busier moments the slowest twentieth went up to 4 ms. This card is too fast to tell the levels apart. Without a graphics card they are 39, 25 and 21 ms, so 1 and 2 really do less, but 2 is not much lighter than 1. JavaScript 0.1 ms, data 3.8 MB, loading about 0.9 s.

**Flashing light:** safe (`scripts/athenas/flashes.mjs`). Worst is waking with 8.9 %, speaking has up to 4.9 %; the limit is 25 %.

**With more time:** a second drawn view, so that she can really turn her head; shells that keep their combed hair until they have left; a simpler drawing of her own for 48 points.

**Changed after the builder's round:** the closed statue no longer cuts the outline of the opened one out of the lines behind her (`being.js`, one line where the silhouette is mixed). Waking and rest are unchanged.

## By day

**How it works.** The same bones, ways of the light, cracks and movements as by night, with other matter: white marble, and deep petrol glass with white veins where the light was.
- *Glass* has two levers: how bright the white veins are and how clear the glass around them is. A syllable moves both, deep petrol to clear turquoise.
- *Nothing shines into the air.* Every point covers what is behind it. Outlines are kept as distances, so they are crisp at every size; only the shoulders sink softly into the page.
- *Speaking:* on white stone an open mouth has to be dark. The slit opens into deep glass with one white vein, the chin sinks by up to 16 points, and on m, b and p it is closed.
- *Listening:* the light goes calm and candlelight falls on the marble from below. *Thinking:* new white veins grow and fade, and a line of light appears under the stone lid.
- *Waking:* a dark hairline runs up from her chest, glass appears in it, then light, then the shells come off. Backwards she falls asleep.
- *Dusk* is the night with one turn of its colours: mint light, stone a little warmer, the person's amber exactly the page's.

**Kept.** Held still she is the drawing: `same` 0.996 (face 0.998), mean difference 0.7 of 255. At two pixels per point she is sharper than the enlarged drawing (`shots/day-twice.png`).

**Lost or changed, and why**
- Alive, `same` is 0.87 to 0.91, as by night: the shells float, the hair waves, the light breathes. The night's limits hold here too: half the turn of the head, the right corner of the mouth stays closed.
- From about 1.5 pixels per point on, the pattern of tiny worms in the drawn marble is taken out and real grain stands there instead. Smaller, it is there as in the drawing.
- Very pale ghost strands beside the hair are left out, one strand has a darker tip, and some gaps between strands end bluntly when enlarged. Below about 870 pixels of height bright marble gets a breath of grey at its edge, or you would lose her on the paper.
- What the shells hide was drawn new; you see it only when they move.

**Numbers.** Three pictures drawn (five allowed), data 2.4 MB (counted as by night; the files are 3.2 MB). 1920x1080, median / slowest twentieth: at rest 1.3 / 2.5 ms, speaking 1.5 / 4, detail 1 and 2 1.0 / 1.9, waking 2.3 / 4, JavaScript 0.2, with others working at the same time. Without a graphics card 42, 24 and 22 ms for the three levels. Flashing light: worst 7.2 % (speaking), 9.0 % at 1920x1080; dusk 11.0 % and 13.9 % (waking); the limit is 25 %.

**With more time:** the same as by night; and detail 2 should be clearly lighter than detail 1. `prep/day/all.sh` makes `data/day*.js` again, `prep/day/shots.sh` the pictures.
