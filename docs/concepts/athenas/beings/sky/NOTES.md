# Sky

Two forms in one `being.js`: night (also dusk), described first, and day, at the end. They share curves, waves, waking and signals; data and colours are their own.

**How she works.** She is not a photo that is bent. Her picture was taken apart into 68 hems and about 8,100 rays, each a real curve that knows its foot, plus one soft layer for the light in between. All light is added as density, so the sum is the picture and white never burns out. A slow wind bends the hems; broad fronts of brightness travel along them; every ray also flares and fades by itself. The face takes almost no wind. Head turns move the hood in front, the face behind it, the stars far behind.

The galaxy is a disc seen from above, laid back into perspective, with 485 of its stars as points; it can really turn. Eye stars, lids and lips are drawn in the soft layer; the closed lids come from a picture made for it.

**States.** Asleep: small stars, a faint galaxy, one arc of light. Waking: rays shoot up from the arc, the cloak rises, and one ribbon leaves the right shoulder, sweeps over her head as the hood and comes down on the left. The face already glows inside meanwhile; then the galaxy, last the eye stars. Falling asleep is the same way back. Listening: calmer wind, amber light from below that moves with the person's voice. Thinking: the galaxy turns and grows, 16 stars leave it and become three constellations, now and then one falls; the rest dims. Speaking: each syllable is a front of light from the throat outward, through scarf, hood and shoulders. The lips open up to 46 points, the chin goes down with them; round and wide are shapes of their own; m, b, p close fully.

**Signals not shown.** `mouth.teeth` (no teeth, on purpose) and `voice.wave` (the fronts use `voice.hist`).

**Against the picture.** Kept: hems, rays, colours, black, face. Fine detail of single pixels is about 84 % (face 81 %): rays thinner than a pixel are smoothed, and moving hems never lie exactly on the picture. Changed on purpose: cheek patches calmed by about a third; shoulders continue past the edge of the picture (from a drawn extension) and dissolve. After thinking the galaxy stands at another angle than in the picture.

**Cost.** 1920x1080: 0.9 to 1.3 ms a picture, waking 1.4 to 1.7 (an empty picture is 0.4 to 0.5); JavaScript 0.1; data 1.1 MB. Detail 1 and 2 draw 36 % and 12 % of the curves, but on this computer that saves only 0.1 to 0.3 ms; other work was running beside the measurement. Flicker: waking 0.8, falling asleep 2.5, speaking up to 6.3, listening and thinking 0.

**With more time.** While the ribbon is still on its way (2.3 to 2.8 s) the collar on the left ends in a short, soft, uneven edge. In a fully round "oo" the fine rays of the cheeks bend visibly towards the mouth. At strong enlargement a few dots remain where a fold of the wild aurora is seen exactly edge-on.

**Remake.** `prep/all.sh` makes `data/`, `prep/shots.sh` makes `shots/`. `all.sh` was run in one go in an empty copy (about 4 minutes): all four files came out the same, byte for byte. Pictures drawn: 3 of 6.

## By day

**How it works.** The day drawing was taken apart like the night picture: 68 hems and 7,350 rays as curves, a soft layer at double size under them, the galaxy with its stars. By night light adds up, by day pigment does: each stroke takes away a part of what the paper still gives back. She collects this on a sheet of her own and hands it to the page with alpha, because the page gives her an empty layer.

**Eyes and mouth.** Eyeballs, iris and the white star are drawn by formula, so they stay sharp and can move. The lid comes down along its curve over iris and star. The inside of the mouth is deep violet, lighter towards the lower lip, never black. When she opens or rounds it the corners come in; beside them lies a small picture of her skin without a mouth, so the rays of the cheeks stay straight.

**States.** Asleep: a small galaxy in dots, a few dark stars, one wet stroke. Waking: the stroke runs up and down in rays, the hem of the hood is drawn as one line along its own length, colour bleeds from it to both sides; lids, nose and lips appear first on the free paper, the stars in the eyes last. Falling asleep is the way back. Listening: she pales, amber rises from below like tea in wet paper. Thinking: dots leave the galaxy and become three constellations on the brow. Speaking: a darker front from the throat outward with every syllable.

**Signals not shown.** `mouth.teeth` and `voice.wave`, as by night. `brow` is hardly visible.

**Against the picture.** Kept: hems, colours, face, rays. Fine detail 91 %, middle 103 to 108 %, light 98 to 105 %. Structure 0.8 in the face but only 0.4 for the whole: rays that move do not lie where the drawing has them. Changed on purpose: cheek pink calmed, no single lashes, iris a little lighter and smaller so that the gaze can be read, shoulders continued past the edge.

**Numbers.** 1920x1080: idle 1.0 ms, speaking 1.0, waking 1.1 (empty picture 0.4), JavaScript 0.1; detail 1 and 2 are 0.8. Data 1.9 MB as files. Flashes at half size 4.5 % at most; at full 1920x1080 waking 15.8, falling asleep 16.7 (limit 25).

**With more time.** While she wakes, the cloth on her left shoulder ends in soft open strokes until the hem comes round (2.0 to 3.1 s). The gaze could be clearer below 400 points.

**Remake.** `prep/day/chain.sh` (run in `prep/day`, with `PY`, `SKY`, `SKY_WORK`) makes the five `data/day-*` files, `prep/day/shots.sh` the pictures. Two pictures were drawn (`prep/pictures-day/`): closed eyes and a wider picture.
