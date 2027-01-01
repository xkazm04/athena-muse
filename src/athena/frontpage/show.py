"""The page put into its frame (ADR 0240): a few lines of ours, its data as text that cannot end its element,
then the page as it was sent, behind the headers every page in the app is shut in by (`pages.compose`, ADR
0170). And what the window is told about it.

It is the same frame as that of a page Athena wrote, and it may do less: it writes no record, and a press in
it opens one of the app's own places (`leads`), nothing else."""

from __future__ import annotations

import json
import re
from functools import cache
from hashlib import sha256
from importlib import resources
from typing import TYPE_CHECKING, Any, Literal

from athena import clock
from athena.codes import said
from athena.contracts import (
    FrontKind,
    FrontLeads,
    FrontShowBody,
    FrontStamp,
    FrontTicket,
    FrontView,
)
from athena.errors import ApiError
from athena.frontpage import reading, store
from athena.frontpage.reading import Found
from athena.frontpage.store import Page
from athena.openwork import store as roadmaps
from athena.openwork.reader import redact_long, without_home
from athena.pages import compose
from athena.pages.show import lay

if TYPE_CHECKING:
    from athena.app import Daemon

#: The runs a page is told of: all that work or wait, and the newest others up to so many together.
RUNS_MAX = 300
#: The files left out that the window names.
LEFT_MAX = 20
#: The signs that could end or open something in the element the data stands in. JSON has them in words only.
_SIGNS = (("<", "\\u003c"), (">", "\\u003e"), ("&", "\\u0026"))
_WHOLE = re.compile(r"[\w-]{1,80}")


@cache
def _bridge() -> str:
    text = resources.files("athena").joinpath("frontpage", "bridge.js").read_text(encoding="utf-8")
    return text.replace("\r\n", "\n")


# --- what a page is given ----------------------------------------------------------------------------------


def _words(text: str) -> str:
    """What somebody wrote of a run or a goal, without a key and without the person's own folder."""
    return without_home(redact_long(text))


def _runs(daemon: Daemon, space_id: str, titles: dict[str, str]) -> list[dict[str, Any]]:
    """What agents did here, the newest first. What another computer of the person's made is not among them:
    its signature is over there."""

    def words(text: Any) -> str | None:
        return _words(text) if isinstance(text, str) and text else None

    out: list[dict[str, Any]] = []
    for run in daemon.runs.view(space_id)["runs"]:
        code = run.get("waits_code") or run.get("reason_code")
        if len(out) >= RUNS_MAX and run["status"] not in ("running", "review"):
            continue
        out.append(
            {
                "id": run["id"],
                "goal": run["goal"],
                "title": _words(run.get("title") or titles.get(run["goal"], "")),
                "status": run["status"],
                "started": run["started"],
                "ended": run.get("ended"),
                "objections": [words(one) for one in run.get("objections", [])],
                "held_together": words(run.get("held_together")),
                # why it waits, or why it came to nothing
                "waits": words(run.get("waits") or run.get("reason")),
                "waits_code": code["code"] if code else None,
                "needs_you": run.get("needs_you", False),
                "summary": words(run.get("summary")),
            }
        )
    return out


def _told(daemon: Daemon, space_id: str, found: Found) -> tuple[str, str]:
    """The data of the page as JSON text, without the moment it was read, and the word for what it says."""
    road = roadmaps.roadmap(daemon, space_id)
    # one she wrote herself says so, and names the run it is to mend
    told_of = ("id", "title", "done_when", "status", "priority", "mends", "by_her")
    listed: list[dict[str, Any]] = [dict(g) for g in road["goals"] if g["status"] != "dropped"]
    goals = [
        {k: goal[k] for k in told_of if k in goal} | {k: _words(goal[k]) for k in ("title", "done_when")}
        for goal in listed
    ]
    rest = {
        "project": {"name": daemon.spaces.get(space_id)["name"]},
        "commit": {"id": found.commit[:12], "waiting": found.waiting},
        "runs": _runs(daemon, space_id, {g["id"]: g["title"] for g in road["goals"]}),
        "goals": goals,
        "priorities": [{"id": p["id"], "title": _words(p["title"])} for p in road["priorities"]],
        "left_out": [{"path": one.path, "why": one.why.text} for one in found.left],
    }
    files = ",".join(f"{json.dumps(path)}:{text}" for path, text in found.files.items())
    told = f'"files":{{{files}}},{json.dumps(rest)[1:-1]}'
    for sign, instead in _SIGNS:
        told = told.replace(sign, instead)
    return told, sha256(told.encode()).hexdigest()[:24]


def element(told: str) -> str:
    """What stands in `<script type="application/json" id="data">`."""
    return f'{{"as_of":{json.dumps(clock.now_iso())},{told}}}'


# --- the frame ---------------------------------------------------------------------------------------------


def whole(
    html: str, data: str, *, look: Literal["dark", "light"], calm: bool = False
) -> tuple[bytes, dict[str, str]]:
    """The document and its headers, for the shell alone to load. Ours comes first and the page follows as it
    is: a browser reads its own head and body on into the ones that are open, and takes the first element with
    a name, so data that stands in the page itself is never what its script finds."""
    light = "light" if look == "light" else "dark"
    # its bars and fields in the light of the window, until the page says another way
    sheet = ":root{color-scheme:dark}:root[data-theme=light]{color-scheme:light}"
    if calm:
        still = "animation-duration:0s!important;transition-duration:0s!important"
        sheet += f"*,*::before,*::after{{{still}}}"
    ours = _bridge()
    head = (
        f'<!doctype html><html data-theme="{light}"><head><meta charset="utf-8">'
        f"<script>{ours}</script><style>{sheet}</style>"
        f'<script type="application/json" id="data">{data}</script>\n'
    )
    headers = {
        **compose.SHUT,
        "Content-Security-Policy": compose.policy([ours, *compose.scripts_of(html)]),
    }
    return (head + html).encode(), headers


def _given(daemon: Daemon, space_id: str) -> tuple[Page, Found, str, str]:
    """The page that stands, and what the project holds for it now."""
    page = store.standing(daemon, space_id)
    if page is None:
        raise ApiError("unknown_ref", said("front.none"))
    found = reading.look(daemon, space_id, page.wanted)
    return page, found, *_told(daemon, space_id, found)


def ticket(daemon: Daemon, space_id: str, body: FrontShowBody) -> FrontTicket:
    """One look at the page that stands, with what the project holds now."""
    page, found, told, stamp = _given(daemon, space_id)
    document = whole(page.html, element(told), look=body["look"], calm="calm" in body)
    out: FrontTicket = {
        "ticket": lay(daemon, *document), "n": page.n, "stamp": stamp, "files": len(found.files),
    }  # fmt: skip
    if found.left:
        out["left_out"] = [
            {"path": one.path, "why": one.why.text, "why_code": one.why.code} for one in found.left[:LEFT_MAX]
        ]
        if len(found.left) > LEFT_MAX:
            out["left_out_n"] = len(found.left)
    if found.problem is not None:
        out["problem"], out["problem_code"] = found.problem.text, found.problem.code
    return out


def now(daemon: Daemon, space_id: str) -> FrontStamp:
    """Whether the page would be given something else by now: asked when something of the project changed, or
    the person came back to the window, and never by a clock."""
    page, _, _, stamp = _given(daemon, space_id)
    return {"n": page.n, "stamp": stamp}


def view(daemon: Daemon, space_id: str) -> FrontView:
    """Which page stands, without a look into the folder: it is asked of every project that is opened."""
    daemon.spaces.get(space_id)  # unknown_ref for one that is not there
    out: FrontView = {"space_id": space_id, "first": store.first(daemon, space_id)}
    page, (before, taken_off) = store.standing(daemon, space_id), store.around(daemon, space_id)
    if page is not None:
        out["version"] = page.wire()
        if before is not None:
            out["before"] = before
    elif taken_off is not None:
        out["taken_off"] = taken_off
    return out


# --- where a press leads -----------------------------------------------------------------------------------


def leads(daemon: Daemon, space_id: str, kind: FrontKind, ref: str) -> FrontLeads:
    """The place in the app a press on the page opens: what the person could open by hand, in this project
    alone. Nothing is done by asking, and an id of another project is as unknown as one that never was."""
    daemon.spaces.get(space_id)
    nothing = ApiError("unknown_ref", said("front.leads.none"))
    if kind == "work":
        return {"kind": "work", "id": ""}
    if _WHOLE.fullmatch(ref) is None:
        raise nothing
    if kind == "goal":
        if any(
            g["id"] == ref and g["status"] != "dropped" for g in roadmaps.roadmap(daemon, space_id)["goals"]
        ):
            return {"kind": "goal", "id": ref}
        raise nothing
    run = next((r for r in daemon.runs.view(space_id)["runs"] if r["id"] == ref), None)
    if run is None:
        raise nothing
    card = run.get("card")
    if run["status"] == "review" and card and not run.get("merging") and _waits(daemon, card):
        return {"kind": "card", "id": card}
    return {"kind": "run", "id": ref}


def _waits(daemon: Daemon, card: str) -> bool:
    try:
        return daemon.gate.get(card)["state"] == "waiting"
    except ApiError:
        return False
