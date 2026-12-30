# 0175 - The lab is a mind map, and a branch unfolds where it stands

Status: accepted
Date: 2026-12-28

## Context

A design in Think lab was first a map that arranged itself, then a canvas of cards on which nothing was ever folded. With
eighty decisions the canvas held eighty boxes: from far away nothing could be read, from near by nobody saw what belongs
together, and everything Athena said needed free ground that a full canvas does not have. The owner turned it down, was shown
a drawn mind map, and chose that.

People find things by where they are, and understand a design by what hangs on what. A map that keeps its places and opens
one branch at a time gives both.

## Decision

1. **The map is the lab's stage,** from one side of the window to the other, on one ground with what stands over and under
   it. The only other view is the list for reading one after another (gone since
   [0198](0198-a-map-as-deep-as-the-thing-and-beside-the-tool-it-is-built-with.md)).
2. **Words on lines, no boxes.** The middle, the areas on two sides, on each branch what rests on it. Room is reckoned from
   words measured before they are drawn (`mind/size.ts`, `mind/arrange.ts`), so no two words ever lie on each other,
   whatever is unfolded.
3. **Branches fold.** Three depths hold for all of it, and what somebody pressed holds before them. An area that a design has
   not shown yet stands folded like the others, with how many hang on it.
4. **Places are kept.** An area keeps its side until "Tidy up". What a person dragged keeps its distance from what it hangs
   on. Folds are kept with the design. None of that is a round, and she is not told of it.
5. **One look.** Each area has its colour for good, one of ten, none between the hues 45 and 105: amber says only that
   something waits for the person. No colour says anything alone; there is a word or a sign beside it.
6. **One Undo** for moves, tidying and changes of the design, in the order they happened. What the hand does is done and
   never asked about, and is put back when it is refused.
7. **What the app brings about can be read:** at least 13 px, 80 % of the full size. Only a person zooms further out, or asks
   for the whole map. Where the map takes somebody, a name stands whole and no words stand under a bar; if not everything
   finds room, the name wins.
8. **She speaks on the map.** Her question is a branch with its answers under it. An answer that is meant shows what would
   come, change or go, as branches, and says it with the names, each a way there; the camera stays while somebody compares.
   Once it is given the map goes to what came. Her panel is folded, and opens when the person asks for it, or while nothing
   is drawn.
9. **She may lead** (`mind/lead.ts`). What she unfolds lies over what is kept and becomes the person's once they do something
   there; a hand on the map ends her leading, and "Back" returns to where they were. Words somebody is writing are never
   left behind.
10. **Her form is felt in three places** (amends the list of [0127](0127-the-palette-keeps-ground-and-ink-the-accent-is-the-persons-and-her-form-is-the-light-behind.md)): a dim light behind the
   middle, the two lines at the title, and what is hers on the map. The light takes her three hues as they are; a line or a
   sign takes the first of them that is not amber, and a form that has none gets no colour. `gates/worn.test.ts` holds the
   list and the contrast for all eleven forms in all three lights: names 7:1, dim words 4.5:1, her sign 3:1.
11. **What belongs nowhere yet is a thought in a reserved area** (`a_loose`), not a list beside the design: so it is written, tied,
   changed, undone and offered a place by what does that for every other thought. Only the person's hand puts anything in.

## Consequences

- When a branch opens, the others make room: things move, which the canvas of cards never did. They move in one go (460 ms),
  what was pressed stays under the hand, and the order never changes.
- A light behind words on a dark page lowers their contrast a little in the very middle. The limits above are what holds.
- With more than ten areas two of them share a colour.
- Where the map has less than 640 px of height (a window of 1280x720) its small map is gone while words lie under it, and back
  when none do: the branches stand closer than it is high. "Whole map" in the bar shows where everything is.
- An open note, and her question with its answers, is never higher than what is free between the bar and the line at 100 %. Its
  words scroll in it and its buttons stand still under them; the map moves so that its name is under the bar and no button
  under the line. A wheel over words that scroll is theirs and not the map's.
- In such a window a large design may open with one name under the bar at the top (one of the four that are looked at has it):
  the title comes first. Where title and question do not both find room, the question is cut at the edge or stands below it,
  and so it is with an offer waiting. "A question for you" under the map opens it.
- Two windows on one design write the same folds and places; the one that rests last is kept.
- The daemon can put back one change of the design after an Undo, the window any number of moves. So Ctrl+Shift+Z ends at the
  second change of the design in a row.
- With every branch open a large design is far larger than the window, and the whole of it is seen only with the areas' names.
- Gone with the cards: picking several at once, guides while dragging, keeping all drafts of an area,
  a decision's own page, three looks to choose from.
- Rejected: everything always open (eighty boxes); one area at a time with a page of its own (nobody sees what belongs
  together); arranging anew after each answer (nothing is where it was); a camera that follows each answer pointed at
  (comparing two of them would swing the map about).
