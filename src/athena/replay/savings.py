"""What a reused report layout saves: three ways of keeping a project's report, replayed over the record
changes the project has recorded.

- `every`: compose the layout at each change;
- `reuse`: compose only when the layout's inputs changed (a kind gained its first record; the name, brief,
  kinds kept and pins are taken as they are now), else keep the last layout and recompute its values;
- `fixed`: never compose; the default layout, its values recomputed.

Nothing is composed and no engine is called: the replay is simulated and says so. For each change an arm
composes at, the input tokens are est. from the size of the prompt the composer would have been sent
then (the spend guard's estimate) and the output tokens from the size of the layout it last answered.
The time to a usable view is the render, measured on this run over the records as they are now, plus,
where the view waits on a composition, the median time of the project's past compositions, measured on
the ledger's tagged rows. When no composition has been timed, an arm that composes has no time figure.

The ledger's layout markers also show what was spent before: the compositions made over the same layout
inputs as the one before them, which a reused layout would have spared, and their recorded tokens.
"""

from __future__ import annotations

import json
import math
import statistics
import time
from typing import TYPE_CHECKING

from athena.contracts import SAVINGS_MAX, RecordKind, ReportSavings, SavingsArm, SavingsArmName
from athena.report import compose
from athena.spend import CHARS_PER_TOKEN, prompt_tokens

if TYPE_CHECKING:
    from athena.app import Daemon

RENDERS = 3  # renders timed for the median
ARMS: tuple[SavingsArmName, ...] = ("every", "reuse", "fixed")


def _changes(
    daemon: Daemon, space_id: str, kinds: list[RecordKind]
) -> tuple[dict[str, int], list[tuple[str, dict[str, int]]]]:
    """(the counts before the window, each change in it as (when, counts after it)): every revision of
    a kind the project keeps, oldest first; the window is the newest SAVINGS_MAX. Reads no more of the
    history than the window (ADR 0063): its rows, the keys each kind held before it, counted by the
    database, and which of the window's keys it had seen already."""
    before: dict[str, int] = dict.fromkeys(kinds, 0)
    if not kinds:
        return before, []
    marks = ",".join("?" * len(kinds))
    newest = daemon.store.query(
        f"SELECT rowid AS n, kind, key, created FROM records WHERE space_id = ? AND kind IN ({marks}) "
        "ORDER BY created DESC, rowid DESC LIMIT ?",
        (space_id, *kinds, SAVINGS_MAX),
    )
    if not newest:
        return before, []
    rows = list(reversed(newest))
    first = rows[0]
    earlier = f"space_id = ? AND kind IN ({marks}) AND (created < ? OR (created = ? AND rowid < ?))"
    at = (space_id, *kinds, first["created"], first["created"], first["n"])
    for row in daemon.store.query(
        f"SELECT kind, COUNT(DISTINCT key) AS held FROM records WHERE {earlier} GROUP BY kind", at
    ):
        before[row["kind"]] = int(row["held"])
    keys = sorted({r["key"] for r in rows})
    among = ",".join("?" * len(keys))
    seen = {
        (r["kind"], r["key"])
        for r in daemon.store.query(
            f"SELECT DISTINCT kind, key FROM records WHERE {earlier} AND key IN ({among})", (*at, *keys)
        )
    }
    counts = dict(before)
    window: list[tuple[str, dict[str, int]]] = []
    for row in rows:
        if (row["kind"], row["key"]) not in seen:
            seen.add((row["kind"], row["key"]))
            counts[row["kind"]] += 1
        window.append((row["created"], dict(counts)))
    return before, window


def _render_ms(daemon: Daemon, space_id: str) -> int:
    timed = []
    for _ in range(RENDERS):
        started = time.perf_counter()
        compose.view(daemon, space_id)
        timed.append((time.perf_counter() - started) * 1000)
    return max(1, round(statistics.median(timed)))


def _past(daemon: Daemon, space_id: str) -> tuple[int | None, int, int, int | None]:
    """(median ms of past compositions, how many, how many repeated the inputs before, their tokens)."""
    rows = daemon.store.query(
        "SELECT latency_ms, input_tokens, output_tokens, tag FROM ledger WHERE space_id = ? AND surface = "
        "'report' AND ok = 1 AND tag LIKE 'layout:%' ORDER BY id",
        (space_id,),
    )
    repeats, tokens, counted, last = 0, 0, False, None
    for row in rows:
        key = str(row["tag"]).rsplit(":", 1)[-1]
        if key == last:
            repeats += 1
            if row["input_tokens"] is not None:
                tokens += int(row["input_tokens"]) + int(row["output_tokens"] or 0)
                counted = True
        last = key
    p50 = int(statistics.median_low([r["latency_ms"] for r in rows])) if rows else None
    return p50, len(rows), repeats, tokens if counted else None


def savings(daemon: Daemon, space_id: str) -> ReportSavings:
    kinds = compose.kinds_of(daemon, space_id)
    space = daemon.spaces.get(space_id)
    name, brief = space["name"], space["brief"]
    pins = compose.pins_of(daemon, space_id)
    spec, default, _ = compose.current(daemon, space_id, kinds)
    answered = math.ceil(len(json.dumps(spec, ensure_ascii=False)) / CHARS_PER_TOKEN)
    before, window = _changes(daemon, space_id, kinds)
    render_ms = _render_ms(daemon, space_id)
    compose_ms, composed, repeats, repeat_tokens = _past(daemon, space_id)

    tally: dict[SavingsArmName, SavingsArm] = {
        arm: {"arm": arm, "compositions": 0, "input_tokens": 0, "output_tokens": 0, "waits": 0}
        for arm in ARMS
    }
    waited: dict[SavingsArmName, list[bool]] = {arm: [] for arm in ARMS}
    shapes = 0
    last_key = compose.layout_key(name, brief, kinds, before, pins)
    for _, counts in window:
        key = compose.layout_key(name, brief, kinds, counts, pins)
        moved = key != last_key
        shapes += moved
        last_key = key
        asked = prompt_tokens(compose.prompt_for(name, brief, kinds, counts, spec, default, pins), [])
        for arm in ARMS:
            composes = arm == "every" or (arm == "reuse" and moved)
            waited[arm].append(composes)
            if composes:
                t = tally[arm]
                t["compositions"] += 1
                t["input_tokens"] += asked
                t["output_tokens"] += answered
                t["waits"] += 1

    arms: list[SavingsArm] = []
    for arm in ARMS:
        out = tally[arm]
        if window and (compose_ms is not None or not any(waited[arm])):
            times = [render_ms + (compose_ms or 0) * w for w in waited[arm]]
            out["to_view_p50_ms"] = int(statistics.median_low(times))
            out["to_view_total_ms"] = sum(times)
        arms.append(out)

    found: ReportSavings = {
        "space_id": space_id,
        "simulated": True,
        "tokens_estimated": True,
        "changes": len(window),
        "shapes": shapes,
        "render_ms": render_ms,
        "past_compositions": composed,
        "past_repeats": repeats,
        "arms": arms,
    }
    if window:
        found["first"], found["last"] = window[0][0], window[-1][0]
    if compose_ms is not None:
        found["compose_ms"] = compose_ms
    if repeat_tokens is not None:
        found["past_repeat_tokens"] = repeat_tokens
    return found


def report(found: ReportSavings) -> str:
    """The figures in plain lines, each with how it was measured."""
    lines = [
        f"Report layout savings (simulated: nothing was composed) over {found['changes']} record changes"
        + (f", {found['first'][:10]} to {found['last'][:10]}" if "first" in found and "last" in found else "")
        + f"; {found['shapes']} moved the layout's inputs.",
        f"Render {found['render_ms']} ms (measured on this run); composition "
        + (
            f"{found['compose_ms']} ms (median of {found['past_compositions']} past, measured)"
            if "compose_ms" in found
            else "not timed yet (no past composition on the ledger)"
        ),
    ]
    for arm in found["arms"]:
        view = (
            f"time to a usable view p50 {arm['to_view_p50_ms']} ms, total {arm['to_view_total_ms']} ms"
            if "to_view_p50_ms" in arm
            else "time to a usable view unknown"
        )
        lines.append(
            f"  {arm['arm']:<6} {arm['compositions']} compositions, ~{arm['input_tokens']} in + "
            f"~{arm['output_tokens']} out tokens (est.), {arm['waits']} waits, {view}"
        )
    if found["past_compositions"]:
        spent = f", {found['past_repeat_tokens']} tokens recorded" if "past_repeat_tokens" in found else ""
        lines.append(
            f"Before: {found['past_repeats']} of {found['past_compositions']} compositions repeated the "
            f"layout inputs of the one before{spent}."
        )
    return "\n".join(lines)
