# Battoulah

**How she works.** Her veil is taken apart into 55 strips of cloth: folds of the back veil, folds of the front veil, the cap on her brow, her neck, and narrow rims behind them all. Each strip has a course and two edges, measured on the drawing, and carries its own piece of it, laid out straight. A net of 65 rows bends it. The light on the cloth is not baked in: the gold of the drawing is separated from the indigo while drawing, and glides along the fold when the fold leans. Under the veil lies a whole face (what the mask hides comes from a second drawing without the mask), with its own closed lids. The mask is one stiff piece with a ridge, hinged at the brow. Its gold is a field of leaves; every leaf has its place and can leave it. The plait is no picture: three strands of silver and two cords of gold, drawn by formula along a measured line. The seven free leaves and the two threads are drawn too.

- *Asleep*: dark cloth lies folded, with a thread of gold on its ridges; one leaf lies on it and trembles. *Waking*: the first air takes the leaf, the folds unroll upward, each ending in a point, and close over a head. The plait runs along the edge. The mask is there first as dark cloth, so her face is never bare. Then the leaves come on the wind from her far side; where one lands the gold spreads, and it is rubbed smooth in the same direction. The eyes open last. Falling asleep is the same scene backwards.
- *Idle*: slow air runs along the folds, the light of a lamp glides on the ridges, she breathes and looks about.
- *Speaking*: the lips and the chin move, the mask stays stiff and lifts by a hair. The voice runs outward from the mouth as sheen on the cloth. A strongly stressed syllable takes three leaves along.
- *Listening*: the cloth goes still and darker, she inclines a little. The amber of the person runs up the plait and lies on the far edge of mask and cheek.
- *Thinking*: part of the gold comes loose and circles her head in three slow rings, behind her and before her; leaves take turns. The eyes narrow.
- *Calm* (`calm`): the air stands still and no syllable takes leaves along; the states still show, also the rings while she thinks.
- *Touch*: the gold of the mask near the pointer catches a little light. The cloth does not answer.

**Signals not shown, or hardly.** `voice.wave` not at all. `mouth.press` changes nothing one can see at rest: her lips are already closed. `mouth.teeth` only makes a glint of teeth a little brighter, and only while the lips are nearly closed. `brow` lifts the upper lid slightly, since the band of the mask covers her brows. The gaze is the bright place inside the eye.

**Kept.** Outline, folds, mask, ridge, eyes, lips and leaves lie where the drawing has them. Held still, she differs from it by 3.6 of 255 by night and 4.5 by day (by day the grain of the paper is part of that).

**Lost, and why.**
- She is cloth in layers, not a solid body: the head turns by a few degrees, not to the side.
- The plait is more regular than the drawn one. A piece of the picture could not have run along the edge.
- Fine detail by night is 86 to 87 % of the drawing (face 81 to 83 %), below the 90 % most beings reach. By day 98 to 99 % (face 91 to 93 %). I sharpened the reading of the pictures as far as it stays calm; I have not found out where the rest goes by night.
- `like` counts `same` at only 0.52 to 0.61 while she is alive, because her head and the folds have moved. It is not a measure of her at rest.

**Still wrong.**
- By day, at 1.3 to 1.5 s of waking, two small holes show paper between the folds at the nape.
- By day, at about 1.8 to 1.95 s, the neck rises out of the cloth with a rather straight edge, and the crown's rim has short blunt ends until 2.1 s. By night the dark hides both.
- At 1.0 to 1.1 s the tips of the first folds are still ragged when enlarged.
- By day, two or three tips at her left shoulder are flatter than drawn.

**Flashes** (limit 20): by night at most 14.4 %, at dusk 16.0 %, by day 15.2 %, each while thinking; waking 8.9, 10.0 and 12.1 %. With `--red` 0.0 % everywhere. Careful with the leaves: when all of them flew, about ten crossed every point of the mask, and waking stood at 42 % by day; flying slower made it 82 %. Now 42 % of the leaves are seen to fly (33 % by day), lying along their path.

**Cost.** One picture at 1920x1080 on a very strong card (RTX 4090): empty page 0.2 ms, she 0.3 to 0.4, waking 0.4 (slowest twentieth 1.2), JavaScript 0.1. The levels of detail cannot be told apart there. Without a graphics card, 1280x720: empty 6.5 ms, detail 0 about 33, detail 1 about 27, detail 2 about 21; the same by day. Everything measured at least twice, other builders may have been working. Not measured on a weak card. Data: 837 kB by night, 948 kB by day.

A trap in the bench: every option needs a value. `--processor` as the last word is dropped without a warning and measures the graphics card; `--processor --light day` measures the night. Write `--processor true`, and look at the name of the card in the answer.

**With more time.** The nape by day, a rounder edge for the rising neck, the missing fine detail by night, a plait with small faults of the hand.

**Remake.** `python scripts/athenas/from-drawings/make.py battoulah` makes `data/` again from the drawings ([how](../../../../scripts/athenas/from-drawings/README.md)). Four of six drawings were made: without the mask and with closed eyes, for night and for day.

## By day

**How it works.** The same strips, movement and signals; pictures and numbers are measured anew from the drawing for the day. The cloth is solid indigo, the gold is metal, nothing glows, and all edges are closed. What comes by night out of the dark must come by day as a form: the dark inside the hood swells forward until it is her face, and the neck comes up out of the cloth.

- *Speaking*: light on metal goes to white, not to yellow. *Listening*: gold in the shade sinks to copper, never to green, and the person's burnt amber runs up the plait. *Gaze*: the side she does not look to turns grey-violet.
- The eyes have the colour of the paper.

**Dusk** is a turn of the night's colours: indigo to plum, gold to copper. At 0 the night comes out unchanged.

**Small.** At 96 and 48 points mask and eyes carry her. There the plait becomes one calm cord; its strands would be a dotted white line.
