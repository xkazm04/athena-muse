"""The page a project added from a folder has of its own, for a connected app that may bring one (ADR 0240):
it puts a page, reads which one stands, and has an earlier one stand again.

Like the other project tools these are ticked by name and signed once, on the link's card; each change leaves
a receipt with the app's name, and the window shows which app a page is from, with the way back beside it. An
app is told which files its page is given and which not, and why. What is in them it is never told here."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from athena.contracts import FrontVersion
from athena.errors import ApiError
from athena.frontpage import declared, reading, store
from athena.links import offer
from athena.links.projects import receipt
from athena.links.store import Held

if TYPE_CHECKING:
    from athena.app import Daemon

#: What a page may hold and will not get: said to who sends it, since the closed frame refuses it in silence.
_MARKUP_NOTES = (
    (
        r"<[a-z][^<>]*\son[a-z]{3,}\s*=",
        "An attribute such as onclick does not run: add the listener in the script",
    ),
    (r"<script\b[^<>]*\ssrc\s*=", "A script with src is not loaded: put its code into the page"),
    (
        r"<(?:link|iframe|object|embed|base|form)\b",
        "link, iframe, object, embed, base and form do nothing here",
    ),
    (
        r"""(?:src|href)\s*=\s*["']?\s*(?:https?:)?//""",
        "Nothing is loaded from an address, and no link is followed",
    ),
    (
        r"url\(\s*[\"']?\s*(?:https?:)?//",
        "A style loads nothing from an address: use data: or the system's fonts",
    ),
)
_SCRIPT_NOTES = (
    (r"\beval\s*\(|\bnew\s+Function\b", "eval and new Function do not run"),
    (
        r"\b(?:localStorage|sessionStorage|indexedDB)\b",
        "There is no storage: a page keeps nothing between two looks",
    ),
    (
        r"\b(?:fetch\s*\(|XMLHttpRequest|WebSocket|EventSource)",
        "There is no network: all it is given stands in #data",
    ),
    (r"\.innerHTML\s*=|insertAdjacentHTML|document\.write", "Set text of the data as text, never as markup"),
)
_SCRIPTS = re.compile(r"(<script\b[^<>]*>)(.*?)</script", re.IGNORECASE | re.DOTALL)


def notes(html: str) -> list[str]:
    """What of a page will not do what its writer may expect. It is taken all the same."""
    scripts = "\n".join(m[2] for m in _SCRIPTS.finditer(html))
    markup = _SCRIPTS.sub(r"\1", html)
    out = [said for pattern, said in _MARKUP_NOTES if re.search(pattern, markup, re.IGNORECASE)]
    out += [said for pattern, said in _SCRIPT_NOTES if re.search(pattern, scripts)]
    if not re.search(r"""["'`#]data\b""", scripts):
        out.append(
            'Its script does not read the element with the id "data", where everything it is given stands'
        )
    return out


def _from(v: FrontVersion) -> str:
    return f"from {v['by']}, put there {v['made']}"


def show(
    daemon: Daemon, space_id: str, *, whole: bool = False, lead: str = "", beside: Any = None
) -> dict[str, Any]:
    """Which page stands, what it is given now, and which others are kept."""
    page, before = store.standing(daemon, space_id), store.around(daemon, space_id)[0]
    kept = store.every(daemon, space_id)
    data: dict[str, Any] = {
        "stands": None,
        "opens_first": store.first(daemon, space_id),
        "before": before["n"] if before else None,
        "kept": [{"n": v["n"], "from": v["by"], "put": v["made"]} for v in kept],
    }
    lines = [lead] if lead else []
    if page is None:
        lines.append("It has no page of its own, so Athena shows its plan and its runs.")
    else:
        found = reading.look(daemon, space_id, page.wanted)
        number = page.back_to or page.n
        data["stands"] = {
            "n": number,
            "from": page.by,
            "put": page.made,
            "bytes": len(page.html.encode()),
            "files": declared.wire(page.wanted)["files"],
            "given": list(found.files),
            "left_out": [{"path": one.path, "why": one.why.text} for one in found.left],
            "held_back_in": found.held_back,
            "commit": {"id": found.commit[:12], "waiting": found.waiting},
        }
        where = "the newest finished work that waits" if found.waiting else "the project's branch"
        lines.append(f"Page {number} stands, {_from(page.wire())}.")
        lines.append(
            f"It is given {len(found.files)} files, from {where} ({found.commit[:12] or 'no commit'})."
        )
        if found.problem is not None:
            lines.append(f"The project's folder could not be read: {found.problem.text}")
        lines += [f"Left out: {one.path}. {one.why.text}" for one in found.left]
        if found.held_back:
            lines.append(f"Something that looks like a key is held back in: {', '.join(found.held_back)}")
        if whole:
            data["stands"]["html"] = page.html
            lines.append("The page itself stands in stands.html of the structured part.")
    lines += [f"Note: {one}." for one in beside or []]
    others = [v["n"] for v in kept if page is None or v["n"] != (page.back_to or page.n)]
    if others:
        lines.append(
            f"Others that are kept: {', '.join(map(str, others))}. project_page_back has one stand again."
        )
    return offer.said("\n".join(lines), {"page": {**data, **({"notes": beside} if beside else {})}})


def put(daemon: Daemon, link: Held, space_id: str, html: str, files: list[dict[str, Any]]) -> dict[str, Any]:
    _, new = store.put(daemon, space_id, html, {"files": files}, by=link.label)
    name = daemon.spaces.get(space_id)["name"]
    if new:
        receipt(daemon, link, space_id, "project_page_put", name, f"Put a page of its own into {name}")
    lead = (
        "It stands now. The person sees that it is from you and can take the one before."
        if new
        else ("That page stood already, so nothing changed.")
    )
    return show(daemon, space_id, lead=lead, beside=notes(html))


def back(daemon: Daemon, link: Held, space_id: str, n: float | None) -> dict[str, Any]:
    if n is not None and (n != int(n) or n < 0):
        raise ApiError("bad_request", "n is the number of a page that is kept, or 0 to take the page off")
    was = store.standing(daemon, space_id)
    now = store.back(daemon, space_id, None if n is None else int(n))
    name = daemon.spaces.get(space_id)["name"]
    if (now and now["n"]) != (was and was.n):
        what = (
            f"Took page {now.get('back_to', now['n'])} of {name} back"
            if now
            else f"Took the page of {name} off"
        )
        receipt(daemon, link, space_id, "project_page_back", name, what)
        return show(daemon, space_id, lead="Done.")
    return show(daemon, space_id, lead="That is how it stood already.")
