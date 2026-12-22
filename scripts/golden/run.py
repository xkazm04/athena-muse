"""The golden runner: the 50 golden paths walked through the real app, each on a fresh daemon, with the
measures of FRAMEWORK §10 and the screen checks, then a report. See README.md.

    python scripts/golden/run.py --paths 1-50 --out <folder>          # scripted engine, scripted persona
    python scripts/golden/run.py --paths 1,7 --out <folder> --serve preview
    python scripts/golden/run.py --real claude_code --paths 1-5 --out <folder>   # a later session: spends

Run with the system python (Playwright for Python lives there, not in uv's environment).
"""

# ruff: noqa: E501 (page scripts, prompts and report lines read better whole)

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cases import load, parse
from persona import ModelPersona, ScriptedPersona
from report import write as write_report
from walk import REPO, Lane, Walk, kill_tree, port_free

APP_PORT = 1441
DAEMON_PORT = 8841


def start_app(port: int, serve: str, log: Path) -> subprocess.Popen[bytes] | None:
    """The app on its own port: vite's dev server (the source as it stands), a preview of a build, or an
    app already served there (`running`, left as it is)."""
    if serve == "running":
        if port_free(port):
            raise RuntimeError(f"--serve running, but nothing serves the app on {port}")
        return None
    if not port_free(port):
        raise RuntimeError(f"port {port} is taken; the app cannot be served there")
    pnpm = shutil.which("pnpm") or "pnpm"
    if serve == "preview":
        built = subprocess.run(
            [pnpm, "-C", "apps/desktop", "build"], cwd=REPO, capture_output=True, text=True
        )
        if built.returncode != 0:
            raise RuntimeError(f"the app did not build: {(built.stdout + built.stderr)[-400:]}")
    cmd = [
        pnpm,
        "-C",
        "apps/desktop",
        "exec",
        "vite",
        *(["preview"] if serve == "preview" else []),
        "--port",
        str(port),
        "--strictPort",
    ]
    with log.open("wb") as fh:
        proc = subprocess.Popen(cmd, cwd=REPO, stdout=fh, stderr=subprocess.STDOUT)
    for _ in range(80):
        if not port_free(port):
            return proc
        if proc.poll() is not None:
            break
        time.sleep(0.5)
    kill_tree(proc)
    raise RuntimeError(f"vite did not come up on {port} (see {log})")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--paths", default="1-50")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--engine", default="scripted")
    ap.add_argument("--model", default=None)
    ap.add_argument("--persona", choices=("scripted", "model"), default="scripted")
    ap.add_argument("--persona-model", default="haiku")
    ap.add_argument(
        "--real",
        metavar="ENGINE",
        default=None,
        help="one flag for the real run: this engine and the persona model",
    )
    ap.add_argument("--serve", choices=("dev", "preview", "running"), default="dev")
    ap.add_argument("--app-port", type=int, default=APP_PORT)
    ap.add_argument("--daemon-port", type=int, default=DAEMON_PORT)
    ap.add_argument("--headed", action="store_true")
    ap.add_argument(
        "--report-only", action="store_true", help="write the report from the runs already in --out"
    )
    args = ap.parse_args()
    if args.real:
        args.engine, args.persona = args.real, "model"

    from playwright.sync_api import sync_playwright  # the system python's

    out: Path = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    cases = parse(args.paths, load())
    if args.report_only:
        write_report(out)
        return 0
    lane = Lane(engine=args.engine, model=args.model, daemon_port=args.daemon_port, app_port=args.app_port)
    meta = {
        "started": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "engine": lane.engine,
        "model": lane.model,
        "persona": args.persona,
        "serve": args.serve,
        "paths": [c.n for c in cases],
    }
    (out / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    def log(line: str) -> None:
        print(f"{time.strftime('%H:%M:%S')} {line}", flush=True)

    app = start_app(lane.app_port, args.serve, out / "app.log")
    results: list[dict[str, Any]] = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=not args.headed)
            try:
                for case in cases:
                    persona = (
                        ModelPersona(case, args.persona_model)
                        if args.persona == "model"
                        else ScriptedPersona(case)
                    )
                    folder = out / f"{case.n:02d}-{case.id}"
                    if folder.exists():
                        shutil.rmtree(folder)
                    rec = Walk(case, lane, browser, folder, persona, log).run()
                    results.append(rec)
                    log(
                        f"path {case.n}: {'blocked: ' + rec['blocker'] if rec['blocker'] else 'done'} in {rec['wall_s']} s"
                    )
            finally:
                browser.close()
    finally:
        kill_tree(app)
    write_report(out)
    blocked = [r for r in results if r["blocker"]]
    log(
        f"{len(results) - len(blocked)} of {len(results)} paths walked to the end; report in {out / 'report.md'}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
