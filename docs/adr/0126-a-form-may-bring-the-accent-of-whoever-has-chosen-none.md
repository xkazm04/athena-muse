# 0126 - A form may bring the accent of whoever has chosen none

Status: accepted
Date: 2026-12-28

## Context

ADR 0122 gave the accent (buttons, links, the focus ring, small headings) to the person alone, and without a choice to the
palette: cyan by night, turquoise at dusk, sea teal by day. Her form colours only the light behind the page. Beside
Battoulah, indigo and gold, the palette's cyan belongs to neither of them, and her gold as one of the three lights made
the page brown in one corner. The owner asked on 28 December 2026 that her default colour lie between Iris and Orchid.

## Decision

1. **Three can decide the accent, in this order:** the person's own colour; without one, the hue her form brings; without
   that, the palette's own.
2. **A form brings a hue or none** (`BRINGS` in `lumen/avatar/wheel.ts`), a hue on the same wheel as the person's, so
   lightness and strength stay the palette's. Battoulah brings 300, between Iris (278) and Orchid (326). The other ten bring
   none and look as before.
3. **Nothing is stored for it.** `Look.accent` stays left out: the person has chosen nothing, and with another form the
   colour goes too.
4. **It is called what it is.** On her page and in Settings the first choice reads "Her own" with her colour in it, where it
   otherwise reads "The light's own".
5. **Her light is violet as well:** three hues between 286 and 326 in each light, no gold.

## Consequences

- Changes ADR 0122, which had rejected that her form sets the accent, because two people with the same form could not differ
  and because choosing a face would recolour every button. The first does not happen, because a chosen colour always wins.
  The second does, for whoever has chosen none, and is what was asked for.
- A project's pages wear the project's colour, as before.
- Every hue already reads on every ground (`lumen/gates/worn.test.ts`), so this one needs no gate of its own.
- Rejected: storing the hue when she is chosen (it would stay after she has gone, and look like the person's choice); a hue
  for all eleven (the owner asked for one; each of the others can be given one with one number).
