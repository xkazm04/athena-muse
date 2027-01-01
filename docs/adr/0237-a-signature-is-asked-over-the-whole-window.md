# 0237 - A signature is asked over the whole window, in the form of the first meeting

Status: accepted; the form was chosen by the owner on 2027-01-02
Date: 2027-01-01

## Context

Once the signature stood on the line (ADR 0218) the owner used it and named what was wrong: the title was too large and
cut too short, a request said "gt_launch", which tells a person nothing, it left the bar and the dock standing around it,
and it did not look like the best made part of the app, the first meeting. The dock's card that opens it had a brown of
its own that no palette shares.

## Decision

1. **It has the whole window.** Nothing of the page, the bar or the dock is seen while something is signed.
2. **It is made like the first meeting:** her, one line, her words, and the one warm thing is what the person does. She
   stands at one side as on Home, beside her everything is read from top to bottom, and the button is under her line
   (`shell/Beside.tsx`). What else waits is counted there ("3 of 40"), with the way to the one before and the one after.
3. **A title is 23 to 28 px and as wide as it needs,** and it is never cut.
4. **A request says what is done, not what the tool is called.** An app's tool is told by what its app says it does, in
   quotation marks, because nobody has checked that it is so; under it stands its name, smaller, and the app. An agent's
   limits read "Let Codex use Gravitone up to 5 times in the next 60 minutes, without asking you". The names exactly as
   they are signed stay in Exact details, and where an app says nothing the name stands alone.
5. **The dock's card wears the palette** like the field beside it; amber marks that it waits for the person.
6. **That her words are simulated is said under the hold, in the open,** and among what was checked. It is no longer a
   warning over every card: warnings are for what differs from one card to the next.

## Consequences

- Amends ADR 0218: §1 (it filled the page above the dock), §3 (the simulated engine was a warning) and §4 (the title's size).
- What is signed, how it is decided and what the daemon checks have not changed. Cards filed before keep their old words.
- Three forms stood behind tabs for a day. Rejected by the owner: **she asks** (she stands in the middle, and what is signed
  hangs from her line on a card) and **hold the line** (only the words, and the line across the window is held).
