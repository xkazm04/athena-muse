# Second round: The line, mastered

30 December 2026. The owner chose direction A, "The line", and the theta as Athena's mark. Three designers now take it further, each alone, in a folder
that begins as a copy of `a/`: `a1`, `a2`, `a3`. The owner compares the three side by side and is a strict judge of craft.

**The task: the same idea at the level of a master.** Not another concept: she stands on a line, one line runs through everything, what matters hangs from
it, night is the designed light. Within that everything may be redrawn: composition, type, rhythm, colour of light, motion, every section, every state. A round that
only polishes spacing has failed; so has one that adds decoration. Aim at a page people send to each other because of how it looks and moves, and that explains her in ten seconds.

[BRIEF.md](BRIEF.md) binds as before (what may be claimed, words, craft). Read also [a/README.md](a/README.md). Ideas from `b/` and `c/` may be taken where they serve the line:
C's played example with her in the middle of the map is its best screen, B's change of light its best moment. Do not copy their pages.

## What the first round left open
| Where | What a strict eye sees |
|---|---|
| Home, first screen | The headline stands on the line among the small birds, so letters and birds touch. The three hanging sentences are small and read last, though they are the way in. The right third is headline, button and text in one lump. |
| Home, below | A dark hole between the first screen and the map. The map is a list with branches, far from the app's map (`assets/pictures/app-map.webp`). Its left column is empty for half its height. The paper and "Then you sign" hang together loosely. Sections differ in size but not in weight: nothing is the climax. |
| Home, the page she builds | The strongest proof is a picture in a frame. It could be what the line has been leading to. |
| Athenas | The first screen is good. Below, three equal panels and a nearly empty strip. Eleven beings deserve more than one stage and a row. |
| Examples | Fifty sentences of the same small size, evenly spaced: a list bent round corners. Nothing says where to begin. |
| Try her | The paper is right. The two sections under it are thin, and the four steps under her are tiny. |
| Letters | Much of the text is 13 to 15 px on a 1440 screen, dim on dark. Big and small, and little between. |
| Phone | Well made, but stacked. Her light switch lies below the first screen. |
| Motion | She is alive, the page around her is still. The line can carry what happens: an answer, a voice, a signature. |

## How to work
- You own your folder and nothing else. `shared/`, `assets`, `a`, `b`, `c` and the other two folders stay as they are; do not look into the other two.
- Look, judge, change, look again. At least three full rounds over all four pages, at 1440, 1920, 1024 and 390, and home and Athenas also by day.
- Pictures: `node docs/concepts/website/look.mjs <folder>/index --at 0,0.2,0.4,0.6,0.8,1 --out <folder>-home` (its head explains `--do`, `--size`, `--light`). Name your pictures with your folder first.
- At the end `node docs/concepts/website/check.mjs <folder> --nobuild` has to say 0 faults. Never run `build.mjs`: others read the same output.
- Everything that can be pressed works, with the keyboard too. `prefers-reduced-motion` stills it. It stays smooth beside a living figure: transform and opacity only, nothing blurred that moves.
- Write `README.md` in your folder new, at most 25 lines: the idea of your version in two sentences, what changed on each page and why, what you would do next. No name of a model or maker in any file.
