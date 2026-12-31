# 0045 - A report's versions are kept, and its layouts reused on request

Status: accepted; superseded in part by ADR NEXT-us (no export of the layouts alone)
Date: 2026-12-21

## Context

A report was saved only when Athena composed it ([ADR 0018](0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)). A pin changed nothing saved, the person could not edit the page or go back to an earlier one, and the versions grew without bound. Every new question cost a fresh composition, even when an earlier layout already answered it. And once a source had written records, nothing could take back what it said: its readings stayed on the page.

The product vision asks to save a version after a pin or explicit edit, keep a rollback point, prune unused variants, show which panels were reused and which were composed for the question, export empty patterns across projects only on request, and let forgetting a source clear its values and the bindings that read them. It also sets the bar for reuse: a valid exact hit spends no model tokens on layout.

## Decision

- **A version is saved on every change, never edited.** Each save appends one row to `reports`, and records why (`saved`):
  - `composed`: Athena arranged it.
  - `reused`: a saved layout answered a named question.
  - `pinned`: the person pinned a part. The layout is unchanged, so this saves a copy that is kept from pruning. Taking a pin away saves nothing.
  - `edited`: the person's own edit (`PUT /spaces/{id}/report/spec`). It passes the door and the design rules of [ADR 0044](0044-a-view-answers-one-question-and-opens-with-its-answer.md) whole, or is refused with every reason. An edit that names no question keeps the report's.
  - `rollback`: an earlier version saved again as the newest (`POST .../versions/{n}/rollback`).
  - `forgot`: a forgotten source took parts off.
- **The default layout is not saved.** It is made again from the kinds kept, so a pin on it saves no version.
- **Pruning keeps every version a pin saved, plus the newest `VERSIONS_KEPT` (10) others.** The current version and the one before it, the rollback point, are always among those.
- **Each part says how it came to be there** (`ReportView.made`, by block id):
  - `composed` when the model arranged it;
  - `reused` when it came unchanged from the version before, a saved layout or the default;
  - `edited` when the person changed it.
  - A part the model kept by id and unchanged keeps its earlier mark.
  - A version saved before this ADR reads as composed.
- **The layout catalogue is the saved versions,** keyed by the question (case, spacing and a closing mark do not count), the record kinds the layout binds, and the vocabulary version. A layout fits a project in one of two ways:
  - **exact**: it binds exactly the kinds the project keeps;
  - **compatible**: it binds a part of them.
  - Either way it must pass the door and the rules whole, and it is never the layout already on the page.
- **Reuse happens only when the person names a question or a project.** `POST .../report/compose` takes `{question?, reuse_from?}`.
  - The project's own versions are looked at first, exact before compatible. Only when nothing fits there is `reuse_from` looked at. Only when nothing fits anywhere is a model asked, told the person's question, and the question stored is the person's.
  - A bare compose always composes afresh, because the person asked her to arrange it. The shape trigger never reuses: a data shape change is what asks for a new arrangement.
  - A person's question holds words only, like a model's.
- **Another project's layouts cross only as empty patterns.** An empty pattern is a layout without:
  - its report title and its callout, which speak of that project;
  - any part whose filter names a record's own words (a creator's key, a title).
  - A filter on the kit's own words stays: a verdict, a state, a channel, a status, a metric's name, a unit, or yes, no or absent. It says what to count, not what was counted. A layout carries no values in any case.
  - `GET .../report/patterns` gives a project's empty patterns, one per question and kind set, only when asked for.
- **Forgetting a source** (`POST /spaces/{id}/records/forget`, `{origin: {kind, ref}}`) removes every revision that source wrote. This is the one removal besides erasing a project.
  - A key that another writer revised first keeps that writer's revision as its latest.
  - A part whose every record now read came from the source is taken off the report, with its pin. A pipeline loses only those stages.
  - The report version is saved before the records go, so the shape trigger that follows waits its hour instead of recomposing over them.
  - The windows hear `records_changed` once, with the revisions removed.
- **Rejected:**
  - Reusing on every composition. The person who asks her to arrange the page wants a new arrangement.
  - Matching another project's layouts without being asked. Its layout is that project's business.
  - Carrying record words in a pattern and trusting the next project to have the same creators.

## Consequences

- The person can pin, edit and go back, and nothing is lost but the oldest unpinned versions. A layout that answered a question before answers it again with no model call.
- A forgotten source leaves no figure, part or pin standing on what it said.
- **Known gaps:**
  - Versions a pin saved are never pruned, so they are not bounded.
  - A part's title travels in an empty pattern, and it might name something of the first project; only titles with digits are refused.
  - The desktop does not show versions, marks, rollback, edit or reuse yet. The routes and the wire carry them.
