# 0136 - A project keeps kinds of its own, as data; what it counts are rules the person can sign

Status: accepted
Date: 2026-12-28

## Context

[ADR 0018](0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md) made the kinds of record a catalog in code and
rejected a schema per project. That holds for what several projects share: a track, a request, a payment. It has no place
for turns at grandmother's, kilns and glazes or the readers of a blog, and a page Athena writes for one project
([page of her own](../features/page-of-her-own.md)) stands on exactly that. In the study every serious fault that came
back came from two places working out the same number in two ways.

## Decision

- **A project may keep kinds, values, figures, lists and readings of its own, as data.** They lie in tables of their own
  and never enter `spaces.kinds`, `KINDS` or `CATALOG`. The fifteen shared kinds stay in code; this reverses ADR 0018 on
  this one point and on nothing else.
- **An own record is a row of `records` of the kind `own`**, its key `<kind>:<key>`. The whole past of the project, the export,
  forgetting and erasing hold for it without a second store. It is written through `own/kinds.py` alone, never by
  `record_put`, never sent to the people a project is shared with, and no report counts it.
- **Each revision names the line of what was done** (`records.change`). A line taken back is a revision that says so, not a
  row that is deleted: the record has the day and the place it had before, so a total that was told counts right after
  an Undo too.
- **Nothing is lost silently.** Adding is free. A set that would drop something kept is refused with the number of
  records; a field, a kind or a value's type can be renamed (`was`) or retired instead.
- **Every field knows where it came from, and whether anybody told it.** A press changes the source of what it touched
  and of nothing else; what comes from a model is a draft until the person confirms it, field by field.
- **A figure and a list are rules with a sentence the person signs.** The rules are written twice, in the page's
  JavaScript and in the daemon's Python, and one test holds the two together letter by letter. A signature goes when the
  rule or its sentence changes.
- **Nobody else counts.** Her conversation, a delivery and another program say own records by their names and take each
  number from the rules (`own/words.py`). Another program sees them until the person has chosen what it may see.
- **Written from outside the page by one sentence.** `page_tell` is the only tool that changes them, without a card, for it
  is the call of the box under the page and has the same Undo; it never changes a field marked `careful`.
  **Without a card only while the turn holds nothing but the person's own words** (ADR [0064](0064-a-fact-from-a-turn-that-read-outside-words-is-kept-only-once-signed.md)).
  After a turn read something from outside (a page, a file, an app, the records), or when another program asks, it waits
  as a card with the words it would tell and where they came from. This overrules the plan, in which other programs
  told the page at once: a web page's words would have changed records nobody was looking at.

Rejected: a table per kind (every reader, the export and forgetting would have to learn each); one copy of the rules in
the daemon alone (a page asks for any day at once, and a lever asks "what if"); a schema language from outside (the
sentence has to be signed by the person, not by whoever knows the language).

## Consequences

- **What it costs:** a change to a rule is made in two files with its case. Reading a project's own records reads every
  revision of them.
- **Known gaps:** own days do not reach Home, "What waits" or a reminder yet. In a shared project own records stay on this
  computer, and the page has to say so.
