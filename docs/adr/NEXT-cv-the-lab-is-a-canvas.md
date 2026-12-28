# NEXT-cv - The lab is a canvas, and everything stays where it was

Status: accepted
Date: 2026-12-28

## Context

A design in Think lab was drawn as a map that arranged itself: after each answer it was reckoned anew, areas were folded
to make room, and pages of cards lay over it. With eighty decisions the pages were overcrowded, and nobody could remember
where something was, since it was somewhere else a minute later. The owner chose the map over the other views and asked for
a canvas without borders, with the thoughts spread over it, clear and good to look at.

People find things by where they are. That only works when a place is kept.

## Decision

1. **The canvas is the lab's stage.** It fills the whole stage and lies under her question; the panel says how much is free
   and moves nothing. A list for reading one after another is the only other view.
2. **Places are kept.** What a person put somewhere stands there. What Athena arranged stays too, kept with the design, so
   it looks the same tomorrow. What is new gets a free place beside what it belongs to. All of it is arranged again only
   when somebody presses "Tidy up".
3. **Nothing is folded.** Every decision is always on the ground. From far away a card is a sheet of colour, and the names
   that matter most stand over it in letters one can read: few from far away, more with coming nearer.
4. **One look is worn at a time**, behind one seam (`map/look.ts`): how it arranges, and how the ground, the ties, the cards
   and the names are drawn. The hand, the keys, the camera and the words are the same in all. Three are built; which one is
   worn is one constant, and the owner chooses by eye.
5. **One Undo.** A move, a tidying and a change of the design are steps of one row, in the order they happened. A person
   does not know, and need not, that places are kept elsewhere than the design.
6. **Places are not the design.** They make no round, she is not told them, and they are the same in every language: from
   right to left the ground is mirrored at the border to the screen and nowhere else.
7. **What the hand does is done.** It is never asked about, stands there at once, and is put back when it is refused.
8. **What she says stands on the ground it is about.** Her question, what an answer would do and what she asks to be
   answered have free ground of their own over the design, which is not arranged for them: pointing at an answer moves
   nothing. What becomes real keeps the ghost's place as a settled one, so it is no step, and "Tidy up" may move it.
9. **Her words give way to the names of the canvas**, not the other way round. What finds no room in the window is answered
   in the list. Going through what waits is a state of the window; nothing of it is kept with the design.

## Consequences

- A design grown over weeks is less tidy than one arranged a moment ago. That is the price of finding things; "Tidy up" is
  one press, and one step back.
- Two windows on one design write the same settled places; the one that rests last is kept.
- The daemon can put back one change of the design after an Undo, the window any number of moves. So Ctrl+Shift+Z ends at the
  second change of the design in a row.
- A look has to say how large each area's name is and draw every card at the size it was measured with; else names and
  cards would lie over each other. `scripts/canvas_look.mjs` counts that.
- In Islands the shores follow the card in the hand. Only the shore of its own land is reckoned anew; the lines of depth
  around all lands still are at each step.
- What comes stands where there was room, not where a tidied design would have it: in Branches the limb of a new area can run
  across another area until somebody tidies up.
- Rejected for what an answer would do: arranging the design anew with the answer in it, which is exact and moves everything;
  smaller buttons, or buttons over the design, where a part has no room.
- Rejected: layers to be switched on and off (what is hidden is forgotten, and a clash runs across them); one window for all
  areas at once with a page for each (that was the overcrowding); a small map in the corner (from far away the canvas is
  that map, one press away); folding areas (a place that is gone is no place).
