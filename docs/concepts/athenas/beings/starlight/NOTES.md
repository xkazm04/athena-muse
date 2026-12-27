# Starlight: notes

She has two forms: one for night and dusk (this part) and one for the light page ("By day", further down). Signals, places and movements are shared.

**How she works.** The picture is taken apart into 168,000 small points of light. Each has its own place, length, width, direction and colour, and at rest their sum is the picture. Nothing is a bent photo: for every frame the graphics card moves the points themselves and draws them at the size of the screen. That is why she gets sharper, not softer, when she is enlarged. A real head shape, bent onto her features, gives every point its depth.

- **At rest** light travels along the crests, grains run on 600 traced paths, wind moves the hair, she breathes. The points that form a line stay in the line.
- **Speaking**: her voice rises from the star through the throat into the face, wanders there and sinks in every pause. It lights a second, softly lit version of the same face that lies exactly under the first. Lips close on m, b and p.
- **Listening**: the warm light of the person lies on her throat and chin, everything else gets calmer, she leans in.
- **Thinking**: grains leave the crown and form star pictures above it. In a close or small frame they appear in the dark of her forehead (by day on the free paper beside the crown).
- **Waking**: sunrise from the star upwards, crown and eyes last. Falling asleep is the way back.
- **Asleep** there is only the ember. One breath takes about five and a half seconds: a little brighter and wider, then back. Every second or third breath a few grains rise from it and go out (not with `calm`, not in small frames). In a frame that ends just above her star (face, small signs) the ember rests a little higher, so that it is seen there too.
- **Her gaze**: the iris takes its whole glow along, over a dark white, up to 11 points to the side. The lids follow a little when she looks up or down.
- **Less detail**: hair, neck and mantle come from a picture that is drawn once from the same points while loading. Face, eyes and lips stay points.

**Signals she does not show:** `mouth.teeth` (a dark opening is more beautiful), `voice.hist`, `voice.wave` and `hear.hist` (she keeps her own memory of the loudness), `col.ink`, `cool`, `hot` (her blue is the blue of the picture, at dusk she turns it to teal herself, by day her inks are those of the drawing; only `col.you` is used, by day `col.bg` too), `v.line`. `light.dusk` turns her colours, `light.day` chooses the second form.

**Kept.** With wind, breath and travelling light switched off for a test she differs from the picture by 1.7 of 255 on average (structure .98). Light, colour and black are the same; at 2 device pixels per point her lines are finer than the enlarged picture.

**Lost, and why**
- About a tenth of the very finest grain in hair and mantle. More points would bring it back, for more data.
- With wind and breath the sand is never pixel for pixel the picture (structure .65 to .89). That is the price of movement.
- Large mouth shapes. The lips open 15 points at most, without teeth or tongue. That is on purpose: when in doubt, smaller.
- The hair does not really flow. Moving the points of the strands turned fine threads into fur, so now only light and loose grains run along them.
- Turning ends at about 12 degrees; the picture knows no side of her head. The neck stretches a little instead of turning.
- Below and beside the picture her mantle is invented: strands are continued and dissolve into dust.

**Cost**, median at 1920x1080 in three runs, while other builders used the same card (an empty picture alone cost .4 to .6 ms):

| | milliseconds per picture |
|---|---|
| idle | .8, 1.5, 1.5 |
| speaking | .8, 1.6, 1.9 |
| less detail (1), least detail (2) | .5 to 1.1, .8 to 1.0 |
| JavaScript | .1 to .2 |

The slowest twentieth took up to 2.9 ms, in other runs on the busy card up to 5.3 ms; with a card of her own that has to be measured again. Loading takes .6 to .8 s, data is 1.6 MB, one picture of hair and mantle takes about 25 MB on the card. She also runs without a graphics card.

**With more time:** strands that truly flow in the hair; a second mouth picture for wider vowels (one picture of six is unused); the fine edge of the lower lid, which is slightly thinner than in the picture.

**Files.** `prep/all.sh` makes `data/` again from the pictures (ran through completely once, a bit over three minutes; after that only the eye steps changed and were run again). The fit does not give exactly the same points every time, so look at the eyes in all positions afterwards; `register.py` comes first and is started by hand. `prep/shots.sh` makes the pictures in `shots/`. Not used any more: `prep/pack0.py`, `prep/white.py`, `data/glow.js`. In `shots/states.png`: idle, listening, thinking. In `shots/small.png`: idle, speaking, listening, thinking, asleep, at 48, 96, 160 and 320 pixels, below that 48 enlarged.

**Changed after the builder's round:** parts that are not decided yet keep 27 % of their light instead of 5.5 %, so that she can be seen in the first meeting before an engine is chosen.

## By day, and at dusk

**How she works by day.** What was light is now ink. 112,000 points of dust and 12,000 single grains, each a true round disc, are added up on a sheet of their own as "how much light is taken"; one last step turns that into the light left on the paper. So the ground keeps exactly the colour of the page, nothing glows, nothing smudges, and a thin line of the page shows through her.
- **Speaking**: her voice rises from the star as soft shading and fine grains, lies on temples, cheeks and beside the nose, and becomes paper again in every pause. The inside of the mouth is deep teal, no black, no teeth.
- **Listening**: amber dust of the person on her throat and under the chin. **Thinking**: dark stars with hair-fine lines, never on her forehead.
- **Waking**: dust flies in pale and gets its ink on the last steps: star, mantle, throat, mouth, eyes, crown. **Falling asleep**: a breath of air takes it away.
- **Her gaze**: the iris moves as by night, the sparkle stays. The white it leaves free turns paler, otherwise a look to the side could not be read at 420 px.
- **Dusk** is the night form. The light of every layer is turned before it is added: white stays, blue becomes teal, the amber comes from the page. One colour matrix at the end did not work: her blue and the amber add up to nearly white, and she stayed blue. By night the step is skipped (`same.mjs`: all 20 moments the same).

**Against the picture**: fine detail 1.07 of the picture's (face 1.01 to 1.03), brightness .99 to 1.04. "Same" is only .45 to .51 for all of her and .75 to .80 for the face, lower than by night, because sharp grains that wander count as different. With small pieces moved back (2 px in the middle) it rises from .47 to .80: most of it is movement, not all.

**Lost, and why**
- The grains are evenly dark; in the drawing some have a soft or uneven rim. Specks inside her face are left to the soft dust, so that the paper there stays clean.
- Dust that is just landing looks a little turquoise at the shoulders for about a quarter of a second.
- Half-closed lids are calculated from the open and the closed eye, not drawn. Closed lids are plain paper.
- At 48 px thinking shows only as lowered eyes and two or three dots.

**Numbers**, 1920x1080, day, night and dusk in turns, three runs each, on a card shared with other builders (an empty picture cost .5 to .7 ms): at rest 1.1 to 1.8 ms by day, 1.5 to 1.7 by night and at dusk; speaking 1.1 to 2.0 by day, 1.9 to 2.4 at dusk; by day detail 1 .7 to 1.3, detail 2 1.1 to 1.3 (no cheaper than 1, just over the goal of 1 ms). Two earlier runs on a busier card: up to 2.9. JavaScript .1 to .3. Flicker (limit 25): waking 12.9 %, all else by day up to 7.4, dusk up to 4.1. Files 1.7 MB (night and dusk 2.2), loading .3 to .6 s.

**Files.** `prep/day/all.sh` makes `data/day-points.js` and `data/day-pictures.js` again (under three minutes; every run gives an equally good, not the same set of points), `prep/day/shots.sh` makes the pictures of day and dusk. Two pictures were drawn, both in `prep/pictures-day/`: closed eyes and the shaded face. **With more time**: strands that move in the wind, a drawn half-closed lid, soft rims for some grains.
