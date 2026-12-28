# NEXT-ch - One sentence changes the page everywhere it belongs, and one press takes it back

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
5. **Shown first is the same change in parts**, with the lab's words and rules (ADR NEXT-W): what is left is remembered for
   the same words, and a part whose record moved since goes by itself.
6. **The person is always newer.** What they entered while she was thinking stands, and her change goes around it.
7. **Nothing typed is lost.** Every refusal gives the words back to the box with the reason.

## Rejected

- **A sorting call before the change.** It doubles the wait and can disagree with the call after it.
- **Letting her write the records' code.** Rows can be checked, undone and shown in parts; code cannot.
- **Asking "are you sure" for every change.** ADR NEXT-W gives the reasons.

## Consequences

- Her sentence names a figure by its key, and the window puts the number in, so it can never disagree with the page.
- A second sentence in the same project is refused while one is read (`own.say.busy`).
