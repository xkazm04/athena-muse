# Nine for the Emirates

Nine more forms for Athena, drawn for people in the United Arab Emirates and for Dubai as a market: prototypes to choose
from, **pictures only**. None of them moves, none is in the app, and there is a drawing for the night alone.

Open [index.html](index.html) in a current Chromium-based browser; it works from the disk. It shows each one in the light
she would give the app, beside a card of the app, with the person's colour as it is now or with the one that suits her.

| | What she is made of | Her light (hues, strength) | Goes with |
| --- | --- | --- | --- |
| Dune, كثيب | desert sand, wind for a veil | 48, 62, 36, 0.9 | Jade |
| Pearl, لؤلؤة | mother-of-pearl and strands of seed pearls | 196, 12, 172, 0.4 | Rose |
| Lattice, مشربية | a screen of stars and crosses, a lantern behind it | 200, 82, 190, 0.9 | Amber |
| Falcon, شاهين | barred falcon feathers | 58, 72, 84, 0.35 | Amber |
| Sadu, سدو | red threads and Bedouin weaving | 22, 26, 50, 0.85 | Copper |
| Palm, نخلة | plaited date palm leaves | 142, 136, 84, 0.85 | Moss |
| Henna, حناء | the airy vines of Gulf henna, only lines | 38, 48, 62, 0.9 | Copper |
| Battoulah, برقع | indigo cloth burnished like gold | 290, 82, 298, 1 | Iris |
| Mirage, سراب | slices of light over hot ground | 252, 38, 228, 0.95 | Sky |

## What they keep of the family

- **One real thing, taken seriously.** As with the ten in the app, each is made of something that can move, in separate pieces
  with dark gaps between them: grains, strands, tiles, feathers, threads, leaves, lines, pleats, slices.
- **Light from inside, on true black.** The edges of all nine are black to within 15 of 255, so by night her picture is only the
  light in it, and the app can carry it as it carries the others.
- **The same size**, 1122 x 1402 points, with the face free, the lips closed and the eyes open.
- **Her colour is the light behind the app and nothing else** ([ADR 0115](../../../adr/0115-the-palette-keeps-ground-and-ink-the-accent-is-the-persons-and-her-form-is-the-light-behind.md)).
  The three hues are read off each drawing and are what a row of `apps/desktop/src/lumen/avatar/tones.ts` holds. The colour
  she goes with is a suggestion: it stays the person's.

## What was left out on purpose

No mosque, crescent or other sign of faith, no writing, flag or state emblem, no landmark and no camel. Head, neck and
shoulders are covered by what she is made of. The stars have eight points, never six.

## Before anybody outside sees them

- **Somebody from the Emirates has to look at them.** Battoulah above all: it is worn by real women, and a stylised one can be
  read as an honour or as a costume. The Sadu bands and the henna are in the manner of the craft and were not checked by
  somebody who knows it. The Arabic names are a draft, as all Arabic here is.
- They were drawn with OpenAI's image model through Codex; its terms are to be read again before a release.

To bring one to life she needs what the ten have: a drawing for the day, her folder under `public/athenas/beings/`, a film in
each light, and a row in the tables of the app ([the contract](../CONTRACT.md)). The words they were drawn from are in
[prompts.md](prompts.md), with what the first tries got wrong.
