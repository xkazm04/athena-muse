# 0221 - Reports people sent are read over the page, from one of three places

Status: accepted for the reading page; where they stand is open, three places are tried
Date: 2026-12-31

## Context

The owner of a shared project sends its report along (ADR 0066), every version of it, and no page showed one. What crosses is
the layout: a title and parts bound to records. The owner of this repository asked for three ways to show them in the app.

## Decision

1. **The figures are worked out here.** `GET /people/reports` lists every version over all projects;
   `GET /people/projects/{share_id}/reports/{version}` checks the layout and computes its figures from this copy, now. The
   page says so. A part about records that are not shared is left out, and the page says how many.
2. **One reading page.** It opens over any page: who sent it and when, its versions as beads on a line, its parts on panels,
   read only.
3. **Three places, to choose from** (tabs, only in the developed app): *letters* that hang into Home beside her; a small
   *sheet by the star* of the project on the page of all projects; *with the people* in the header, where the reading page
   also has everybody who sent one at its side and can lay two versions beside each other.
4. **New until opened.** Which versions were opened is kept by the window, on this computer. New is the one amber thing.

## Consequences

- An old version shows today's figures in its old arrangement; what a figure was when it was sent is not known.
- Nothing tells the window that a report came; it reads them again when the person is back at it.
- Two of the three places go when the owner has chosen, with the tabs. Until then a build shows the letters.
