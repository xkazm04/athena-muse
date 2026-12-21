# The report - views that answer a question

A project that keeps records has a report: a page composed by Athena from a closed kit of blocks, with every figure computed from the records ([ADR 0018](../adr/0018-projects-keep-records-and-her-report-is-composed-from-a-closed-kit.md)). It is also shown inside agent hosts ([ADR 0021](../adr/0021-the-project-report-is-also-a-view-inside-agent-hosts.md)), and its parts appear in her replies ([ADR 0022](../adr/0022-her-replies-show-report-parts-from-the-same-kit.md)). The design is in [concepts/business-channel](../concepts/business-channel/README.md). This page holds what was added after.

## A question per view, answer first

Decision: [ADR 0044](../adr/0044-a-view-answers-one-question-and-opens-with-its-answer.md).

- **What it does.** Every report Athena composes names the one question it answers (`question`, words only, at most 120 characters). Its first part is the answer: a count, sum or last reading (`stat`). Lists, queues, trends and funnels come after it as evidence.
- **Refused whole.** A composition is refused, and the last good report stands, when:
  - it is not a report;
  - none of its parts can be shown;
  - it names no question;
  - its first part is not an answer.
- **Refusals are kept.** Each refusal keeps when it happened, the question it named and its reasons in plain words. The newest 20 per project are kept, readable at `GET /spaces/{id}/report/rejections`. The next composition is told the last refusal's reasons until a new version is stored.
- **Older reports.** A report stored before questions were kept has none and still reads as it was. The rules apply to new compositions only.
- **The default layout** answers "Where does this project stand?" and opens with a count. In the music channel that is the followed creators, ahead of the queue.
- **Pins.** A pinned block goes back near its old place, but never ahead of the answer.
- **Elsewhere.** `show_report` carries the question in its structure and names it under the title in its text.
- **Code.**
  - `report/vocab.py`: `BlockSpec.answers`, `ANSWER_KINDS`, the composer's rules.
  - `report/validate.py`: the question in `check`, plus `rules` and `answer_first`.
  - `report/compose.py`: `_reject`, `rejections` and the prompt's last refusal.
  - `report/default.py`: `DEFAULT_QUESTION`.
  - The table `report_rejections` is erased with the project and carried by the export.
- **Tests.**
  - `tests/test_report_question.py`: the question in the door, the rules, every refusal kept and capped, the next composition told, an old report read, the question elsewhere, the route, the export and the erase.
  - `tests/test_report_compose.py` and `tests/test_report_validate.py` were updated, because compositions must now keep the rules and the default layout opens with its count.

## Open

- The desktop does not show the question or the refusals yet.
