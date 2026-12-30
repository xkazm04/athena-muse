"""A wish about the page itself: her changes to its code become a version of their own, tried by the window
like any other and shown as soon as it opens (`run`). What was told with it stands at once; one Undo takes
both. A wish whose page does not open is put away: the page before it was never gone, and the words come
back."""

from __future__ import annotations

import json
import math
import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.codes import phrase, said
from athena.contracts import OwnSet, PageFinding, PagePromise, PageRecord, PageTheme
from athena.errors import ApiError
from athena.pages import box, edits, runs, versions
from athena.pages import promise as promised
from athena.pages import theme as themes

if TYPE_CHECKING:
    from athena.app import Daemon

#: How the fault begins that a wish made by itself, whatever lay below before.
PUSHED = "Seen before the wish, now only after scrolling: "
UNKNOWN = 1000  # more than any page has
#: What the window finds by using a page (`lumen/pages/frame/checks/use.ts`): none of it hangs on a colour.
USES = {
    *("second", "several", "entries", "later", "leaves", "double", "dead", "focus", "cover"),
    *("typing", "dragging", "idle", "walk"),
}
_REMOVES = re.compile(r"\bathena\.remove\(\s*([\"'`])(\w+)\1")
_SETS = re.compile(r"\bathena\.set\(\s*([\"'`])([\w-]+)\1")
_PUTS = re.compile(r"\bathena\.put\(\s*([\"'`])(\w+)\1\s*,\s*null\b")


@dataclass(frozen=True)
class Changed:
    """The page as it would be, and what its code may read, show and change then."""

    html: str
    promise: PagePromise
    n: int  # the version it was made from
    #: What her answer says the page shows then: {"at": view, "of": "figure" or "record", "id", "name"}.
    shows: list[dict[str, str]] = field(default_factory=list)
    #: The look it wears then: {} the window's, None the one it wears now.
    theme: PageTheme | dict[str, Any] | None = None


def changed(
    text: str, html: str, n: int, promise: PagePromise, own: OwnSet
) -> tuple[Changed | None, list[str]]:
    """The page with the changes in her answer, or why they do not fit; neither where there are none."""
    found = edits.parsed(text)
    if not found:
        return None, []
    if not n:
        return None, ["there is no page of yours yet: give no changes to code"]
    new = edits.applied(html, found)
    if new.bad:
        return None, new.bad
    return Changed(new.html, wider(promise, own, new.html, [e.new for e in found]), n), []


# --- how it looks -----------------------------------------------------------------------------------------

#: The line that makes the letters of a page larger which wears the window's look: its first, written by the
#: program and by nobody else. A look of its own says it itself (`size`) and stands over this.
_LETTERS = re.compile(r'^<style data-letters="([\d.]+)">[^\n]*</style>\n')
#: Two sizes a page with a scene has of its own (`looks/scene/look.css`), as large as they are there.
_SCENE_TYPE = {"ft": "clamp(17px, 1.81vh, 19px)", "sm": "clamp(15px, 1.63vh, 16.5px)"}


def letters(html: str) -> float:
    """How much larger than usual the letters of a page are that wears the window's look."""
    found = _LETTERS.match(html)
    return float(found[1]) if found else 1.0


def with_letters(html: str, size: float) -> str:
    html = _LETTERS.sub("", html)
    if size <= 1:
        return html
    said = [f"--t-say: calc(clamp(34px, 5.4vh, 46px) * {size:g})", f"--hand: {46 * size:.4g}px"]
    said += [f"--{k}: {v * size:.4g}px" for k, v in themes._TYPE.items()]
    said += [f"--{k}: calc({v} * {size:g})" for k, v in _SCENE_TYPE.items()]
    return f'<style data-letters="{size:g}">:root {{ {"; ".join(said)} }}</style>\n{html}'


def _laid(old: Any, new: Any) -> Any:
    """`new` over `old`, field by field; null takes one out."""
    if not (isinstance(old, Mapping) and isinstance(new, Mapping)):
        return new
    out = {**old, **{k: _laid(old.get(k), v) for k, v in new.items()}}
    return {k: v for k, v in out.items() if v is not None}


def dressed(
    answer: Mapping[str, Any], new: Changed | None, now: Changed, worn: PageTheme | None, *, may: bool
) -> tuple[Changed | None, list[str]]:
    """The page with the look in her answer (`theme`: what changes of it, null for the window's), or why it
    cannot be worn. `new`: the page as the rest of the answer changes it, `now`: as it stands; `worn`: its own
    look; `may`: whether pages have any (`page_own_look`)."""
    from athena.pages import write

    if "theme" not in answer:
        return new, []
    given, size = answer["theme"], letters(now.html)
    if not now.n:
        return new, ["there is no page of yours yet: give no `theme`"]
    if given is None:
        if not worn:
            return new, []
        page = new or now  # the colours go, and the letters stay as large as they could be read
        return replace(page, theme={}, html=with_letters(page.html, worn["size"])), []
    if not isinstance(given, Mapping):
        return new, ["`theme` is an object with what changes, or null"]
    if worn is None and set(given) <= {"size"}:
        to = given.get("size", size)
        if isinstance(to, bool) or not isinstance(to, int | float) or not 1 <= to <= themes.SIZE_MAX:
            return new, [f"theme.size: a number from 1 to {themes.SIZE_MAX}"]
        return (replace(new or now, html=with_letters((new or now).html, to)) if to != size else new), []
    if not may:
        return new, ["a look of its own is switched off in Settings: of `theme` only `size` can be given"]
    try:
        look = write.worn(_laid(worn or {"size": size}, given))
    except themes.Unfit as e:
        return new, [f"the look cannot be worn. {e}"]
    if worn and look != worn and not _seen(worn, look):
        return new, [
            "nobody would see what `theme` changes: a ground and a panel hold only little colour, and these"
            " hold it already. Let the accent, `waits`, the ink or the lightness go the same way too"
        ]
    return (replace(new or now, theme=look) if look != worn else new), []


#: So far a colour has to move, in OKLab, before somebody sees that it did.
SEEN = 0.02


def _seen(was: PageTheme, new: PageTheme) -> bool:
    """Whether a look that was changed looks changed, in one of the two lights at least."""
    if any(was[k] != new[k] for k in ("faces", "corners", "weight", "size")):
        return True
    return any(
        math.dist(themes._lab(old[k]), themes._lab(now[k])) >= SEEN
        for old, now in ((themes.bind(was, by), themes.bind(new, by)) for by in ("light", "dark"))
        for k in ("ground", "panel", "ink", "accent", "you", *themes._SORTS)
    )


def wider(promise: PagePromise, own: OwnSet, html: str, news: Iterable[str]) -> PagePromise:
    """The promise with what the changes ask for besides: only what the project keeps, and never less than
    before."""
    text = "\n".join(news)

    def named(key: str, where: str = html) -> bool:
        return re.search(rf"[\"'`]{re.escape(key)}[:\"'`]", where) is not None

    def word(key: str) -> bool:
        return re.search(rf"(?<![\w-]){re.escape(key)}(?![\w-])", text) is not None

    out = cast(PagePromise, json.loads(json.dumps(promise)))
    out["figures"] += [f["key"] for f in own["figures"] if f["key"] not in out["figures"] and named(f["key"])]
    out["lists"] += [x["key"] for x in own["lists"] if x["key"] not in out["lists"] and named(x["key"])]
    reads, changes = out["reads"], out["changes"]

    def may(kind: str, names: Iterable[str]) -> None:
        there = changes.get(kind, [])
        if more := [x for x in dict.fromkeys(names) if x not in there]:
            changes[kind] = [*there, *more]

    for k in own["kinds"]:
        kind, fields = k["key"], [f["key"] for f in k["fields"] if not f.get("retired")]
        if kind not in reads and not named(kind, text):
            continue
        more = [f for f in fields if f not in reads.get(kind, []) and word(f)]
        if more or kind not in reads:
            reads[kind] = [*reads.get(kind, []), *more]
        written = [
            f
            for m in promised._WRITES.finditer(text)
            if m[2] == kind
            for f in promised._written(text, m.end() - 1)
        ]
        may(kind, [f for f in written if f in fields])
        may(kind, ["+" for m in _PUTS.finditer(text) if m[2] == kind])
        may(kind, ["-" for m in _REMOVES.finditer(text) if m[2] == kind])
    values = {v["key"] for v in own["values"]}
    may("value", [m[2] for m in _SETS.finditer(text) if m[2] in values])
    return out


def worse(
    new: Changed,
    own: OwnSet,
    records: Sequence[PageRecord],
    was: tuple[str, OwnSet, PagePromise, Sequence[PageRecord]],
) -> list[str]:
    """What her code would do that it must not, and did not do before."""
    before = counts(promised.check(was[0], was[1], was[2], was[3]))
    found = promised.check(new.html, own, new.promise, records)
    now = counts(found)
    return [f.get("line", "") for f in found if now.get(f["check"], 0) > before.get(f["check"], 0)]


def counts(found: Iterable[PageFinding]) -> dict[str, int]:
    from athena.pages import run

    return run._faults(found)


# --- what the answer says of it ---------------------------------------------------------------------------


def claims(
    answer: Mapping[str, Any], html: str, own: OwnSet, records: Sequence[PageRecord], figures: Sequence[Any]
) -> tuple[list[dict[str, str]], list[str]]:
    """What the answer says the changed page shows and where, one by one, or what in it is no such thing.
    A figure named without its record stands for every record it is known of."""
    from athena.pages import laying

    given = answer.get("shows")
    if not isinstance(given, list):
        return [], [
            "`shows` says what your answer says of the changed page: the figures and records and the view "
            "where they stand; `[]` when it says of none that it is there"
        ]
    names, labels = laying._names(own, records), {f["key"]: f["label"] for f in own["figures"]}
    called = {ref.partition(":")[2]: name for ref, name in names.items()}
    held, out, bad = {f["id"]: f for f in figures}, list[dict[str, str]](), list[str]()

    def put(at: str, of: str, id_: str, name: str) -> None:
        if (one := {"at": at, "of": of, "id": id_, "name": name}) not in out:
            out.append(one)

    for part in given:
        if not isinstance(part, dict):
            bad.append("each part of `shows` is an object with `at`, `figures` and `records`")
            continue
        at = str(part.get("at") or "home")
        if at != "home" and not re.search(rf"(?<![\w-]){re.escape(at.split(':')[0])}(?![\w-])", html):
            bad.append(f'`shows` names the view "{at}", and the page has none')
        for id_ in map(str, part.get("figures") or []):
            key, _, of = id_.partition(":")
            if id_ in held:
                who = called.get(of, of) if of else ""
                put(at, "figure", id_, ": ".join(x for x in (labels.get(key, key), who) if x))
            elif key in labels and not of:
                for f in figures:
                    if f["key"] == key and f.get("value") is not None:
                        who = called.get(f["id"].partition(":")[2], "")
                        put(at, "figure", f["id"], f"{labels[key]}: {who}")
            else:
                bad.append(f"`shows` names the figure {id_}, and there is no such figure")
        for ref in map(str, part.get("records") or []):
            if ref in names:
                put(at, "record", ref, names[ref])
            else:
                bad.append(f"`shows` names {ref}, and there is no such record")
    return out, bad


def missing(body: Mapping[str, Any], found: Iterable[PageFinding]) -> list[dict[str, str]] | None:
    """What the answer said and the trial did not see in that view; None while no trial has looked. A view
    the trial did not open is not held against her."""
    said_ = body.get("wish", {}).get("shows") or []
    line = next((f.get("line", "") for f in found if f["check"] == "shown"), "")
    if not line:
        return None if said_ else []
    seen: dict[str, list[str]] = json.loads(line)
    return [c for c in said_ if c["at"] in seen and f"{c['of']} {c['id']}" not in seen[c["at"]]]


def kept_word(body: Mapping[str, Any], found: list[PageFinding]) -> list[PageFinding]:
    """The findings with whether the page shows what her answer says of it."""
    if not body.get("wish", {}).get("shows"):
        return found
    lost = missing(body, found)
    told: PageFinding = {"check": "promised", "ok": "not_tried" if lost is None else "yes"}
    if lost:
        what = " | ".join(f"{c['id']} ({c['name']}) in {c['at']}" for c in lost)
        told = {
            "check": "promised",
            "ok": "no",
            "line": f"Your answer says it stands there. Add it, and take nothing away for it: {what}",
        }
    return [*(f for f in found if f["check"] != "promised"), told]


def corrected(daemon: Daemon, space_id: str, body: dict[str, Any], found: Sequence[PageFinding]) -> None:
    """She is through, and something she said is still not there: the person is told so, and she knows it."""
    lost = missing(body, found)
    if not lost:
        return
    body["absent"] = list(dict.fromkeys(c["name"] for c in lost))
    held = box.get(daemon, space_id)
    for x in reversed(held.body["talk"]):
        if x["said"] == body["wish"]["words"]:
            x["answer"] += f" (They were told since: this is not on the page: {'; '.join(body['absent'])}.)"
            box.put(daemon, space_id, held)
            break


# --- its way through the run -----------------------------------------------------------------------------


def free(daemon: Daemon, space_id: str) -> None:
    """Whether a wish can begin: not while another one, or a whole new page, is still on its way."""
    now = runs.get(daemon.store, space_id)
    if now is None or now.state != "running":
        return
    if now.body["anew"] or ("wish" in now.body and not now.body["opened"]):
        raise ApiError("space_busy", said("own.say.trying"))


def begin(daemon: Daemon, space_id: str, new: Changed, words: str, line: int) -> int:
    """Keeps the version and gives it to the window to try, inside the caller's transaction. `line`: what was
    told with it, 0 for nothing. What was still being mended goes on with this one."""
    from athena.own import kinds

    free(daemon, space_id)
    old = runs.get(daemon.store, space_id)
    own, records = kinds.of(daemon, space_id), kinds.records(daemon, space_id)
    made = versions.add(
        daemon, space_id, new.html, new.promise, by="athena", asked=words, theme=cast(Any, new.theme)
    )
    stands = _presses(daemon, space_id, new)
    versions.found(
        daemon, space_id, made["n"], [*promised.check(new.html, own, new.promise, records), *stands]
    )
    going = old is not None and old.state == "running"
    if old is not None and "wish" in old.body:
        old.body["wish"]["was"] = None  # one step back is enough
    body = runs.fresh(new.n, new.promise)
    body.update(phase="trying", n=made["n"], ours=[made["n"]])
    if stands:
        body["seen_only"] = made["n"]
    body["scene"] = old.body["scene"] if old else versions.drawings(daemon, space_id, new.n).get("scene", "")
    # a look that is still being chosen for the first page goes on; a wish for another thing brings none
    waits = going and old is not None and old.body.get("theme", {}) is None and new.theme is None
    body["theme"] = None if waits else {}
    body["wish"] = {
        "words": words,
        "line": line,
        "faults": {} if going else _had(versions.version(daemon, space_id, new.n)["found"]),
        "stood": [] if going else _names(versions.version(daemon, space_id, new.n)["found"], "stands"),
        "shows": new.shows,
        "was": [old.state, old.body, old.started, old.ended] if old else None,
    }
    runs.put(daemon.store, space_id, runs.Row("running", body, clock.now_iso()))
    return made["n"]


def _presses(daemon: Daemon, space_id: str, new: Changed) -> list[PageFinding]:
    """What using the page found on the version before, where a wish changes colours and nothing else: the
    code is the same, so it holds still. Empty where anything else changes or where it was not used before."""
    was = versions.version(daemon, space_id, new.n)
    old = was.get("theme")
    if not old or not new.theme or new.promise != was["promise"]:
        return []
    if new.html != versions.html(daemon, space_id, new.n):
        return []
    lights = ("name", "day", "night")
    if any(old.get(k) != new.theme.get(k) for k in {*old, *new.theme} - {*lights}):
        return []
    found = [f for f in was["found"] if f["check"] in USES]
    return found if any(f["check"] == "walk" for f in found) else []


def _had(found: Sequence[PageFinding]) -> dict[str, int]:
    """What the page before had wrong. Whether its overview fits was not looked at once: nobody knows then,
    and the wish is not blamed for it."""
    had = counts(found)
    if not any(f["check"] == "below" and f["ok"] != "not_tried" for f in found):
        had["below"] = UNKNOWN
    return had


def _names(found: Iterable[PageFinding], check: str) -> list[str]:
    line = next((f.get("line", "") for f in found if f["check"] == check), "")
    return line.split(" | ") if line else []


def pushed(body: Mapping[str, Any], found: list[PageFinding]) -> list[PageFinding]:
    """A list that goes on further down is no fault. But what stood in the first view before a wish
    and goes on below it now was pushed there, and is told as such."""
    stood = set(body.get("wish", {}).get("stood", []))
    lost = [name for name in _names(found, "goes") if name in stood]
    if not lost:
        return found
    below = next((f for f in found if f["check"] == "below"), None)
    had = below.get("line", "") if below and below["ok"] == "no" else ""
    names = [name for name in lost if name not in had]
    if not names:
        return found
    line = " | ".join([had or PUSHED + names.pop(0), *names])
    told: PageFinding = {"check": "below", "ok": "no", "line": line}
    return [*(f for f in found if f["check"] != "below"), told]


def left(body: Mapping[str, Any], found: Sequence[PageFinding]) -> dict[str, int]:
    """What a run still has to mend: of a wish only what the page before it did not have. What the wish itself
    pushed out of the first view is mended however much lay below before."""
    faults = counts(found)
    if "wish" not in body:
        return faults
    had = body["wish"]["faults"]
    mine = {f["check"] for f in found if f["ok"] == "no" and f.get("line", "").startswith(PUSHED)}
    return {check: n for check, n in faults.items() if check in mine or n > had.get(check, 0)}


def given_up(daemon: Daemon, space_id: str, now: runs.Row) -> bool:
    """The page of a wish does not open. The run before it stands again, and the words go back to the box."""
    wish = now.body.get("wish")
    if wish is None:
        return False
    for n in now.body["ours"]:
        versions.drop(daemon, space_id, n)
    held = box.get(daemon, space_id)
    why = phrase("pages.run.wish_kept" if wish["line"] else "pages.run.wish")
    held.body["back"] = {
        "id": now.body["id"],
        "words": wish["words"],
        "why": why,
        "day": clock.now_iso()[:10],
    }
    box.put(daemon, space_id, held)
    if wish["was"]:
        now.state, now.body, now.started, now.ended = wish["was"]
    else:
        del now.body["wish"]
        now.state, now.ended = "done", clock.now_iso()
    return True


def used(daemon: Daemon, space_id: str, body: dict[str, Any]) -> None:
    """A version of the wish took the place: its line and the one of what was told with it go back together,
    and a mend of it goes back with both."""
    wish, line = body.get("wish"), body["line"]
    if wish is None or not line:
        return

    def ties(n: int, to: int) -> None:
        daemon.store.run(
            "UPDATE page_changes SET of = ? WHERE space_id = ? AND n = ?", (json.dumps([to]), space_id, n)
        )

    if not wish["line"]:
        wish["line"] = line
        return
    ties(line, wish["line"])
    if not wish.get("tied"):
        ties(wish["line"], line)
        wish["tied"] = True


def undone(daemon: Daemon, space_id: str, lines: set[int]) -> None:
    """The person took back what they had wished before its page was there: it comes no more."""
    now = runs.get(daemon.store, space_id)
    wish = now.body.get("wish") if now else None
    if now is None or not wish or wish["line"] not in lines or wish.get("tied"):
        return
    page = versions.used(daemon, space_id)
    if page is None or page["n"] in now.body["ours"]:
        return
    for n in now.body["ours"]:
        versions.drop(daemon, space_id, n)
    now.body["ready"] = None
    now.state, now.ended = "done", clock.now_iso()
    runs.put(daemon.store, space_id, now)
