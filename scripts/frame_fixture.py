"""A daemon on a folder of its own with one project and one page, for the scripts that try the closed frame
(scripts/frame_stage.mjs). Which page: `<data>/page/{case.json,page.html,drawings.json}`, read anew at each
look, so a script lays another one there; without them it is the kept example. The engine is the scripted one.

    uv run python scripts/frame_fixture.py <data_dir> --port 8960 --origin http://localhost:1550
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from athena import clock, server
from athena.app import Daemon
from athena.errors import ApiError
from athena.own import kinds
from athena.pages import compose, kept, live, store, versions
from athena.standing import night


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
        drawings=beside.get("drawings", {}),
        lines=says,  # type: ignore[arg-type]
    )
    versions.use(daemon, space, new["n"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="http://localhost:1420")
    parser.add_argument("--ways", action="store_true", help="leave a page what the bridge takes from it")
    parser.add_argument(
        "--real", action="store_true", help="put the page into the project for real, on its own day"
    )
    args = parser.parse_args()
    page = args.data_dir / "page"
    page.mkdir(parents=True, exist_ok=True)
    example, example_html = kept.case, kept.html

    def case() -> kept.Kept:
        laid = page / "case.json"
        return json.loads(laid.read_text(encoding="utf-8")) if laid.exists() else example()  # type: ignore[no-any-return]

    def html() -> str:
        laid = page / "page.html"
        return laid.read_text(encoding="utf-8") if laid.exists() else example_html()

    def drawings() -> dict[str, str]:
        laid = page / "drawings.json"
        return json.loads(laid.read_text(encoding="utf-8")) if laid.exists() else {}

    if args.real:  # the clock stands on the page's own day, and as many days later as `ahead` says
        begins = datetime.fromisoformat(f"{case()['day']}T09:00:00").astimezone(UTC) - datetime.now(UTC)
        ahead = page / "ahead"
        clock.now = lambda: (
            datetime.now(UTC) + begins + timedelta(days=int(ahead.read_text()) if ahead.exists() else 0)
        )
    else:
        kept.case, kept.html, kept.drawings = case, html, drawings
        kept.stand_in(setattr)
    # a page that has every way of the browser still in its hand, as one that got them back would
    composed = compose.page
    if args.ways:
        compose.page = lambda *a, **k: composed(*a, **{**k, "first": compose.KEEP_WAYS})
    # a hidden app that has nothing to do ends itself after a minute (tray.rs); this one has a page to try
    night.projects = lambda _daemon: 1
    token = secrets.token_urlsafe(24)
    os.environ.update(
        {"ATHENA_TOKEN": token, "ATHENA_ENGINE": "scripted", server.EXTRA_ORIGINS_ENV: args.origin}
    )
    daemon = Daemon.open(args.data_dir, peers=False)
    space = daemon.spaces.create({"name": "Page on trial"})["id"]
    if args.real:
        lay(daemon, space, page)
    print(json.dumps({"space": space, "token": token}), flush=True)
    server.serve(daemon, args.data_dir, args.port)


if __name__ == "__main__":
    main()
