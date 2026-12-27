# Glass

This first part is about night and dusk; "By day" is at the end.

**How she works.** Her picture is cut into 106 pieces of glass: 39 large ones outlined by hand on the bright cut lines, 67 splinters found by themselves. Every piece keeps its own part of the picture at twice the size, with what lies hidden behind its neighbours filled in, and has a place and a depth in space (from a drawn depth picture). A piece never bends: it shifts and turns as a whole. Only its light moves. Lamps that stand still in the room catch its cut edge when it turns, and what is inside the glass slides the other way.

- *Waking* depends on one number, so falling asleep is the same scene backwards. Asleep, the pieces hang low, seen edge on, and only the amber glows. Then the amber flares, the splinters fly first and the sheets last, while you are led round from her side to the front. Cheeks, jaw, nose, lips and lids fly as one piece and stay unseen until about 2.3 s. Then they fade in together while the other sheets still turn the last degrees; at 2.5 s a whole, dark face with closed eyes is there. Then the light goes on from the throat upwards, and the eyes focus last.
- *Idle*: small turns, a slow breath through the hair, a glint now and then. The gaze is the point of light moving in the lens. A blink is a sheet of glass sliding down (from a drawn picture with closed eyes).
- *Speaking*: chin and lower lip swing down round a hinge as stiff glass, about 1.5 times further than in the first round, and a small opening already shows. At rest her lips are a little apart, as in the picture; m, b and p close them. Round (oo) draws the mouth in by a quarter, wide (ee) stretches it by an eighth. While she speaks, the jaw shows a surface without a mouth and the lips lie on it, so no second mouth appears behind them. Every syllable sends one thin net of blue light from the throat up through her left cheek; elsewhere it is a tenth as strong. The splinters swing apart one after another.
- *Listening*: everything moves closer and stops glittering; the amber lights the edges around it with the person's voice.
- *Thinking*: the forehead tilts open round the bridge of her nose, which stays whole, brows and hair come apart, a light searches between them, and the small splinters form slowly turning rings in front of the hair.

**Signals not shown.** `teeth`, `voice.wave`, `hear.hist`, and the page's line (she does not stand on it). `press` only closes the lips.

**Kept.** Colours, black gaps, crisp lines, the amber, the small smile. Enlarged, she is sharper than the enlarged picture. The underside of the nose stays the dark hollow of the picture.

**Lost, and why.**
- No real refraction. Pieces that overlap are clear, but they do not bend what is behind them. In the resting picture almost nothing overlaps, so I spent the time elsewhere.
- Alive, `same` is 0.82 to 0.84 for the whole and 0.95 for the face. Most of the difference is hair and splinters that have moved a few points. I have not measured her held completely still.
- Between 1.7 and 2.0 s of waking the sheets are still seen at a slant and overlap; it is a heap of clear glass, no longer a face.
- Until about 2.3 s of waking there is only darkness between forehead and neck. While the face fades in (2.3 to 2.45 s) the throat shows through the chin.
- The lower edge of the open mouth has a slight angle where the lower lip ends, visible only when strongly enlarged.
- The first half second of waking is quiet: only the amber flares.

**Cost** (RTX Spark N1X, 1920x1080, ms; medians of five runs in a row, lowest to highest, with other work on the same machine)

| | empty page | detail 0 | speaking | detail 1 | detail 2 |
| --- | --- | --- | --- | --- | --- |
| second round | 0.8 to 1.7 | 2.2 to 4.5 | 3.7 to 5.9 | 3.3 to 6.9 | 1.4 to 3.3 |
| first round, one run | 0.9 | 1.7 | 1.4 | 1.3 | 1.3 |

One more run, before the last change to the waking, gave 7.0 idle, 5.2 speaking, 2.1 for detail 1 and 2.0 for detail 2. The machine was too busy to say how much of the difference is mine. The new net costs more than the old one, but only while she speaks or thinks. The aim of 3 ms is not shown to be met, neither idle nor speaking; measure again on a quiet machine. Detail 1 is not measurably cheaper than detail 0, and detail 2 does not reach 1 ms with the empty page counted in. JavaScript 0.2 to 0.5. Data 1.3 MB.

**Flashes**: at most 4.8 % (speaking), limit 20.

**With more time.** Real refraction between the layers, hand-drawn hidden parts of the sheets, a detail 1 that saves more.

**Remake.** `prep/all.sh` remakes `data/` from the pictures, `prep/shots.sh` remakes `shots/`. Three of the six pictures were used; the jobs are in `prep/pictures/jobs.json`. The day has its own `prep/day/all.sh` and `prep/day/shots.sh`.

## By day

**How it works.** The same stiff pieces with the same names, depths and movements, cut anew from the day picture (41 large ones, 68 splinters). A piece stores how much of the paper's light is left at each place, up to a tenth whiter than paper. At rest the pieces cover, and she is the picture.
- *Edges.* An edge that turns away from the light grows darker, one that turns towards it clears, and a soft white window opens in the shade. Every seven seconds a small spark of the spectrum runs along a real outline.
- *Asleep.* A quiet heap of clear shards with fine blue edges, the amber among them.
- *Waking.* Otherwise than by night, the whole face rises first and as one, forehead to chin, with closed eyes: a profile at 1.4 s, somebody at 1.8 s, dark lines at 2.2 s. Hair, neck and shoulders close round it. What flies is white glass; as it slows down its edges turn steel-blue, then dark. The small splinters stay pale longest. Shade comes after 2.7 s, and the eyes fill with sapphire last.
- *Speaking.* Sapphire runs from throat and lips through the pieces, quickly in and slowly out. How it tints each piece comes from a drawn sapphire picture. The lower lip bends a little, so the mouth opens like a lens; inside it is deep blue. The corners of the smile go nearly level, also while she thinks.
- *Listening.* Pieces come closer; burnt amber lies in the edges that look at the drop. *Thinking*: 58 splinters form four smaller rings above and beside the hair, none across it; the ten large low ones only drift apart. The crystal clears and the eyes glow.
- *Small.* Below 0.4 of her size the dark lines are strengthened, at 48 points also the eyes.

**Kept.** Lines, shade, gold tips, eyes, amber. **Lost, and why.**
- She does not bend the page's line: the page draws it after her and does not tell her where it is.
- Asleep in the single view she hangs above the line (70 pixels in a window of 1600x900), as by night. The page would have to lower her, as it does in the row.
- Between 1.1 and 1.5 s of waking she is still pale, and a few pale splinters fly across her cheek until 1.9 s. Darker flying lines flickered (77 %).
- Enlarged more than twice: small pale nubs under the jaw and at two tips, small steps where two pieces meet, a faint soft band above the upper lip while she speaks.
- The splinter at the end of the brow lay half over, half under it in the picture. It is whole now and stands 30 points further right; the cheek has a thin edge of its own there. Two of the tiniest splinters of the night are missing.

**Numbers.** `like` alive: whole 0.77 to 0.80, face 0.91; fine detail 0.97 to 0.98; brightness 0.98. Flashes at most 12.2 % (falling asleep; waking 10.6); at 1920x1080 17.0 % (waking 16.4). Cost, measured before the last round, at 1920x1080 with other work on the machine: median 0.6 to 0.8 ms idle, 0.6 to 0.7 speaking, 0.9 to 1.2 waking, the empty page 0.4 to 0.9 at the same moment; details 1 and 2 are not measurably cheaper. Data 1.6 MB. Two pictures drawn (closed eyes, sapphire): `prep/pictures-day/jobs.json`.

**With more time.** Outlines drawn as curves instead of pixels, a hand-drawn inside for the mouth, real bending of what lies behind a piece.
