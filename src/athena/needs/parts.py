"""A table, a checklist or a timeline in a need, with its own lines (LIFECYCLE.md §2).

A real model writes these as markdown when the kit cannot take its lines, and the person can then neither
sort a table nor tick a checklist, and nothing of it is kept. In a need `show_blocks` may carry a part's
lines in place of a binding: a table's `columns` and `rows` (or the same table as a `markdown` pipe
table, the fallback a model writes anyway), a checklist's `items`, a timeline's `steps`. Each line is
kept at once as an `item` record of a list named by the part's title, marked as `record_put` marks it in a
need, and the part is tied to that list; drawn again, the list holds the new lines only, and a line kept
with the same words keeps the person's tick."""

from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any

from athena.browser.actions import Dispatched
from athena.contracts import COLUMNS_MAX, LINES_MAX
from athena.errors import ApiError
from athena.needs import detail as need_detail
from athena.needs import records as need_records
from athena.records import actions as records
from athena.records.kinds import KINDS, key_of, validate
from athena.report import chat as report_parts

if TYPE_CHECKING:
    from athena.app import Daemon

#: The parts that may bring their lines, and the field that carries them.
CARRIES = {"table": ("rows", "markdown"), "checklist": ("items",), "timeline": ("steps",)}

_RULE = re.compile(r"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$")
_NUMBER = re.compile(r"^[-+]?\d+(\.\d+)?$")


def _row_of(line: str) -> list[str]:
    cells = line.strip()
    cells = cells[1:] if cells.startswith("|") else cells
    cells = cells[:-1] if cells.endswith("|") else cells
    return [c.strip() for c in cells.split("|")]


def from_markdown(text: str) -> tuple[list[str], list[list[str]]] | None:
    """A pipe table's heads and rows: the first table in `text`, or None when it holds none."""
    lines = [line for line in text.splitlines() if line.strip()]
    for n in range(len(lines) - 1):
        if "|" in lines[n] and _RULE.match(lines[n + 1]):
            heads = _row_of(lines[n])
            rows = []
            for line in lines[n + 2 :]:
                if "|" not in line:
                    break
                rows.append(_row_of(line))
            return heads, rows
    return None


def _cell(raw: Any) -> str | float | None:
    """A cell as kept: a figure as a number, words as words, `**bold**` marks dropped."""
    if isinstance(raw, bool) or raw is None:
        return None
    if isinstance(raw, int | float):
        return float(raw)
    text = str(raw).replace("**", "").strip()
    plain = text.replace(",", "").replace("\u00a0", "")
    return float(plain) if _NUMBER.match(plain) else (text or None)


def _lines(part: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]] | str:
    """The part's lines as item bodies (without their list) and its config; or why it has none."""
    kind = part.get("kind")
    if kind == "table":
        heads, rows = part.get("columns"), part.get("rows")
        if isinstance(part.get("markdown"), str) and not rows:
            read = from_markdown(part["markdown"])
            if read is None:
                return "its markdown holds no pipe table"
            heads, rows = read
        if not isinstance(heads, list) or not 1 <= len(heads) <= COLUMNS_MAX:
            return f"a table names 1 to {COLUMNS_MAX} columns"
        names = [str(h).replace("**", "").strip()[:40] or f"#{n + 1}" for n, h in enumerate(heads)]
        if not isinstance(rows, list) or not all(isinstance(r, list) and r for r in rows):
            return "a table's rows are lists of cells"
        bodies: list[dict[str, Any]] = []
        for row in rows:
            text = _cell(row[0])
            cells = {names[n]: c for n, c in enumerate(map(_cell, row[1 : len(names)]), 1) if c is not None}
            bodies.append({"text": str(text if text is not None else "—"), "cells": cells})
        return bodies, {"columns": ["text", *names[1:]], "heads": names}
    field = "items" if kind == "checklist" else "steps"
    raw = part.get(field)
    if not isinstance(raw, list) or not raw:
        return f"a {kind} brings its {field}"
    bodies = []
    for line in raw:
        if isinstance(line, str):
            line = {"text": line}
        if not isinstance(line, dict) or not str(line.get("text", "")).strip():
            return f"each of its {field} has words"
        body: dict[str, Any] = {"text": str(line["text"]).replace("**", "").strip()}
        if isinstance(line.get("when"), str) and line["when"].strip():
            body["when"] = line["when"].strip()
        if kind == "checklist" and isinstance(line.get("group"), str) and line["group"].strip():
            body["group"] = line["group"].strip()
        if kind == "checklist":  # COMPOSITION.md 4: its cost and the layer under it
            body |= need_detail.line_fields(line)
        bodies.append(body)
    return bodies, {}


def keep(
    daemon: Daemon, space_id: str, part: dict[str, Any], read: list[tuple[str, str]]
) -> dict[str, Any] | str:
    """The part's lines kept as the items of its list, and the part tied to them; or why they were not."""
    title = part.get("title")
    if not isinstance(title, str) or not title.strip():
        return "its lines need a title, which names their list"
    found = _lines(part)
    if isinstance(found, str):
        return found
    bodies, config = found
    name = title.strip()
    kept = daemon.records.kinds(space_id)
    if "item" not in kept:
        daemon.records.set_kinds(space_id, {"kinds": [*kept, "item"]})
    before = {i["key"]: i for i in daemon.records.every(space_id, "item") if i["body"].get("list") == name}
    keys: set[str] = set()
    for n, body in enumerate(bodies[:LINES_MAX], 1):
        body = {**body, "list": name, "order": n}
        try:
            key = key_of("item", validate("item", body))
        except ApiError as e:
            return f"line {n}: {e.reason}"
        if key in keys:
            continue  # the same line twice is one line
        keys.add(key)
        prior = before.get(key)
        if prior is not None and prior["body"].get("done") is True:
            body["done"] = True
        chosen = None
        if part.get("kind") == "checklist":  # COMPOSITION.md 4: its layer, and the cost chosen in it, stay
            carried, chosen = need_detail.kept_from(daemon, space_id, key)
            body |= carried
        origin = chosen or need_records.origin_of(daemon, space_id, body, part.get("source"), read)
        done = records.put_as(daemon, space_id, "item", body, finds=frozenset(KINDS), origin=origin)
        if done.refused:
            return done.refused
    for key in before:
        if key not in keys:
            daemon.records.drop(space_id, "item", key)
    out = {k: v for k, v in part.items() if k not in report_parts.LINES}
    out["binding"] = {"kind": "item", "filter": {"list": name}}
    sort = (part.get("config") or {}).get("sort") if isinstance(part.get("config"), dict) else None
    out["config"] = {**config, **({"sort": sort} if sort is not None and config else {})}
    return out


def act(daemon: Daemon, space_id: str, args: dict[str, Any], read: list[tuple[str, str]]) -> Dispatched:
    """`show_blocks` in a need: the lines a part brings are kept first, then the parts go through the door."""
    raw = args.get("blocks")
    if isinstance(raw, str):  # an engine that sends an array as JSON text
        try:
            raw = json.loads(raw)
        except ValueError:
            raw = None
    if not isinstance(raw, list):
        return report_parts.act(daemon, space_id, args)
    parts: list[Any] = []
    refused: list[str] = []
    for part in raw:
        carries = isinstance(part, dict) and part.get("binding") is None
        if carries and any(f in part for f in CARRIES.get(str(part.get("kind")), ())):
            tied = keep(daemon, space_id, part, read)
            if isinstance(tied, str):
                refused.append(f"A {part.get('kind')} part: {tied}.")
                continue
            part = tied
        parts.append(part)
    if not parts:
        return Dispatched(" ".join(refused) + " Nothing was shown.", refused=True)
    done = report_parts.act(daemon, space_id, {"blocks": parts})
    if refused:
        return Dispatched(" ".join(refused) + "\n\n" + done.result, done.events, refused=done.refused)
    return done
