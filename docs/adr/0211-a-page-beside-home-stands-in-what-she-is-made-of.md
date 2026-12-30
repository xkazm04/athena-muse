# 0211 - A page beside Home stands in what she is made of

Status: accepted; amended by [0214](0214-home-is-two-pages-and-the-bar-lists-by-name.md) on 2026-12-31 (its figures in point 4)
Date: 2026-12-30

## Context

ADR 0208 built two ways to fill the screens on Devices behind a switch: Athena herself, or what she is made of. She also
stood large behind that page, so she was there twice. The owner chose on 30 December 2026: she herself in the screens and
nowhere else on that page, and what she is made of, very quietly, as the ground of every page beside Home.

## Decision

1. **She is in the screens of the devices, and nowhere else on that page.** `trial.tsx` and its switch are gone. Where no
   picture of her can be had, what she is made of stands in the screen as before.
2. **The threads begin at this computer** and lead to the others. While one is added this computer steps aside and its
   thread shows how far that has come. The devices have the whole width.
3. **What she is made of lies behind every page that has the window for itself**, and behind Theming: one layer
   (`her/Material.tsx`), under the words and over her scene. Another form changes it at once, one that is tried on too.
4. **It is very quiet, and equally so for all eleven.** Each motif says how many pieces it has there and how strong it is
   (`behind` in `her/motifs.ts`); the most is 12 %, 7 % over the sky of the projects, whose stars mean something. It is
   weakest in the middle, in the quiet tone of ADR 0208, still, and absent in the plain tier.
5. **A new page beside Home carries it.** `shell/pages.test.tsx` walks from every page to every other and counts it.

## Consequences

- Amends ADR 0208 (its seventh point is done, its motifs moved) and ADR 0197, 5 (she no longer stands on the line there).
- Home, the pages of a project, Think lab and Setup have none: they have grounds of their own.
- Rejected: the layer once in the shell. Her scene is not transparent, so there it would lie behind her unseen or over the
  words.
