"""What code finds in a folder she looks after (ADR 0191): the series among its names (`series`), its parts
and when each was touched last, and the open items and days its own documents name, each with the document it
stands in. It opens no more than the reader already may (`openwork/reader.py`), asks no model and guesses
nothing.

It is read during the look and when a folder is looked at again, and kept in `many_inventory`, which goes with
the project and stays out of the export. A project's row holds only what is worth a line on its own place."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Sequence
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any

from athena.clock import now_iso
from athena.many import days, series
from athena.openwork import facts, reader

if TYPE_CHECKING:
    from athena.app import Daemon

Body = dict[str, Any]

OPEN_MAX = 8
DATES_MAX = 8
PARTS_MAX = 8
PART_LEAST = 3  # files that make a folder inside a part of its own
WORDS = 100
#: On its own place: so many lines at most, a day that comes in so many days, and the last one of a series
#: that has so many members and is so much of all there is.
NOTES_MAX = 2
SOON_DAYS = 30
LAST_LEAST = 5
LAST_SHARE = 0.5

_WORD = "|".join(sorted((re.escape(w) for w in series.MONTHS if len(w) > 3), key=len, reverse=True))
_WRITTEN = re.compile(
    r"(?<![\d.\-/])(?:(?P<y>20\d\d)-(?P<m>\d\d)-(?P<d>\d\d)"
    r"|(?P<d2>\d{1,2})\. ?(?P<m2>\d{1,2})\. ?(?P<y2>20\d\d)"
    rf"|(?P<d3>\d{{1,2}})\.? (?P<w3>{_WORD}),? (?P<y3>20\d\d)"
    rf"|(?P<w4>{_WORD}) (?P<d4>\d{{1,2}})(?:st|nd|rd|th)?,? (?P<y4>20\d\d))(?![\d\-/])"
)


def _dates(docs: reader.Repo, shown: Any) -> list[Body]:
    """The days its documents write out with their year, each with the line it stands in. A day with no year,
    and one that reads as two ("03/04/2026"), is left alone; what is ticked or lies in a block of code is
    too."""
    out: list[Body] = []
    for doc in [*docs.of("readme"), *docs.of("docs"), *docs.of("plan")]:
        fenced = False
        for n, line in enumerate(doc.text.splitlines(), 1):
            if line.lstrip().startswith(("```", "~~~")):
                fenced = not fenced
            if fenced or re.match(r"\s*[-*+] \[[xX]\]", line):
                continue
            for m in _WRITTEN.finditer(series.fold(line)):
                g = m.groupdict()
                month = g["m"] or g["m2"] or series.MONTHS[g["w3"] or g["w4"]]
                try:
                    at = date(
                        int(g["y"] or g["y2"] or g["y3"] or g["y4"]),
                        int(month),
                        int(g["d"] or g["d2"] or g["d3"] or g["d4"]),
                    )
                except ValueError:
                    continue
                words = re.sub(r"^(?:#+|[-*+]|\d+[.)])\s+(?:\[ \]\s*)?", "", facts.plain(line))
                out.append(
                    {"day": at.isoformat(), "text": shown(words, WORDS), "source": doc.path, "line": n}
                )
    return out


def _parts(items: Sequence[series.Item], shown: Any) -> list[Body]:
    """The folders right inside it, with their files and the day one was touched last, the longest still
    first."""
    by: dict[str, list[float]] = {}
    for item in items:
        head, inside, _ = item.path.partition("/")
        if inside and not item.folder and not item.loose:
            by.setdefault(head, []).append(item.day)
    out = [
        {"name": shown(name, series.NAME_CHARS), "n": len(at), "last": days.day_of(max(at)).isoformat()}
        for name, at in by.items()
        if len(at) >= PART_LEAST
    ]
    return sorted(out, key=lambda p: str(p["last"]))[:PARTS_MAX]


def of(items: Sequence[series.Item], whole: bool, docs: reader.Repo, now: float, *, software: bool) -> Body:
    """The inventory of one folder. Of software the names of the files are a program's order, not a person's:
    only what its documents say is kept."""
    from athena.many.look import shown

    today = days.day_of(now)
    out: Body = {"n": sum(not i.folder and not i.loose for i in items)}
    if not software:
        out["series"] = series.found(items, now, whole, shown)
        out["parts"] = _parts(items, shown)
    out["open"] = [
        {"text": shown(i["text"], WORDS), "source": i["source"]} for i in facts.open_items(docs, OPEN_MAX)
    ]
    near = sorted(_dates(docs, shown), key=lambda d: abs((date.fromisoformat(d["day"]) - today).days))
    out["dates"] = sorted(near[:DATES_MAX], key=lambda d: str(d["day"]))
    return {k: v for k, v in out.items() if v}


def added(all_: Iterable[Body]) -> Body:
    """The inventory of a project that lies in several folders."""
    most = {"series": series.SERIES_MAX, "parts": PARTS_MAX, "open": OPEN_MAX, "dates": DATES_MAX}
    rows = list(all_)
    out: Body = {k: v for k, n in most.items() if (v := [x for r in rows for x in r.get(k, ())][:n])}
    if n := sum(r.get("n", 0) for r in rows):
        out["n"] = n
    return out


def notes(body: Body, now: float, group: str) -> list[Body]:
    """What is worth a line on the project's own place, the most telling first. Of one that is finished
    nothing is missed any more."""
    today = days.day_of(now)
    soon = (today + timedelta(days=SOON_DAYS)).isoformat()
    out: list[Body] = []
    rows = body.get("series", [])
    if group != "done":
        for s in rows:
            if gone := [*s.get("gaps", ()), *s.get("due", ())]:
                more = {"folders": True} if s.get("folders") else {}
                out.append({"kind": "gap", "name": s["name"], "unit": s["unit"], "of": gone, **more})
        for d in body.get("dates", ()):
            if today.isoformat() <= d["day"] <= soon:
                out.append({"kind": "day", "name": d["text"], "of": [d["day"]], "source": d["source"]})
                break
    for s in rows:
        if s.get("still") and group != "done":
            out.append(
                {"kind": "still", "name": s["name"], "unit": s["unit"], "of": s["still"], "since": s["since"]}
            )
        # after "no file for November" the last one says itself
        if (
            s["unit"] != "day"
            and not s.get("due")
            and s["n"] >= LAST_LEAST
            and s["n"] >= LAST_SHARE * body.get("n", 0)
        ):
            out.append(
                {"kind": "last", "name": s["name"], "unit": s["unit"], "of": [s["last"]], "since": s["day"]}
            )
    return out[:NOTES_MAX]


def lines(body: Body) -> list[str]:
    """All of it in words, for the talk."""
    out: list[str] = []
    for s in body.get("series", ()):
        said = f"files named {f'{s["name"]} {s["first"]}'.strip()} to {s['last']}: {s['n']} of them"
        said += f", the last one changed {s['day']}"
        if s.get("every"):
            said += f", one about every {s['every']} days"
        if gone := s.get("gaps"):
            said += f"; no file named {', '.join(gone)}"
        if gone := s.get("due"):
            said += f"; none yet for {', '.join(gone)}, which by the others would be there by now"
        if s.get("still"):
            said += f"; {', '.join(s['still'])} not changed since {s['since']}, while others were"
        out.append(said)
    if parts := body.get("parts"):
        out.append(
            "its folders: " + ", ".join(f"{p['name']} ({p['n']} files, last {p['last']})" for p in parts)
        )
    out += [f"on its list: {o['text']} ({o['source']})" for o in body.get("open", ())]
    out += [
        f"its documents name {d['day']}: {d['text']} ({d['source']}, line {d['line']})"
        for d in body.get("dates", ())
    ]
    return out


# --- kept -----------------------------------------------------------------------------------------------


def keep(daemon: Daemon, space_id: str, body: Body) -> bool:
    """Puts it in place of the old one; False when it is the same or the project is gone."""
    said = json.dumps(body, ensure_ascii=False)
    with daemon.store.tx() as db:
        if db.execute("SELECT 1 FROM many_projects WHERE space_id = ?", (space_id,)).fetchone() is None:
            return False
        was = db.execute("SELECT body FROM many_inventory WHERE space_id = ?", (space_id,)).fetchone()
        if was is not None and was["body"] == said:
            return False
        db.execute(
            "INSERT INTO many_inventory(space_id, body, updated) VALUES (?, ?, ?)"
            " ON CONFLICT(space_id) DO UPDATE SET body = excluded.body, updated = excluded.updated",
            (space_id, said, now_iso()),
        )
    return True


def every(daemon: Daemon) -> dict[str, Body]:
    return {r["space_id"]: json.loads(r["body"]) for r in daemon.store.query("SELECT * FROM many_inventory")}
