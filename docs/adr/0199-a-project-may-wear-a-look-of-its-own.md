# 0199 - A project may wear a look of its own

Status: accepted
Date: 2026-12-30

## Context

A page Athena writes wore the window's colours and faces, and its code was told never to use a colour of
its own. Every project then looked like Athena. The owner asks for looks that differ from project to project
and from the platform.

## Decision

- A look is **data she chooses, not code**: `PageTheme`, a few choices for day and night (ground, panel, ink,
  accent, what waits, up to six sorts), three faces, corners, weight and size. `pages/theme.py` works out every
  name a page's code knows from them. The page's code stays as it was and still names no colour.
- **Only the choices are kept**, with the number of the arithmetic (`rules`), never what came out.
- **What cannot be read does not come out.** Words are moved until 4.5 to 1 on each ground they stand on; the
  strength of colour of ground and panel has a ceiling taken from pages the owner accepted. A choice that
  cannot be put right is refused with its reason.
- She chooses it beside the writing of the page, in one call, told which accents and faces the other projects
  wear. It changes by words. It belongs to a **version** of the page, so one Undo brings the one before back.
- It takes the place of the window's colours whole. Of the window's look the page follows day or night, and the
  wish that nothing moves. Both lights lie in the page.
- Faces are free ones that lie in the app with their licences; nothing is loaded from outside.

## Consequences

- The app grows by about 1.1 MB of faces.
- A look is no layout. The one layout there is (`looks/scene`) uses the accent in small places only, so looks
  there differ less than they could.
- `page_own_look` turns looks off without losing them.
