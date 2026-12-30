# 0127 - The palette keeps ground and ink, the accent is the person's, and her form is the light behind

Status: accepted, changed by 0131 (without a colour of the person's, her form may bring one); amended
2026-12-28 (her ring is no longer among what her form colours: nothing read that colour);
amended 2026-12-30 by [0208](0208-the-quiet-tones-of-a-scene-are-the-persons.md) (the person's colour, or hers, also
sets the hue of what is quiet in a drawn scene)
Date: 2026-12-27

## Context

Two things may now colour the app besides the palette: the person, who wants a colour of their own, and Athena, whose
eleven forms (ADR 0109) each have colours. ADR 0109 left open whether her form colours the app. The owner decided on 27
December 2026 that the person may change the default colour, and that her form should change how the app feels and never
its type or how dark it is.

If both were free to set anything, a choice of taste could take a warning's meaning or a word's contrast away.

## Decision

1. **Three layers, each with its own properties,** in `theme/palettes.css`:

   | Layer | Decided by | What it sets |
   |---|---|---|
   | Ground, ink, lines, the colours that mean something, the frame that signs | the palette | everything the other two do not |
   | Accent | the person | buttons, links, the focus ring, small headings (`data-accent`, `--lm-own-hue`) |
   | Atmosphere | her form | the three lights behind the page, the dots, the scrollbars (`data-her`, `--lm-her-1` to `-3`) |

2. **The person chooses a hue and nothing else.** `Look.accent` is a hue on the OKLCH wheel, 0 to 359. How light and how
   strong it is, the palette decides, so it reads by night, at dusk and by day. Without one the field is left out and the
   palette's own accent stands; `accent: "own"` in `POST /settings/look` goes back to it.
3. **Her form never asks.** Its three hues and their strength are data for each light (`lumen/avatar/tones.ts`), taken from her
   own drawing, at the lightness the palette gives every glow.
4. **A project keeps its own colour.** On a project's pages neither layer is worn: the accent and the glow are the project's
   (the project's own tint, docs/features/lumen.md).
5. **`lumen/gates/worn.test.ts` holds it.** Each layer may name the properties of its row and no others.

## Consequences

- At every one of the 360 hues the accent reads at least 6.1:1 on the page's ground (Pearl; 10.5:1 on Lumen, 11.0:1 on
  Dune), and words on a button at least 7.2:1. The gate asks for 4.5:1.
- Ink over her light, where each light is brightest and with no panel between, keeps 7:1 for the first ink and 4.5:1 for the
  second and third, for all eleven forms in all three palettes.
- A hue near a status colour (rose beside a refusal, amber beside a waiting card) can look like one. What waits, fails or
  is signed says so in words too, as before.
- Supersedes nothing. Answers the question ADR 0109 left open.
- Rejected: her form sets the accent (choosing a face would recolour every button, and two people with the same form could
  not differ); a free colour picker (most of its colours cannot be read on one of the three grounds); a tint over the panels
  (that is the ground, and it changes how dark the app is).
