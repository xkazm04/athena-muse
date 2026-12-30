"""A daemon on a folder of its own with one project and one page, for the scripts that try the closed frame
(scripts/frame_stage.mjs). Which page: `<data>/page/{case.json,page.html,drawings.json,theme.json}`, read anew
at each look, so a script lays another one there; without them it is the kept example, and without a
`theme.json`, the project's own look, a page wears the window's colours. The engine is the scripted one.

    uv run python scripts/frame_fixture.py <data_dir> --port 8960 --origin http://localhost:1550

With `--sign` nothing is laid: once `<data>/page/sign` is there the project is signed, and its page is
written the way the app does it. On the scripted engine the answers are the files in `page/` (`page.html`,
`says.json`, `drawings.json`, `mend.txt`), each after some seconds. On another engine that model is asked,
for real money."""

from __future__ import annotations

import argparse
import json
import os
import secrets
import threading
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from athena import clock, server
from athena.app import Daemon
from athena.buildup import behind
from athena.contracts import PageTheme, PageVersion
from athena.engine import TextDelta, ToolCall, Usage
from athena.errors import ApiError
from athena.fill import run as fill
from athena.fill import state as filled
from athena.fill.rows import Filled
from athena.own import kinds
from athena.pages import compose, kept, live, store, theme, versions
from athena.pages import run as making
from athena.standing import night


def look_of(page: Path) -> PageTheme | None:
    """The look that lies there, held to its shape: one that cannot be worn stops here and says why."""
    laid = page / "theme.json"
    return theme.read(json.loads(laid.read_text(encoding="utf-8"))) if laid.exists() else None


def lay(daemon: Daemon, space: str, page: Path) -> None:
    """Puts the page that lies there into the project for real: its set, its records one after the other on
    their own days, the page as its first version, its drawings, and her words held against those."""
    told = json.loads((page / "case.json").read_text(encoding="utf-8"))
    own, stands = told["own"], clock.now()
    beside = {
        n: json.loads(p.read_text(encoding="utf-8"))
        for n in ("drawings", "says")
        if (p := page / f"{n}.json").exists()
    }
    waiting: list[tuple[str, str, dict[str, Any], list[str]]] = []
    for r in told["records"]:
        ref = f"{r['kind']}:{r['key']}"
        waiting += [(w["day"], ref, w["fields"], []) for w in r.get("was", []) if w["fields"]]
        waiting.append((r["changed"], ref, r["fields"], r.get("guessed", [])))
    waiting.sort(key=lambda one: one[0])
    now = clock.now
    clock.now = lambda: min(stands, datetime.fromisoformat(f"{day}T08:00:00+00:00"))
    day = min([one[0] for one in waiting] or [told["day"]])
    line = store.open_change(daemon, space, by="athena", words=told["sentence"])
    kinds.put_set(daemon, space, own, by="athena", words="", change=line)
    lines: dict[str, int] = {}
    while waiting:  # a link waits until what it points to is there
        left = []
        for one in waiting:
            day, ref, fields, guessed = one
            kind, _, key = ref.partition(":")
            line = lines.get(day) or store.open_change(daemon, space, by="athena", words="What you told her")
            lines[day] = line
            try:
                for origin, some in (
                    ("person", {f: v for f, v in fields.items() if f not in guessed and v is not None}),
                    ("model", {f: v for f, v in fields.items() if f in guessed and v is not None}),
                ):
                    if some:
                        row: Any = {"kind": kind, "key": key, "fields": some}
                        kinds.put_own(daemon, space, [row], by="athena", origin=origin, change=line)
            except ApiError as e:
                left.append(one)
                why = e.reason
        if len(left) == len(waiting):
            raise SystemExit(f"these records could not be laid: {left}, {why}")
        waiting = left
    clock.now = now
    records = kinds.records(daemon, space)
    counted = store.counted(kinds.of(daemon, space), records).figures
    says = [
        {
            "id": k,
            "name": s.get("name", ""),
            "line": s.get("line", ""),
            "rests_on": s["rests_on"],
            "held": live.held(s["rests_on"], records, counted),
        }
        for k, s in beside.get("says", {}).items()
    ]
    html = (page / "page.html").read_text(encoding="utf-8")
    new = versions.add(
        daemon,
        space,
        html,
        told["promise"],
        by="athena",
        asked="",
        look=told.get("look"),
        theme=look_of(page),
        drawings=beside.get("drawings", {}),
        lines=says,  # type: ignore[arg-type]
    )
    versions.use(daemon, space, new["n"])


class Slow:
    """Answers what lies in the folder, each after as long as `seconds` says."""

    simulated = False
    cost_estimated = True
    id = "claude_code"
    model = "scripted"

    def __init__(self, page: Path, seconds: dict[str, float]) -> None:
        self.page, self.seconds = page, seconds

    def complete(
        self, messages: list[dict[str, Any]], _tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        said = "\n".join(str(m["content"]) for m in messages)
        part = "scene" if "Draw its scene" in said else "mend" if "Your page so far" in said else "page"
        time.sleep(self.seconds[part])

        def text(name: str, other: str) -> str:
            return p.read_text(encoding="utf-8") if (p := self.page / name).exists() else other

        if part == "scene":
            code = json.loads(text("drawings.json", "{}")).get("scene", "(p) => { p.line(0, 0, 1, 1); }")
            yield TextDelta(f"```js\n{code}\n```")
        elif part == "mend":
            yield TextDelta(text("mend.txt", "DONE"))
        else:
            yield TextDelta(
                f"```html\n{text('page.html', kept.html())}\n```\n```json\n{text('says.json', '{}')}\n```"
            )
        yield Usage(1000, 200, 0.02)


def sign(daemon: Daemon, space: str, page: Path, engine: str) -> None:
    """Signs what lies there: `buildup.json`, a talk as the build-up keeps it, or the case's own set."""
    told = (
        json.loads(laid.read_text(encoding="utf-8")) if (laid := page / "case.json").exists() else kept.case()
    )
    talk = page / "buildup.json"
    if talk.exists():
        kept_: Any = json.loads(talk.read_text(encoding="utf-8"))
        kept_["space_id"] = space
        with daemon.store.tx() as db:
            now = clock.now_iso()
            db.execute(
                "INSERT INTO buildups(id, space_id, state, body, created, updated)"
                " VALUES (?,?,'ready',?,?,?)",
                (kept_["id"], space, json.dumps(kept_, ensure_ascii=False), now, now),
            )
        said, missing = behind.talk(kept_), behind.missing(kept_)
    else:
        kept_ = {
            "space_id": space,
            "sentence": told.get("sentence", ""),
            "plan": {"own": told["own"], "promise": told["promise"]},
        }
        said, missing = told.get("sentence") or "Everything is told.", []
    if engine == "scripted":
        slow = Slow(page, {"scene": 25, "page": 12, "mend": 10})
        making.engine_for = lambda _d, _s: slow
        rows: Any = [{"kind": r["kind"], "key": r["key"], "fields": r["fields"]} for r in told["records"]]
        fill.rows = lambda *_a: (time.sleep(3), Filled(rows, []))[1]
    secret = kept_["plan"]["promise"].get("kept_from")
    if (
        stood := page / "stood.json"
    ).exists():  # what the talk had put in before the signature, as the app does
        by: dict[bool, Any] = {True: [], False: []}
        places: dict[str, dict[str, str]] = {}
        for r in json.loads(stood.read_text(encoding="utf-8"))["records"]:
            said_at = {f: at["at"] for f, at in r.get("sources", {}).items() if "at" in at}
            places[f"{r['kind']}:{r['key']}"] = said_at
            by[r["source"]["origin"] == "model"].append({k: r[k] for k in ("kind", "key", "fields")})
        with daemon.store.tx():
            kinds.put_set(daemon, space, kept_["plan"]["own"], by="person", words=kept_["sentence"])
        fill.put(
            daemon, space, Filled(by[False], by[True], places=places), said, missing=missing, kept_from=secret
        )
        with daemon.store.tx():
            behind.sign(daemon, kept_)
        return
    body = filled.fresh(said, missing, secret)
    with daemon.store.tx():
        filled.put(daemon.store, space, filled.Row("done", body, None, clock.now_iso()))
        behind.sign(daemon, kept_)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="http://localhost:1420")
    parser.add_argument("--ways", action="store_true", help="leave a page what the bridge takes from it")
    parser.add_argument(
        "--real", action="store_true", help="put the page into the project for real, on its own day"
    )
    parser.add_argument("--sign", action="store_true", help="sign the project once page/sign is there")
    parser.add_argument("--engine", default="scripted")
    args = parser.parse_args()
    page = args.data_dir / "page"
    page.mkdir(parents=True, exist_ok=True)
    example, example_html, example_version = kept.case, kept.html, kept.version

    def case() -> kept.Kept:
        laid = page / "case.json"
        return json.loads(laid.read_text(encoding="utf-8")) if laid.exists() else example()

    def html() -> str:
        laid = page / "page.html"
        return laid.read_text(encoding="utf-8") if laid.exists() else example_html()

    def drawings() -> dict[str, str]:
        laid = page / "drawings.json"
        return json.loads(laid.read_text(encoding="utf-8")) if laid.exists() else {}

    def version() -> PageVersion:
        worn = look_of(page)
        return {**example_version(), "theme": worn} if worn else example_version()

    if args.sign:
        pass  # today, and nothing stands in for anything
    elif args.real:  # the clock stands on the page's own day, and as many days later as `ahead` says
        begins = datetime.fromisoformat(f"{case()['day']}T09:00:00").astimezone(UTC) - datetime.now(UTC)
        ahead = page / "ahead"
        clock.now = lambda: (
            datetime.now(UTC) + begins + timedelta(days=int(ahead.read_text()) if ahead.exists() else 0)
        )
    else:
        kept.case, kept.html, kept.drawings, kept.version = case, html, drawings, version
        kept.stand_in(setattr)
    # a page that has every way of the browser still in its hand, as one that got them back would
    composed = compose.page
    if args.ways:
        compose.page = lambda *a, **k: composed(*a, **{**k, "first": compose.KEEP_WAYS})
    # a hidden app that has nothing to do ends itself after a minute (tray.rs); this one has a page to try
    night.projects = lambda _daemon: 1
    token = secrets.token_urlsafe(24)
    os.environ.update(
        {"ATHENA_TOKEN": token, "ATHENA_ENGINE": args.engine, server.EXTRA_ORIGINS_ENV: args.origin}
    )
    daemon = Daemon.open(args.data_dir, peers=False)
    space = daemon.spaces.create({"name": "Page on trial"})["id"]
    if args.real:
        lay(daemon, space, page)
    if args.sign:

        def waits() -> None:
            while not (page / "sign").exists():
                time.sleep(0.1)
            sign(daemon, space, page, args.engine)

        threading.Thread(target=waits, daemon=True).start()
    print(json.dumps({"space": space, "token": token}), flush=True)
    server.serve(daemon, args.data_dir, args.port)


if __name__ == "__main__":
    main()
