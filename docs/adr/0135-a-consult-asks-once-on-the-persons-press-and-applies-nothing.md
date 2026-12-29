# 0135 - A consult asks once, on the person's press, and applies nothing

Status: accepted; amends [0032](0032-a-chosen-engine-that-cannot-run-stops-and-asks.md) (a call may run on an engine other than
the chosen one when the person pressed for exactly that)
Date: 2026-12-28

## Context

ADR 0032 lets no call run on an engine the person did not choose, because a switch moves their words to another company and
another bill. A person deciding something also wants to know what another maker's model would do. Asked inside one model that is
play: it answers in every voice itself. Asked for real it is a call to another company, so it needs a yes, a limit and a way to
see what left.

## Decision

1. **Only a press asks.** A question of a build-up (and of any surface that registers with `packet.place`) can be put to the
   others. Nothing asks on its own, no tool of Athena's can, and her instructions do not say it exists.
2. **One yes per maker, kept with its day.** It says what is sent, to whom and on whose plan. It holds for the way it was
   given: when a plan's sign-in ends, that seat says so, and a key that is billed takes its place only after a new yes. A yes
   given while Athena is simulated is none for a real call. Off is the default, also when a program is found.
3. **Each is asked alone, once, with no tools**, through the engines and their lockdown, on the strongest model the maker
   offers here (`engine/strongest.py`), as hard as it can think. An answer that is not the one JSON object asked for is that
   seat's failure. It is never repaired by a second call.
4. **What leaves is written by the daemon** from ids: the question, its answers, what is decided, at most 6,000 characters, and
   the person's own question when they typed one. Left out are the project's name, files, records, the person's own sentence and
   what Athena suggests. `Consult.sent` keeps the words, and the window shows them before the first press.
5. **Local-only, a project on a local model and a question about a folder on this computer refuse** before an engine is built.
6. **Code counts.** The maker Athena thinks with sits there, is marked, and is not counted: it would agree with itself. A model
   that answered in place of the one asked for is named and not counted. How many agree is said as a count, never as being right.
7. **Nothing is applied.** A seat's own answer can be put in the person's own words, and they send it. In Athena's next call it
   stands fenced (ADR 0064).
8. **Money**: every seat is held and booked by itself (ADR 0043, 0062), on the surface `consult`. One the limit refuses says
   why, and the others go on.

## Consequences

- xAI and Google have no seat: xAI's program has not had its lockdown measured, Google's terms forbid its program as a raw
  model proxy.
- What a program itself adds to a prompt (Claude Code names the account and the day) is not in `Consult.sent`. Athena cannot
  see it.
- The project's name is taken out where it stands word for word. A paraphrase of it in a question goes along, and the person can
  read it before they press.
- An engine over HTTP cannot be ended in the middle: after the wait its answer is not taken, and its cost is booked.
- Rejected: asking the others by herself when she is unsure (a call nobody pressed for); a majority that chooses (two models of
  one kind of training agreeing is weak evidence); a second round in which they read each other (they converge, and it costs
  twice); taking a key when a plan is signed out (another bill, unasked).
- To be measured, not assumed: on 20 questions a second maker should name in at least 6 something the first one missed and the
  person then takes. `scripts/consult_try.py` puts the questions; it has not been run.
- Think lab asks the same way (2026-12-29). What is decided there is only what the person kept: Athena's drafts would tell the
  others what she thinks. On the map what they said stands beside the question and not in it, since every line written into the
  map moves what stands around it.
