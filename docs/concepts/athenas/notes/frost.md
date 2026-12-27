# Frost

She has two forms in one `being.js`: night (with dusk) and day. Everything down to "By day" is about the night.

**How she works.** Her picture is taken apart into 124 feathers, 14 ice flowers, the bust of dark glass and the warm drop. Under the hair lies a drawn bald head, and beyond the edge of the picture the feathers run out to ends of their own. Every point of the frost knows which feather it belongs to, how old it is (the way from the root along spine, branch and needle) and how much of its needle is still to come. Growing, thawing and the small melting of tips at rest are all these numbers, so the frost always follows her drawn lines. It grows with a fine point: the stem ahead, the needles after it. Waking starts at the drop, climbs its feather and runs over the parting; the shoulders grow out of two flowers, each feather handing the frost on to the next, and a flower opens from its middle when its feather is there. Each feather is a stiff plume that bends from its root; one wind runs through all of them, and each has a little movement of its own. The face is one surface with depth. Lids, lips and chin move the picture's own points; the closed eyes and the inner light are drawn pictures laid exactly over it. The six-armed crystals, the frost round the sleeping drop, the glitter, the breath and the running drops are pure calculation.

**What her signals do.** Speaking: light rises from throat to lips, grains of rime light up on her cheeks and melt in the pause, the voice runs out through the feathers. Listening: the wind drops, the drop warms the nearest feathers and her cheek, a few tips melt. Thinking: single crystals grow on the dark glass and her forehead, no two alike. In a wide window they are larger and stand to her left.

**Not shown.** Teeth (`mouth.teeth`) and the shape of the sound wave (`voice.wave`). `press` only makes the lips thinner.

**Kept.** Needles, flowers, rime, light and smile; enlarged she is sharper than the picture. **Lost.** The loose crystals of the picture are replaced by drifting ones. Fine contrast at the size of one pixel is about 10 % lower, because the feathers never stand still. The skin between the grains is a little smoother.

**Numbers** (`like`): detail fine .89 to .91, middle .95 to .98, coarse .97 to 1.01, light 1.00 to 1.03. "Same" is only .41 to .44 for the whole and .61 to .63 for the face, because feathers and head have moved. Flashes: at most 7.2 %, in the long speech (limit 20). `check`: ok, no faults.

**Cost** at 1920x1080, on a card shared with other builders; an empty picture alone took .4 to .6 ms. On the quieter card, before the last polish: at rest 1.0 and 1.7 ms, speaking 1.5, detail 1 .9 and 1.3, detail 2 1.2 and 1.2. **Detail 2 misses the goal of 1 ms** and is hardly cheaper than 1. Slowest twentieth up to 2.8 ms. After the polish the card was busy (even 48x48 took 1.4 to 1.8 ms): at rest 2.9 and 3.6, waking 3.9 and 6.3 ms; so the polish itself has no fair number yet. JavaScript .2 ms, data 2.5 MB, loading .5 to .7 s, on the busy card 1.0 to 1.3.

**Still wrong.**
- In waking, the far left shoulder (2.4 to 2.8 s of the play) still shows a few short pieces of feather just before the stem reaches them, and the two first flowers stand alone for about .2 s.
- For "oo" the grains beside the mouth are a little stretched.
- Looking down is weaker than left, right and up.
- Very close, a feather that swings far can show a cut needle at the seam to its neighbour.
- A faint edge of light on both cheeks is in the picture too.

**With more time.** Needles that bend on their own, a really light detail 2.

**Making it again.** `prep/all.sh` makes `data/` (run once in one go into an empty folder, 13 minutes on the busy computer: all eight files came out the same to the byte; `FROST_ROOT` and `FROST_WORK` say where the picture and the intermediate files are), `prep/shots.sh` the pictures in `shots/`. The picture jobs are in `prep/pictures/jobs.json`. `prep/tmp_edit.py` was used once and is not needed.

## By day

**How she works.** The same machinery as by night (feathers, bones, wind, signals) with other shaders and other data: 124 feathers and 14 flowers, cut out of the day drawing itself. A needle takes light instead of giving it: on free paper she is only ink, inside the plumage she is silver on graphite, and where she is not the page stays exactly the page. Her skin is paper with graphite rubbed in; its grain is counted in points of the screen, so it is fine at every size.

**Waking.** One front creeps from the drop from feather to feather; a needle appears whole, from its root, and the shade between the needles comes last. From about 1.2 s dust settles as lids, brows, nose and lips; jaw and neck follow, before the hair on the right has grown past them. The mantle starts along the neck and runs to both sides.

**What her signals do.** Speaking: a wave of darker needles, a haze of dust high on the cheeks; the wider she opens, the further in and the more level the corners are. Listening: feathers draw in, the drop colours its neighbours golden amber. Thinking: small twigs of her own needles (ends of feathers from the drawing) grow and melt along the hairline. The crystals are the drawn ones; they leave their places and sail off to the right. The eyes have three layers (iris, white, shadow of the lid).

**Kept.** Needles, flowers, tones and colours of the drawing, smile and gaze. **Lost.** The curled worms in the skin, on purpose; with them some of the fine texture, so the face is smoother than drawn. The smallest loose splinters. The whites of the eyes are cleaner than drawn.

**Numbers.** `like`: fine .92 to .93 (face .89), middle .98 (.95 to .96), coarse .99 to 1.00, light 1.00; "same" .34 to .35 and .43 to .52, because she moves. Flashes at most 6.1 % (long speech); at 1920x1080, with a copy of the tool, 15.1 % there and 10.6 % listening. Cost at 1920x1080 (an empty picture .3 ms): at rest .8, speaking .7, waking .7, slowest twentieth 1.8 ms; details 1 and 2 .7; JavaScript .2 ms. Data 1.6 MB, loading .5 s. `check` ok; night and dusk are the same in all 20 moments, point for point. `motion` names a few jumps: her eyes going to a new place, and the mouth closing after the last word.

**Still wrong.**
- Waking, seen slowly at full size: under the parting a tiny dark end of hair stands for about .1 s (1.45 to 1.55), a crumb sits at the end of her left brow, a few dark pieces at the right temple about 1.8, and the edge of the frost round some flowers is ragged from 2.0 to 2.2.
- At 48 points the drop is drawn larger, or it would be lost.

**With more time.** Needles that bend on their own; skin with a little of the drawing's own frost pattern, without worms.

**Making it again.** `prep/day/all.sh` makes `data/day-*.js` and needs nothing from outside: the few files of the night it uses lie in `prep/day/night/`. Run into an empty folder (`FROST_WORK`), all nine files came out the same to the byte. `prep/day/shots.sh` makes the `shots/day-*.png`. Three pictures were drawn (`prep/pictures-day/jobs.json`): wider, without frost, eyes closed. In the first frame of a wake strip the bench shows her awake; by night too.
