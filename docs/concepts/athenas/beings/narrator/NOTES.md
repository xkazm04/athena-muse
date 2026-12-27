# Narrator

**How she works.** Circle and figure are two separate inks, both in twice the size of the picture, with real bristles where the picture only gets soft. Made small again they are the picture.
- The circle is unrolled (along the stroke, across the stroke), so every bristle can run ahead, dry out or let go. The figure has small maps: when each point is painted, which way the hairs run, how far the wind may push them.
- The grain of the ink is redrawn by a slightly different hand 8 times a second at rest, 10 while she speaks (hardly visible), 12 while she listens or thinks. Eyes, light and everything her mouth does move at full speed. The eyes are drawn by formula and always sharp.
- **Speaking**: slits are cut out of the stroke, both edges of the circle stay where they are. "ah" opens a few wide leaves with torn rims, "ee" many long fine hairs, "oo" one even band in a slightly smaller circle, "s" is dry scratches; on m, b, p the circle is whole and draws together a little, the gap on the right stays. The slits keep their place through a phrase and wander slowly; after a pause the brush parts somewhere else. Her jaw line sinks and catches the light of her eyes.
- **Why it is calm**: the shape runs on springs (opens in about 65 ms, falls in about 100), and each point shows the average of the last 65 ms, so nothing can jump. The same on 30, 60 and 144 Hz screens. To make up for the smoothing she looks 29 ms ahead along the mouth signal; she is about 30 ms behind the sound. `judge`: speaking moves .46, jitters .15 (first version 3.2 and 3.3).
- Tried and dropped: pushing the ink aside (restless), evenly drawn slits (a record), soft edges (polished metal), a circle that swells with every sound, dry streaks by loudness (a level meter), one long slit (wood).
- **Waking**: a dry memory, one sweep, cloak, hood, hair, darkness, two lines of light, the eyes; then their light runs once over all the ink. **Falling asleep**: eyes first, then the ink dries hair by hair.
- **Listening**: the person's voice comes in from outside as amber brush lines and soaks into the rim. **Thinking**: a wet brush goes round and round, the old ink drying in front of it. Hair makes way for the pointer.
- **At dusk**: the night's form, its colours turned to mint at the very end, the grey middle tones as well.
- **Not everything decided yet**: the circle gives way only where her hair or the darkness under it is really painted. Where a decided part ends, it ends in torn bristles, never in a straight line.
- Below about 300 px she is drawn bolder: larger eyes, and the circle parts into just two rings.

**Signals she does not show**: `voice.wave`. **Only faintly**: brows and gaze (the eyes are small), turning the head (she shifts and tilts, she cannot really turn).

**Kept**: every stroke, the silk in the grey, the dry end, the splashes, the warm white (she covers the ground; the still on the bench is tinted by it, so `like` counts her about 3 % darker).
**Changed on purpose**: eyes a little rounder and less slanted. The original ones look sterner.
**Lost**: the finest bristles in close-up are repainted, not original. The circle behind her hair is invented, a few dashes there differ. Strands cannot cross each other, so the wind stays small. In very fast speech a slit is soft for one to three pictures. When only her face is in view, the circle is not, and only the jaw line speaks.
`like`: same .84 to .92, off 7 to 11 while she moves; held still .97 and .96 (face), off 5.6 and 4.7.

**Cost** at 1920x1080, with other work on the same card: .4 to .9 ms in the middle, up to 3.3 ms in the slowest twentieth, of which .3 to .5 is the empty page; JavaScript .1 ms; data 1.5 MB; loading .4 to 1.4 s. Drawn by the processor (1280x720, without the empty page): detail 0 15 ms (speaking 17), detail 1 10 ms, detail 2 7 ms.

**With more time**: a second drawing of the hood from the side for a real turn; strands as layers of their own; a test with people who watch her without sound.

**Making the data again**: `prep/1` to `6` in order, 45 seconds, gives the same files byte for byte. Five of six allowed pictures used.

## By day
What is light by night is something light falls on by day. The circle is one stroke of deep teal ink, she is blue-black ink, and under her hood it stays night: her eyes are the only thing that shines.
- **The same being**: bones, strokes, slits, springs, timing and wind are the night's own code. New is only what she is painted with: her own picture, circle and maps (`data/day-*`) and the end of the shader.
- **Ink, never grey**: every tone is stored as the share of the paper's light that is left. Ink gets thinner the way it does in water: teal goes to pale teal, blue-black to pale blue, and it ends in exactly the page's paper. The cloak hides the thin line of the page, dry bristles let it through. A hair-thin rim of paper parts her from the circle.
- **Wet and dry**: fresh ink is darker and dries in about a second. At rest a patch of wetness wanders slowly through her.
- **Waking**: the wet brush sweeps, cloak and hood follow; then darkness runs out of the hood like ink into wet paper. The way it takes was worked out once, over paper that drinks unevenly; hair, nose and chin hold it up and are left standing. Two thin lines, the eyes, and their light runs as a blue shimmer over the wet ink. **Falling asleep**: the darkness draws back upwards, the strokes dry hair by hair, a few pale bristles stay.
- **Setting her up**: what is open is a pale wash. The darkness comes down only as far as the decided parts of her reach, so she grows deeper with every answer.
- **Speaking** as by night, with paper between the bristles. **Listening**: burnt amber lines soak into the rim. On paper every passing line counts as a flash, so the bristles hardly travel by day, only the waves of the voice run through them (14.8 before, 2.9 now). **Thinking**: the wet brush is dark, the old stroke before it dries to pale teal.
- **Kept**: every stroke of the drawing, the clouds in the dark, the splashes, the gap, the paper between the bristles.
- **Changed on purpose**: the eyes are the night's, a little rounder and calmer than in the drawing.
- **Lost**: light cannot be brighter than paper, so the light of her eyes and the trace along her jaw show only inside the dark; both are weaker than by night. The finest bristles in close-up are repainted. The circle behind her hair is invented. Enlarged five times, the paper rim along her hair has small steps. While she wakes, the first lock starts in the air for a tenth of a second.
- Tried and dropped: the night's strokes turned over (no dark under the hood), adding up coverage (one flat black), haze between the bristles (polished metal), light combed along the bristles in her face (carved wood).

`like`, held still: same .83 to .91, off 9 to 12; face .92 to .96, off 3.9 to 6.3. Moving freely: .67 to .85, face .62 to .81. `flashes`: by day 6.0 at most (thinking; 7.1 at full size, listening), at dusk 9.2 (listening; 13.6 at full size).
**Cost** as by night: .5 ms at 1920x1080, slowest twentieth 1.1 (waking 1.4), .9 to 1 s to load; 1.6 MB of data (the night 1.5), 2.2 MB as files. Drawn by the processor (1280x720, without the empty page) she is about a tenth dearer: detail 0 16 ms (speaking 19), detail 1 11 ms, detail 2 10 ms; the night measured beside it 15 (18), 10 and 8.
**With more time**: locks as layers of their own, so that they could cross and the first one could grow out of the hood; light from the side on the wet ink.
**The data**: `prep/d1` to `d6` in order, in the same work folder after the night's `1` to `6` (or `NIGHT=<that folder>`); about two and a half minutes, the same files byte for byte. Pictures and orders are in `prep/pictures-day/`; four of five allowed pictures used. `shots/day-*.png` and `dusk.png` show her as she is now; `shots/day.png` is the makeshift she had before.
