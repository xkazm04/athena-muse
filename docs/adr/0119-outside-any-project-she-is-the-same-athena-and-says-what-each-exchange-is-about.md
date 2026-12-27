# 0119 - Outside any project she is the same Athena, and says what each exchange is about

Status: accepted
Date: 2026-12-27

## Context

The vision had a private place to think: a companion apart from Athena, on the device only, that no project could see
(`docs/concepts/personal-agent`, gap 3.3). The owner decided against a second Athena on 27 December 2026. A person who works with
her all day should have one conversation in which they can just talk, or lead all their projects with her as a partner, and she
should work out from the words which of the two it is.

Core, the conversation outside any project, existed already (ADR 0038). Typing on Home did not reach it: it made a need.

## Decision

1. **One conversation, one Athena.** Core is what Home shows and what typing on Home reaches. It has the same turn, manner,
   memory and gates as a project's. `src/athena/partner/` adds what core has beside them, and is active only when the person
   themselves asked, in core.
2. **She says what each exchange is about, in a marker the person never sees.** Every reply starts with
   `<about>...</about>`: just talking, all projects, something new, or a project's name. The daemon takes it out of the stream,
   keeps it on both turns, and the window shows it. When she is not sure she writes none and asks. The person corrects it in one
   press, and the exchange's memory moves with it.
3. **No marker means private.** An exchange without one, or naming nothing there is or two projects at once, reaches no project.
4. **She sees projects through a ladder, the cheapest look first.** Names; a line for each project; one project's state; and, only when
   she asks for it, its memory, conversation, records or report. All but the last are computed by code. Reading a
   conversation, records or a report taints the turn (ADR 0064).
5. **A project can be closed to her here.** The person closes it, or it is closed because it runs on a model on this computer while
   this conversation does not. She then knows its name and nothing else.
6. **What is personal stays between them.** A fact kept here is personal unless the person says otherwise. A personal fact reaches no
   project, no connected app or outside agent, and no paired computer. An exchange about a project is recalled in that project
   alone, and only while it lets core in.
7. **She hands work over; she does not do it here.** `hand_over` files a card. Signed, it is an ordinary turn in that project, on its
   engine and under its rules. Core then hears in Athena's words how it ended, never in the project's.
8. **She may speak first, as often as check-ins say.** An opening once a day and a few nudges, computed by code. With
   check-ins off, which is the default, she never does.
9. **The limits of care are not a setting.** No diagnosis, therapy or medicine advice; she does not try to keep the person
   talking; in danger she points to local emergency help and to people they trust; she never says she watches over them.

## Consequences

- The marker costs a few tokens a reply, and a model can leave it out or choose wrongly. Leaving it out is safe. Choosing wrongly is shown
  and corrected in one press.
- The limits of care are instructions to a model. They are no guarantee and nobody clinical has reviewed them. That
  review stands before anyone but the owner is given this.
- Free talk goes to whichever engine the person chose, a provider's cloud included. The vision wanted it on the device; local
  only in Settings still gives that.
- What is said here is copied to the person's own paired computers, free talk included, as every core exchange already was. Only
  personal facts stay behind, because the wire cannot say that a fact is personal.
- A paired phone with the grant `chat` runs core turns, so through her it now reaches what is in the projects open to her here.
- Typing on Home no longer makes a need. She offers one with `begin`, and nothing starts without the press.
- Rejected: a separate companion with its own memory (the owner; it would also have to be told everything twice); a switch between
  modes (the person would have to think of it); a tool that moves the focus only when it changes (one forgotten call, and a private
  talk carries the last project's name); a second model call that sorts each message (a cost on every message).
