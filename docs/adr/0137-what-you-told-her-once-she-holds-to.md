# 0137 - What you told her once, she holds to

Status: accepted; amends [0048](0048-her-instructions-memories-are-shown-and-can-be-left-out.md),
[0052](0052-forget-reaches-paired-devices-by-deletion-markers.md) and
[0064](0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md)
Date: 2026-12-28

## Context

A turn held the twelve newest facts of its project and what its words found. The free lane of the proving ground showed what
that loses: from 1,000 memories on, a standing wish ("never before ten") was before her in 3 of 48 requests, and of the
facts a request needed 28 of 46 were there at 1,000 memories, 6 at 20,000. The room a turn has for memory was mostly empty: 199
to 318 words of a possible thousand. A changed fact stood beside the old one, because taking its place needed a signature.

## Decision

1. **A fact can stand always** (`memory.always`). It is before her whole in every turn within its reach: a project's in that
   project, core's in every project that lets core's facts in, one between the two of them in no project. Spoken of from
   outside, by its name or as what the talk is about, a project brings its own along. `Memory.standing` gives the rows and
   `standing_words` the words, for whatever else asks a model.
2. **Its room is limited where it is written,** 2,000 characters in core and in each project, and that beside `memory_frame_chars`.
   With no room `remember` and the page say so and keep a plain fact. So nothing standing is ever left out of a turn, and
   a turn never has to say that it was.
3. **The rest of the room is filled with whole facts.** The project's own newest take up to two thirds, oldest first, so that
   the block is the same from turn to turn and an engine's cache holds; what the message's words find has the rest,
   and what one leaves over the other gets. The first line says how many of how many stand there. `memory_frame_chars` stays 6,000.
4. **What changed is ended, not deleted.** The old fact goes into `memory_was`, a table of its own, so that no reader of `memory` can
   take it for current. `recall` finds it, marked with its days and what holds now. It has no life apart from the fact
   that took its place: that one forgotten, moved, restored or erased takes it along.
5. **She does it herself.** `remember` takes `always`, `replaces` and `because` (`changed` or `was_wrong`), and answers with the
   id and up to three facts that sound alike and still stand. A card remains where one stands for another reason: words read from
   outside, an agent, an app.
6. **One press takes it back** where it happened, byte for byte with its old place in the order. Changed, moved, replaced or
   forgotten since, it is refused, and that is said.
7. **What the person signed to hold always holds from outside the project too,** even when its turn had read outside words. Other
   facts of such turns are only counted there (ADR 0119): the signature is on exactly these words.

## Rejected

- **Embeddings, or any new dependency.** They need a model to download, one that is good in every language a person writes (three
  are tested here), and an index to forget from down to the bytes. And the loss was not in the finding: the wish and
  the facts were kept and had room, and nothing in the request pointed at them.
- **A larger `memory_frame_chars`.** At 9,000 characters 3 more of 46 needed facts stand there at 5,000 memories and 2 more at 20,000,
  for 239 and 598 words more in every turn; at 12,000 it is 3 and 5, for 222 and 1,195. Below that size
  nothing changes. It stays a setting.
- **`until` as a column of `memory`.** Every query there is and every one to come would have to leave ended rows out, and one that
  forgets would tell an old value as current.
- **A signature for every replacement.** It guarded a deletion. Nothing is deleted now, and a card for each change taught her to
  keep the new fact beside the old one.
- **Leaving out the oldest standing wish when there are too many.** The person would find out from a mistake.

## Consequences

- She kept a standing wish in 13 and 18 of 24 cases while only the tool said how; her instructions now say when, and it is 23 of 24
  ([proving.md](../features/proving.md#what-she-keeps)). A model can still miss one: the person sees what was kept, and can pin.
- Most of the needed facts that are missing were said in an exchange and never kept as a fact. More room does not bring them.
- A turn is longer: at 20,000 memories 1,270 words of memory where there were 316. In most of them the block does not change.
- A pin set after a core fact was copied to a paired computer does not travel: the fact there keeps its own.
