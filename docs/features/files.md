# Files and what she may read

## What was not signed is not read

- Every place that reads for a project asks `admission.may_read(daemon, space_id, Source(kind, ref))` at the moment it
  reads: a file, a site, the open web, a mailbox, an app, a calendar, another computer, another project, and a picture sent
  to an engine.
- What lets a source in: a file is in this project; a site is one of its sites; the open web is a switch in Settings; another
  project is open to the talk outside it; a twin has the lines and pages its own setup gave it; any other account was named
  by the build-up's signature or by a card (`source_read`).
- A refusal is `not_signed` (403), and its `reason_code` names what is missing (`reads.unsigned.*`). `admission.ask` files the
  card that asks for it, one for each source however often it is wanted. A file is brought instead, the web is switched on
  in Settings, and a project is opened on its own page, so those have no card.
- `GET /spaces/{id}/reads` lists what cards were signed for, and `DELETE ...?kind=&ref=` takes one back: it is read no
  more, even where the build-up had named it.
- A signature agreed to pictures for one engine only. Another engine asks again.
- `tests/test_admission_reads.py` finds every place in `src/athena` that reads, by what it calls, and fails on one that
  neither asks nor stands in `admission.UNASKED` with its reason.
