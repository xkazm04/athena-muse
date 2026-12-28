"""The two pages of a run in a window of their own: the 48 papers to mark, and what the run says. Served to
this computer only, on the first free port of 1500 to 1509, until the window is closed.

Both pages are whole files too (`pages/mark.html`, `pages/page.html` in the run's folder), so a window that
holds other things to try can hold them as one more: `mark.html` then keeps the marks in that window and says
how to hand them over."""

from __future__ import annotations

import contextlib
import json
import os
import shutil
import subprocess
import tempfile
import threading
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import cards as people
import record
import results

HERE = Path(__file__).resolve().parent
PORTS = range(1500, 1510)
BODY_MAX = 1 << 20
Row = dict[str, Any]


def filled(name: str, data: Row) -> str:
    """A page as one whole file: its looks, its code and its data in it."""
    html = (HERE / name).read_text(encoding="utf-8")
    words = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    html = html.replace("/*LOOK*/", (HERE / "look.css").read_text(encoding="utf-8"))
    html = html.replace("/*SUMS*/", (HERE / "sums.css").read_text(encoding="utf-8"))
    html = html.replace("/*DRAW*/", (HERE / "draw.js").read_text(encoding="utf-8"))
    return html.replace("/*DATA*/", words)  # last: nothing a paper says is taken for a place to fill


def to_mark(folder: Path, found: Row, cast: list[people.Card]) -> str:
    """The marked day's papers under names that say nothing of whose they are."""
    by = {c["id"]: c for c in cast}
    items, marks = [], {}
    kept = record.read(folder / "marks.json") or {}
    for r in found["papers"].values():
        if r["day"] != results.MARKED:
            continue
        name = results.blind(r["key"], r["sha"])
        card = by[r["person"]]
        items.append({"id": name, "opening": card["opening"], "worth": card["worth"], "blocks": r["blocks"]})
        if name in kept:
            marks[name] = kept[name]
    items.sort(key=lambda i: str(i["id"]))
    return filled("mark.html", {"run": folder.name, "papers": items, "marks": marks})


def to_read(found: Row, cast: list[people.Card]) -> str:
    about = {}
    day0 = date.fromisoformat(found["about"]["today"]) - timedelta(days=1)
    for c in cast:
        about[c["id"]] = {
            "name": c["person"]["name"],
            "opening": c["opening"],
            "worth": c["worth"],
            "facts": {f["id"]: f["say"] for f in people.on(c, day0)["facts"]},
        }
    return filled("page.html", {**found, "people": about})


def write(folder: Path, found: Row, cast: list[people.Card]) -> None:
    pages = folder / "pages"
    pages.mkdir(parents=True, exist_ok=True)
    (pages / "page.html").write_text(to_read(found, cast), encoding="utf-8", newline="\n")
    (pages / "mark.html").write_text(to_mark(folder, found, cast), encoding="utf-8", newline="\n")


def entry(folder: Path) -> list[Row]:
    """The two pages as a window for trying things lists them; the files stand in `pages`."""
    return [
        {
            "id": "proving-mark",
            "name": "48 papers to mark",
            "says": "One at a time.",
            "url": "/try/mark.html",
        },
        {
            "id": "proving-page",
            "name": "Does she help more than a chat?",
            "says": folder.name,
            "url": "/try/page.html",
        },
    ]


def take_marks(folder: Path, given: Any) -> bool:
    """Marks from a window, kept when they are marks. What was marked before and is not named stays."""
    if not isinstance(given, dict) or not all(
        isinstance(m, dict) and isinstance(m.get("worth"), bool) for m in given.values()
    ):
        return False
    kept = record.read(folder / "marks.json") or {}
    for name, m in given.items():
        seconds = m.get("seconds")
        kept[str(name)[:40]] = {
            "worth": m["worth"],
            "remark": str(m.get("remark") or "")[:300],
            "seconds": seconds if isinstance(seconds, int) else None,
        }
    record.write(folder / "marks.json", kept)
    return True


class _Pages(BaseHTTPRequestHandler):
    folder: Path
    cast: list[people.Card]
    lock = threading.Lock()

    def _send(self, status: int, body: bytes, kind: str = "text/html; charset=utf-8") -> None:
        self.send_response(status)
        self.send_header("content-type", kind)
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        name = self.path.partition("?")[0]
        if name in ("/page.html", "/mark.html"):
            found = results.results(self.folder, self.cast)
            page = (
                to_read(found, self.cast) if name == "/page.html" else to_mark(self.folder, found, self.cast)
            )
            self._send(200, page.encode("utf-8"))
        else:
            self._send(404, b"nothing here")

    def do_POST(self) -> None:
        size = int(self.headers.get("content-length") or 0)
        # read before it is refused: Windows cuts a connection with unread words, and the answer with it
        body = self.rfile.read(size) if 0 < size <= BODY_MAX else b""
        # only the page this server gave out may write: another site's request names its own origin
        own = f"http://{self.headers.get('host')}"
        if self.path != "/marks" or self.headers.get("origin") != own or not body:
            self._send(400, b"no")
            return
        try:
            given = json.loads(body)
        except ValueError:
            given = None
        with self.lock:
            taken = take_marks(self.folder, given)
        self._send(200 if taken else 400, b"{}", "application/json")

    def log_message(self, format: str, *args: Any) -> None:
        return


def serve(folder: Path, cast: list[people.Card]) -> ThreadingHTTPServer:
    handler = type("Pages", (_Pages,), {"folder": folder, "cast": cast})
    for port in PORTS:
        with contextlib.suppress(OSError):
            return Server(("127.0.0.1", port), handler)
    raise SystemExit("no port from 1500 to 1509 is free")


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows a second server would share the port without a word


def _browser() -> str | None:
    roots = [os.environ.get(k) for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    programs = ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe")
    found = [Path(r) / p for p in programs for r in roots if r]
    return next((str(p) for p in found if p.exists()), None)


def open_run(folder: Path, cast: list[people.Card], what: str, marks: Path | None = None) -> int:
    if not (folder / "run.json").exists():
        raise SystemExit(f"there is no run called {folder.name}")
    ids = record.Run(folder).about["people"]
    cast = [c for c in cast if c["id"] in ids]
    if marks is not None and not take_marks(folder, json.loads(marks.read_text(encoding="utf-8-sig"))):
        raise SystemExit(f"{marks.name} holds no marks")
    write(folder, results.results(folder, cast), cast)
    server = serve(folder, cast)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        show(f"http://127.0.0.1:{server.server_address[1]}/{what}.html")
    finally:
        server.shutdown()
        write(folder, results.results(folder, cast), cast)
    return 0


def show(url: str) -> None:
    """The page in a window of its own, until it is closed."""
    print(url)
    browser = _browser()
    profile = tempfile.mkdtemp(prefix="athena-proving-window-")
    try:
        if browser is None:
            input("Open the address above in a browser; Enter ends this.")
        else:  # a window without a browser's bars, on a folder of its own, so it ends when it is closed
            flags = [f"--app={url}", f"--user-data-dir={profile}", "--no-first-run", "--window-size=1440,900"]
            subprocess.run([browser, *flags])
    except KeyboardInterrupt:
        pass
    finally:
        shutil.rmtree(profile, ignore_errors=True)
