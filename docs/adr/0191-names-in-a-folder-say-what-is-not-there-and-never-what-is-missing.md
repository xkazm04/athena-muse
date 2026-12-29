# 0191 - The names in a folder say what is not there, and never what is missing

Status: accepted
Date: 2026-12-29

## Context

A project that came from a folder ([0189](0189-all-the-persons-projects-come-in-through-one-list-they-check.md)) has a row, a
next step and its hills, and nothing that says what is in it. The signature covers the names and days of files, the notes of
versions and the documents the reader may open. It covers no table and no amount.

## Decision

1. **Code reads series from names alone** (`many/series.py`): numbers, months, quarters, years and days, in English, Czech and
   Arabic. No file is opened for it and no model is asked.
2. **It says "no file for November".** What is behind the name is not known: an invoice may never have been written, or lie
   elsewhere. The talk is told the same rule.
3. **In doubt it says nothing.** Versions of one thing, what a camera or a program numbered, sizes and room numbers are no
   series. Where more than half would be missing there is no gap. A month that is there in no year is a rest. A folder that was
   not seen to its end has no gap at all, and a name she may not open, does not know or finds in "Old" still fills one.
4. **What comes after the last one is told only when it was due:** its time is over, and as many days have passed as the latest
   of the last six ever took, and a week. After three that did not come it is an end, and nothing is told.
5. **Chapters lie still when those right before and after them were worked on two months later.** Chapters nobody came to yet do
   not.
6. **In a folder with versions the days come from the versions.** On the disk every file is as old as the copy. Of software only
   what its documents say is kept: there the names follow a program's order.
7. **A day is told only where a document writes it with its year,** with the document and the line. "03/04/2026" is two days.
8. **It is kept like the days** (`many_inventory`): read during the look and when the folder is looked at again, erased with the
   project, out of the export. The project's row carries two lines at most.

## Rejected

- **A model that reads the list of names.** It would cost a call for each look, and could not be held to rule 3.
- **Telling a gap between days** ("no diary from the 3rd to the 17th"). A holiday is no gap.

## Consequences

- A first chapter that is not there is told only when the series begins at 2.
- Two files are no series, and neither are seasons ("Spring", "Autumn"), letters ("Appendix A") or numbers written as words.
- Tables and amounts need a second signature, which is not decided.
