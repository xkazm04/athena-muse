# The sheet (Fable)

**The form.** The window is a broadsheet: equal columns (5 at 1280, 6 at 1440, 8 at 1920), dealt to the areas in the
design's order, a large area several, small ones stacked in one. In each area the places stand as a table of contents:
a name, a line as long as what lies under it and drawn as that is (solid decided, dashed proposed, amber waits for
you, dotted not written), the count. What has no room is counted on its parent's line or in "and 6 more". A press
picks a place to talk about; its number, the wheel or O opens it over the whole window; Esc goes up.

**Why not the others.**
- *Ring, sunburst:* a circle in a wide window leaves the corners; names stand at angles.
- *Treemap:* fills the window, but is boxes all the way down, a 100x16 cell holds no reason, and it reorders when one
  area outgrows another.
- *Free zoom:* names only after zooming; first sight is dots again.
- *One long outline:* names and reasons, no shape.
The sheet keeps the outline's strength (a reason is a paragraph under its place) and gives it a shape: an area has
its column, one more line moves only the lines under it.

**The impact.** What is touched keeps its light and a mark by kind; the rest steps back and stays. A clash has its
reason under it at 15 px; other reasons stand where there is room, else in the lens on pointing. Under each area's name
one mark per hit, worst first. Columns never move; in a column the untouched areas give way, never under a third.

**Measured** (the shared browser idles at 10 to 17 frames a second: frame rate could not be measured).
- Script from props to painted tree: 627 places 8 to 12 ms, 2,408 places 10 to 19 ms; a change of marks 4 to 13 ms.
  The layout alone, 2,400 places: 3 ms (`lay.test.ts`).
- Names at first sight, 627 places: 29 at 1280x592, 75 at 1440x772, 176 at 1920x952. 2,408: 29, 69, 168.
  The invented one (108, long names on two lines): 11, 46, 87.
- Clash reasons in place, of 4: 4 at 1440x772 and 1920x952 on both designs; 2 (627) and 3 (2,408) at 1280x592.
- Text: counts 12 px, names 13 and 15, reasons 15, areas 21.
- One more place (test): areas keep their columns; under 5 % of lines move over 60 px.

**Weak.**
- 1280x592 leaves the map 315 px, 250 under an impact: few names.
- An area that overtakes another can change the cut of columns: a rare jump, not damped.
- Text is not measured: a name is sometimes cut, or a second line stays empty.
- Under an impact the areas of one column change height.
- All ties at once are a web.
- Not built: picking a region by dragging; a tree for screen readers.

**The lab must give.** The shell's own field wired to `onSay` (mine is a second one), real text widths, and `added`
places that name a parent.
