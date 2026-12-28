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
from pathlib import Path

from athena import server
from athena.app import Daemon
from athena.pages import compose, kept
from athena.standing import night


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("data_dir", type=Path)
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--origin", default="http://localhost:1420")
    parser.add_argument("--ways", action="store_true", help="leave a page what the bridge takes from it")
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
    print(json.dumps({"space": space, "token": token}), flush=True)
    server.serve(daemon, args.data_dir, args.port)


if __name__ == "__main__":
    main()
