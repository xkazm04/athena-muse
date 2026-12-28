# 0123 - What grows with use is read by what is asked, not by all there ever was

Status: accepted
Date: 2026-12-27

## Context

A showcase filled with years of use (`scripts/scale_fixture.py`: 506 projects, 3,000 needs, 10,000 decided
cards, 50,000 record revisions, one conversation of 5,000 exchanges) showed which reads cost more with every
year. Measured in-process on one Windows ARM64 computer, the median of 5 to 20 calls:

| Read | Before | What it read |
| --- | --- | --- |
| `GET /spaces` | 160 ms | every card ever decided, every routine's every run, every record revision |
| `GET /cards?state=resolved` | 87 ms, 6 MB | every decided card, for the 12 a window shows |
| `GET /needs` | 86 ms | the counts of every project beside the needs', and a write pass over every need |
| `GET /ledger` with months | 91 ms | every model call, to add them up again |
| `GET /buildups` | 44 ms | every unfinished build-up whole, for the few of one project or of none |
| recall in a turn | 67 ms | the ranking of every match, twice |
| the store opened | 503 ms | the cards, whole, once for every closed project |

The list already cost the same number of statements at any number of projects (ADR 0061); the rows behind
each statement had gone on growing.

## Decision

1. **A thing that only grows is read by an index that leaves out what is over.** Decided cards by when they
   were decided, open records, runs that found something, the last turn of a project. An index over a body
   tolerates a body that is no JSON: it would otherwise refuse a write, or the opening of the store.
2. **A list that only grows is answered as its end.** `GET /cards?state=resolved` answers the last 200 decided
   at most, `limit` fewer, `space_id` one project's. The receipts keep the whole history, a page at a time.
3. **A sum over what only grows is kept and added to.** The ledger's totals by month are kept in memory and
   take in the calls since; they are never stored, so a restart adds them up once.
4. **A read does not write.** The needs' days are set by each turn, and for all needs only when the setting
   has changed; listing them writes nothing.
5. **A check in the background looks at what changed.** A routine tick goes through a project's defaults only
   when what they are decided by has changed since; a night asks once which projects have a folder.
6. **One question ranks once.** Facts and exchanges are taken from one ranking of the matches.

## Consequences

- A window asks for the cards of the project it shows; one that wants older ones reads the receipts.
- `tests/test_scale_reads.py` holds each read to its index or its number of statements, so a new clause that
  puts a full scan back fails there and not in the third year.
- The project list still counts every record's key, 27 ms of its 40 at 50,000 revisions. A window reads one
  project after an event (ADR 0125), so it pays that when it opens.
