# 0046 - Uncertainty is drawn into the answer by code

Status: accepted
Date: 2026-12-21

## Context

The report's kit ([ADR 0018](0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)) could say how many, how much in all, and what the last reading was. It could not say how much the readings vary, where most of them fall, or what is at stake if a decision goes the wrong way. One figure stood for a whole spread of records. The product vision asks to make uncertainty part of the answer: distributions, ranges and the cost of each kind of error, all computed by code.

## Decision

- **Three kinds join the closed kit, and the vocabulary moves to version 2** (`VOCAB`).
  - **`range`**: the lowest, median and highest reading of one numeric field and how many readings there are. From four readings on it also gives the quartiles, read inclusively, the way a spreadsheet's QUARTILE reads them.
  - **`distribution`**: equal bins from the lowest reading to the highest, each with its count. It draws 2 to `BINS_MAX` (8) bins, `BINS_DEFAULT` (5) when none is asked. A reading on a boundary goes to the higher bin and the highest to the last; when every reading is equal there is one bin.
  - **`error_cost`**: for 1 to `SIDES_MAX` (3) ways of being wrong that the model names in words, the records each way reads and their figures added up: a fee, the days a promise is late.
- **The model writes only words and bindings.** Every figure is computed in `report.compute` from the latest revisions:
  - `RangeValue`;
  - `BinCount`;
  - `SideCost`.
- **The door holds each part to its contract.**
  - A numeric field must be named. Over stat records, the filter must name one metric.
  - An `agg` is dropped.
  - A digit in a label or unit is refused, as everywhere.
- **Nothing is made of nothing.** No readings, or readings in two units, give a range or a distribution no value. A way whose records carry no figure shows a count of records and no cost: nothing at stake recorded, never "nothing lost".
- **A range may open a view** ([ADR 0044](0044-a-view-answers-one-question-and-opens-with-its-answer.md)): it is an answer with its uncertainty in it. A distribution and an error cost are evidence.
- **Outside the app, they are figures.** `show_report` projects each one into figures:
  - a range: lowest, median, highest, readings, then the quartiles;
  - a distribution: a bin per figure, labelled by its computed edges;
  - an error cost: a way per figure.
  - Its text says "nothing at stake in the records" for a way that carries no cost.
- **Not in her replies yet.** Her window ([ADR 0022](0022-her-replies-show-report-parts-from-the-same-kit.md)) cannot draw them, so a reply's part of these kinds is dropped with that reason. Offering them is one entry in `CHAT_KINDS` once the window draws them.
- **Not in the default layout yet,** for the same reason: a project nobody has arranged would show parts its own window cannot draw.
- **Rejected:**
  - A confidence interval, or any estimate of a hidden truth. The records are counted, not sampled, so a spread is what they say and nothing more.
  - A cost the model writes.
  - A cost assumed from a field that carries none.

## Consequences

- A composition can answer "how steady are views?" with a range first, show the spread under it, and set beside it what a mistake would cost, with every figure traceable to records.
- Layouts saved under vocabulary 1 no longer match the layout catalogue ([ADR 0045](0045-a-reports-versions-are-kept-and-its-layouts-reused-on-request.md)), which keys on the vocabulary. They still read and roll back as before.
- **Known gap:** the desktop's report draws the three kinds with its "This part could not be shown" fallback until `Block.tsx` learns them. The composer is taught them already, so a composed report may hold one before the window can draw it.
