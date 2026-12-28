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
- **Its key words** (`question_key`, the differences track, 22 December 2026). A composition may name the
  question's key words; the door keeps them only as they stand in the question (spaces folded), never
  the whole question and never a word of their own, and drops them silently otherwise: the accent is the
  stage head's, never a reason to refuse. An edit that keeps the question keeps them; a saved layout
  reused for a question they are not in loses them. The showcase's plays name theirs ("on time", "the
  flat").
- **Code.**
  - `report/vocab.py`: `BlockSpec.answers`, `ANSWER_KINDS`, the composer's rules.
  - `report/validate.py`: the question in `check`, plus `rules` and `answer_first`.
  - `report/compose.py`: `_reject`, `rejections` and the prompt's last refusal.
  - `report/default.py`: `DEFAULT_QUESTION`.
  - The table `report_rejections` is erased with the project and carried by the export.
- **Tests.**
  - `tests/test_report_question.py`: the question in the door, the rules, every refusal kept and capped, the next composition told, an old report read, the question elsewhere, the route, the export and the erase; its key words kept only as they stand in it.
  - `tests/test_report_versions.py`: a reused layout keeps its key words only where they stand in the question asked.
  - `tests/test_report_compose.py` and `tests/test_report_validate.py` were updated, because compositions must now keep the rules and the default layout opens with its count.

## Versions, rollback, reuse and forgetting a source

Decision: [ADR 0045](../adr/0045-a-reports-versions-are-kept-and-its-layouts-reused-on-request.md).

- **Versions.** Every change to the report saves a new version and says why: composed, reused, pinned, edited, rolled back, or a source forgotten. `GET /spaces/{id}/report/versions` lists them, newest first. Each version carries its question, the kinds it binds, how many parts it has and whether a pin saved it.
- **Pins and edits.** Pinning a part saves a version that is never pruned. The default layout is made again from the kinds, so a pin on it saves none. `PUT /spaces/{id}/report/spec` is the person's own edit. It is kept whole, or refused with every reason; it keeps the report's question when it names none.
- **Rollback.** `POST /spaces/{id}/report/versions/{n}/rollback` saves version n again as the newest. History is never rewritten.
- **Pruning.** The newest 10 unpinned versions are kept, so the rollback point is always there.
- **What each part is.** `ReportView.made` marks each part:
  - `composed`: Athena arranged it for this question;
  - `reused`: it came unchanged from before, a saved layout or the default;
  - `edited`: the person changed it.
- **Reuse.** `POST /spaces/{id}/report/compose` takes `{question?, reuse_from?}`.
  - When the person names a question, a saved layout that answers it is used first, with no model call: an exact fit binds every kind the project keeps, a compatible one a part of them.
  - Another project's layouts are looked at only when the person names that project (`reuse_from`), and only as empty patterns: no title, no callout, no part whose filter names a record's own words.
  - When nothing fits, Athena composes with the person's question.
- **Empty patterns.** `GET /spaces/{id}/report/patterns` gives the project's layouts with no values, one per question and kind set, only on request.
- **Forgetting a source.** `POST /spaces/{id}/records/forget` with `{origin: {kind, ref}}` removes what that source wrote.
  - A record the person wrote first keeps the person's revision.
  - The report's parts that read only that source are taken off, with their pins, and a version is saved.
  - The windows hear `records_changed` once.
- **Code.**
  - `report/versions.py`: save, prune, marks, the catalogue key, the list.
  - `report/patterns.py`: empty patterns, lookup and reuse.
  - `report/forget.py`, and `Records.forget_source` in `records/store.py`.
  - `report/compose.py`: rollback, edit, and pins that save.
  - The new `reports` columns are in `_ADDED`; older versions read as compositions.
- **Tests.** `tests/test_report_versions.py` covers:
  - marks, and pins that save or do not;
  - pruning and the versions route;
  - rollback, and edits kept or refused;
  - reuse in the project, exact over compatible, from another project only on request and only empty;
  - a person's question with a figure, and a question passed to the model;
  - patterns with no record words;
  - forgetting a source, and a record the person wrote first;
  - an older database.

## Uncertainty in the answer

Decision: [ADR 0046](../adr/0046-uncertainty-is-drawn-into-the-answer-by-code.md).

- **What it does.** Three new parts, each computed from the records:
  - **`range`**: the lowest, median and highest reading, how many there are, and the quartiles from four readings on. A range may open a view as its answer.
  - **`distribution`**: equal bins from the lowest reading to the highest, each with a count; 2 to 8 bins, 5 by default.
  - **`error_cost`**: for up to three ways of being wrong, named in words, the records each one reads and their figures added up (a fee, the days a promise is late).
- **Honest values.** No readings give no value. A way of being wrong whose records carry no figure shows how many records it read, and no cost. Two units: see [figures over two units](#figures-over-two-units).
- **Vocabulary 2.** The kit's version moved to 2, so the composer is taught the new parts.
- **Elsewhere.** `show_report` shows each as figures: lowest, median, highest; one bin per figure; one cost per way.
- **Not yet.** Her replies drop them with a plain reason, and the default layout does not use them. The desktop's report window cannot draw them yet.
- **Code.**
  - `report/vocab.py`: the three entries.
  - `report/validate.py`: their contracts.
  - `report/compute.py`: `spread`, `binned` and `_side`.
  - `mcp_views._figures`.
  - `report/chat.NOT_IN_CHAT`.
- **Tests.**
  - `tests/test_report_uncertainty.py`: the arithmetic, values from records, no value from nothing or from two units, costs where the records carry them, the door, a range first, the host's figures and text, and the reply's refusal.
  - `tests/test_report_question.py` was updated, because a range is now an answer too.

## Figures over two units

Decision (ADR NEXT-r), replacing "two units give no value" (ADR 0046, and ADR 0042's same rule for sums and series): **a figure is of one unit, and says what it left out**. Nothing is converted.

- A sum, a trend's line, a range and bins are of the unit most of their records are in (the first one's when as many are in another), as a checklist's cost is. `BlockValue.apart` names the other units: a sum's with their totals, a drawing's with how many readings it did not draw.
- A sum says how many of its records had no figure (`without`), except days overdue, which an on-time request has none of. A last reading is unchanged. A gauge and a map over two units still show nothing.
- **Error cost.** Each way adds its own main unit; what a way holds in another is in the part's `apart`. The panel shows one amount per unit, compares only ways in one unit ("Most at stake" and the bars), and draws the others apart.
- **Said the same everywhere.** The panel, a reply's part and what an outside host is told (`mcp_views._left_out`) all name what was left out. A panel with records but no figure says so, never "Nothing to count yet".
- **Tests.** `tests/test_report_units.py`, `apps/desktop/src/lumen/use/units.test.tsx`.

## Keep a reply's part, and take the layouts along

These build on ADR 0045's versions and empty patterns.

- **Pin a reply's part.** `POST /spaces/{id}/report/pin-part` with `{turn_id, part_id}` pins a part she showed in a reply onto the project's report.
  - The part passes the report's door again over the kinds kept now, joins as the last part, and is marked reused.
  - It is pinned, and a version is saved.
  - A part the report already shows is pinned where it stands, never shown twice.
  - The reply keeps the figures of its moment; the report counts now.
  - A reply of another project, a part it did not show, a kind no longer kept, or a full report is refused in plain words.
- **Layouts and preferences to take along.** `GET /export/layouts` gives:
  - the person's look and Athena's manner;
  - for each project that keeps records, its report as a layout (emptied like a pattern: no title, no callout, no part whose filter names a record's own words), its pins among the parts carried, and its empty patterns.
  - No figure, record, brief, memory, conversation or key is in it. The manifest says what was left out. The full bundle stays `GET /export`.
- **Code.** `report/layouts.py` (`pin_part`, `export_layouts`), and `Conversation.get`.
- **Tests.** `tests/test_report_layouts.py` covers:
  - a reply's part pinned with a version, and the reply's figures kept;
  - a part already shown pinned in place;
  - every refusal;
  - a layouts export over planted record values, briefs and memory, none of which appears.

## What an outside host may see

This narrows ADR 0021's `show_report` and ADR 0015's plain leases.

- **The person chooses.** `PUT /spaces/{id}/report/share` with `{blocks, fields?}` names the parts an outside host may see, and for each one the only record fields its rows may show.
  - Until they choose, the whole report is shared, as before.
  - `GET` answers the choice; `DELETE` goes back to the whole report.
  - A part added to the report later is not shared until it is chosen.
  - The callout goes only with a callout part.
  - A part not on the report, a field its rows do not read, or a field on a part not shared is refused in plain words.
- **A share holds its meaning** ([ADR 0060](../adr/0060-a-project-admits-work-only-while-it-is-open-and-a-share-holds-its-meaning.md)). Each chosen part is kept with what it meant when it was chosen: its kind, its binding and its settings (the fields its rows show, its stages and sides, its limit, bins and unit).
  - A recompose, an edit, a rollback or a reused layout that changes any of these under the same id withholds the part from the host until the person chooses it again. A count recomposed as a list of titles no longer reaches the host as a list.
  - A change of title or width keeps the share. A rollback to the layout it was chosen on shows it again.
  - `GET` answers `changed`: the chosen parts withheld that way. A share kept before meanings were kept withholds every part until it is chosen again.
- **What leaves.** `show_report`'s text and its structure carry only the chosen parts. A row shows only the chosen fields; a row left with none is dropped, and no record key stands in for it. The app's page about it (`/report/elsewhere`) shows the same. A figure carries the unit its records hold; the part's own unit word stands in only where they hold none (ADR 0060).
- **Plain leases, revocable.** `POST /mcp/lease` now also answers the lease's `id` (`pls_...`).
  - `GET /spaces/{id}/leases` lists a project's live plain leases (when made, when they end, the client's name once it said it), never a token.
  - `DELETE /spaces/{id}/leases/{lease_id}` ends one at once; its next call is refused.
  - A turn's or an agent's lease is not listed there; agents are revoked as before (ADR 0027).
  - Erasing the project ends every lease on it, plain ones included ([ADR 0060](../adr/0060-a-project-admits-work-only-while-it-is-open-and-a-share-holds-its-meaning.md)).
  - **A report-only lease.** `POST /mcp/lease` with `scope: "report"` mints a lease offered `show_report` and nothing else: no records, no memory, no browser, no app. It is refused in a project that keeps no report. A lease without a scope is `project`, as before. Both answers and the list carry `scope`. An agent's lease is unchanged.
  - A share narrows `show_report` alone: a `project` lease still reaches the project's records through its other tools (`record_list`), so a host meant to see only the report is given a report-only lease.
- **Store.** One row per project in `report_shares`, erased with the project's records, carried in the bundle: block ids, field names and each part's meaning (`meaning`, its kind, binding and settings).
- **Code.** `mcp_views.py` (`share_of`, `set_share`, `clear_share`, `shared`, `meaning`), `mcp.Leases.plain` and `revoke_plain`, and `routes_mcp.py`.
- **Tests.** `tests/test_report_share.py`: the whole report until chosen; only chosen parts and fields reach the host and the app's page; a later part stays private; the refusals; erasure; a plain lease listed without its token and revoked at its next call; a turn's lease not listed. `tests/test_space_admission.py`: erase refuses an agent's and a plain lease at their next call, and writes nothing for the erased project. `tests/test_report_disclosure.py`: a shared count recomposed as a list under its id is withheld until chosen again; an edit that widens a part is withheld and a rollback to its chosen layout shows it again; a title change keeps the share; a share kept before meanings withholds every part; a report-only lease lists and runs only `show_report` (with nothing shared it reads no record); the scope refusals; the unit the records hold over the part's own word; both contracts carry the change.

## Figures in panels

The owner approved this on 22 December 2026. The decision is in [golden-walks.md](golden-walks.md#decisions): "A report part fills a blueprint tile by its id".

- **A part fills a tile.** In a project built up from one sentence, a part may name one of the blueprint's tiles in `tile`, and the window draws it in that tile's place.
  - The door checks the tile against the signed workspace. A project with no blueprint, a tile the blueprint does not hold, or a second part on one tile is refused with its reason. The first part on a tile is kept.
  - A part whose id is a tile's id, and that names no tile, fills that tile. A part whose id is one tile's but that names another is refused.
  - A tile no part fills waits for its first reading, as before.
  - The composer is told the project's tiles, each with its drawing and the parts that fit it (`vocab.GLYPH_FITS`). Her chat's `show_blocks` takes `tile` too.
  - A reply's part that fills a tile, once pinned, takes that tile on the report, and the part that filled it leaves. When that part was pinned by the person, the pin is refused.
  - A fresh composition gives way on a tile a pinned part fills.
  - An empty pattern carries no tile, because a tile belongs to one project's blueprint.
  - **In the reader's words.** Each reason the figures added carries a code beside it (`ReportView.reasons_code`, `athena.codes.report`): the part, named by its title or its kind, and why. A reason from before reads as written (`common.text`). A pin a pinned tile refuses carries its `reason_code`. The window words them in English or Arabic ([arabic.md](arabic.md#decisions)).
- **Five more parts and a trend's rows.** Every figure is read from records; none is the model's.
  - **`graph`**: promises or requests and what each waits on (their new `after` field).
    - Each piece's state is open, late (past due), done (kept or done) or dropped (released or declined).
    - The chain of open work that ends latest is marked: from the open piece that nothing open waits on and that is due last, back through the open piece it waits on that is due latest.
    - At most `GRAPH_NODES_MAX` pieces are drawn; the rest are counted.
  - **`gauge`**: one figure on its range, every end read from the part's own data.
    - A percent sits on 0 to 100. A count (`agg: count`, with `of`) sits on 0 to the whole it is counted of. Any other reading sits between its own lowest and highest.
    - From two readings on, the first is a mark.
    - There is no target: the owner chose not to hardcode one, and a constant in the settings is refused like any other setting the kind does not take.
    - A gauge may open a view as its answer.
  - **`matrix`** (an evidence matrix): findings (a new record kind) with sources down and claims across.
    - Each cell says whether the source shows the claim in its work, only says it, or does not cover it, with the words it quotes and where they are.
    - Nothing is scored or ranked.
  - **`map`**: the latest reading of each subject at the place it names (stats with `lat`, `lon` and `subject`).
    - A reading with no place is counted, not drawn.
    - No outside map is fetched; the window draws the places on a plain projection whose scale comes from the readings.
  - **`gallery`**: the project's files that are pictures, each with its record's caption. Any other file is counted. The window reads the pictures from the files store on this computer.
  - **A trend's `rows`**: 2 to `TREND_ROWS_MAX` labelled series side by side, each its own line, in place of the trend's one binding (a release's signals).
- **Vocabulary 3.** The kit's version moved to 3, so the composer is taught the new parts.
- **Elsewhere.**
  - `show_report` and `part_lines` give each new part as text: a graph's open, late and done; a gauge's value and range; a matrix's cells by how they hold; a map's places; a gallery's pictures; a trend's rows' latest readings.
  - `forget_source` drops a trend row that read only the forgotten source.
  - Evidence reads any of their bindings, a gauge's whole included.
- **Code.**
  - `report/vocab.py`: the five entries, trend `rows`, `GLYPH_FITS`, `TILE_DOCS` and `tiles_docs`.
  - `report/validate.py`: `_tile`, `_rows` and each kind's contract.
  - `report/compute.py`: `graph`, `gauge`, `matrix`, `places`, `gallery` and `trend_rows`.
  - `report/tiles.py`: a project's tiles, read from its signed workspace.
  - `report/compose.py`, `chat.py`, `layouts.py`, `patterns.py`: tiles passed to every check.
  - `records/kinds.py`: `finding`, and the fields `after`, `caption`, `subject`, `lat` and `lon`.
- **Tests.** `tests/test_report_figures.py` covers (also: each new reason's code, its English the reason word for word, and the view's codes beside its reasons):
  - a known tile, an unknown one, a project with no blueprint, a part named as a tile, and two parts on one tile;
  - the composer told the tiles;
  - each kind's shape, and each refusal with its reason;
  - each kind's figures from records (the critical chain, a gauge's range with no constant, the matrix, the latest reading per place, the pictures held);
  - a reply that fills a tile, the pin that takes the tile and the one refused, and a composition that gives way on a pinned tile.

  `tests/test_records_kinds.py` covers the finding kind and the new fields.

## A built-up page fills as the first facts arrive

A signature used to compose the report over no records, after which the trigger left it for an hour and then composed only when a kind went from none to some. Now a signature over no records calls no model: the signed blueprint stands, its panels waiting, and the first record of a kind composes the page by the trigger's own rule, minutes after signing. Records that arrive together make one page over all of them: a batch tells the trigger once, at its end, and the composing waits until nothing was written for `SETTLE_S` (4 s, at most `SETTLE_MAX_S`, 60 s), since a reply or an app writes its records one by one. The hourly limit (`RECOMPOSE_MIN_S`) and what happens to an arrangement the person asked for or edited are unchanged.

- **The question travels.** A real engine's first composition of a built-up project, whether the first record started it or the person asked for it, answers the question the build-up answers (the workspace's title when it is one and holds no figure, which a report's question cannot). Later compositions are as before. A growth of a project that keeps records composes at its signature, as before.
- **Arrange.** A built-up page that still waits, in a project that keeps at least one record, offers "Ask Athena to arrange it" in its head. Once a report stands the head is as before.
- **Code.** `src/athena/report/compose.py` (`signed_question`), `src/athena/buildup/session.py` (`sign`, `_kinds`), `src/athena/report/vocab.py` (`kind_for`), `apps/desktop/src/lumen/use/UseStage.tsx`.
- **Tests.** `tests/test_buildup_fill.py` (no call at signing, the question, a growth, every tile of the 50 golden blueprints through the door), `lumen/use/workspace.test.tsx`.

### Decisions

- **ADR NEXT-x: a signed tile brings the record kind that can fill it.** A build-up kept requests, promises, files when it reads one and readings when its evidence was numbers, so a comparison grid, a map or a picture could be signed with nothing able to fill it. A tile drawn as a spread, a line or a map now brings `stat`, a picture `file`, a grid `finding`; every other drawing is filled by a list or a count of what is kept already. Figures are read from readings only, not from the days something is overdue, though the door would take that. A kind no tile needs is not added, and a growth only adds.

## Open

- Lumen's Use workspace shows the question, the versions, the marks, rollback, edit and reuse ([lumen-use.md](lumen-use.md)); the older report page is retired (ADR 0099). No screen lists the refusals (`/report/rejections`) yet.
- The older report page draws `range`, `distribution` and `error_cost` as "This part could not be shown" until `Block.tsx` learns them; Lumen's Use workspace draws all three ([lumen-use.md](lumen-use.md)).
- Versions a pin saved are never pruned.
- The desktop has no screen yet to choose what an outside host sees, or to list and revoke plain leases; the routes are there.
- Plain leases live in memory, as before: a restart ends them all, so none outlives the daemon to be listed.
