# Files and what she may read

## A file is read whole

- `POST /spaces/{id}/files?name=` keeps a file and puts it in the line; `reading` goes from `waiting` to `read`, `partly` or
  `cannot`, and `unread` says in sentences what was not read, with the number of pages, pictures or cells.
- What is read: PDF (text, comments, form fields), Word (text, tables, heads and feet, notes, comments), Excel (every sheet,
  the values of formulas, days as days, comments), PowerPoint (with the notes), mail (.eml: its head, its words and each
  attached file, three mails deep), plain text, .csv and HTML. What a file is, its first bytes say, not its name.
- What is not: files of Office before 2007, .rtf, Outlook's .msg, packed folders, OpenDocument. Each says what to save it as.
- **Every line knows its place.** `GET .../files/{file_id}/read` answers parts with `at` ("p3.2", "s1!7", "a2/l1"), which never
  changes while the file is kept, and `place`, which a window words. `?at=s1!B7` finds a cell in its line. A record's
  source can carry it (`OwnSource.at`).
- **It is read outside the daemon** (`intake/worker.py`): the daemon's own Python with no key and no address, 1 GB, 120 seconds,
  one file at a time. It counts what an office file unpacks to as it unpacks (600 MB), stops at 2,000 pages, 20 million
  letters or a million lines, and what it had read until then stands. A file that breaks its reader breaks nothing else.
- What was read lies in `files/read/<file id>.jsonl` beside the bytes and goes with them. A file that waited when the app
  closed is read when it opens. A file her browser downloaded is not read until somebody asks.
- `intake.reading.told` gives the words of a file to a call: fenced, each line after its place, the file's name inside too.
- PDFium reads a PDF (`pypdfium2`: BSD-3 and Apache-2.0, 4.3 MB to download, 8.5 MB on disk, no dependencies). It is loaded only
  in the program that reads; the daemon starts as before.
- `scripts/files_time.py` measures it. With the computer fully busy (2026-12-28, 7 runs each, median): 100 pages 2.0 s, a table
  of 20,000 lines and 6 columns 2.6 s, the same as .csv 1.5 s, one line of text 0.3 s.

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
