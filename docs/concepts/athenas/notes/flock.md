# Flock: notes

**How she works.** 3,450 small swallows, 30 larger ones and nine on the line. None of them is a picture: every bird is drawn from curved blades with exact edges, so she gets sharper when she gets larger. The places stand still and the birds fly through them, along the lines of the face and from the tips of the hair to the head. That is why the face stays readable while everything flies. Single birds were measured only outside the thick strands; inside them they are planted along the measured direction, with the measured light.

- **At rest** the strands flow, wind runs through the hair, she breathes. Blink: the eye birds fold their wings. Look: they shift and bank.
- **Speaking**: a second row of birds leaves the upper lip and opens the mouth: wide for "ee", small and round for "oo", the rows touch on m, b and p. The voice runs from the mouth to the tips of the hair as light and lifted wings. On stressed syllables a few birds leave the corner of the mouth; after 160 picture points they are gone.
- **Listening**: a hush. The strands slow down and turn blue, everybody turns a little to the amber bird (the person). It opens its beak, and the person's voice climbs through her in amber.
- **Thinking**: a murmuration. Bright and dark bands roll through the hair; in the dark ones the birds stand on edge.
- **Waking**: one bird lifts off, a wave follows, turmoil, strands, face, the eyes last. A bird in flight is a shadow. It gets its light, by day its ink, on the last steps to its place; falling asleep is the same backwards. A few bright ones lead the eye. Every bird has one way up and another way down. Called back half way, the flock changes over within a third of a second: no jump, but quicker than real birds.
- **A hand** opens the strands. **By day** she is ink on paper. **Small** (a face under about 150 pixels) only the bright birds stay and the lines of the face get stronger.

**Flicker.** `scripts/athenas/flashes.mjs`, largest value of each state in percent; the rule for web pages (WCAG 2.3.1) allows 25.

| | waking | falling asleep | speaking | thinking | listening |
|---|---|---|---|---|---|
| night | 16.1 | 15.5 | 13.1 and 14.4 | 8.5 | 5.6 |
| dusk | 17.8 | 16.9 | 14.7 and 15.8 | 11.0 | 8.2 |
| day | 18.3 | 18.6 | 15.2 and 16.4 | 13.0 | 9.3 |
| before this round | 98 to 101 | 89 to 99 | 27 to 36 | 23 to 37 | 12 to 23 |

The tool counts at half size; my copy of it finds at most 21.6 at the full 1920x1080 and 23.6 at 2880x1620 (both waking at dusk). `calm` brings speaking, thinking and listening under 10, not waking and falling asleep.

Count again after changing any of these: the light of a bird in flight (`uFar`, just under the tenth that counts as a change) and by day its wash (`WASH`, just above the .80 below which a change counts); shadows are drawn behind everything lit; at most about 2.5 birds a second pass one point of a strand; the light in the hair follows words, not single sounds; the sideways push while thinking.

**Signals she does not show:** `voice.wave`; `col.bg`, `ink`, `cool`, `hot` (her colours are measured in her three pictures, only `col.you` is used). "Lips closed" alone changes little, because her lips are almost closed at rest; after an open mouth it is clear.

**Kept:** face, eyes, strands, large birds, light and colour in all three lights. In `shots/split.png` the seam between picture and life is hard to find.

**Lost, and why**
- She is not the picture bird by bird (`same` is .31 to .37): birds that fly cannot stand where the painted ones stand.
- At the crown, and by day in all strands, the picture is a little denser and softer.
- By day the swarm is only a pale blue wash. Thousands of dark birds crossing on paper would flash.
- The lines of the face are tidier than in the picture, almost a chain of arrows. That keeps them readable while they move.
- The glow of the amber bird is wider than in the picture. In a wing beat a large wing is seen edge-on for a moment.

**Cost** at 1920x1080, median in milliseconds, with other work on the computer: idle .8, speaking .9, waking 1.1 to 1.2 (the flock is drawn twice then), detail 1 .7, detail 2 .6, JavaScript .1. Slowest twentieth 1.4 to 2.4. The lead measures all five alone at the end. Loading .8 s, data 48 kB.

**With more time:** a crown that looks less combed, birds that brake more visibly when they land, more colour in the swarm by day.

**Files.** `prep/make.sh quick | light | all` makes `being.js` and `data/` again. `quick` and `light` were run; the measuring steps of `all` find nearly the same birds, not exactly the same, so look at her afterwards. No new pictures were made. Also in `shots/`: `wake-day.png`, `sleep.png`, `sharp.png` (2560x1440 against the picture), `lights.png` (three lights, alive and picture), `motion-wake.png`.

**Changed after the builder's round** (`prep/src/crowd.js`, `perch.js`, `main.js`): the amber bird hops aside, and later back, when the page says so (`s.aside`). In the first meeting it makes room for every sentence and stands beside your name when you type it. Birds on the line that look to the left had the end of their tail cut off; now it is whole.

The two lower levels of detail now draw the whole flock in one go instead of bird by bird (`main.js`, `together`). The pictures are the same (compared in eight states: at most 1 of 255 on four points). With a graphics card nothing changes. Without one, 1280x720: detail 1 from 72 to 24 ms, detail 2 from 67 to 14.
