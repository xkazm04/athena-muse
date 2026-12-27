# Eclipse

She has two forms: this part is the night (dusk uses it too), "By day" at the end is her form for the light page. Her inner life (waking, breath, voice, thinking) is one piece of code, `life`, shared by both.

**How she works.** She is not a picture that is pushed around. She was taken apart into light and is put together again in every frame.
- *Sun and ring.* The white line around her is drawn by formula along a measured path, a hot core with a gold glow. The sun is a place behind the globe that wanders a little: the ring thickens on its side, the diamond travels, her face gets more or less light. Diamond, rays and the thin arcs are formulas too.
- *Corona.* Real strands, each found in the picture, each with its own light. They are fixed at the ring and move more the further they are from it. They go on beyond the right edge of the picture.
- *Face.* Two pictures of her skin, little light and much light, mixed by the sun and by her voice. Lids, gaze, lips, chin and jaw line move in it. The gold dust is real points.
- *Speaking.* Lips open up to 29 points and the chin goes down. Every syllable is a flare that starts at the lips, runs around the ring and out through the strands.
- *Listening.* The corona draws in and calms, she turns a little, and the person's rose light lies on her dark cheek and moves with their voice. *Thinking.* The arcs become orbits with small planets, and her light wanes. *Asleep.* One thin breathing ring. *Waking.* A point swells, the diamond breaks out, light draws her profile, the face rises, the corona unfurls, last the eyes open. Falling asleep is the way back.

**Signals not shown.** "Lips closed" changes nothing at rest, because her lips are closed then; while she speaks it does close them. The head turns only a few degrees: more would show that there is no other side of her.

**Kept.** Face, ring, diamond, strands, colours. Held still on black she is on average 1.8 of 255 away from the picture (face 1.8).

**Lost, and why.**
- The finest threads between the strands are a soft veil: as single lines they flickered.
- The skin under the diamond and its rays is made up, with grain from beside it. The picture shows only glare there, and the diamond has to be able to move.
- The dark of her face is pure black, slightly warmer than the picture on the page.
- Mouth: only darkness and a little light inside, no teeth, no tongue.
- `like` for the whole figure is about .65, because the strands really move. Held still it is .95.

**Cost** (median; other work was running on the computer). 1920x1080: 1.1 ms idle, 1.2 speaking, .8 at detail 2; an empty page alone is .4. 2560x1440: 1.4. JavaScript .1 to .2 ms. Data of the night 622 kB (the strands in it are shared with the day), loading about 1.3 s. Detail 1 is not measurably cheaper than detail 0 at large sizes.

**Remaking the data of the night.** `prep/all.sh`, about eight minutes (`all.sh try` leaves `data/` alone). Five of the six pictures were drawn, see `prep/jobs/`. The whole chain was run once in an empty folder; steps 4b, 9 and 10 were changed afterwards and run again only in the usual one.

**With more time.** A stronger turn of the head with a real second view; a lit inside of the mouth; a detail 1 that really saves; the strands reacting to the turn of the head by weight, not only by delay.

## By day

**How it works.** The moon stays dark. Head and neck are a solid body, and inside it light shines as it does by night. Round it nothing glows: everything there takes light away from the paper, and the paper stays exactly the paper.
- *Threads of metal.* The drawing of the corona is cut into the same 1223 strands as by night. Each one carries its own strip of the drawing. At rest the strips together are the drawing, point for point; when she moves, every thread moves for itself. A gleam makes light threads lighter and dark ones darker.
- *Rim.* The white line follows her measured outline, with a hair of bronze outside it, so her face can be read against the paper. In small sizes the bronze is a little stronger.
- *Asleep.* A dark disc, four fifths of her globe, with a hair of gold round it and a faint sheen, so it is a globe and not a hole. *Waking.* It fills like a breath, the diamond breaks out, gold runs along the rim and turns the circle into her profile, chin and neck flow out of the disc like a drop whose end runs out into the first threads, the face rises, the threads grow out as fine bronze lines, last the eyes open. While she wakes the gold rim is drawn from the shape itself (`shape` in `being.js`), so it stays closed at every moment. The way back is the same.
- *Speaking.* As by night, inside the dark; on the threads the syllable runs outwards as a gleam. *Listening.* The same rose as by night, on her dark cheek. *Thinking.* Bronze orbits with small planets; gold where they pass over the threads.

**Kept.** Face, eyes, line, star, rays, arcs, threads. Held still she is on average 1.6 of 255 away from the picture (face 2.7, mostly the grain that was taken out on purpose).

**Lost, and why.** The wormy grain is gone, a fine grain of the screen is there instead; a few traces remain on the forehead when she is very large. The gold dust is a little rounder than in the picture. Threads in motion lose about a seventh of their finest detail. "Lips closed" shows only while she speaks, as by night.

**Made up.** Everything right of the picture's edge: each thread is carried on and thins out, with the help of one drawn picture. The closed eyes and the face in strong light come from two more (`prep/pictures-day/`, three drawn, none refused). Where the page goes on above and below her, threads end in points instead of a cut.

**Numbers.** `like`: face .89 to .93, whole .53 to .55, because the threads really move. Cost at 1920x1080, with others at work on the computer: 1.2 ms, an empty page alone .4; detail 1 about 1.2, detail 2 about 1.0; JavaScript .1. Data 1058 kB, loading .9 s. Flashes: waking 15 %, falling asleep 9, listening 6, speaking 3, thinking 0; at 1920x1080 waking 18, listening 20. Listening draws in slowly for that reason.

**Remaking the data.** `prep/day/all.sh`, then `prep/day/shots.sh` for the pictures. It needs the files in between of the night (`prep/all.sh`). The steps were run one by one, never the whole chain in an empty folder.

**With more time.** A detail 1 that really saves; teeth or a tongue in the open mouth.
