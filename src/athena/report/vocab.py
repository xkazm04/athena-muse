"""The block registry: the one authority for what a report may hold. The validation door (`validate.py`)
enforces it and the composer's instructions are generated from it (`composer_docs`), so adding a block
kind is one entry here, never a hand-kept prompt beside it."""

from __future__ import annotations

import json
from typing import TypedDict, cast, get_args

from athena.contracts import (
    BINS_DEFAULT,
    BINS_MAX,
    BLOCKS_MAX,
    CALLOUT_MAX,
    COLUMNS_MAX,
    FRAMES_MAX,
    LINES_MAX,
    QUESTION_MAX,
    REPORT_TITLE_MAX,
    SIDES_MAX,
    TREND_ROWS_MAX,
    VOCAB,
    BlockKind,
    BlueprintPart,
    PartGlyph,
    RecordKind,
)
from athena.records import kinds as record_kinds

#: Items a queue, list or thread block shows at most.
ITEMS_MAX = 10
#: Body fields a list block names at most.
LIST_FIELDS_MAX = 3
#: Stages a pipeline block holds at most.
STAGES_MAX = 6
#: Points a trend draws at most (the latest).
SERIES_MAX = 30
#: Characters in a stat's unit, and in a pipeline stage's label.
UNIT_MAX = 16
LABEL_MAX = 40

RECORD_KINDS: frozenset[str] = frozenset(get_args(RecordKind))


class BlockSpec(TypedDict):
    kind: BlockKind
    description: str  # when to choose it, for the composer
    needs_binding: bool
    config: dict[str, str]  # config key -> plain contract
    answers: bool  # ADR 0044: it can open a view, as the answer to its question (evidence comes after)


BLOCKS: dict[BlockKind, BlockSpec] = {
    "stat": {
        "kind": "stat",
        "answers": True,
        "description": "One figure: how many records match, the sum of a numeric field, or its latest "
        "reading. Choose it for a headline the owner checks at a glance.",
        "needs_binding": True,
        "config": {
            "binding.agg": "`count` (the default), `sum` or `last`; `sum` and `last` name a numeric "
            "`field`, and over stat records the filter names one `metric`",
            "unit": f"optional; a word after the figure (`views`), at most {UNIT_MAX} characters, no digits",
        },
    },
    "trend": {
        "kind": "trend",
        "answers": False,
        "description": "A numeric field over time, oldest to newest, as a small line. Choose it for a "
        "reading taken again and again, such as a stat's `value` for one metric.",
        "needs_binding": True,
        "config": {
            "binding.agg": "`series`, with a numeric `field`; over stat records the filter names one "
            '`metric` (`{"metric": "views"}`)',
            "unit": f"optional; a word for the reading, at most {UNIT_MAX} characters, no digits",
            "rows": f'optional, in place of the binding: 2 to {TREND_ROWS_MAX} of `{{"label": <words, no '
            'digits>, "binding": <a series binding>}`, set side by side as rows, each its own line (a '
            "release's signals)",
        },
    },
    "queue": {
        "kind": "queue",
        "answers": False,
        "description": "Tracks waiting for the owner's verdict (keep, pass or later), newest first, each "
        "with a player. Choose it when tracks are found faster than they are judged.",
        "needs_binding": True,
        "config": {
            "binding": 'kind `track`, filter `{"verdict": null}` (tracks with no verdict yet)',
            "limit": f"optional; tracks shown, 1 to {ITEMS_MAX}",
        },
    },
    "pipeline": {
        "kind": "pipeline",
        "answers": False,
        "description": "Stages a piece of work passes through, each a count, as a funnel. Choose it to "
        "show where things stand between a first step and the last.",
        "needs_binding": False,
        "config": {
            "stages": f'1 to {STAGES_MAX} of `{{"label": <words, no digits>, "binding": <a count '
            "binding>}`, in order; the block itself has no binding",
        },
    },
    "list": {
        "kind": "list",
        "answers": False,
        "description": "The latest records of one kind, a few fields each. Choose it to show what was "
        "added lately.",
        "needs_binding": True,
        "config": {
            "fields": f"1 to {LIST_FIELDS_MAX} body fields of the bound kind to show per row",
            "limit": f"optional; rows shown, 1 to {ITEMS_MAX}",
        },
    },
    "thread": {
        "kind": "thread",
        "answers": False,
        "description": "The latest conversations with creators, most recent first. Choose it when the "
        "owner is waiting on replies.",
        "needs_binding": True,
        "config": {
            "binding": "kind `thread`",
            "limit": f"optional; conversations shown, 1 to {ITEMS_MAX}",
        },
    },
    "cards": {
        "kind": "cards",
        "answers": False,
        "description": "What waits for the owner's signature in this project. Choose it whenever "
        "something may need signing; it shows nothing when nothing waits.",
        "needs_binding": False,
        "config": {},
    },
    "callout": {
        "kind": "callout",
        "answers": False,
        "description": "The report's `callout` sentence, set apart. Choose it for one thing worth saying "
        "in words; it shows nothing without a callout.",
        "needs_binding": False,
        "config": {},
    },
    # ADR 0046: uncertainty drawn into the answer, every figure computed from records (report.compute).
    "range": {
        "kind": "range",
        "answers": True,
        "description": "The spread of one numeric field across the records that match: the lowest, the "
        "median and the highest reading and how many there are, with the quartiles from four readings "
        "on. Choose it when one figure would hide how much the readings vary; it may open a view.",
        "needs_binding": True,
        "config": {
            "binding": "a numeric `field` and no `agg`; over stat records the filter names one `metric`",
            "unit": f"optional; a word for the readings, at most {UNIT_MAX} characters, no digits",
        },
    },
    "distribution": {
        "kind": "distribution",
        "answers": False,
        "description": "How the readings of one numeric field fall into equal bins from the lowest to the "
        "highest, each bin a count. Choose it to show where most readings lie and how far the rest stray.",
        "needs_binding": True,
        "config": {
            "binding": "a numeric `field` and no `agg`; over stat records the filter names one `metric`",
            "bins": f"optional; 2 to {BINS_MAX} equal bins (the default {BINS_DEFAULT})",
            "unit": f"optional; a word for the readings, at most {UNIT_MAX} characters, no digits",
        },
    },
    "error_cost": {
        "kind": "error_cost",
        "answers": False,
        "description": "What being wrong would cost, where the records carry a cost: for each way of being "
        "wrong you name, the figures at stake in the records it reads (a fee, the days a promise is "
        "late), added up. Choose it beside an answer the owner will act on; a way whose records carry "
        "no such figure shows nothing at stake rather than nothing lost.",
        "needs_binding": False,
        "config": {
            "sides": f'1 to {SIDES_MAX} of `{{"label": <a way of being wrong, words, no digits>, '
            '"binding": <a binding with a numeric `field`>}`; the block itself has no binding',
        },
    },
    # Figures in panels: each drawn from records, never a figure of the model's.
    "graph": {
        "kind": "graph",
        "answers": False,
        "description": "Pieces of work and what each waits on, as a graph, with the chain of open work "
        "that ends latest marked: what sets the date. Choose it when promises or requests wait on one "
        "another (their `after`).",
        "needs_binding": True,
        "config": {
            "binding": "kind `commitment` or `request`, no `agg`",
            "label": "optional; the body field that names each piece of work (`what` by default)",
        },
    },
    "gauge": {
        "kind": "gauge",
        "answers": True,
        "description": "One figure set on its range, the ends read from the records: a percent on nought "
        "to a hundred, a count on the whole it is counted of, any other reading between its lowest and "
        "highest. Choose it when where the figure sits is the answer; it may open a view.",
        "needs_binding": True,
        "config": {
            "binding.agg": "`last` (the default), with a numeric `field`, over stat records naming one "
            "`metric`; or `count`, with `of`",
            "of": "with a count only: a count binding for the whole, the gauge's far end",
            "unit": f"optional; a word for the reading, at most {UNIT_MAX} characters, no digits",
        },
    },
    "matrix": {
        "kind": "matrix",
        "answers": False,
        "description": "An evidence matrix: sources down, claims across, each cell how a source bears out "
        "a claim (shown in its work, only said, or not covered) with the words it quotes. Choose it to set "
        "people or things against criteria without scoring or ranking them.",
        "needs_binding": True,
        "config": {"binding": "kind `finding`"},
    },
    "map": {
        "kind": "map",
        "answers": False,
        "description": "Readings drawn at their places (stats that name `lat` and `lon`), each with its "
        "figure; no outside map is fetched. Choose it when where things are matters as much as their "
        "figures.",
        "needs_binding": True,
        "config": {
            "binding": "a numeric `field` and no `agg`; over stat records the filter names one `metric`",
            "unit": f"optional; a word for the readings, at most {UNIT_MAX} characters, no digits",
        },
    },
    "gallery": {
        "kind": "gallery",
        "answers": False,
        "description": "The project's pictures side by side, each with its caption. Choose it when the "
        "work is images to compare.",
        "needs_binding": True,
        "config": {
            "binding": "kind `file`",
            "limit": f"optional; pictures shown, 1 to {FRAMES_MAX}",
        },
    },
    # What a real model wrote as markdown, drawn from records so the person can sort, tick and keep it.
    "table": {
        "kind": "table",
        "answers": False,
        "description": "Rows side by side in columns, which the person can sort: a budget split, a plan by "
        f"day, options against their costs. Choose it for three or more rows of two or more columns; it "
        f"shows {LINES_MAX} rows at most.",
        "needs_binding": True,
        "config": {
            "binding": "any kind, no `agg`; `item` records of one `list` for a table of their own",
            "columns": f"optional; 1 to {COLUMNS_MAX} fields of the bound kind, or of an item `text`, "
            "`when` or a column of its `cells` (every column, the item's `text` first, by default)",
            "heads": "optional; the words over each column, as many as the columns",
            "sort": 'optional; `{"by": <a column>, "dir": "asc" or "desc"}` (by default the rows\' own '
            "order, else the newest first)",
        },
    },
    "checklist": {
        "kind": "checklist",
        "answers": False,
        "description": "Things to do, bring or check, each ticked by the person; their ticks are kept. "
        "Choose it for papers to gather, steps to take, things to pack.",
        "needs_binding": True,
        "config": {"binding": "kind `item`, filtered to one `list`, no `agg`"},
    },
    "timeline": {
        "kind": "timeline",
        "answers": False,
        "description": "Steps in order, each with when it happens: by date when every step names one, else "
        "as listed. Choose it for a plan over weeks or months, or what happens when.",
        "needs_binding": True,
        "config": {"binding": "kind `item` filtered to one `list`, or kind `event`; no `agg`"},
    },
}

#: The parts that fit a blueprint tile's drawing, for the composer: a tile is filled by one of these.
GLYPH_FITS: dict[PartGlyph, tuple[BlockKind, ...]] = {
    "graph": ("graph",),
    "dist": ("distribution", "range"),
    "list": ("list", "table", "thread", "queue"),
    "spark": ("trend",),
    "lanes": ("pipeline", "list"),
    "map": ("map",),
    "image": ("gallery",),
    "triptych": ("gallery",),
    "matrix": ("matrix",),
    "curve": ("trend",),
    "flow": ("pipeline",),
    "doc": ("list", "table"),
    "people": ("thread", "list"),
    "range": ("range",),
    "steps": ("timeline", "checklist", "list", "pipeline"),
    "timeline": ("timeline", "list"),
    "gallery": ("gallery",),
    "check": ("checklist", "matrix", "list"),
    "gauge": ("gauge", "stat"),
    "code": ("list",),
    "question": ("stat", "list"),
}

#: The record kind a drawing needs, where no count or list of another kind can fill it: a figure over
#: time, its spread and its place are readings, pictures are the project's files, and a comparison grid is
#: findings. A drawing not named is filled from whatever a built-up project keeps already (a graph from its
#: requests and promises). ADR NEXT-x.
_GLYPH_KIND: dict[PartGlyph, RecordKind] = {
    "dist": "stat",
    "range": "stat",
    "spark": "stat",
    "curve": "stat",
    "map": "stat",
    "image": "file",
    "triptych": "file",
    "gallery": "file",
    "matrix": "finding",
}


def kind_for(glyph: PartGlyph) -> RecordKind | None:
    """The record kind a project must keep for a tile of this drawing to be filled; None when any does."""
    return _GLYPH_KIND.get(glyph)


#: The parts that may open a view (ADR 0044): the answer comes first, the evidence after it.
ANSWER_KINDS: tuple[BlockKind, ...] = tuple(k for k, spec in BLOCKS.items() if spec["answers"])


def answers(kind: str) -> bool:
    """Whether a part of this kind can be a view's answer, and so may come first."""
    spec = cast("dict[str, BlockSpec]", BLOCKS).get(kind)
    return spec is not None and spec["answers"]


#: Numeric fields per kind, read only while the kind catalog has no entry for a kind (WP1.1 fills the
#: catalog); the catalog's own `numeric` list wins whenever it has the kind.
_NUMERIC_UNTIL_CATALOGUED: dict[str, list[str]] = {"stat": ["value"]}


def _catalog() -> dict[str, record_kinds.KindSpec]:
    """The kind catalog, read at call time (it is WP1.1's), keyed by plain strings."""
    return cast("dict[str, record_kinds.KindSpec]", record_kinds.CATALOG)


def numeric(kind: str) -> list[str]:
    """The fields of `kind` a block may sum, take the last of or draw as a series."""
    spec = _catalog().get(kind)
    return list(spec["numeric"]) if spec else list(_NUMERIC_UNTIL_CATALOGUED.get(kind, []))


def fields(kind: str) -> list[str] | None:
    """The body fields the catalog names for `kind`; None when it has no entry (any field passes)."""
    spec = _catalog().get(kind)
    return list(spec["fields"]) if spec else None


def filterable(kind: str) -> list[str] | None:
    """The fields a filter may name: the body's, and the ones computed at read time (`overdue`)."""
    spec = _catalog().get(kind)
    return [*spec["fields"], *spec.get("computed", {})] if spec else None


def _kind_line(kind: str) -> str:
    spec = _catalog().get(kind)
    if spec is None:
        return f"- `{kind}`"
    lines = [f"- `{kind}`: {spec['description']}"]
    if spec["fields"]:
        lines.append("  Fields: " + "; ".join(f"`{f}` {d}" for f, d in spec["fields"].items()) + ".")
    if spec.get("computed"):
        lines.append(
            "  Computed (filter or read, never written): "
            + "; ".join(f"`{f}` {d}" for f, d in spec.get("computed", {}).items())
            + "."
        )
    if spec["numeric"]:
        lines.append("  Numeric: " + ", ".join(f"`{f}`" for f in spec["numeric"]) + ".")
    return "\n".join(lines)


def _block_line(spec: BlockSpec) -> str:
    lines = [f"- `{spec['kind']}`: {spec['description']}"]
    lines.append("  Binding: required." if spec["needs_binding"] else "  Binding: none.")
    lines.extend(f"  `{key}`: {contract}." for key, contract in spec["config"].items())
    return "\n".join(lines)


_EXAMPLE = {
    "v": 1,
    "vocab": VOCAB,
    "question": "<the one question this report answers, in words>",
    "question_key": "<optional: the question's key words, exactly as they stand in it>",
    "title": "<the report's title>",
    "callout": "<optional, one sentence>",
    "blocks": [
        {
            "id": "<kept from the current report, or new>",
            "kind": "stat",
            "title": "Tracks waiting for your verdict",
            "span": 4,
            "binding": {"kind": "track", "filter": {"verdict": None}, "agg": "count"},
            "config": {},
        },
        {
            "id": "<kept from the current report, or new>",
            "kind": "queue",
            "title": "Tracks waiting for you",
            "span": 8,
            "binding": {"kind": "track", "filter": {"verdict": None}},
            "config": {"limit": ITEMS_MAX},
        },
    ],
}


#: The binding grammar, said once for the composer and for a chat reply's parts.
BINDING_DOCS = (
    "A binding is "
    '`{"kind": <record kind>, "filter": {<body field>: <value>}, "agg": <agg>, "field": <field>}`. '
    "The filter matches a body field exactly; `null` means the field is absent. `agg` is one of "
    "`count`, `sum`, `last`, `series`; `field` is a numeric field of the kind."
)


#: How a part fills a tile, said once for the composer and for a chat reply's parts.
TILE_DOCS = (
    "A part may fill one of the blueprint's tiles: name the tile's id in `tile`. One part fills a tile; "
    "a tile no part fills waits for its first reading, which is right when the records hold nothing for "
    "it. A tile that is not on the blueprint is refused."
)


def tiles_docs(tiles: list[BlueprintPart]) -> str:
    """The project's blueprint tiles, each with its drawing and the parts that fit it."""
    lines = ["The blueprint's tiles (`tile`):"]
    for p in tiles:
        glyph = p.get("glyph", "question")
        fits = " or ".join(f"`{k}`" for k in GLYPH_FITS.get(glyph, ("stat",)))
        detail = f"; {p['detail']}" if p.get("detail") else ""
        lines.append(f"- `{p['id']}`: “{p['label']}”, drawn as {glyph}{detail}; a {fits} part fits it.")
    return "\n".join(lines)


def parts_docs(
    block_kinds: list[BlockKind], kinds: list[str], tiles: list[BlueprintPart] | None = None
) -> str:
    """The vocabulary of `block_kinds` over the record `kinds` a project keeps, generated from BLOCKS and
    the kind catalog: a chat reply's parts (ADR 0022) are taught from the same registry as the report.
    With the project's blueprint `tiles`, how a part fills one."""
    tile_lines = ["", TILE_DOCS, tiles_docs(tiles)] if tiles else []
    return "\n".join(
        [
            BINDING_DOCS,
            "",
            "Parts (`kind`):",
            *(_block_line(BLOCKS[k]) for k in block_kinds),
            *tile_lines,
            "",
            "Record kinds this project keeps (bind only to these):",
            *(_kind_line(k) for k in kinds if k in RECORD_KINDS),
        ]
    )


def composer_docs(kinds: list[str]) -> str:
    """The composer's vocabulary, generated from BLOCKS and the record kind catalog, stamped VOCAB."""
    return "\n".join(
        [
            "You arrange one project's report: its front page, built from a closed kit of blocks. You "
            "choose blocks, tie each to the project's records, size them on a twelve-column grid and "
            "write their titles and at most one callout sentence.",
            "",
            "Never write a number. Every count, sum and reading on the report is computed from the "
            "records after you answer. A title, label, unit or callout with a digit in it is thrown away.",
            "",
            "Design rules you cannot change (an answer that breaks one is refused whole, and the last report "
            "stands):",
            f"- One question per view: name the one question the report answers in `question`, in words, at "
            f"most {QUESTION_MAX} characters, no digits.",
            "- Answer first: the first block is the answer to that question, a "
            + " or ".join(f"`{k}`" for k in ANSWER_KINDS)
            + "; the evidence (lists, queues, trends, funnels) comes after it.",
            "",
            f"Block vocabulary version {VOCAB}. Stamp it as `vocab` on your answer.",
            "",
            "Answer with one JSON object and nothing else, shaped like this:",
            json.dumps(_EXAMPLE, indent=2),
            "",
            BINDING_DOCS,
            "",
            "Ids: keep the id of every block you carry over from the current report, even when you move, "
            "resize or retitle it. Give a new block a new short id (lowercase letters and dashes). A block "
            "marked `pinned` was pinned by the owner: keep it, with its id, kind, binding and config.",
            "",
            "Tiles: a project built up from one sentence stands as the blueprint the person signed, and its "
            "tiles are listed with the project. " + TILE_DOCS + " A project with no tiles listed has no "
            "blueprint: name no tile.",
            "",
            f"Limits: at most {BLOCKS_MAX} blocks; `span` is 1 to 12 columns, and the spans of a row add "
            f"up to twelve; the title at most {REPORT_TITLE_MAX} characters; the callout at most "
            f"{CALLOUT_MAX}. A block the kit cannot show is dropped, and the owner is told why.",
            "",
            "Blocks:",
            *(_block_line(spec) for spec in BLOCKS.values()),
            "",
            "Record kinds this project keeps (bind only to these):",
            *(_kind_line(k) for k in kinds if k in RECORD_KINDS),
        ]
    )
