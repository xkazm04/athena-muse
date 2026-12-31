# 0231 - What is asked is answered where it is told

Status: accepted
Date: 2026-12-31

## Context

ADR 0227 put everything told by itself in one place at the top of the page, and let none of it carry a yes: "Look at it"
opened a card over the page, and only the card had Approve. The owner asked that a request can be resolved in the corner: the
extra press showed them little that the notice could not.

The rule had a reason: a notice comes by itself, and a press meant for something else must not become consent.

## Decision

1. **A notice may carry its answer** (`Answer` in `notices/store.ts`). It then shows all that is asked in place of the words
   and the ways on. The stack and the bar's list draw the same one.
2. **A device that asks to be let in** is answered in its notice: who, from where, until when, what it may do, Approve and
   Decline. **A project another computer offers** too: the folder a yes means and whether its commands were agreed to are
   told in one line, and the choices are folded under it. No command is agreed to before the person ticks it, unfolded.
3. **The guard moves with the answer.** Approve sleeps 1.5 seconds after the notice came, and again each time it takes another
   place, comes back into view, or the person comes back to the window. Decline acts at once, as before. The store refuses a
   yes that is too early, whatever the button says.
4. **What waits for a signature is signed in the bar's list,** one after the other (`shell/Signs.tsx`). It is made of the parts
   of the trusted frame, shows everything the frame shows, and takes the same hold. A press signs nothing. What came of it
   is read for 1.8 seconds, then the next one comes. "Open it on the page" leads to the frame.
5. **Cards to sign still come up in no corner.** The dock tells them; they stand in the list the person opened.

## Consequences

- Amends ADR 0227 (point 5), 0201 and 0206 (where a request and an offer are answered) and 0218 (the frame has a small form).
- The card over the page is gone, with its veil.
- The paper of a new project is still read on its page: it is long, and it is signed there.
- In a window lower than 800 px the answer to a signature comes after what is read and does not stay in sight.
