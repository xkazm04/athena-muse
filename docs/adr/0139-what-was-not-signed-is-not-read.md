# 0139 - What was not signed is not read, and a file is read whole

Status: accepted; superseded in part by ADR NEXT-us (a picture is never read twice)
Date: 2026-12-28

## Context

The signature of a build-up named the sources a project may read, and nothing in the code held it: a source that was never
signed for was read as readily as one that was. A file could be kept and not read. People keep what they know in files, and a
file is written by somebody else: it can be broken, enormous, or hold an order meant for Athena.

## Decision

- **One question before every read.** `admission.may_read` is asked where the reading happens, and a refusal names the missing
  signature. A test finds the places that read by what they call, so a new one cannot forget to ask; what need not ask stands
  in one list with its reason. Bringing a file is the yes for that file. Everything else is a card or a switch.
- **A file is read outside the daemon**, in a program without a key, with a limit on memory, time and size. Word, Excel,
  PowerPoint and mail are read with the standard library; PDF with PDFium (`pypdfium2`). `pypdf` cannot draw a page, PyMuPDF is
  AGPL and `extract-msg` GPL.
- **Every line keeps the name of its place**, and what was not read is said in sentences. Nothing is left out quietly.
- **A picture goes to the project's engine after one card for each project and engine**, not one for each picture. Asking at
  every photo would teach people to sign without reading.
- **Reading a picture twice is built and off** until `scripts/papers_twice.py` has shown what it finds for its price.
- **A day like 05/06/2026 is never turned round by itself.** Another day of the file may settle it, else the person does.
- **Words of a file reach a call by one way**, `intake.reading.told`, inside a fence whose name is drawn anew each time.
- **Leaving a file out can be undone before it happens, not after**: what was made from it is deleted for good, so the eight
  seconds come first.

## Consequences

- A project signed before this keeps what its signature named. A source that was read without ever being named is refused now,
  and says which signature it needs.
- A PDF library of 8.5 MB comes with the app, and each file costs the start of a program (0.3 seconds on a busy computer).
- Office files of before 2007, .rtf, .msg, OpenDocument and HEIC photos are not read; each says what to save it as.
- Only engines that can `see` read a photo: Claude today. A project on another engine says so.
- A fence and a fixed instruction make an order in a file harmless to the code; they do not prove what a model makes of it.
