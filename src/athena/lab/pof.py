"""Pof, a tool beside Athena that keeps a game's decisions and what the game itself proves of them, read and
written over its own address on this computer (docs/features/think-lab.md).

It is asked for one thing, the game's status (`pof.status-snapshot/4`), and given one thing: a proposal for a
decision. Confirming or locking one is the person's, in Pof. What it says is outside words: cut here, fenced
where a model reads it (`prompts.beside`). It stands on loopback and nowhere else, so nothing of a design
leaves the computer this way."""

from __future__ import annotations

import http.client
import json
import re
from typing import Any
from urllib.parse import quote, urlsplit

from athena.codes import said
from athena.contracts import LabFactState
from athena.errors import ApiError

NAME = "PoF"
AT = "http://127.0.0.1:3001"  # where it listens when nobody changed that
FACTS_MAX = 300
WORDS_MAX = 1200  # of one decision
READ_MAX = 8_000_000  # bytes of one answer
WAIT_S = 6.0
BY = "Athena"

#: Its states as the lab tells them; what does not apply to the game is no decision.
_STATES: dict[str, LabFactState] = {
    "open": "open",
    "asked": "open",
    "proposed": "proposed",
    "confirmed": "decided",
    "locked": "locked",
    "evidenced": "proven",
    "blocked": "blocked",
}
_GAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}\Z")

Fact = dict[str, Any]


def address(raw: Any) -> str:
    """The address as it is kept: this computer and a port."""
    try:
        parts = urlsplit(raw.strip() if isinstance(raw, str) and raw.strip() else AT)
        port = parts.port
    except ValueError:
        port, parts = None, urlsplit("")
    if parts.scheme != "http" or parts.hostname not in ("127.0.0.1", "localhost") or not port:
        raise ApiError("bad_request", said("lab.beside.address"))
    return f"http://{parts.hostname}:{port}"


def _ask(at: str, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
    parts = urlsplit(at)
    conn = http.client.HTTPConnection(str(parts.hostname), parts.port, timeout=WAIT_S)
    try:
        sent = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        conn.request(method, path, sent, {"Content-Type": "application/json"} if sent else {})
        response = conn.getresponse()
        raw = response.read(READ_MAX + 1)
    except (OSError, http.client.HTTPException):
        raise ApiError("engine_unavailable", said("lab.beside.none", at=at)) from None
    finally:
        conn.close()
    try:
        answer = json.loads(raw) if len(raw) <= READ_MAX else None
    except ValueError:
        answer = None
    if not isinstance(answer, dict) or "success" not in answer:
        raise ApiError("engine_unavailable", said("lab.beside.other", at=at))
    if answer["success"] is not True:
        raise ApiError("bad_request", said("lab.beside.refused", why=_cut(answer.get("error"), 300) or "?"))
    return answer.get("data")


def _cut(value: Any, most: int) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= most else f"{text[: most - 1].rstrip()}…"


def games(at: str) -> list[dict[str, str]]:
    data = _ask(at, "GET", "/api/games")
    rows = data.get("games") if isinstance(data, dict) else None
    return [
        {"id": g["id"], "title": _cut(g.get("title"), 80) or g["id"]}
        for g in (rows if isinstance(rows, list) else [])
        if isinstance(g, dict) and isinstance(g.get("id"), str) and _GAME.match(g["id"])
    ]


def _path(game: str) -> str:
    if not _GAME.match(game):
        raise ApiError("bad_request", said("lab.beside.game"))
    return f"/api/games/{quote(game, safe='')}/status"


def read(at: str, game: str) -> dict[str, Fact]:
    """Every decision of the game by its key, in Pof's order."""
    data = _ask(at, "GET", _path(game))
    rows = data.get("dimensions") if isinstance(data, dict) else None
    if not isinstance(rows, dict):
        raise ApiError("engine_unavailable", said("lab.beside.other", at=at))
    areas = {a.get("id"): a.get("label") for a in data.get("areas") or [] if isinstance(a, dict)}
    out: dict[str, Fact] = {}
    for key, row in list(rows.items())[:FACTS_MAX]:
        state = _STATES.get(str(row.get("state"))) if isinstance(row, dict) else None
        if state is None:
            continue
        waits = state in ("open", "proposed")
        words = (row.get("proposal") or row.get("answer")) if waits else row.get("answer")
        fact: Fact = {
            "key": key,
            "name": _cut(row.get("label"), 60) or key,
            "area": _cut(areas.get(row.get("area")), 40),
            "asks": _cut(row.get("question"), 300),
            "words": _cut(words, WORDS_MAX),
            "state": state,
        }
        fails = [_cut(x, 120) for x in row.get("failing") or [] if isinstance(x, str)]
        if fails:
            fact["fails"] = fails[:4]
        out[key] = fact
    return out


def propose(at: str, game: str, key: str, words: str) -> None:
    """The decision as the design has it, put forward there. Pof refuses one its owner has locked."""
    body = {"op": "writeDecision", "dimension": key, "action": "propose", "proposal": words, "by": BY}
    _ask(at, "POST", f"{_path(game)}/write", body)
