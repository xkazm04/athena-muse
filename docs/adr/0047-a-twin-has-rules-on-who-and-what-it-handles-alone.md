# 0047 - A twin has rules on who and what it handles alone

Status: accepted; amended 2026-12-21 by [ADR 0056](0056-an-action-is-recorded-before-it-is-dispatched.md): a send
whose outcome is unknown and that Sent mail does not show is never retried alone, so no rule rules a
retry; it waits as a card (§7).
Date: 2026-12-21

## Context

A twin's Gmail channel sends a draft alone on a level (Review, Assist, Auto), a bar, a signed limit
([ADR 0036](0036-auto-is-a-signed-disclosed-limit.md)) and a risk list. The never lines and the claim
checks ([ADR 0037](0037-a-twin-drafts-claims-are-checked-in-code.md)) say what it must never write.
Nothing says who it may write to alone, or which subjects it may handle without the person.

On Auto, a reply to anyone on any subject goes alone once it is sure enough and riskless. The person
cannot say "only the label's people", "only scheduling" or "anything about money comes to me".

The product vision asks for "rules scoped to a thread or person, with allowed recipients and topics,
checked in decide.py", and for a pause on a new recipient or a sensitive topic.

## Decision

1. **Rules are data on the Gmail channel.** `TwinChannel.rules` is a list of `TwinRule`. Each has
   up to three sides, each a list the person writes (at most `RULE_ITEMS_MAX` = 20 items of up to
   80 characters):
   - `to`: the addresses (`ann@x.com`) or domains (`@x.com`) it may write to alone;
   - `topics`: the topics it may handle alone;
   - `ask`: the topics that always go to the person.

   A rule without `thread` is the channel's own and holds in every conversation. A rule with
   `thread` holds in that Gmail thread as well. A channel holds at most `TWIN_RULES_MAX` = 20.
2. **Every rule that holds must let the draft go.** A thread's rule narrows the channel's and never
   widens it. A side left out leaves that side open.
3. **`decide` reads them, and stays pure.** `DraftFacts` gains `to` (None when it writes to nobody:
   a practice or a page), `thread` and `said` (the draft and the message it answers). After the
   level and the signed limit, and before the risk list and the bar, three new `WaitReason`s, in
   this order:
   - `your_topic`: a topic of `ask` came up;
   - `recipient`: a rule names who it may write to and this address is not one of them;
   - `off_topic`: a rule names its topics and none came up.
4. **A topic comes up by its words.** `decide.mentions` is a pure function. Every word of the
   topic, filler aside ("the", "of"), must be a word of the draft or of their message, in any
   order, as it is or with a plain ending (s, es, d, ed, ing; a silent e dropped before -ing).
   Case is ignored. A topic of filler only is refused when it is set.
5. **An address matches exactly, a domain exactly.** `bob@mail.x.com` is not at `@x.com`. An
   unknown address (`to=""`) is not one a rule allows.
6. **Set by one route.** `POST /twins/{id}/rules {channel, thread?, to?, topics?, ask?}` replaces
   the rule there (the channel's own, or the thread's). A rule with every side empty is removed. It
   answers the `TwinDetail`. Gmail only: it is the channel that writes to people. Notion writes to
   the person's own pages, and a web channel's message always waits.
7. **Only sending alone is ruled.** A draft the person signs is theirs. The rehearsal reads the
   topics but no recipient (its other side is played). A send retried after an unknown outcome
   ([ADR 0035](0035-a-twin-send-is-checked-again-at-send-time.md)) is ruled by the rules as they
   are then. *Amended by ADR 0056:* it is never retried alone; it waits as a card the person signs.

This amends ADR 0009's order (rules come between the limit and the risk list).

## Consequences

- The person can keep a twin on Auto and still keep a subject or a stranger to themselves.
- Topic matching is words, not meaning. "Payment" does not find "pay me", and "shipped" is not a
  plain ending of "ship". On `ask` a miss sends what the person wanted to see; on `topics` a miss
  holds what it could have sent. The person names the forms they mean.
- A connection per account (several Gmail addresses, each with its own rules) is out of scope: one
  Gmail channel per twin, as ADR 0008 has it.
- The desktop shows the three new reasons in plain words. No window sets rules yet; the route does.
