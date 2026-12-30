# 0208 - The quiet tones of a drawn scene are in the person's hue, or hers

Status: accepted; points 6 and 7 amended by [0211](0211-a-page-beside-home-stands-in-what-she-is-made-of.md) on 2026-12-30 (she herself was picked)
Date: 2026-12-30

## Context

ADR 0127 let the person's colour be the accent alone, and her form only the light behind the page. Two drawn scenes came
later: the sky of the projects and the devices on her line (ADR 0197). Their backgrounds, metal and lines were mixed from
the palette's fixed `--lm-mt-cool`, so they stayed blue, turquoise or teal whoever she was and whatever colour was chosen.
The screens of the devices always showed swallows, which only one of the eleven is made of. The owner asked on 30 December
2026 that both follow the theme and the chosen avatar.

## Decision

1. **A third thing the two layers may name: the hue of what is quiet in a drawing.** `--lm-quiet` (wide and dim: the milky
   way), `--lm-quiet-line` (dust, vault, horizon, the lines of the devices) and `--lm-quiet-deep` (the depth of a lit
   screen) in `theme/palettes.css`. The palette sets how light and how strong each is, as they were before. The two layers
   set two numbers, `--lm-quiet-hue` and `--lm-quiet-c`, once for all palettes.
2. **Who decides, in this order:** the person's colour; without one, the hue her form brings (ADR 0131); without that, her
   sign's hue, which is her first that is not amber. One who has none but amber keeps a breath of it.
3. **Amber stays the person's.** A line within 55 degrees of amber's middle (75) loses strength, down to 35 %, so what waits
   is told from it at every hue; the wide dim tone keeps all of its strength. A distance of 0.07 in OKLab is the gate.
4. **What means something keeps its colour:** stars, kinds, names, controls, and everything amber.
5. **The painter of the sky watches the frame** for who is worn and in which colour, and draws again only when one of its
   inks is another one.
6. **Each of the eleven has a motif for the screens** (`places/devices/motifs.ts`), whoever was made here has embers.
7. **Two ways to fill a screen are built, and one goes.** She herself, or what she is made of, behind a switch on the page
   that is kept on this computer only. `places/devices/trial.tsx` goes with it when the owner has picked.

## Consequences

- Amends ADR 0127: the lists in `lumen/gates/worn.test.ts` grew by those two names on purpose, for the accent and for her
  form. That test also works out the colours of the sky and the devices for every hue and all eleven.
- With a colour close to amber the devices look nearly grey, with a hint of it. That is the price of the third point.
- Two sheets no longer ask which palette is on to mix these tones.
- A new form needs a motif: the compiler asks for it.
- Rejected: the accent itself for these tones (as strong as a button, behind everything); a colour of its own for each form
  (eleven tables more, and the person's choice would not reach it); moving `--lm-mt-cool` (names, links and stars use it).
