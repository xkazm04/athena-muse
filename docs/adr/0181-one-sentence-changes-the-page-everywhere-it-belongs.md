# 0181 - One sentence changes the page everywhere it belongs, and one press takes it back

Status: accepted
Date: 2026-12-29

## Context

A page a person cannot correct in their own words is a page they stop using. In the study people typed one sentence and
expected it to reach every place it belongs; and they had to be able to trust that nothing they had not said changed.

## Decision

1. **One box, one call.** The call that makes the change also says what the sentence was: told, wished, asked, meant for
   her conversation, or not possible here. Nobody picks a mode before typing.
2. **She answers with rows, the program writes.** Rows are checked like any entry, tried and taken back once, then written
   as one line of what was done. One Undo takes the whole line back.
3. **Whose it is stays visible.** What the words say is the person's; what she concludes is her draft.
4. **What keeps somebody safe, and what came from outside, she never changes.** It becomes a button. The program decides
   this, not her words, and neither of the two buttons loosens it.
5. **Shown first is the same change in parts**, with the lab's words and rules (ADR 0186): what is left is remembered for
   the same words, and a part whose record moved since goes by itself.
6. **The person is always newer.** What they entered while she was thinking stands, and her change goes around it.
7. **An entry is carried on behind the person.** After a short rest one small call says what else it changes. It is a line of
   hers tied to theirs: Undo takes hers first, and taking the entry back takes hers too. What they took back stays back
   until they had it in hand again.
8. **A wish is a version, never a change to the page that is shown.** It goes the way of a mend: the window opens it unseen
   first. Its line and the line of what was told with it name each other, so either Undo takes both.
9. **Nothing typed is lost.** Every refusal gives the words back to the box with the reason.
10. **What leaves is a file of the person's own**, in a folder of the project, written by the service. It says what is still a
    draft. A paper is built anew from what draws, so that opening it runs nothing and asks nothing of the network.
11. **Her own look at the project makes nothing wait.** Of ADR 0136 this changes one point: `record_list` and the answer of
    `page_tell` mark a turn only where something the project keeps came from outside. All of it is looked at, not only the
    rows shown, because a figure or a link says words out of other records.

## Rejected

- **A sorting call before the change.** It doubles the wait and can disagree with the call after it.
- **Letting her write the records' code.** Rows can be checked, undone and shown in parts; code cannot.
- **Asking "are you sure" for every change.** ADR 0186 gives the reasons.

## Consequences

- Her sentence names a figure by its key, and the window puts the number in, so it can never disagree with the page.
- What was told with a wish stands even when its page does not open.
- A second sentence in the same project is refused while one is read (`own.say.busy`).
- Measured once with the real models: 40 sentences of invented people on eight pages, judged by the builder alone from
  the answers and the pages. 38 did what was meant; four of those answers had a wrong or broken word in them (a unit
  twice, the old currency, a number left out), for which the rules were changed during the run. One wish was declined,
  and one changed page did not come up by itself, which is why "Show it" exists. Without a change to the page an answer
  took 9 s in the middle and 18 s at most; a changed page stood after 16 to 35 s, twice after more than two minutes.
  Of 14 entries by hand 7 changed something else, in about 6 s and for about 6 cents each.
- A changed page waits until nobody is at the page. When something there looks half done, the box says that it is ready
  and offers "Show it".
- What a wish adds pushes nothing out of the first view. The trial writes down what stands there at two sizes; after a wish,
  whatever stood there and does not any more is a fault she mends once. A list that visibly goes on further down is none by
  itself, and a page nobody measured is not held against the wish. An answered question leaves the open ones in the same press.
  Her answer lies near what changed, over the fewest words: the page gives back a place and a size and nothing of its content.
