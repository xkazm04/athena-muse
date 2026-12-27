# breath

She has two forms: by night she is glowing smoke, by day ink in clear water. At dusk she is the smoke in other colours. First the night, then the day.

## How she works

The idea in TASK.md was to bend copies of the picture and fade between them. I did not do that: copies blur the fine hairs and the fading can be counted. Instead the picture was taken apart, and she is drawn new in every frame:

- **Veil and silk**: the soft body, and everything faint between the hairs.
- **Strands**: the strong hairs, as real curves drawn at screen size, so they stay sharp at any zoom. They stay where they are, and thicker and thinner smoke runs through them without end.
- **Wisps**: the faint hairs that lie along the stream. They glide with it. Each lives a few seconds in two copies half a life apart, each with its own length of life, so no common beat arises.
- All of it sways on the same waves, and the stream carries the waves. No breath is as long or as deep as the one before.
- The middle of the face is the picture itself. Ring, ray, star, eyes and lips are formulas, measured in the picture.

Speaking: the smoke parts. Inside is the blue-green that lies deep in her neck, lighter from below; the edges thin out softly, and near the corners a few hairs still hold. Light climbs from the star to the chin. Listening: she grows calm, and the person's voice runs in amber around the ring, down the ray and into the star. Thinking: two arms of light turn in the crown. Waking: eleven eddies turn backwards and one thread of smoke unrolls into her; her shoulders grow out of the star, from the inside outwards. Falling asleep: she comes loose from the outside in. The pointer pushes the smoke aside.

## Signals she does not show

"Lips closed (m)" changes nothing at rest, in all three lights, because her mouth is closed then anyway; while she speaks it closes it. Teeth are only a faint edge of light. Not used: `voice.wave`, the shared loudness histories (she keeps her own, theirs wobble by up to one frame), the page colours except `you` (by day also `bg`, her paper).

## Kept and lost

Kept: the course and colour of every strong strand, the face, ring, ray and star. Brightness 99 %.

Lost: about a tenth of the finest detail (89 % is there, 92 % in the face), because whatever moves is sampled anew. Faint hairs are not where the picture has them, because they glide. Smoke beyond the edge of the picture is invented. No new swirls form: the strong strands keep their course, this is not a true fluid.

## Cost

At 1920x1080, idle: 1.2 to 1.9 ms per frame (median; four other builders shared the card), 0.8 to 1.6 with `detail` 1, 0.7 to 1.3 with `detail` 2. JavaScript 0.1 to 0.2 ms. Data 1.5 MB.

On a first visit the graphics driver has to translate her programs, and the slowest one decides how long she is missing. Her movement used to stand in the strands five times (by day seven times), written out in full with all eleven eddies. Now it stands there once, in a loop whose length the compiler cannot know, and noise is made for three places at once. Same pictures, a quarter of the time by day, under half by night: with four builders at work 1.0 to 1.8 s instead of 5.2 to 6.4 by day, 0.8 to 1.4 instead of 2.3 to 2.8 by night. Waking costs perhaps 0.2 ms more per frame for it.

Without a graphics card the smoke is drawn at half the size and enlarged softly, with fewer hairs at `detail` 1; ring, star and eyes stay sharp. At 1280x720, on 20 busy cores: 20 ms per frame with `detail` 2 (slowest twentieth 25), 27 with `detail` 1, about 90 with `detail` 0. A computer with four cores will be clearly slower; I could not measure one.

## By day

She is ink in clear water now, but it is the same being: the same waves and stream, the same breath, the same eleven eddies, the same signals. Only what is added up is ink and not light.

- **Ink**: her drawing holds a single ink. Everything gives an amount of it, the amounts are added up in a picture of their own, and only the sum becomes colour, by one law measured in the drawing: turquoise, then petrol, then nearly black. Where there is no ink the page stays exactly as it is.
- **Strands**: 6900 lines (11 700 by night) and the silk between them. By day every point of a line knows its neighbours, so that a tight bend does not lay the same ink twice. That made dark ticks which the night never shows.
- **Beyond the edge**: a soft wash on white paper is a smudge. So the drawing is carried on for 160 points on every side, and every bundle of hair ends in a tip.
- **Face**: the drawing itself on a fine net, twice as fine as it was drawn. Lids run on measured lines, the eyeballs move behind them, the lips part. Her star is white and lies on top.

Asleep she is a drop with a thread of ink above it. Waking, the drop opens, and she unrolls from her star outwards; fast ink is soft, every hair is blurred by its own movement. Her face comes out of the paper, ring and ray are drawn, last she opens her eyes. Speaking: inside her lips is the deep teal of her throat, and the ink thickens from the star up to the chin. Listening: the person's voice runs in burnt amber around the ring into the star. Thinking: her eyes close, and two arms of thicker ink turn in her crown.

Kept: every strong strand, the face, ring, ray and star. Fine detail 98 to 99 % (face 97), brightness 98 %, difference 15.6 to 16 of 255 (face 7.9 to 8.7). Lost, or not as good as the drawing:
- Faint hairs glide, so they are not where the drawing has them: the structure agrees by .52 to .53 of 1 (night .67), in the face by .82 to .86. Her middle tones are a touch greyer than the drawing's turquoise, and the light in her eyes is a little smaller.
- While she wakes, at about 1.9 and 2.5 s, short dark dashes show for a tenth of a second where ink folds over itself.
- On a wide page the hair beyond the drawing is invented: at the right end fine hairs crowd along one line, at the upper edge some strands mirror each other. Small, the open mouth is rather dark.

Numbers: at 1920x1080 in a quiet moment 1.1 ms idle and speaking (slowest twentieth 2.0), 0.9 with `detail` 1, 0.7 with `detail` 2, waking 1.2; while others share the card 2 to 7, like the night. JavaScript 0.1 ms, data 1.9 MB. Flicker while waking 7.9 % (9.0 at 1920x1080), everything else under 1 %; dusk 0.9 % (3.9). Without a graphics card she needs about 1.6 times as long as by night (1280x720 with `detail` 2: 42 ms against 25, on a busy computer), and her strands are softer.

With more time: ink that really flows where it folds, and a drawing as wide as the page.

## With more time

A real fluid for the loose ends, so that new swirls form. A wisp that leaves her lips when she speaks.

## Making `data/` again

In `prep/`, in this order: `1_clean.py`, `2_orient.py`, `3_lines.mjs`, `2_orient.py rest`, `3_lines.mjs more`, `4_colour.py`, `5_field.py`, `5b_eyes.py`, `5c_face.py`, `6_pack.py`, `7_rest.mjs <work folder>`, `8_fine.py`. Run `3_lines.mjs` with `node --max-old-space-size=12000`. `BREATH_WORK` names the work folder, `7_rest.mjs` needs `PLAYWRIGHT_FROM`. `9_bones.py` only prints the measurements of ring and star. Two pictures came from the image model (`prep/pictures/`).

For the day, in `prep/day/`: `1_clean.py`, `2_orient.py`, `3_lines.mjs`, `2_orient.py rest`, `3_lines.mjs more` (`ROUNDS=180`, the second time `ROUNDS=420 SEED2=.022 LOW2=.011`), `4_colour.py`, then `../5_field.py`, `5_near.py`, `5b_beyond.py`, `6_face.py`, `7_pack.py`, `7b_rest.mjs <work folder>`, `8_fine.py`. `ink.py` is the law of the ink, `0_law.py` and `9_bones.py` only print measurements. Three pictures came from the image model (`prep/pictures-day/`).

Three extra proofs in `shots/`: `mouth.png` (her mouth close up, .9 to 2.1 s of a sentence), `zoom3.png` (alive above, picture below, three places) and `flow.png` (light along two strands of hair, 24 seconds, time runs down: slanted lines are smoke moving along the strand).
