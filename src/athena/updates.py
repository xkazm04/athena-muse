"""Whether a newer version of Athena is out (ADR NEXT-wpb): one question to the release page, asked by an
installed copy alone. `GET /updates` answers what is known and asks nobody; `POST /updates/check` asks now.

Only the running copy's shell says that it is installed (`ATHENA_PACKAGED=1`); a copy run from its source
never asks. The question is a plain GET of the public list of releases: no token, no cookie, nothing of the
person's. It is asked at most once per `update_check_hours`, by the loop that reads the plans
(`usage/part.py`), so a start never waits for it. Nothing is downloaded and nothing is installed.

What is kept is one row: when it was last asked, whether an answer came, and the newest release read. The
state is worked out from it each time, so an update that was installed meanwhile is no longer news.
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from datetime import datetime, timedelta
from typing import Any, NamedTuple
from urllib.parse import urlsplit

import httpx
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import clock
from athena.app import Daemon
from athena.contracts import ROUTES, VERSION, UpdateState, UpdateView
from athena.web import USER_AGENT

log = logging.getLogger(__name__)

REPO = "xkazm04/athena-muse"
RELEASES = f"https://api.github.com/repos/{REPO}/releases?per_page=30"
PAGES = f"/{REPO}/"  # where a release's own page is, on github.com
TIMEOUT_S = 10.0  # each wait: to connect, and for the next bytes
WHOLE_S = 20.0  # the whole answer, however slowly it comes
BYTES_MAX = 2_000_000  # thirty releases with their notes and files are far below it
#: Between two questions the person asks by hand. GitHub answers 60 an hour to one address without a token.
PRESS_S = 60.0
#: The setting row: {"checked_at", "ok", "latest"?, "url"?}.
KEPT = "update_kept"
#: A version as a release's tag names it. `voice-1` and anything with more to it is not one.
TAG = re.compile(r"v(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})")

#: Tests put a mock transport here; nothing else does.
TRANSPORT: httpx.BaseTransport | None = None

_ONE = threading.Lock()  # one question at a time: the loop's or the person's


class Release(NamedTuple):
    version: tuple[int, int, int]
    url: str

    @property
    def name(self) -> str:
        return ".".join(map(str, self.version))


class Unusable(Exception):
    """An answer came and nothing can be read from it."""


# --- the question -------------------------------------------------------------------------------------


def _numbers(tag: object) -> tuple[int, int, int] | None:
    found = TAG.fullmatch(tag) if isinstance(tag, str) else None
    return (int(found[1]), int(found[2]), int(found[3])) if found else None


def _own_page(url: object) -> str | None:
    """`url` when it is a page of this repository on github.com, which is all the window may open."""
    if not isinstance(url, str) or not re.fullmatch(r"[!-~]+", url) or "\\" in url or "%" in url:
        return None
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    steps = parts.path.split("/")
    own = parts.scheme == "https" and parts.netloc == "github.com" and parts.path.startswith(PAGES)
    return url if own and "." not in steps and ".." not in steps else None


def newest(answer: object) -> Release | None:
    """The release with the highest number, drafts and prereleases left out; None when none counts."""
    if not isinstance(answer, list):
        raise Unusable("not a list of releases")
    best: tuple[tuple[int, int, int], object] | None = None
    for one in answer:
        if not isinstance(one, dict) or one.get("draft") is not False or one.get("prerelease") is not False:
            continue
        version = _numbers(one.get("tag_name"))
        if version is not None and (best is None or version > best[0]):
            best = version, one.get("html_url")
    if best is None:
        return None
    url = _own_page(best[1])
    if url is None:
        raise Unusable("the release's page is not on github.com")
    return Release(best[0], url)


def _ask() -> Release | None:
    """One GET. Whatever is not a whole, readable answer from the page itself raises."""
    until = time.monotonic() + WHOLE_S
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/vnd.github+json",
        "Accept-Encoding": "identity",
    }
    # Nothing from the environment, as in `athena.web`: a proxy named there would hear of the question.
    with (
        httpx.Client(
            transport=TRANSPORT, timeout=TIMEOUT_S, follow_redirects=False, trust_env=False, headers=headers
        ) as client,
        client.stream("GET", RELEASES) as r,
    ):
        if r.status_code != 200:  # a redirect too: the answer is this page's or none
            raise Unusable(f"status {r.status_code}")
        raw = bytearray()
        for part in r.iter_raw():  # as it comes, so nothing small unpacks into something large
            raw += part
            if len(raw) > BYTES_MAX:
                raise Unusable("too much")
            if time.monotonic() > until:
                raise Unusable("too slow")
    return newest(json.loads(raw))


# --- what is kept -------------------------------------------------------------------------------------


def _kept(daemon: Daemon) -> dict[str, Any]:
    """The row, or nothing when it is missing or is not one this version wrote."""
    try:
        row = json.loads(daemon.settings.get(KEPT) or "{}")
    except ValueError:
        return {}
    good = isinstance(row, dict) and isinstance(row.get("ok"), bool) and _asked(row) is not None
    return row if good else {}


def _asked(row: dict[str, Any]) -> datetime | None:
    return clock.parse_iso(row["checked_at"]) if isinstance(row.get("checked_at"), str) else None


def _known(row: dict[str, Any]) -> Release | None:
    latest, url = row.get("latest"), _own_page(row.get("url"))
    version = _numbers(f"v{latest}")
    return Release(version, url) if version is not None and url is not None else None


def _since(row: dict[str, Any], seconds: float) -> bool:
    """Whether this long has gone by since the last question. A time ahead of the clock (the clock was set
    back) counts as gone by, or nothing would be asked until then."""
    asked = _asked(row)
    if asked is None:
        return True
    gone = clock.now() - asked
    return gone < timedelta(0) or gone >= timedelta(seconds=seconds)


def _quiet(daemon: Daemon) -> UpdateState | None:
    """Why nobody is asked, or None when somebody may be."""
    if os.environ.get("ATHENA_PACKAGED") != "1":
        return "development"
    if not daemon.usage.params.on("update_check"):
        return "off"
    return "local_only" if daemon.settings.local_only() else None


def view(daemon: Daemon) -> UpdateView:
    """What is known. A newer version read once stays known when a later question gets no answer: it is out
    all the same, and `checked_at` says when it was last asked for."""
    quiet = _quiet(daemon)
    if quiet is not None:
        return {"version": VERSION, "state": quiet}
    row = _kept(daemon)
    if not row:
        return {"version": VERSION, "state": "unread"}
    known, asked = _known(row), str(row["checked_at"])
    if known is not None and known.version > (_numbers(f"v{VERSION}") or (0, 0, 0)):
        return {
            "version": VERSION,
            "state": "newer",
            "latest": known.name,
            "url": known.url,
            "checked_at": asked,
        }
    if not row["ok"]:
        return {"version": VERSION, "state": "failed", "checked_at": asked}
    out: UpdateView = {"version": VERSION, "state": "current", "checked_at": asked}
    if known is not None:
        out["latest"] = known.name
    return out


def _look(daemon: Daemon, gap_s: float) -> bool:
    """Ask when nothing keeps it quiet and the last question is `gap_s` old. Whether it was asked."""
    with _ONE:
        row = _kept(daemon)
        if _quiet(daemon) is not None or not _since(row, gap_s):
            return False
        try:
            found, ok = _ask(), True
        except Exception as e:  # offline, refused, cut short, malformed: one outcome, and never a crash
            log.info("the release page gave no usable answer (%s)", type(e).__name__)
            found, ok = _known(row), False
        kept: dict[str, Any] = {"checked_at": clock.now_iso(), "ok": ok}
        if found is not None:
            kept |= {"latest": found.name, "url": found.url}
        daemon.settings.set(KEPT, json.dumps(kept))
        return True


def check(daemon: Daemon) -> UpdateView:
    """The person asks now: the hours do not hold it back, `PRESS_S` does."""
    if _look(daemon, PRESS_S):
        daemon.usage.changed()
    return view(daemon)


def poll(daemon: Daemon) -> None:
    """The loop's own look, when one is due. The windows read again when it was asked."""
    if _look(daemon, daemon.usage.params.number("update_check_hours") * 3600):
        daemon.usage.changed()


def routes(daemon: Daemon) -> list[BaseRoute]:
    def updates(_: Request) -> Response:
        return JSONResponse(view(daemon))

    def check_now(_: Request) -> Response:
        return JSONResponse(check(daemon))

    return [
        Route(ROUTES["updates"], updates, methods=["GET"]),
        Route(ROUTES["updates_check"], check_now, methods=["POST"]),
    ]
