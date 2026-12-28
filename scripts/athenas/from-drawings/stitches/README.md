# Stitches

Taken out of the app on 28 December 2026 ([why, and where she is](../README.md#stitches)). These are her builder's notes.

**How she works.** No picture is used while she lives. The drawing was taken apart into rows, and each row into its stitches: 2,549 by night in 196 rows, 2,242 by day in 140. A stitch knows its place, angle, length, thickness, slant, bend, two colours, its row and its place along the row. It is drawn from a formula as a piece of thread between two holes, so she gets sharper when she gets larger, and its fine lines fade out before they are smaller than a pixel. Everything that moves her moves the holes, and the thread follows. The rows are the skeleton: breath, light and voice run along them. Veil, hem, eyes, mask and ridge lie at different depths, so a few degrees of the head part them.

- *Asleep*: six loose threads lie there, violet, indigo, gold and silver, and one needle rests on them; its point glows softly. *Waking*: the needle lifts, pulls its thread behind it and begins the first row. Then a needle runs ahead of every row: shoulders, veil from below to the crown, hem, brow band, the mask row by row from the ridge outward, the ridge, last the eyes, first as one line, then open. Every stitch comes in long and loose, is pulled tight, and cools from white to its colour. The loose threads are used up on the way. *Falling asleep* is the same scene backwards: the threads are drawn out again.
- *Idle*: a slow breath lifts the shoulders, a slow wave runs outward through the rows, single stitches glint when a wandering lamp crosses their direction, the open row at the right waves like a loose end.
- *Speaking*: two rows of the mask are her lips. They part and arch, wide for "ee", narrow and round for "oo", and lie flat and tight on m, b and p. Behind them is a dark stitched lining, never a face. Light runs from the mouth outward along the threads of the veil.
- *Listening*: the veil grows still, tight and dim (by day paler), she leans over, and one amber thread is sewn from outside through the veil to a small knot at her ear. Its stitches swell and tilt with the loudness of the person's voice, and amber goes on from the ear into the threads around it. When the person stops, the end of the thread runs after.
- *Thinking*: stitches leave their rows and form diamonds, zigzags and crosses, five bands that wander through veil and shoulders and dissolve again. They are her own stitches, always the nearest ones. The face stays as it is.
- *Eyes*: by night one piece of satin between two exact lid curves, ivory in the middle, peach and then lilac at the rim, sewn in nine lanes when she wakes. By day eleven lanes of indigo thread with one white knot. A blink closes them to one line; the gaze moves the eye and its bright place, there is no pupil.
- *The hem* is one tight rope: 87 turns by night, 91 by day. Each turn runs from seam to seam in the shape of an S, and two neighbours share one seam, so there can be no gap. The seams were measured on the hem laid out straight. Where the drawing turns the lay round (left temple and cheek), the turns become a V by themselves. The threads by day are the same kind of cord, thinner: slanted stitches, each lying over the end of the next.
- *Parts not decided yet* are only tacked: every third stitch, thin and pale. *Touch*: the threads near a hand draw aside a little and catch the light.

With `calm` the waves, the glints and the loose ends stand still; a faint breath stays (movement in veil and shoulders falls to about a fifth). Listening, thinking and speaking still show.

**Signals not shown, or hardly.** `teeth` and `voice.wave` not at all. The gaze by night is a shift of a few points, and the light in the satin moves with it: clear in a close-up, hardly to be seen from afar. `brow` lifts the rows on the forehead, the band and the upper lids by 4 to 9 points.

**Kept.** Outline, every fold, the gold in the veil, the cut of the mask with band, ridge and curved lower part, the calm almond eyes, the open row, the black between the rows.

**Lost, and why.**
- In the middle of the mask the night drawing is muddled: rows run into each other there. She has clean rows instead, so single stitches lie elsewhere. The lower right corner was read off by hand, and so were some places at the left edge of the mask and beside the left cheek.
- In each turn of the hem the drawing has a fine line shaped like a hook. She has two or three lines along the turn instead.
- `like`, alive: face `same` 0.75 by night, 0.83 at dusk, 0.57 to 0.59 by day; whole 0.49 to 0.60, 0.82 to 0.86 and 0.43 to 0.52. By day this is a little less than before the last round (0.61 and 0.45 to 0.53), although side by side she looks nearer to the drawing. Probably the slanted stitches have more edges that can miss each other by a point; that was not tested. `fine` 1.07 to 1.24, so she is crisper than the drawings. The breath moves the shoulders by up to 2.6 points, more than half the thickness of a stitch, and that alone takes the whole from 0.60 to 0.49 at 4 s by night. Brightness by night 0.89 to 0.90 whole, 0.93 to 0.96 in the face: the drawing has a haze round its threads that she does not have.
- She follows the head softly, about a fifth of a second late (by day two fifths). Without that, rows jumped by half their distance while she nodded, and flashed: 27 % by day with the mouth held still, 1.8 % after.

**Still wrong.** The rope is a little darker than drawn by night, and calmer: the drawn turns differ more from each other. By night the stitches of veil and mask keep their plain rounded form; only the hem and the threads by day are cords. The upper corners of the mask are built a little differently from the drawing. By day some rows of the veil touch at their ends low on the shoulder, and the eyes are smoother than the drawn ones, which are of twisted thread; at about half size a faint pattern can be seen in their lines. When a pattern forms, stitches cross each other for a moment and look untidy. By day the needles are thin steel and easy to miss at small sizes. Turned by up to 20 degrees nothing tears, but from about 14 a dark gap opens between the ridge and the half of the mask that turns to the front.

**Cost** (1920x1080, GeForce RTX 4090, measured twice in every light). `bench cost`: empty page 0.2 ms, she 0.2 to 0.3 idle and 0.3 speaking, waking 0.4, slowest twentieth up to 0.9, JavaScript below 0.1. The three levels of detail cannot be told apart there. Without a graphics card, twice: empty 14 to 16 ms, detail 0 24 to 26 by night and 24 to 27 by day, detail 1 16 to 20 and 21 to 25, detail 2 the same; at 96 pixels by day 2.4. That is why there are three small programs (thread, cord, eye) and not one with branches: with one, the day took 61 ms without a card, and the fast card showed nothing of it. Detail 1 leaves out the darkest rows, the twist and the glow, detail 2 more rows of the veil; below about a quarter of her size detail 1 is taken by itself. Not measured on a weak card. Data 46 kB by night and 35 kB by day, unpacked from text files of 63 and 47 kB.

**Flashes** (limit 20 %): night at most 12.3 %, dusk 12.6 %, day 14.6 %, all three while speaking the long line; waking 8.7, falling asleep 3.8, listening 1.9, thinking 1.5. Red 0.0 % in all three lights. By day the mouth is the reason: dark rows cross bright paper. That is why the chin goes down only a little and the light in the mask follows words, not sounds.

**With more time.** Turns of the hem that differ more from each other, twisted thread in the eyes by day, threads that lie over and under each other in the patterns.

**Remake.** The scripts ([what each does](../README.md#stitches)) ran in this order: `ridge`, `trace`, `hem`, `hemline`, `rows` (by day also `body` and `dayrows`), `split`, `hand` or `handday` (rows read off by hand), `cuts` (where one stitch ends), `hemcuts` (middle line of the hem), `unroll` and `turns` (the hem laid out straight, and its seams), `fit` (moves every stitch until it lies on the drawing), `pack` (writes `data/`; it calls `hands`, the last corrections by hand, and keeps the colours to gold, violet and a warm violet between them, never red). No further drawing was ordered.

## By day

**How it works.** The same stitches, movement and scenes, but her rows are measured from the day drawing. She is embroidered on the paper: solid spun thread, slanted, a hair-thin dark edge, a narrow highlight on the upper side, a small warm shadow. Where gold meets violet, one or two stitches are a warm violet. Nothing glows. The eyes are dark indigo with one white knot that moves with the gaze.

- *Asleep*: the loose threads lie on the paper with a steel needle. *Speaking*: the lining is indigo. *Listening*: the veil turns pale lilac, so that the amber-brown thread stands out. *Thinking*: the patterns are gold.

## Dusk

The night's stitches, turned: violet becomes plum and rose, the gold stays, silver gets a trace of warmth. At 0 the night comes out point for point, because the turn is a mix with weight 0.
