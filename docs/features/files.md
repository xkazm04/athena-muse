# Files and what she may read

## A file is read whole

- `POST /spaces/{id}/files?name=` keeps a file and puts it in the line; `reading` goes from `waiting` to `read`, `partly` or
  `cannot`, and `unread` says in sentences what was not read, with the number of pages, pictures or cells.
- What is read: PDF (text, comments, form fields), Word (text, tables, heads and feet, notes, comments), Excel (every sheet,
  the values of formulas, days as days, comments), PowerPoint (with the notes), mail (.eml: its head, its words, what only
  its designed form says, and each attached file, three mails deep), plain text, .csv and HTML. What a file is, its first bytes say, not its name.
- What is not: files of Office before 2007, .rtf, Outlook's .msg, packed folders, OpenDocument. Each says what to save it as.
- **Every line knows its place.** `GET .../files/{file_id}/read` answers parts with `at` ("p3.2", "s1!7", "a2/l1"), which never
  changes while the file is kept, and `place`, which a window words. `?at=s1!B7` finds a cell in its line. A record's
  source can carry it (`OwnSource.at`).
- **It is read outside the daemon** (`intake/worker.py`): the daemon's own Python with no key and no address, 1 GB, 120 seconds,
  one file at a time. It counts what an office file unpacks to as it unpacks (600 MB), stops at 2,000 pages, 20 million
  letters or a million lines, and what it had read until then stands. A file that breaks its reader breaks nothing else.
- What was read lies in `files/read/<file id>.jsonl` beside the bytes and goes with them. A file that waited when the app
  closed is read when it opens. A file her browser downloaded is not read until somebody asks.
- `intake.reading.told` gives the words of a file to a call: fenced, each line after its place, the file's name inside too; `file_list`
  fences the names as well. `tests/test_intake_orders.py` plants an order in every kind of file, seen, white on white, in notes,
  in its name and in a mail's head, in English and Arabic: nothing but the file's own row changes. What a real model does with
  such a file is not measured by it.
- PDFium reads a PDF (`pypdfium2`: BSD-3 and Apache-2.0, 4.3 MB to download, 8.5 MB on disk, no dependencies). It is loaded only
  in the program that reads; the daemon starts as before.
- `scripts/files_time.py` measures it. With the computer fully busy (2026-12-28, 7 runs each, median): 100 pages 2.0 s, a table
  of 20,000 lines and 6 columns 2.6 s, the same as .csv 1.5 s, one line of text 0.3 s.

## Photos and scans

- A photo (JPEG, PNG, WebP, GIF), or a page of a PDF without words of its own, is read by the engine the project runs on, once
  a card was signed: one for a project and an engine. Until then the file says how many of its pictures wait, and
  signing reads them. Up to 20 pictures a file; the rest are named by their pages.
- What is sent: the picture alone, upright, grey and at most 1,568 pixels long when it had to be drawn anew. What the
  camera wrote beside a photo (where and when it was taken) is taken off a JPEG first. The call is on the ledger as
  `reading_file` and held to the limits before.
- `Engine.see` is an optional ability like `search`: Claude Code and the Claude API have it, the scripted engine reads what an
  invented picture carries. Any other says so. **Neither real engine has been asked yet**; the forms are held by tests.
- Pictures inside a Word file or beside the words of a page (a logo, a chart) are counted and not looked at.
- **Read twice** (`intake.look.READ_TWICE`) is built and off. `scripts/papers_twice.py --engine claude_code` measures on twenty
  invented papers what a second reading finds and what it costs.
- **A day written 05/06/2026 stays as it is printed.** When another day in the file settles the order (25/06/2026) the file
  says so (`FileItem.days`); else the person is asked once, and a call is told to copy it as printed.

## Bringing one, and taking it back

- A file is dropped anywhere on the window, pasted, or chosen behind "Files" in a project's head (`lumen/pages/Files.tsx`). Cells
  copied from a table come as words and as a picture at once: they stay words. A folder says to bring the files in it.
- The main window turns Tauri's own drag and drop off (`dragDropEnabled: false`); with it on, WebView2 never tells the page.
  A file dropped where no project stands does nothing, where the window would otherwise show it instead of the app.
- Each file has one line: whole, in part, not at all, or waiting for a yes, with a sentence for each thing not read, the day
  that has to be asked, and the card about its pictures. Only the trusted frame gives that yes.
- `showFile(file, at)` opens a file at the place a line came from and marks it. A record made from a file has "See it in the
  file". A place that is gone after another reading is said, and the file is shown from its start.
- **Leave it out** waits eight seconds with Undo, then takes the file, what was read of it and every line made from it
  (`intake.reading.leave_out`). What a person wrote over such a line stays. Closing the app before that keeps the file.
- Below the files stands what was signed for in this project, and each can be taken back.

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
