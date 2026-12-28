"""Shared by the static-project tests (LIFECYCLE.md, 5): a project with a trusted loopback site, a
page really served there, a shell that reads it over HTTP the way her browser would, an engine that
lists what the page it was given shows, and a task runner that touches no task of this computer's."""

from __future__ import annotations

import json
import re
import threading
import urllib.request
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Roadmap
from athena.engine import TextDelta, ToolCall, Usage
from athena.openwork import store as openwork
from athena.standing import backstop
from browser_kit import FakeShell, trust

#: What `schtasks /Query` and `/Delete` wrote for a task that is not there, captured on Windows 11.
NO_SUCH_TASK = "ERROR: The system cannot find the file specified.\r\n"

_ITEM = re.compile(r'<li><a href="([^"]*)">([^<]*)</a> ([^<]*)</li>')


class Pages:
    """An HTTP server on loopback; `listings` is what `/listings` shows now: (href, title, text)."""

    def __init__(self) -> None:
        self.listings: list[tuple[str, str, str]] = []
        self.methods: list[str] = []
        pages = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                pages.methods.append("GET")
                rows = "".join(f'<li><a href="{h}">{t}</a> {x}</li>' for h, t, x in pages.listings)
                body = f"<html><body><h1>New this week</h1><ul>{rows}</ul></body></html>".encode()
                self.send_response(200)
                self.send_header("content-type", "text/html; charset=utf-8")
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self) -> None:
                pages.methods.append("POST")
                self.send_response(204)
                self.end_headers()

            def log_message(self, *_: Any) -> None:
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)

    def __enter__(self) -> Pages:
        self._thread.start()
        return self

    def __exit__(self, *_: Any) -> None:
        self._server.shutdown()
        self._server.server_close()

    @property
    def origin(self) -> str:
        return f"http://127.0.0.1:{self._server.server_address[1]}"


#: hands.js: what one packet of a page's text holds, and the most links it lists.
PACKET_CAP = 1500
LINKS_CAP = 200


class PacketShell(FakeShell):
    """A `FakeShell` that answers a page's text and links as her browser's hands do: text in packets
    of PACKET_CAP naming the next cursor and the total, links LINKS_CAP at most with the count."""

    def answer(self, call: dict[str, Any]) -> dict[str, Any]:
        hand, tab = call["hand"], call.get("tab")
        if tab not in self.tabs or hand not in ("page_read", "page_links"):
            return super().answer(call)
        if hand == "page_links":
            links = self.tabs[tab].get("links") or []
            shown = links[:LINKS_CAP]
            output = "\n".join([*shown, f"(showing {len(shown)} of {len(links)})"]) if links else "no links"
            return {"ok": True, "output": output, "tab": self.info(tab)}
        text = self.tabs[tab]["text"]
        cursor = call["args"].get("cursor", "")
        if not cursor and len(text) <= PACKET_CAP:
            return {"ok": True, "output": text, "tab": self.info(tab)}
        start = int(cursor.rsplit("_", 1)[1]) if cursor else 0
        room = PACKET_CAP - 160
        end = min(len(text), start + room)
        if end < len(text):
            space = text.rfind(" ", 0, end + 1)
            if space > start + room - 80:
                end = space
        body = text[start:end]
        span = f"chars {start + 1}-{end} of {len(text)}"
        head = f"cursor: cur_ab_1_{end} ({span}; pass it)" if end < len(text) else f"{span}, the end"
        output = f"{head}\n{body}\n(showing {len(body)} of {len(text)})"
        return {"ok": True, "output": output, "tab": self.info(tab)}


class LoopbackShell(PacketShell):
    """A `PacketShell` whose tabs hold what the loopback server really answered."""

    def answer(self, call: dict[str, Any]) -> dict[str, Any]:
        out = super().answer(call)
        if call["hand"] == "open" and out["ok"] and "//127.0.0.1:" in out["tab"]["url"]:
            tab = self.tabs[out["tab"]["id"]]
            with urllib.request.urlopen(tab["url"], timeout=5) as answered:
                html = answered.read().decode("utf-8")
            tab["text"] = "\n".join(f"- {t} | {h} | {x}" for h, t, x in _ITEM.findall(html))
            tab["links"] = [f"{t}  {h}" for h, t, _ in _ITEM.findall(html)]
        return out


class Lister:
    """An engine that answers with every `- title | href | text` line of the page it was given."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.asked: list[str] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        assert tools == []  # the extraction has no tools
        user = messages[-1]["content"]
        self.asked.append(user)
        items = []
        for line in user.splitlines():
            if line.startswith("- ") and line.count("|") == 2:
                title, href, text = (part.strip() for part in line[2:].split("|"))
                items.append({"title": title, "url": href, "text": text})
        yield TextDelta(json.dumps({"items": items}))
        yield Usage(input_tokens=10, output_tokens=5, cost_usd=0.001)


class Tasks:
    """Stands in for `schtasks`: holds the XML it was given. `refuse` makes `/Create` fail."""

    def __init__(self) -> None:
        self.calls: list[list[str]] = []
        self.xml: str | None = None
        self.refuse = False

    def __call__(self, args: list[str]) -> backstop.Ran:
        self.calls.append(args)
        verb = args[0]
        if verb == "/Create":
            if self.refuse:
                return backstop.Ran(1, "ERROR: Access is denied.\r\n")
            with open(args[args.index("/XML") + 1], encoding="utf-16") as f:
                self.xml = f.read()
            return backstop.Ran(0)
        if self.xml is None:
            return backstop.Ran(1, NO_SUCH_TASK)
        if verb == "/Delete":
            self.xml = None
        # Windows 11 ends the lines of an entry it prints with one carriage return too many
        said = self.xml.replace("\n", "\r\r\n") if self.xml and "/XML" in args else ""
        return backstop.Ran(0, out=said)

    def verbs(self) -> list[str]:
        return [c[0] for c in self.calls]


def static_project(daemon: Daemon, origin: str, name: str = "Flat hunting") -> str:
    """A project kept from a need (static: no life), with `origin` one of its trusted sites."""
    space: str = daemon.spaces.create({"name": name})["id"]
    trust(daemon, space, origin)
    return space


def kept_project(daemon: Daemon, name: str = "Flat hunting") -> str:
    """A project kept from a need: it trusts no site yet."""
    space: str = daemon.spaces.create({"name": name})["id"]
    return space


def schedule(origin: str, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"name": "New listings", "url": f"{origin}/listings", "ask": "two-room flats"}
    if "at" not in extra:
        body["every_minutes"] = 60
    return body | extra


def as_once(monkeypatch: pytest.MonkeyPatch, daemon: Daemon, space_id: str) -> None:
    """Makes `space_id` read as a need answered once, as its summary will say (the `once` package's)."""
    real = daemon.spaces.get

    def get(asked: str) -> Any:
        out: Any = dict(real(asked))
        if asked == space_id:
            out["life"] = "once"
        return out

    monkeypatch.setattr(daemon.spaces, "get", get)


def road(*goals: tuple[str, str], **over: Any) -> Roadmap:
    """A roadmap whose goals are (priority, status), with two priorities, an agent and the consent."""
    out: dict[str, Any] = {
        "priorities": [{"id": "p1", "title": "First"}, {"id": "p2", "title": "Second"}],
        "goals": [
            {"id": f"g{n}", "priority": p, "title": "G", "done_when": "done", "status": s}
            for n, (p, s) in enumerate(goals)
        ],
        "autonomy": "written",
        "containment": "none",
        "agents": ["claude_code"],
        "checks": [],
        "unsandboxed_agreed": True,
    }
    return out | over  # type: ignore[return-value]


class Open:
    """Open-ended projects as `openwork` will answer for them."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, daemon: Daemon) -> None:
        self.roads: dict[str, Roadmap] = {}
        self.folders: dict[str, Path] = {}
        monkeypatch.setattr(openwork, "roadmap", lambda _, space: self.roads[space])
        monkeypatch.setattr(openwork, "folder_of", lambda _, space: self.folders.get(space))

    def project(self, daemon: Daemon, given: Roadmap, *, folder: bool = True) -> str:
        space = kept_project(daemon, "A repository")
        self.roads[space] = given
        daemon.store.run("UPDATE spaces SET life = 'open' WHERE id = ?", (space,))
        if folder:
            self.folders[space] = Path("repo")
        return space


class Priced(Lister):
    """A `Lister` whose figure is the listing's text, and whose text says so."""

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        for chunk in super().complete(messages, tools):
            if isinstance(chunk, TextDelta):
                items = json.loads(chunk.text)["items"]
                for item in items:
                    item["figure"], item["text"] = item["text"], f"Asking {item['text']}"
                chunk = TextDelta(json.dumps({"items": items}))
            yield chunk


@pytest.fixture
def pages() -> Iterator[Pages]:
    with Pages() as served:
        yield served
