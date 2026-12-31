# ADR NEXT-uk: A key goes in through the talk, and never through her

Status: accepted
Date: 2026-12-31

## Context

A key could be given in Settings, at the first meeting and in the setup, and nowhere was it asked whether it works. An
admin key had a route and no field at all. The owner wants to hand a key over where they already talk with Athena: she
opens a masked field that does not go through her, the key is tried at once, and who knows the way types a command.

The talk is the worst place for a key. What is typed there goes to a model, is kept as a turn, is searched, remembered,
sent to paired computers and exported. A field that asks for a key is also what a thief would build.

## Decision

1. **The characters of a key reach no model, talk, draft, log, event, error, receipt or export.** They are in the masked
   field, in one request to the key's own route, in the daemon's memory while its provider is asked, and in the seal.
2. **A key among words is stopped twice.** The window takes it out of the question box before anything else reads it and
   puts it into the masked field. The daemon refuses it in a turn and on every other route that takes words for her, in
   words that do not quote it. Both read the same shapes (`KEY_SHAPES`), which want a provider's own beginning and enough
   after it, so that talk about keys goes through.
3. **Athena has one tool, `ask_for_key`.** It says whose key and which kind, and answers that the field is shown. Later
   she is told only that a key works, that it could not be checked, that it was refused, or that none came. She words
   nothing in the field: whose it is, where it is kept and which host it goes to are Athena's fixed words, and the panel
   says that she asked.
4. **Only the person opens it, or she in a turn that has read nothing from outside.** An outside agent, an app and a host
   never have the tool, and a turn that read a page, an app or records is refused with no card to sign: a card would let
   the page ask through her.
5. **A key is tried before it is kept,** with a call that costs nothing: the list of models, or for an admin key the
   cost report it is for. The hosts are fixed, https only, no redirect is followed, and an address from the environment is
   not read. A refused key is not kept. One that could not be checked waits in the daemon for five minutes for "Keep it
   anyway"; the window has forgotten it by then. Under local only nobody is asked, and that is said.
6. **Commands are for the window.** `/key-add`, `/key-view` and `/key-remove` are a list in `commands.ts` and never go to a
   model. Any other word after a slash goes to her as it is.
7. **One panel over the question box,** in the material of the signature's sheet (ADR 0218). It closes by Escape, by its
   button and when the window has been hidden for a minute.

## Consequences

- An admin key can be given at last, and Monitoring has a line that opens its field.
- The guard knows the shapes of today. A key of a new shape passes as words until `KEY_SHAPES` has it, and
  Meta's shape there is that of its Llama API, not verified for this one.
- A key typed in another box than the question box (a need, Think lab, a twin) is refused by the daemon and not moved to
  the field.
- The older ways in (Settings, the first meeting, the setup) keep their routes and still save without a check.
- When a key was saved, and whether it was checked, is a row of the settings by the key's name.
