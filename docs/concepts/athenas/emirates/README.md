# Nine for the Emirates

Nine more forms for Athena, drawn for people in the United Arab Emirates and for Dubai as a market: prototypes to choose
from, **pictures only**, and only for the night. One of them has come to life since: Battoulah.

**Dune, Falcon and Battoulah were shortlisted** on 28 December 2026, and each was drawn twice more ([below](#the-shortlist)).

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

## The shortlist

Flock and Ink are the strongest in the app because they are not covered in a material: they are **made of one
small thing, repeated**. The first drawings of the nine were mostly surfaces. So each of the three was built again in both
ways, and her head was turned towards us: about 15 degrees off, both eyes and both cheeks free, her gaze on the viewer.

| | One element | Built like |
| --- | --- | --- |
| Dune, Crescents | a crescent dune seen from the air | Ink: a smooth dark face, the element round it from small to large |
| Dune, Grains | a grain of sand, in wind ripples | Flock: no surface at all, only separate elements |
| Falcon, Plumage | a barred feather, from scale to flight feather | Ink |
| Falcon, Adrift | a loose feather in the air; two of them are her eyes | Flock |
| Battoulah, Leaves | a small folded leaf of burnished cloth | Ink |
| Battoulah, Stitches | a stitch of metal thread | Flock |

**The cuts of the battoulah were looked up, late.** About thirty are known. The traditional one of Dubai and Abu Dhabi has a
narrow band on the brow, large curved openings for the eyes, a stiff ridge and a broad curved lower part that covers the
mouth; the two new builds wear it. The first drawing happens to wear another real one: narrow above and below, its edge
rising over the lips. It comes from Al Ain and is called *burqu bushanab*, the one with the moustache. Younger women
wear it today on special occasions, and some people object to it because it covers so little. The square one, which the third
round drew by mistake, belongs to Qatar and Bahrain. Sources:
[The National](https://www.thenationalnews.com/arts/37-a-burqa-made-by-a-local-craftswoman-2011-1.403023),
[The Zay Initiative](https://thezay.org/the-story-behind-the-mask/),
[Goto, on the face mask in the UAE](https://park.itc.u-tokyo.ac.jp/UTCMES/wp-content/uploads/2022/01/2_04Goto1.pdf).

**One of them lives in the app: the first drawing of Battoulah**, as `battoulah` ([her notes](../notes/battoulah.md)). Battoulah,
Stitches was built beside her and taken out on the same day, 28 December 2026: the first drawing looked better. How both were made from
their drawings stands in [from-drawings](../../../../scripts/athenas/from-drawings/README.md).

Names, light and colour are those of the first drawing. The words for them, and what each round got wrong, are in
[prompts-shortlist.md](prompts-shortlist.md).

## What they keep of the family

- **One real thing, taken seriously.** As with the others in the app, each is made of something that can move, in separate pieces
  with dark gaps between them: grains, strands, tiles, feathers, threads, leaves, lines, pleats, slices.
- **Light from inside, on true black.** The edges of all nine are black to within 15 of 255, so by night her picture is only the
  light in it, and the app can carry it as it carries the others.
- **The same size**, 1122 x 1402 points, with the face free, the lips closed and the eyes open.
- **Her colour is the light behind the app and nothing else** ([ADR 0127](../../../adr/0127-the-palette-keeps-ground-and-ink-the-accent-is-the-persons-and-her-form-is-the-light-behind.md)).
  The three hues are read off each drawing and are what a row of `apps/desktop/src/lumen/avatar/tones.ts` holds. The colour
  she goes with is a suggestion: it stays the person's.

## What was left out on purpose

No mosque, crescent or other sign of faith, no writing, flag or state emblem, no landmark and no camel. Head, neck and
shoulders are covered by what she is made of. The stars have eight points, never six.

## Before anybody outside sees them

- **Somebody from the Emirates has to look at them.** Battoulah above all, in all three drawings: it is worn by real women, and a
  stylised one can be read as an honour or as a costume. Its cuts follow written sources and were not checked by somebody
  who wears or sews one. The Sadu bands and the henna are in the manner of the craft and were not checked by
  somebody who knows it. The Arabic names are a draft, as all Arabic here is.
- They were drawn with OpenAI's image model through Codex; its terms are to be read again before a release.

To bring one to life she needs what the others have: a drawing for the day, her folder under `public/athenas/beings/`, a film in
each light, and a row in the tables of the app ([the contract](../CONTRACT.md)). The words they were drawn from are in
[prompts.md](prompts.md), with what the first tries got wrong.
