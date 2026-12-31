# 0044 - A view answers one question and opens with its answer

Status: accepted; superseded in part by ADR NEXT-us (refusals are kept, no route lists them)
Date: 2026-12-21

## Context

A project's report is composed by the model from a closed kit of blocks ([ADR 0018](0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)). The door checked each block's shape and refused figures the model wrote. It did not check the page as a whole. A composition could open with a list of tracks, never say what it was for, and still be stored. The product vision asks for "one question per view" and "answer first, evidence one click away", as design rules the model cannot change.

ADR 0018 also left a gap: the reasons a composition was refused were returned once and then lost. Neither the person nor the next composition could read them.

## Decision

- **A report names the one question it answers.** `ReportSpec.question` holds words only, at most `QUESTION_MAX` (120) characters.
  - The door keeps a question that is words. A question with a digit is not kept, with a reason, like a title with one: a question can carry a figure as easily as a claim can.
  - A spec stored before questions were kept has none. It still reads, as an untitled question, and is not held to the rules below when it is shown.
- **The first part is the answer.** The kit's registry marks the kinds that may open a view (`BlockSpec.answers`). Today that is `stat`, a figure computed from records. Every other kind is evidence and comes after it.
- **The rules are checked in code, after the door, on every new composition** (`validate.rules`). A composition that names no question, or whose first surviving part is not an answer, is refused whole and the last good report stands. The composer is taught both rules, generated from the registry.
- **Pins never break the rule.** A pinned block goes back near its old place. If that place is the top, code moves the first answer ahead of it (`validate.answer_first`).
- **The default layout keeps the same rules.** It answers "Where does this project stand?" and its first count moves to the top. A kind set whose blocks hold no count opens with a count of its first kept kind.
- **A refused composition is kept with its reasons** in `report_rejections`: when, the question it named, and the reasons in plain words. A composition is refused when it is not a report, when none of its parts can be shown, or when it breaks a rule; the parts the door dropped are listed after the broken rules.
  - The newest `REJECTIONS_KEPT` (20) per project are kept. They leave with the data (export) and go with the project when it is erased.
  - `GET /spaces/{id}/report/rejections` lists them, newest first.
  - The next composition is told the last refusal's reasons until a version is stored after it.
  - An engine that could not answer is not a refusal; the ledger already records it.
- **An outside host reads the question first.** `show_report`'s structure carries `question`, and its text names it under the title ([ADR 0021](0021-the-project-report-is-also-a-view-inside-agent-hosts.md)).
- **Rejected:** moving the answer to the top silently when the model put it lower. The rule would hold, but the model would never learn it and the person would never see that it was broken.

## Consequences

- Every report composed from now on says what it answers and opens with the figure that answers it. Old reports stay as they were until they are composed again.
- A composition costs one more refusal mode, and that refusal is now readable rather than lost. This closes ADR 0018's known gap for whole refusals. The parts dropped from a composition that was stored are still returned once and not kept.
- A report part in a reply ([ADR 0022](0022-her-replies-show-report-parts-from-the-same-kit.md)) is not a view and is not held to these rules.
- **Known gaps:**
  - The desktop does not show the question or the refusals yet. The routes and the wire carry them.
  - A question with a digit in it ("what did we sell in 2026?") cannot be kept.
