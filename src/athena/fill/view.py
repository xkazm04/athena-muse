"""Where the filling of a page stands, as the window shows it."""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import phrase
from athena.contracts import Fill, FillAsk, FillSure, OwnSet, PageRecord, Phrase
from athena.fill import relied, shape, state
from athena.fill import talk as talks
from athena.fill.putting import name_of, of_talk
from athena.fill.state import Waits
from athena.own import kinds, past
from athena.usage.params import Params

if TYPE_CHECKING:
    from athena.app import Daemon


def view(daemon: Daemon, space_id: str, *, runs: bool) -> Fill:
    """Where filling the page stands, part by part: how much was said, read and drafted, what she asks first,
    and what only the person can say is so. `runs`: whether it is at work now."""
    with daemon.store.still():
        now = state.get(daemon.store, space_id)
        own, there = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
        files = {f["id"]: f["name"] for f in daemon.files.list(space_id)}
    how = now.state if now else "done"
    why: Phrase | None = now.body.get("failed") if now else None
    if now and now.undone:
        how, why = "undone", None
    elif how == "running" and not runs:
        how, why = "stopped", phrase("fill.stopped.closed")
    out: Fill = {
        "space_id": space_id,
        "state": cast(Any, how),
        "parts": _parts(own, there, how, why),
        "asks": [] if how == "undone" else asks(daemon, own, there),
        "started": now.started if now else "",
    }
    if now is None:
        return out
    if how != "undone":
        sure = _sure(own, there, now.body["sure"], files)
        places = [s["at"] for r in there for s in r.get("sources", {}).values() if of_talk(s)]
        places += [s["at"] for s in sure if s["origin"] == "person" and "at" in s]
        if sure:
            out["sure"] = sure
        if said := talks.said(talks.lines(now.body["talk"]), places):
            out["said"] = said
        if why is None and set(now.body["cut"]) & set(files):
            why = phrase("fill.cut", n=len(set(now.body["cut"]) & set(files)))
    if why is not None:
        out["reason_code"] = why
    if now.change is not None:
        out["change"] = now.change
    if now.ended:
        out["ended"] = now.ended
    if now.body.get("cost_usd"):
        out["cost_usd"] = round(now.body["cost_usd"], 4)
    if now.body.get("simulated"):
        out["simulated"] = True
    return out


def _parts(own: OwnSet, there: list[PageRecord], how: str, why: Phrase | None) -> list[Any]:
    """Each kind with what it holds; one that holds nothing says so in a sentence."""
    out = []
    for kind in [*(["value"] if own["values"] else []), *shape.kinds(own)]:
        mine = [r for r in there if r["kind"] == kind]
        drafts = sum(bool(r.get("guessed")) for r in mine)
        read = sum(any(_file(s) for s in (r["source"], *r.get("sources", {}).values())) for r in mine)
        part: dict[str, Any] = {"kind": kind, "lines": len(mine), "assumed": drafts}
        if read:
            part["read"] = read
        if mine:
            whole = any(len(r.get("guessed", [])) < len(r["fields"]) for r in mine)
            part["state"] = "filled" if whole else "drafted"
        elif how == "running":
            part["state"] = "working"
        elif how == "stopped":
            part["state"] = "failed" if why and why["code"] != "fill.stopped.closed" else "stopped"
        else:
            part.update(state="ask", reason_code=phrase("fill.part.none"))
        out.append(part)
    return out


def _file(source: Mapping[str, Any]) -> bool:
    return str(source["origin"]).startswith("file:")


def _sure(
    own: OwnSet, there: list[PageRecord], waits: list[Waits], files: Mapping[str, str]
) -> list[FillSure]:
    """What still waits for their word: it goes when they have answered it, in whatever way, or the file or
    the record is gone."""
    by = {name_of(r): r for r in there}
    out: list[FillSure] = []
    for s in waits:
        kind, _, key = s["record"].partition(":")
        spec = shape.fields(own, kind, key).get(s["field"])
        r = by.get(s["record"])
        if spec is None or (s["origin"].startswith("file:") and s["origin"][5:] not in files):
            continue
        now = r["fields"].get(s["field"]) if r else None
        if (
            (r is None and kind != "value")
            or relied.same(now, s["says"])
            or (r is not None and r.get("asked"))
        ):
            continue
        if s["why"] == "relied" and not shape.empty(now) and now != relied.neutral(spec):
            continue
        name = shape.named(own, kind, key, r["fields"] if r else {})
        one = cast(FillSure, {**s, "name": name, "label": str(spec["label"])})
        if not shape.empty(now) and now != relied.neutral(spec):
            one["now"] = now
        if s["origin"].startswith("file:"):
            one["file"] = files[s["origin"][5:]]
        out.append(one)
    return out


def asks(daemon: Daemon, own: OwnSet, there: list[PageRecord]) -> list[FillAsk]:
    """The first values without which a signed figure is not known, in the order the figures stand."""
    from athena.own import figures, uses

    most = int(Params(daemon.settings).number("fill_asks_at_once"))
    told_ = {r["key"] for r in there if r["kind"] == "value" and not shape.empty(r["fields"].get("value"))}
    open_ = {v["key"]: v for v in own["values"] if v["key"] not in told_}
    if not open_ or not most:
        return []
    by = {f["key"]: f for f in own["figures"]}

    def behind(key: str, seen: set[str]) -> set[str]:
        if key in seen or key not in by:
            return seen
        seen.add(key)
        for word in _words(by[key]["rule"]):
            behind(word, seen)
        return seen

    out: dict[str, FillAsk] = {}
    for f in figures.figures(own, there, past.day_of(clock.now_iso())):
        if "value" in f:
            continue
        some = [by[k] for k in by if k in behind(f["key"], set())]
        for key in uses.values({**own, "figures": some, "lists": []}):
            if key in open_:
                out[key] = {"value": key, "label": open_[key]["label"], "by": ["type", "file"]}
    return list(out.values())[:most]


def _words(rule: Any) -> list[str]:
    if isinstance(rule, str):
        return [rule]
    inner = rule.values() if isinstance(rule, dict) else rule if isinstance(rule, list) else []
    return [w for x in inner for w in _words(x)]
