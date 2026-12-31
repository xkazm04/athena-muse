# 0229 - The first meeting sets her up, engine first, and makes nothing

Status: accepted. It amends 0108 to 0114 where they say otherwise.
Date: 2026-12-31

## Context

The first meeting asked what is on the person's mind, and made a page of it while they talked (ADR 0113). The owner tried it
and wants the setup to be a setup: after the name comes what she thinks with, and "the project onboarding part" goes
completely from the code. A project has its own beginning on the Projects page.

## Decision

- **The order** is: may she listen, the name, what she thinks with, the signature, who draws her
  pictures, then the short questions, and the end is the app, at Home.
- **What she thinks with is chosen from the makers' cards**: Claude, ChatGPT and Muse, each with its own mark, what is true
  about it on this computer, and one button for what it needs next: use the plan that is signed in, open the program's own
  sign-in (`POST /engines/{id}/sign_in`; Claude Code and Codex, never typed here), or set the program up. Beside it stands
  "or a key": one masked field under the cards, tried at the maker at once by the key desk (ADR 0223). A refused key is not
  kept, and one that nobody could try only when the person says so. Whose key it is may stay unsaid: its shape tells.
- **Several makers can be connected; the first is the default until another is made it.** By hand the cards stay until "Go
  on with ...". By word it is one step: "ChatGPT" connects it, makes it the default and goes on. What was
  connected beside the default is not in force anywhere by that: it is ready where the app offers a choice of engine.
- **A model on this computer and an invitation stay**, quieter, in the row under the cards.
- **A key brings its monthly limit with it**, as before, asked once on the way on, also when the key is not the default's.
- **Nothing is made in the meeting.** The question about their mind, the page made of the answer, its picture in the corner
  and its opening at the end are gone, with everything that only served them: the picture that rose out of the lines
  (`stage/reliefs.ts`), the second kind of thought (`kind` of `POST /meeting/ask`), the `title` of
  `POST /needs`, their lines and 105 recorded clips. The old setup ends at Home too, not at a first project.
- **The first signature stands for the engine, not for a page.** On the paper lies one short message of hers. Words to an
  engine leave this computer only after it, as before; what holds from then on is said without a promise of work.
- **Her first answer is heard**, with who wrote it, because it is what was signed for. It asks nothing back.
- **An older meeting still in the window's storage is read, not refused.** Where it stood at the old question it goes on at
  the engine, and what it kept of their mind is dropped at the first reading.

**Leonardo can draw for her**, beside Codex and OpenAI (`pictures/leonardo.py`, read in Leonardo's documentation on
2026-12-31, never tried on a real key).

- Its key is a third kind, `drawing`, tried and sealed by the same desk as the others (`GET /api/rest/v1/me`). No engine
  runs on it: `leonardo` is an engine id for the ledger and the manifest only, is in no list to choose from, and a stored
  choice of it stops with why.
- Two fixed hosts. The order and the key go to `cloud.leonardo.ai`; the picture is fetched from `cdn.leonardo.ai` without
  the key. No redirect is followed, and no other address an answer names is asked.
- **The price is said afterwards, because nobody publishes it.** What the answer says it cost is booked, not an estimate.
  Where a project or the whole month has a limit, nothing is drawn with it, since no price can be held against the limit;
  `pictures_leonardo_month_max` ($5) stops the next picture, not the one that passes it.
- It draws new pictures and changes none, so making an Athena, which begins its second picture from the first, says so.

**Who draws is asked in the same way, right after her first thought**, and can wait.

- Two cards, ChatGPT and Leonardo, one button each and one default. What was connected for her thinking counts already. The
  default is `pictures_generator` and is kept at once, because the signature lies behind it; a choice of another day is not
  touched. Who never signed is not asked.
- **"Let her draw herself" is one press, and what is known of the price stands beside it before**: that it counts towards
  the ChatGPT plan, the most it can be on an OpenAI key (est.), or that Leonardo names it afterwards. The button waits for
  that answer of the daemon (`GET /meeting/drawing`).
- The words of that picture are fixed and hold nothing of the person's (`meeting_words.HERSELF`), so no name goes to a
  company the paper did not name. She stands beside the empty sheet while it is drawn, it can be stopped, and under the
  finished picture stands who drew it, how long it took and what it cost. The last one is kept in the data folder
  (`her-picture`), since it was paid for; it changes nothing about her form.

## Consequences

- The meeting is shorter by a question and by what followed from it, and nothing of it needs an engine at work.
- Somebody with something on their mind says it at Home or starts a project; the meeting no longer catches it.
