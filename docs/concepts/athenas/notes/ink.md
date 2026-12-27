# Ink

**How she works.** Her crest is taken apart into 129 spikes. Each has its root on her skull, its own length and direction, and carries its own piece of the picture (at twice the size); a net joins them so that nothing tears. White and red are separated while drawing: white is the reflection of lamps in a dark room and glides, red is the light in the gaps and stays. The pool is drawn by formula: rings are waves, lamps and her reflection break in them. The drops are balls. Below her face lies a second picture of the same head, polished smooth, and a third in which a lamp stands low in front of her.

- *Asleep*: the black pool, a slow ring, three small breathing spikes. *Waking*: a crown of spikes stands up, the fluid climbs as one smooth form, the crest shoots back row after row and throws its drops, the reflection runs down forehead and nose, and last the slits light up. Falling asleep is the same scene backwards.
- *Idle*: a slow thought crosses the rows about every six seconds; now and then a tip takes its drop back.
- *Speaking*: her voice is the low lamp. It lights lips and chin, climbs the neck and sends a red-edged ring outward with each syllable. Lower lip and chin go down with the opening; m, b and p are shut.
- *Listening*: the red goes out of the crest, she leans over, amber rings run in to her and amber lies on the far side of her face.
- *Thinking*: patterns run through the rows, the eyes narrow, the drops circle round her head.
- *Gaze*: the bright place inside the slit, left, right, up and down.

**Changed by the lead after the builder**: asleep two rings follow each other (one alone left the pool empty for seconds), and the three small spikes are twice as tall, so that she can be seen on the wall.

**Signals not shown, or hardly.** `teeth` and `voice.wave` not at all. `brow` lifts the upper lid by less than a point (the eyes must not open wider). `press` only matters while she speaks: at rest her lips are already closed.

**Kept.** Black, the outlines, forehead and nose line, the slits, every spike and drop. Enlarged six times she is as sharp as the enlarged picture, not clearly sharper.

**Lost, and why.**
- She is not solid geometry: the spikes are pieces of the picture that grow, turn and catch light, and the gloss glides by a few points. A few degrees of the head are possible, a real turn is not.
- The rings and her reflection in the pool are mine, not the picture's: the same kind, but other lines. The white lamp marks run further down than in the picture.
- `like`, alive: whole `same` 0.71 to 0.74, face 0.92 to 0.95; `fine` 0.80 to 0.84. I think moved spikes and the new pool explain most of the difference; I have not measured her held still.
- Her inside is pure black, the picture's black has a trace of blue: `light` 0.93 to 0.95.

**Still wrong.** Where the crest is just growing (about 2.0 to 2.3 s of waking) single pieces look smeared when enlarged. With the mouth wide open the cheek line has a tiny bend at 7 times enlargement. At 48 pixels the pool is a row of dots rather than a ring.

**Cost** (1920x1080). `bench cost`: empty page 0.3 ms, she 0.5 idle and 0.5 speaking, waking 0.6, JavaScript 0.1; another builder may have been working at the same time. That instrument also shows 0.5 ms with the software renderer, where a picture really takes about 34 ms, so do not trust it alone. `prep/cost.mjs` draws 60 pictures and then reads the whole picture back: about 0.2 ms each on this very strong card (RTX Spark N1X), the same as Eclipse. Levels of detail cannot be told apart on this card; on the software renderer detail 0 takes about 34 ms, detail 1 about 26, detail 2 about 25. Not measured on a weak card. Data 467 kB.

**Flashes**: at most 3.4 % (waking), limit 20.

**With more time.** True round spikes near the front, drops that mirror her, a cheaper detail 2, the form for the day (geometry, movement and light are separate in `being.js`: nets and field, `step`, shaders).

**Remake.** `prep/all.sh` makes `data/` again (checked: byte for byte the same), `prep/shots.sh` makes `shots/`. Three of six pictures were drawn; the jobs are in `prep/pictures/jobs.json`.

## By day

**How it works.** The movement is the night's (`step`); by day her matter is garnet. One law says how much light is left behind a certain thickness: thin is rose, then ruby, then black-red. Everything that shines by night is thinner by day. White windows are kept apart from the garnet: they glide, and clear garnet lies under them. Nothing fades as grey smoke; what goes becomes thinner until it is clear. Parts not decided yet are rose glass.

- *Asleep*: wine in a shallow bowl, dark only in the middle, then ruby, then rose with the paper shining through, closed by one hair-fine line; two soft windows, fine rings, three breathing spikes. *Waking*: crown, then one smooth form with lids and lips already drawn. Its foot meets the pool in an arc of the pool's own perspective with a raised clear edge (`foot`, `arc`), and the pool is always wider than the foot. The reflection grows down from there and dissolves into rings. The skin swells to meet the spikes, each stays rooted in it until its row is closed; at the back the skull draws back under them. Every spike throws its drop; the windows run down forehead and nose; last the slits open.
- *Speaking*: light shines through lips, chin and throat, a clear ring runs outward. By day the lips part a little wider than by night. *Listening*: the crest thickens and darkens, the person's burnt amber lies on the paper as rings and on the far side of her face. *Thinking*: clear and dark run through the rows, the drops circle.
- *Gaze*: the side she looks to stays white, the other side of the slit goes dark.

**Kept.** Face, crest, neck, shoulders, windows and drops are the picture itself (`shots/day-split.png`: the cut is hard to find).

**Lost, and why.** The pool is drawn by formula: other rings than in the picture, the mirrored neck is a little wider and its edges softer, and two or three white streaks on the pool are missing. As by night she cannot really turn, only a few degrees. The slits blaze pure white; the picture has a trace of rose there.

**Still wrong.** From 1.95 to 2.05 s the first spikes, enlarged, are fine scratches in the skin rather than round bumps. At 1.65 s the right corner of the foot has a small hook. At 2.15 s the right edge of the mirrored neck is still rather upright. At rest the reflection ends straight, below the edge of the picture: seen only where more room is shown under her. At 48 points the pool is a pink smear. On the owner's page the page's own fade makes the lower end of the reflection greyish. Looking up shows only weakly.

**Numbers.** `like`: whole `same` 0.77 to 0.79, face 0.97 to 0.98, `fine` 0.84 to 0.86, `light` 0.99 to 1.00. `cost` at 1920x1080: 0.6 ms idle and speaking, 0.7 to 1.0 waking, empty page 0.4 (another builder worked at the same time; the warning about this instrument above holds here too). `flashes`: at most 16.4 % (say:long; 17.0 % measured at full 1920x1080), limit 20; waking 12.6 %, falling asleep 6.7 %; with `--red` at most 0.4 %. Careful with the pool: when it grew faster, its fine rings swept over the paper and waking stood at 30.5 %.
Data by day: 1041 kB.

**With more time.** A round bump under each spike before it breaks out, and the picture's own rings in the pool.

**Remake.** `prep/day/all.sh` (after `prep/all.sh`; checked: byte for byte the same), `prep/day/shots.sh`. Two pictures were drawn, none refused: `prep/pictures-day/jobs.json`.
