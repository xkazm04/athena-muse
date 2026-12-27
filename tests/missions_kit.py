"""Shared by the mission tests: a Gmail with threads that lists them and takes sends, a Notion whose
pages hold lines and take notes, a fake engine that judges and drafts as a test tells it, and a live
twin made through the routes (set up, rehearsed, gone live).

Nothing here reaches a network: `MissionWorld.answer` is the vault's transport, as `twins_kit.World`'s.
Every send is kept, appended to its thread, and answered as Gmail answers one; every Notion append is
kept and added to its page as a paragraph. Sent mail can be searched as a twin's reconcile asks
(`rfc822msgid:` and `to:`), and a sent message's headers read back. `lost` makes a send go through and
then answer 503 (it went; nobody heard), and `rewrites_ids` gives a sent message Gmail's own
Message-ID in place of the one it carried, as old reports say Gmail may.
"""

from __future__ import annotations

import base64
import email
import json
from collections.abc import Iterator, Mapping
from email import policy
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena import engine as engine_mod
from athena.app import Daemon
from athena.contracts import Mission
from athena.engine import TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.twins.missions import JUDGE_RULES
from athena.twins.rehearse import DRAFT_RULES
from twins_kit import ACCOUNT, World

THEM = "lumen@vale.example"
THREAD = "th0123abcd"
GOAL = "Get Lumen Vale's yes to feature 'Glass Harbor'"
FIRST = "Hi Lumen, I'd love to feature 'Glass Harbor' this Friday with a full visualizer. Up for it?"
REPLY = "You'd get a free visualizer and a credit in the description. Shall I go ahead for Friday?"
ASKED = "Sounds great! What would I get out of it, and would it be exclusive to your channel?"


def _b64(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


DATE = "Thu, 29 Oct 2026 10:00:00 +0000"


def message(
    mid: str,
    sender: str,
    to: str,
    text: str,
    *,
    subject: str = "Feature on Friday?",
    date: str = DATE,
    extra: dict[str, str] | None = None,
) -> dict[str, Any]:
    """One message of a Gmail thread, in Gmail's own shape. `extra` headers win over the usual ones."""
    usual = {"Message-ID": f"<{mid}@mail.example>", **(extra or {})}
    headers = [
        {"name": "From", "value": sender},
        {"name": "To", "value": to},
        {"name": "Subject", "value": subject},
        {"name": "Date", "value": date},
        *({"name": k, "value": v} for k, v in usual.items()),
    ]
    return {
        "id": mid,
        "payload": {"mimeType": "text/plain", "headers": headers, "body": {"data": _b64(text)}},
    }


def mine(
    mid: str, text: str, *, date: str = DATE, to: str = THEM, extra: dict[str, str] | None = None
) -> dict[str, Any]:
    return message(mid, f"Alex <{ACCOUNT}>", f"Lumen Vale <{to}>", text, date=date, extra=extra)


def theirs(mid: str, text: str, *, date: str = DATE) -> dict[str, Any]:
    return message(
        mid, f"Lumen Vale <{THEM}>", f"Alex <{ACCOUNT}>", text, subject="Re: Feature on Friday?", date=date
    )


def line(block: str, text: str, kind: str = "bulleted_list_item") -> dict[str, Any]:
    """One block of a Notion page, in Notion's own shape."""
    return {"object": "block", "id": block, "type": kind, kind: {"rich_text": [{"plain_text": text}]}}


class MissionWorld(World):
    """A World whose Gmail holds threads and takes sends. `send_status` answers every send."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.threads: dict[str, list[dict[str, Any]]] = {}
        self.sent: list[dict[str, Any]] = []
        self.send_status = 200
        self.lost = False  # a send goes through, then answers 503: it went and nobody heard
        self.rewrites_ids = False  # a sent message gets Gmail's own Message-ID
        self.search_status = 200  # what a Sent mail search answers
        self.pages: dict[str, list[dict[str, Any]]] = {}  # Notion page id -> its blocks
        self.notes: list[tuple[str, str]] = []  # every Notion append: (page id, text)

    def answer(self, method: str, address: str, headers: Mapping[str, str], body: bytes | None) -> Any:
        path = urlsplit(address).path
        if urlsplit(address).hostname == "api.notion.com" and path.startswith("/v1/blocks/"):
            page = path.split("/")[3]
            if method == "GET" and path.endswith("/children"):
                if page not in self.pages:
                    return 404, {"message": "not found"}
                return 200, {"results": self.pages[page]}
            if method == "PATCH":
                for child in json.loads(body or b"{}").get("children", []):
                    text = "".join(r["text"]["content"] for r in child["paragraph"]["rich_text"])
                    self.notes.append((page, text))
                    if page in self.pages:
                        self.pages[page].append(line(f"note{len(self.notes)}", text, "paragraph"))
        if urlsplit(address).hostname == "gmail.googleapis.com":
            if method == "GET" and path.endswith("/threads"):
                limit = int(parse_qs(urlsplit(address).query)["maxResults"][0])
                return 200, {"threads": [{"id": tid} for tid in list(self.threads)[:limit]]}
            if method == "GET" and "/threads/" in path:
                tid = path.rsplit("/", 1)[-1]
                if tid not in self.threads:
                    return 404, {"error": {"message": "not found"}}
                return 200, {"id": tid, "messages": self.threads[tid]}
            query = parse_qs(urlsplit(address).query).get("q", [""])[0]
            if method == "GET" and path.endswith("/messages") and query != "in:sent":
                return self._search(query)
            if method == "GET" and "/messages/sent" in path:
                return self._sent_headers(path.rsplit("/", 1)[-1])
            if method == "POST" and path.endswith("/messages/send"):
                if self.send_status >= 300:
                    return self.send_status, {"error": {"message": "refused"}}
                payload = json.loads(body or b"{}")
                raw = base64.urlsafe_b64decode(payload["raw"] + "=" * (-len(payload["raw"]) % 4))
                sent = email.message_from_bytes(raw, policy=policy.default)
                text = str(sent.get_content()).strip()  # type: ignore[attr-defined]
                tid = payload.get("threadId") or f"thnew{len(self.sent)}"
                mid = f"sent{len(self.sent)}"
                carried = str(sent["Message-ID"] or "")
                kept = f"<{mid}@mail.example>" if self.rewrites_ids or not carried else carried
                extra = {"Message-ID": kept}
                if sent["X-Athena-Key"]:
                    extra["X-Athena-Key"] = str(sent["X-Athena-Key"])
                self.sent.append(
                    {
                        "id": mid,
                        "thread": payload.get("threadId", ""),
                        "thread_id": tid,
                        "to": str(sent["To"]),
                        "subject": str(sent["Subject"]),
                        "in_reply_to": str(sent["In-Reply-To"] or ""),
                        "text": text,
                        "message_id": kept,
                        "key": str(sent["X-Athena-Key"] or ""),
                    }
                )
                self.threads.setdefault(tid, []).append(mine(mid, text, to=str(sent["To"]), extra=extra))
                if self.lost:
                    return 503, {"error": {"message": "backend error"}}
                return 200, {"id": mid, "threadId": tid}
        return super().answer(method, address, headers, body)

    def _search(self, query: str) -> Any:
        """Sent mail searched the two ways a twin's reconcile asks; any other search is a bug."""
        if self.search_status >= 300:
            return self.search_status, {"error": {"message": "search failed"}}
        assert query.startswith("in:sent "), query
        if "rfc822msgid:" in query:
            wanted = query.split("rfc822msgid:", 1)[1].strip()
            hits = [s for s in self.sent if s["message_id"] == wanted]
        else:
            to = query.split("to:", 1)[1].split()[0]
            hits = [s for s in reversed(self.sent) if to in s["to"]]
        return 200, {"messages": [{"id": s["id"], "threadId": s["thread_id"]} for s in hits]}

    def _sent_headers(self, mid: str) -> Any:
        found = next((s for s in self.sent if s["id"] == mid), None)
        if found is None:
            return 404, {"error": {"message": "not found"}}
        headers = [{"name": "Message-ID", "value": found["message_id"]}]
        if found["key"]:
            headers.append({"name": "X-Athena-Key", "value": found["key"]})
        return 200, {"id": mid, "threadId": found["thread_id"], "payload": {"headers": headers}}

    def they_write(self, thread: str, text: str) -> None:
        msgs = self.threads.setdefault(thread, [])
        msgs.append(theirs(f"them{len(msgs)}", text))


class MissionEngine:
    """Judges and drafts a mission as the test says: `judge` and `draft` are the JSON it answers to
    each once the twin is live; until then (the setup, the rehearsal) it is the scripted engine."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self) -> None:
        self.judge: dict[str, Any] = {"state": "open", "note": "They asked two questions.", "confidence": 90}
        self.draft: dict[str, Any] = {"text": REPLY, "confidence": 91, "risks": []}
        self.calls: list[str] = []
        self.live = False  # until the twin is live, every call is the scripted engine's

    def probe(self) -> dict[str, Any]:
        return {"ok": True}

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        if not self.live:
            yield from ScriptedEngine().complete(messages, tools)
            return
        system = str(messages[0]["content"])
        if JUDGE_RULES in system:
            self.calls.append("judge")
            answer = self.judge
        elif DRAFT_RULES in system:
            self.calls.append("draft")
            answer = self.draft
        else:
            raise AssertionError("a call a mission never makes")
        yield TextDelta(json.dumps(answer))
        yield Usage(input_tokens=10, output_tokens=5)


def live_twin(world: MissionWorld, engine: MissionEngine | None = None) -> str:
    """A twin set up as the prototype stages it, rehearsed once on the scripted engine, gone live:
    Gmail first messages on Assist, replies on Auto at 80; Notion on Auto at 60."""
    twin_id = world.create()
    world.play(twin_id)
    world.stream(twin_id, "twin_rehearse", {"goal": GOAL})
    assert world.post(twin_id, "twin_golive")["state"] == "live"
    if engine is not None:
        engine.live = True
    return twin_id


def use(monkeypatch: pytest.MonkeyPatch, engine: MissionEngine) -> None:
    """Every route that builds an engine gets this one."""
    monkeypatch.setattr(engine_mod, "build_engine", lambda *a, **k: engine)


ROUTE = contracts.ROUTES


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def asked_thread(world: MissionWorld) -> None:
    world.threads[THREAD] = [mine("m1", FIRST), theirs("m2", ASKED)]


def start(world: MissionWorld, twin_id: str, thread: str = THREAD, status: int = 201) -> dict[str, Any]:
    r = world.client.post(ROUTE["twin_missions"].format(id=twin_id), json={"thread": thread, "goal": GOAL})
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def get(world: MissionWorld, twin_id: str, mission_id: str) -> Mission:
    r = world.client.get(ROUTE["twin_mission"].format(id=twin_id, mid=mission_id))
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


def waiting(world: MissionWorld) -> list[dict[str, Any]]:
    return world.client.get(ROUTE["cards"], params={"state": "waiting"}).json()["cards"]  # type: ignore[no-any-return]


def sign(world: MissionWorld, card_id: str, edited: str | None = None, status: int = 200) -> dict[str, Any]:
    body: dict[str, Any] = {"verdict": "approve"}
    if edited is not None:
        body["edited"] = {"text": edited}
    r = world.client.post(ROUTE["decision"].format(card_id=card_id), json=body)
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def held(
    world: MissionWorld, engine: MissionEngine, thread: str = THREAD
) -> tuple[str, dict[str, Any], dict[str, Any]]:
    """A live twin whose draft waits as a card (below the bar on a reply, Assist on a first message)."""
    twin_id = live_twin(world, engine)
    if thread == THREAD:
        asked_thread(world)
        engine.draft = {**engine.draft, "confidence": 70}
    else:
        engine.draft = {**engine.draft, "subject": "Your track 'Glass Harbor'"}
    mission = start(world, twin_id, thread)
    (card,) = waiting(world)
    return twin_id, mission, card
