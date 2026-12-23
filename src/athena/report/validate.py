"""The one validation door for a spec: the same door at dispatch (a composed answer, before it is stored)
and at render (a stored spec, before its values are computed). It keeps what survives and says, in plain
words, why each dropped block was dropped; nothing renders around it."""

from __future__ import annotations

import re
from collections.abc import Collection
from typing import Any, NamedTuple

from athena.codes import Said, phrase, said
from athena.contracts import (
    BINS_MAX,
    BLOCKS_MAX,
    CALLOUT_MAX,
    COLUMNS_MAX,
    FRAMES_MAX,
    QUESTION_MAX,
    REPORT_TITLE_MAX,
    SIDES_MAX,
    TREND_ROWS_MAX,
    VARIANTS,
    VOCAB,
    Binding,
    Block,
    BlockKind,
    PartVariant,
    Phrase,
    RecordKind,
    ReportSpec,
)
from athena.errors import ApiError
from athena.report import vocab
from athena.report.default import default_spec

_DIGIT = re.compile(r"\d")
_AGGS = frozenset(("count", "sum", "last", "series"))
NUMBER = "numbers on the report come from what the project keeps"
#: The overview of a need's page (needs/overview.py, its PART_ID): the daemon's own part, never in the
#: vocabulary a model composes from, kept with a project kept from a need. It passes the door only by this
#: id, which neither a model's reply (`chat.shown` names its parts) nor its composition is offered.
OVERVIEW = "overview"


class Checked(NamedTuple):
    spec: ReportSpec  # what survives; the default spec when nothing does
    reasons: list[str]  # one per dropped block (or dropped callout), plain words
    default: bool  # True when nothing survived, or the answer was not a report at all
    rejected: str | None  # the whole answer was not a spec (envelope), plain words
    codes: list[Phrase]  # beside `reasons`, one phrase each; `common.text` where a reason has none


class _Drop(Exception):
    """One block cannot be shown; the message is the reason, in plain words, with its phrase when the
    registry holds one (`athena.codes.report`)."""

    def __init__(self, why: str | Said) -> None:
        text, code = (why.text, why.code) if isinstance(why, Said) else (why, None)
        super().__init__(text)
        self.code: Phrase | None = code


def _cut(text: str, n: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= n else text[: n - 1].rstrip() + "…"


def _who(raw: Any) -> Said:
    """The part a reason names, as the reason starts: its title (data, never a figure) or its kind."""
    if isinstance(raw, dict):
        title, kind = raw.get("title"), raw.get("kind")
        if isinstance(title, str) and title.strip() and not _DIGIT.search(title):
            return said("report.who.title", title=_cut(title, 40))
        if isinstance(kind, str) and kind in vocab.BLOCKS:
            return said(f"report.who.{kind}")
    return said("report.who.part")


def key_in(raw: Any, words: str) -> str | None:
    """A title's or a question's key words, for the stage's head to accent: kept only as they stand in
    `words` (so they never add a word, nor a figure, of their own); None otherwise."""
    if not isinstance(raw, str) or not words:
        return None
    key = " ".join(raw.split())
    return key if key and key != words and key in words else None


def _words(raw: Any, where: str, n: int) -> str:
    """A model-written string: words only, never a figure."""
    if not isinstance(raw, str):
        raise _Drop(f"its {where} is not words")
    if _DIGIT.search(raw):
        raise _Drop(f"its {where} has a number in it ({NUMBER})")
    return _cut(raw, n)


def _limit(config: dict[str, Any], out: dict[str, Any]) -> None:
    if "limit" in config:
        n = config["limit"]
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= vocab.ITEMS_MAX:
            raise _Drop(f"it asks to show {n!r} items; a part shows 1 to {vocab.ITEMS_MAX}")
        out["limit"] = n


def _only(config: dict[str, Any], kind: BlockKind, allowed: set[str]) -> None:
    extra = sorted(set(config) - allowed)
    if extra:
        raise _Drop(f"a {kind} part takes no {extra[0]}")


def _binding(raw: Any, kinds: list[RecordKind]) -> Binding:
    if not isinstance(raw, dict):
        raise _Drop("it is not tied to any entries")
    kind = raw.get("kind")
    if not isinstance(kind, str) or kind not in vocab.RECORD_KINDS:
        raise _Drop(f"it is tied to entries Athena does not keep ({kind!r})")
    if kind not in kinds:
        raise _Drop(f"this project keeps no {kind} entries")
    out: Binding = {"kind": kind}
    if "filter" in raw and raw["filter"] is not None:
        f = raw["filter"]
        ok = isinstance(f, dict) and all(
            isinstance(k, str) and (v is None or isinstance(v, str | bool)) for k, v in f.items()
        )
        if not ok:
            raise _Drop("its filter is not field = words, yes/no or absent")
        known = vocab.filterable(kind)
        unknown = [k for k in f if known is not None and k not in known]
        if unknown:
            raise _Drop(f"{kind} entries have no {unknown[0]}")
        if f:
            out["filter"] = dict(f)
    if "agg" in raw and raw["agg"] is not None:
        if raw["agg"] not in _AGGS:
            raise _Drop(
                f"it asks for {raw['agg']!r}; a binding counts, sums, takes the last or draws a series"
            )
        out["agg"] = raw["agg"]
    if "field" in raw and raw["field"] is not None:
        if not isinstance(raw["field"], str):
            raise _Drop("its field is not a field name")
        out["field"] = raw["field"]
    return out


def _numeric(b: Binding) -> None:
    field = b.get("field")
    if field is None:
        raise _Drop(f"it does not say which field to {'sum' if b.get('agg') == 'sum' else 'read'}")
    if field not in vocab.numeric(b["kind"]):
        raise _Drop(f"{field} is not a figure {b['kind']} entries keep")
    if b["kind"] == "stat" and not isinstance(b.get("filter", {}).get("metric"), str):
        raise _Drop("it reads stats without naming one metric")


def _tile(raw: dict[str, Any], tiles: Collection[str] | None) -> str | None:
    """The blueprint tile a part fills: the one it names, or the one whose id is its own; a tile the
    project's blueprint does not hold is refused."""
    tile = raw.get("tile")
    if tile is None:
        return raw["id"] if tiles is not None and raw["id"] in tiles else None
    if not isinstance(tile, str) or not tile.strip():
        raise _Drop(said("report.tile.not_id"))
    if tiles is None:
        raise _Drop(said("report.tile.no_blueprint", tile=_cut(tile, 40)))
    if tile not in tiles:
        raise _Drop(said("report.tile.unknown", tile=_cut(tile, 40)))
    if raw["id"] in tiles and raw["id"] != tile:
        raise _Drop(said("report.tile.other", id=raw["id"], tile=tile))
    return tile


def _variant(raw: Any, kind: BlockKind) -> PartVariant:
    """How a part is drawn for its situation (ADR NEXT-a, lumen.md): one of the variants VARIANTS names for
    its kind; a kind it names none for is drawn one way."""
    ways = VARIANTS.get(kind)
    if ways is None:
        raise _Drop(said("report.variant.none", kind=kind))
    if not isinstance(raw, str) or raw not in ways:
        named: list[str | Phrase] = list(ways)
        raise _Drop(said("report.variant.unknown", kind=kind, ways=named, variant=_cut(str(raw), 40)))
    return raw


def _rows(config: dict[str, Any], kinds: list[RecordKind]) -> list[dict[str, Any]]:
    """A trend's rows: 2 to TREND_ROWS_MAX labelled series, each read as a trend reads one."""
    rows = config.get("rows")
    if not isinstance(rows, list) or not 2 <= len(rows) <= TREND_ROWS_MAX:
        raise _Drop(said("report.rows.count", most=TREND_ROWS_MAX))
    clean = []
    for row in rows:
        if not isinstance(row, dict):
            raise _Drop(said("report.rows.not_row"))
        label = _words(row.get("label"), "row label", vocab.LABEL_MAX)
        rb = _binding(row.get("binding"), kinds)
        if rb.setdefault("agg", "series") != "series":
            raise _Drop(said("report.rows.series"))
        _numeric(rb)
        clean.append({"label": label, "binding": rb})
    return clean


def _block(raw: dict[str, Any], kinds: list[RecordKind], tiles: Collection[str] | None = None) -> Block:
    kind = raw.get("kind")
    if kind == OVERVIEW and raw.get("id") == OVERVIEW:
        return _overview(raw)
    if not isinstance(kind, str) or kind not in vocab.BLOCKS:
        raise _Drop(f"{kind!r} is not a part the report can show")
    bk = kind
    span = raw.get("span")
    if isinstance(span, bool) or not isinstance(span, int) or not 1 <= span <= 12:
        raise _Drop(f"it is {span!r} columns wide; a part is 1 to 12")
    title = _words(raw.get("title", ""), "title", REPORT_TITLE_MAX)
    config = raw.get("config", {})
    if config is None:
        config = {}
    if not isinstance(config, dict):
        raise _Drop("its settings are not settings")
    block: Block = {"id": raw["id"], "kind": bk, "title": title, "span": span, "config": {}}
    tile = _tile(raw, tiles)
    if tile is not None:
        block["tile"] = tile
    if raw.get("variant") is not None:  # omitted: plain; kept as given
        block["variant"] = _variant(raw["variant"], bk)
    spec = vocab.BLOCKS[bk]
    rowed = bk == "trend" and "rows" in config  # a trend's rows each carry their own binding
    if spec["needs_binding"] and not rowed:
        if raw.get("binding") is None:
            raise _Drop("it is not tied to any entries")
        block["binding"] = _binding(raw["binding"], kinds)
    # A block that takes no binding ignores a stray one: there is nothing to tie it to.
    out = block["config"]
    b = block.get("binding")
    if bk == "stat":
        _only(config, bk, {"unit"})
        assert b is not None
        agg = b.setdefault("agg", "count")
        if agg not in ("count", "sum", "last"):
            raise _Drop(f"a stat counts, sums or takes the last reading, not {agg!r}")
        if agg != "count":
            _numeric(b)
        if "unit" in config:
            out["unit"] = _words(config["unit"], "unit", vocab.UNIT_MAX)
    elif bk == "trend":
        _only(config, bk, {"unit", "rows"})
        if rowed:
            out["rows"] = _rows(config, kinds)
        else:
            assert b is not None
            if b.setdefault("agg", "series") != "series":
                raise _Drop("a trend draws a series")
            _numeric(b)
        if "unit" in config:
            out["unit"] = _words(config["unit"], "unit", vocab.UNIT_MAX)
    elif bk == "queue":
        _only(config, bk, {"limit"})
        assert b is not None
        if b["kind"] != "track":
            raise _Drop("a queue holds tracks")
        f = b.setdefault("filter", {"verdict": None})
        if f != {"verdict": None}:
            raise _Drop("a queue holds the tracks with no verdict yet")
        b.pop("agg", None)
        b.pop("field", None)
        _limit(config, out)
    elif bk == "thread":
        _only(config, bk, {"limit"})
        assert b is not None
        if b["kind"] != "thread":
            raise _Drop("a thread part holds conversations")
        _limit(config, out)
    elif bk == "list":
        _only(config, bk, {"fields", "limit"})
        assert b is not None
        names = config.get("fields")
        if (
            not isinstance(names, list)
            or not 1 <= len(names) <= vocab.LIST_FIELDS_MAX
            or not all(isinstance(n, str) for n in names)
        ):
            raise _Drop(f"a list names 1 to {vocab.LIST_FIELDS_MAX} fields to show")
        known = vocab.fields(b["kind"])
        missing = [n for n in names if known is not None and n not in known]
        if missing:
            raise _Drop(f"{b['kind']} entries have no {missing[0]}")
        out["fields"] = list(names)
        _limit(config, out)
    elif bk == "pipeline":
        _only(config, bk, {"stages"})
        stages = config.get("stages")
        if not isinstance(stages, list) or not 1 <= len(stages) <= vocab.STAGES_MAX:
            raise _Drop(f"a pipeline has 1 to {vocab.STAGES_MAX} stages")
        clean = []
        for stage in stages:
            if not isinstance(stage, dict):
                raise _Drop("one of its stages is not a stage")
            label = _words(stage.get("label"), "stage label", vocab.LABEL_MAX)
            sb = _binding(stage.get("binding"), kinds)
            if sb.setdefault("agg", "count") != "count":
                raise _Drop("each pipeline stage is a count")
            sb.pop("field", None)
            clean.append({"label": label, "binding": sb})
        out["stages"] = clean
    elif bk in ("range", "distribution"):
        # ADR 0046: the spread of one numeric field, computed from records; the binding reads, never adds.
        _only(config, bk, {"unit", "bins"} if bk == "distribution" else {"unit"})
        assert b is not None
        b.pop("agg", None)
        _numeric(b)
        if "unit" in config:
            out["unit"] = _words(config["unit"], "unit", vocab.UNIT_MAX)
        if "bins" in config:
            n = config["bins"]
            if isinstance(n, bool) or not isinstance(n, int) or not 2 <= n <= BINS_MAX:
                raise _Drop(f"it asks for {n!r} bins; a distribution draws 2 to {BINS_MAX}")
            out["bins"] = n
    elif bk == "error_cost":
        _only(config, bk, {"sides"})
        sides = config.get("sides")
        if not isinstance(sides, list) or not 1 <= len(sides) <= SIDES_MAX:
            raise _Drop(f"an error-cost part weighs 1 to {SIDES_MAX} ways of being wrong")
        weighed = []
        for side in sides:
            if not isinstance(side, dict):
                raise _Drop("one of its ways of being wrong is not one")
            label = _words(side.get("label"), "label", vocab.LABEL_MAX)
            sb = _binding(side.get("binding"), kinds)
            sb.pop("agg", None)
            _numeric(sb)
            weighed.append({"label": label, "binding": sb})
        out["sides"] = weighed
    elif bk == "graph":
        _only(config, bk, {"label"})
        assert b is not None
        if b["kind"] not in ("commitment", "request"):
            raise _Drop(said("report.graph.kind"))
        b.pop("agg", None)
        b.pop("field", None)
        if "label" in config:
            label = config["label"]
            known = vocab.fields(b["kind"]) or []
            if not isinstance(label, str) or label not in known or label == "after":
                raise _Drop(said("report.graph.label", kind=b["kind"], field=repr(label)))
            out["label"] = label
    elif bk == "gauge":
        _only(config, bk, {"unit", "of"})
        assert b is not None
        agg = b.setdefault("agg", "last")
        if agg == "last":
            _numeric(b)
            if "of" in config:
                raise _Drop(said("report.gauge.no_whole"))
        elif agg == "count":
            b.pop("field", None)
            if config.get("of") is None:
                raise _Drop(said("report.gauge.whole"))
            whole = _binding(config["of"], kinds)
            if whole.setdefault("agg", "count") != "count":
                raise _Drop(said("report.gauge.whole_count"))
            whole.pop("field", None)
            out["of"] = whole
        else:
            raise _Drop(said("report.gauge.agg", agg=repr(agg)))
        if "unit" in config:
            out["unit"] = _words(config["unit"], "unit", vocab.UNIT_MAX)
    elif bk == "matrix":
        _only(config, bk, set())
        assert b is not None
        if b["kind"] != "finding":
            raise _Drop(said("report.matrix.kind"))
        b.pop("agg", None)
        b.pop("field", None)
    elif bk == "map":
        _only(config, bk, {"unit"})
        assert b is not None
        if b["kind"] != "stat":
            raise _Drop(said("report.map.kind"))
        b.pop("agg", None)
        _numeric(b)
        if "unit" in config:
            out["unit"] = _words(config["unit"], "unit", vocab.UNIT_MAX)
    elif bk == "gallery":
        _only(config, bk, {"limit"})
        assert b is not None
        if b["kind"] != "file":
            raise _Drop(said("report.gallery.kind"))
        b.pop("agg", None)
        b.pop("field", None)
        if "limit" in config:
            n = config["limit"]
            if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= FRAMES_MAX:
                raise _Drop(said("report.gallery.limit", asked=repr(n), most=FRAMES_MAX))
            out["limit"] = n
    elif bk == "table":
        _only(config, bk, {"columns", "heads", "sort"})
        assert b is not None
        b.pop("agg", None)
        b.pop("field", None)
        _table(config, out, b["kind"])
    elif bk in ("checklist", "timeline"):
        _only(config, bk, set())
        assert b is not None
        if b["kind"] != "item" and not (bk == "timeline" and b["kind"] == "event"):
            raise _Drop(said(f"report.{bk}.kind"))
        b.pop("agg", None)
        b.pop("field", None)
    else:  # cards, callout
        _only(config, bk, set())
    return block


#: An item's own fields a table may show as a column, beside the columns of its `cells`.
ITEM_COLUMNS = ("text", "when", "order", "note")


def _column(raw: Any, kind: str) -> str:
    """One column of a table: a field of the bound kind, or of an item its text, when or one of its cells
    (any name, digits too: a column's name is the table's own word, never a figure of the model's)."""
    if not isinstance(raw, str) or not raw.strip() or len(raw.strip()) > vocab.LABEL_MAX:
        raise _Drop(said("report.table.columns", most=COLUMNS_MAX))
    name = raw.strip()
    known = vocab.fields(kind)
    if kind != "item" and known is not None and name not in known:
        raise _Drop(said("report.table.column", kind=kind, field=_cut(name, 40)))
    return name


def _table(config: dict[str, Any], out: dict[str, Any], kind: str) -> None:
    """A table's columns, the words over them and its sort; columns read at draw time when none."""
    columns = config.get("columns")
    if columns is not None:
        if not isinstance(columns, list) or not 1 <= len(columns) <= COLUMNS_MAX:
            raise _Drop(said("report.table.columns", most=COLUMNS_MAX))
        out["columns"] = [_column(c, kind) for c in columns]
    heads = config.get("heads")
    if heads is not None:
        n = len(out.get("columns", []))
        if (
            not isinstance(heads, list)
            or len(heads) != n
            or not all(isinstance(h, str) and h.strip() and len(h) <= vocab.LABEL_MAX for h in heads)
        ):
            raise _Drop(said("report.table.heads"))
        out["heads"] = [h.strip() for h in heads]
    sort = config.get("sort")
    if sort is not None:
        by = sort.get("by") if isinstance(sort, dict) else None
        way = sort.get("dir", "asc") if isinstance(sort, dict) else None
        if not isinstance(by, str) or by not in out.get("columns", [by]) or way not in ("asc", "desc"):
            raise _Drop(said("report.table.sort"))
        out["sort"] = {"by": by, "dir": way}


def check(raw: Any, kinds: list[RecordKind], name: str = "", tiles: Collection[str] | None = None) -> Checked:
    """The door. `name` is the project's name: the report's title when the answer's title is missing or
    carries a figure (the person's words may hold digits; the model's may not). `tiles` are the ids of
    the project's blueprint tiles, None when it was not built up: a part fills one of them or none."""
    if not isinstance(raw, dict) or not isinstance(raw.get("blocks"), list):
        return Checked(default_spec(name, kinds), [], True, "the answer was not a report", [])
    if raw.get("v", 1) != 1:
        return Checked(default_spec(name, kinds), [], True, f"it is a report of version {raw.get('v')!r}", [])
    reasons: list[str] = []
    codes: list[Phrase] = []

    def note(text: str, code: Phrase | None = None) -> None:
        """A reason, with its phrase beside it; one the registry does not hold reads as written."""
        reasons.append(text)
        codes.append(code if code is not None else phrase("common.text", text=text))

    title_raw = raw.get("title")
    title = name
    if isinstance(title_raw, str) and title_raw.strip() and not _DIGIT.search(title_raw):
        title = _cut(title_raw, REPORT_TITLE_MAX)
    spec: ReportSpec = {"v": 1, "vocab": VOCAB, "title": _cut(title, REPORT_TITLE_MAX), "blocks": []}

    callout = raw.get("callout")
    if isinstance(callout, str) and callout.strip():
        if _DIGIT.search(callout):
            note(f"The callout had a number in it, so it is not shown ({NUMBER}).")
        else:
            spec["callout"] = _cut(callout, CALLOUT_MAX)

    # ADR 0044: the one question the view answers. Absent on a spec stored before questions were kept,
    # which stays valid; `rules` asks a new composition for one.
    question = raw.get("question")
    if question is not None and not (isinstance(question, str) and not question.strip()):
        try:
            spec["question"] = _words(question, "question", QUESTION_MAX)
        except _Drop as e:
            note(f"The question is not kept: {e}.")
    found = key_in(raw.get("question_key"), spec.get("question", ""))
    if found:
        spec["question_key"] = found

    blocks: list[Any] = raw["blocks"]
    # Caps first, so the door is never wedged by the document it judges.
    for extra in blocks[BLOCKS_MAX:]:
        note(f"{_who(extra).text}: a report holds at most {BLOCKS_MAX} parts.")
    seen: set[str] = set()
    filled: set[str] = set()
    for item in blocks[:BLOCKS_MAX]:
        if not isinstance(item, dict):
            note("A part was not a part.")
            continue
        who = _who(item)
        block_id = item.get("id")
        if not isinstance(block_id, str) or not block_id.strip():
            note(f"{who.text}: it has no id.")
            continue
        if block_id in seen:
            note(f"{who.text}: another part already has the id “{block_id}”; the first was kept.")
            continue
        try:
            block = _block(item, kinds, tiles)
        except _Drop as e:
            note(f"{who.text}: {e}.", phrase("report.reason", who=who.code, why=e.code) if e.code else None)
            continue
        if block["kind"] == "callout" and "callout" not in spec:
            note(f"{who.text}: there is no callout to show.")
            continue
        tile = block.get("tile")
        if tile is not None and tile in filled:
            taken = said("report.tile.taken", tile=tile)
            note(f"{who.text}: {taken.text}.", phrase("report.reason", who=who.code, why=taken.code))
            continue
        if tile is not None:
            filled.add(tile)
        seen.add(block_id)
        spec["blocks"].append(block)

    if not spec["blocks"]:
        return Checked(default_spec(name, kinds), reasons, True, None, codes)
    return Checked(spec, reasons, False, None, codes)


def _overview(raw: dict[str, Any]) -> Block:
    """The overview a kept need brought: its width and its title, the drawing's own (a figure in it is the
    daemon's, as every figure the drawing shows); its value is the drawing itself."""
    span = raw.get("span")
    if isinstance(span, bool) or not isinstance(span, int) or not 1 <= span <= 12:
        raise _Drop(f"it is {span!r} columns wide; a part is 1 to 12")
    title = _cut(raw["title"], REPORT_TITLE_MAX) if isinstance(raw.get("title"), str) else ""
    return {"id": OVERVIEW, "kind": "overview", "title": title, "span": span, "config": {}}


def binding(raw: Any, kinds: list[RecordKind]) -> Binding:
    """One binding through the same door a part's binding passes (ADR 0093: the records behind a figure),
    a named field a figure the kind keeps; or ApiError with the reason in plain words."""
    try:
        out = _binding(raw, kinds)
        if out.get("field") is not None:
            _numeric(out)
    except _Drop as e:
        raise ApiError("bad_request", f"that figure's records cannot be read: {e}") from None
    return out


def asked(raw: Any) -> str:
    """A question the person names (ADR 0045), in words, or ApiError in plain words."""
    if not isinstance(raw, str) or not raw.strip():
        raise ApiError("bad_request", "send the question in words")
    if _DIGIT.search(raw):
        raise ApiError("bad_request", f"a report's question holds words only ({NUMBER})")
    return _cut(raw, QUESTION_MAX)


def rules(spec: ReportSpec) -> list[str]:
    """The design rules a new composition must keep and the model cannot change (ADR 0044), each broken
    one in plain words: one question per view, and the answer first. A spec stored before questions
    were kept is not held to them when it is shown."""
    broken: list[str] = []
    if not spec.get("question"):
        broken.append("It names no question in words; a view answers one question.")
    first = spec["blocks"][0] if spec["blocks"] else None
    if first is None or not vocab.answers(first["kind"]):
        what = f"its first part is a {first['kind']}" if first is not None else "it has no parts"
        kinds = " or ".join(vocab.ANSWER_KINDS)
        broken.append(f"It does not open with its answer: {what}, and a view opens with a {kinds}.")
    return broken


def answer_first(blocks: list[Block]) -> list[Block]:
    """The blocks with the first answering one moved to the top, the rest in their order: how code keeps
    the answer first when the owner's pinned blocks go back in their old places."""
    at = next((i for i, b in enumerate(blocks) if vocab.answers(b["kind"])), None)
    if not at:  # None (no answer to move) or 0 (already first)
        return blocks
    return [blocks[at], *blocks[:at], *blocks[at + 1 :]]


def validate(
    raw: Any, kinds: list[RecordKind], tiles: Collection[str] | None = None
) -> tuple[ReportSpec, list[str]]:
    """(what survives, why each dropped block was dropped). Unknown kinds, unbound bindings, kinds the
    project does not keep, spans outside 1..12, more than BLOCKS_MAX, any digit in a title or the
    callout, and a tile the blueprint does not hold are dropped; a spec with nothing left is the default
    spec."""
    checked = check(raw, kinds, tiles=tiles)
    return checked.spec, checked.reasons
