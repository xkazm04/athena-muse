# From above · Astra

I considered a treemap, a wide tree, and rows of small trees. A treemap gives the biggest area the most ink even when the trouble is elsewhere. A single wide tree puts most names a long way from their explanation. I chose one line per area. Four conflicts in four areas can be read together.

## Reading it

The vertical line joins the areas in design order. Each little tree has a place at every fork and tip. Height shows depth within that area. Width grows more slowly than the number of places, so that a small area is still usable. The counts are exact. A proposal borrows the existing branches. A line leads from a place to the reason, with clashes first. New places share their nearest existing ancestor’s mark.

Press a count between the arrows for that area’s effects. The square checks control inclusion. Review shows the whole proposal before taking it. See original keeps the same trees and your choices.

F finds a place. Arrow keys move between names. Enter opens, Space or Shift-click selects, and dragging across a tree picks a stretch. The slash key focuses the composer. Shift-Enter adds a line. Connections follows either direction and shows one shortest path per destination. Whole branch traces dependencies across the branch boundary.

## Evidence and limits

In the shared browser, both large fixtures showed all nine areas and all four clash explanations without clipping, including at 1280 × 592 px with large type and RTL. I also inspected 1440 × 772 and 1920 × 952 px, day and night. The long-name fixture fitted 30 areas by folding into columns.

At 1440 × 772 px, eight warm switches per design from the smaller fixture through synchronous layout took 33.5–38.3 ms for 627 places and 36.7–64.5 ms for 2,408. This excludes loading the shell. Two 180-frame pointer sweeps on the larger proposal averaged 50 and 60 fps. An idle sample also dipped to 51 fps. Sustained 60 fps under load remains unproven.

Dense tips overlap. Use names or search for precision. Only one explanation per area is visible at once. Longer reasons continue in the place and review. I checked keyboard use. Screen reader testing remains open.

## Integration

The prototype uses a full-window dialog. The lab should supply window controls, voice input, stable IDs and sibling order, authoritative ties and states, and a fresh proposal ID after revisions. It must handle answers, validate exclusions, and persist the decision.

TypeScript and ESLint passed. Seven Vitest tests passed with native TypeScript loading because the sandbox blocked esbuild startup.
