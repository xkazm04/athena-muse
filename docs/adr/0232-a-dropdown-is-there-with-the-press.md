# 0232 - A dropdown is there with the press, and its rows come after it

Status: accepted
Date: 2026-12-31

## Context

The owner saw the panel of usage lag when it opens. Measured in Edge at 1920 × 1080 over Home with 13 ways to think, on the
dev server: React had the panel ready after 10 to 20 ms, and then one frame took 155 to 264 ms. It was the drawing. The
panel blurred what lies behind it, and its entrance blurred the panel itself, over a stage that is drawn all the time. Without
both, no frame took longer than 24 ms.

## Decision

1. **Nothing that opens over a page is blurred,** neither what lies behind it nor itself while it comes. Dropdowns and notices
   stand on a solid ground and come with opacity and a small move only (`lm-comes`).
2. **The panel of usage is there with the press,** and two rows of each side come with every frame until all are there. A row
   is drawn again only when something in it changed.
3. **An open dropdown draws the page's frame no second time:** the shell asks whether one is open when a press comes.

## Consequences

| | Before | After |
|---|---|---|
| The longest frame, first opening | 230 to 264 ms | 17 to 27 ms |
| The longest frame, opened again | 155 to 211 ms | 17 to 19 ms |
| All rows are there after | 11 to 23 ms, unseen until that frame ended | 51 to 74 ms |
| Processor slowed four times: longest frame, opened again | 71 to 196 ms | 43 to 48 ms |
| Processor slowed four times: longest frame, first opening | 220 ms | 122 ms |

- Three browsers each, two openings in each; other work ran on the computer. The app's own window was not measured.
- The solid ground hides the page behind a dropdown fully. It let 3 to 5 % through before.
