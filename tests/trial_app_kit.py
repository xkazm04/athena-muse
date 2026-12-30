"""A stand-in for the free trial's gateway and its page, on loopback, held to the contract
(`services/trial/athena_trial/contract.py`): it checks every signature, time and number used once, gives a
pass for a code, counts what is spent, answers in Anthropic's format and refuses with the contract's own
words. The real daemon is driven against it (`tests/test_trial_*.py`), and `python tests/trial_app_kit.py
--port N` serves one to look at the app with. Its answers are made up."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import secrets
import threading
import time
import urllib.parse
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, get_args

import pytest
from nacl import exceptions, signing
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.server import create_app
from athena.trial import part
from athena_trial import contract
from athena_trial.contract import PATHS, Grant, Plan, Refusal

GIFT = 5_000_000
MODELS = ("claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5")
FINAL = set(get_args(Refusal)) - {"busy", "paused"}


def unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def stamp(when: datetime) -> str:
    return when.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def in_days(days: float) -> str:
    return stamp(datetime.now(UTC) + timedelta(days=days))


@dataclass
class Seen:
    """One request as it came."""

    method: str
    path: str
    headers: dict[str, str]
    body: bytes

    def json(self) -> Any:
        return json.loads(self.body)


class Refuse(Exception):
    def __init__(self, code: str, **more: Any) -> None:
        super().__init__(code)
        self.code, self.more = code, more


@dataclass
class Gateway:
    """The stand-in's state. Everything a test turns stands here."""

    url: str = ""
    #: Codes that may be exchanged once, each with the challenge it was made with ("" for a typed one).
    codes: dict[str, str] = field(default_factory=dict)
    grants: list[Grant] = field(
        default_factory=lambda: [{"kind": "gift", "granted_micro": GIFT, "spent_micro": 0}]
    )
    state: contract.PersonState = "active"
    paused: bool = False
    held_micro: int = 0  # set aside by calls that still run
    plan: Plan | None = None
    plan_offered: bool = False
    #: What the next calls to a path are refused with, in order; `messages` alone when no path is named.
    refusals: dict[str, list[str]] = field(default_factory=dict)
    #: What one answer costs, and what it says.
    costs_micro: int = 60_000
    says: str = "Here is a thought."
    retry_after: str = ""
    #: An answer of Anthropic's own, passed on as it is: (status, body).
    anthropic: tuple[int, dict[str, Any]] | None = None
    #: What an answer's stream ends with in place of its end.
    breaks_with: dict[str, Any] | None = None
    down: bool = False  # the connection is closed without an answer
    page_says: str = ""  # an error the page sends the browser back with, in place of a code
    seen: list[Seen] = field(default_factory=list)
    passes: dict[str, str] = field(default_factory=dict)  # a pass, and the public key it was given to
    onces: set[str] = field(default_factory=set)
    lock: Any = field(default_factory=threading.RLock)

    # --- what a test asks ---------------------------------------------------------------------------------

    def calls(self, path: str = "messages", method: str = "") -> list[Seen]:
        return [s for s in self.seen if s.path == PATHS[path] and method in ("", s.method)]

    def new_code(self, challenge: str = "") -> str:
        letters = "".join(secrets.choice(contract.CODE_LETTERS) for _ in range(contract.CODE_LENGTH))
        half = contract.CODE_LENGTH // 2
        code = f"{letters[:half]}-{letters[half:]}"
        self.codes[code] = challenge
        return code

    def spend(self, micro: int) -> None:
        with self.lock:
            self.grants[0]["spent_micro"] += micro

    @property
    def left(self) -> int:
        whole = sum(g["granted_micro"] - g["spent_micro"] for g in self.grants)
        return max(0, whole - self.held_micro)

    def standing(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "state": self.state,
            "paused": self.paused,
            "left_micro": self.left,
            "grants": [dict(g) for g in self.grants],
            "plan_offered": self.plan_offered,
        }
        if self.plan is not None:
            out["plan"] = dict(self.plan)
        return out

    # --- the calls ----------------------------------------------------------------------------------------

    def refuse_next(self, path: str) -> None:
        waiting = self.refusals.get(path)
        if waiting:
            code = waiting.pop(0) if len(waiting) > 1 else waiting[0]
            raise Refuse(code)

    def check(self, seen: Seen) -> None:
        """The pass and the signature, by the contract."""
        given = {name: seen.headers.get(name, "") for name in contract.PASS_HEADERS}
        public = self.passes.get(given["authorization"].removeprefix("Bearer "))
        if public is None:
            raise Refuse("pass_unknown")
        try:
            said = datetime.strptime(given["athena-time"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
            assert abs((datetime.now(UTC) - said).total_seconds()) <= contract.CLOCK_SKEW_S
            assert len(unb64(given["athena-once"])) == 16 and given["athena-once"] not in self.onces
            text = contract.signed_text(
                seen.method,
                seen.path,
                given["athena-time"],
                given["athena-once"],
                hashlib.sha256(seen.body).hexdigest(),
            )
            signing.VerifyKey(unb64(public)).verify(text, unb64(given["athena-signature"]))
        except (ValueError, AssertionError, exceptions.BadSignatureError) as e:
            raise Refuse("signature_wrong") from e
        self.onces.add(given["athena-once"])

    def redeem(self, body: dict[str, Any]) -> dict[str, Any]:
        self.refuse_next("passes")
        code = body["code"]
        if code not in self.codes:
            raise Refuse("code_wrong")
        challenge = self.codes[code]
        verifier = body.get("verifier", "")
        if challenge != (b64(hashlib.sha256(verifier.encode()).digest()) if verifier else ""):
            raise Refuse("code_wrong")
        try:
            key = signing.VerifyKey(unb64(body["public_key"]))
            key.verify(contract.redeem_text(code, body["public_key"]), unb64(body["signature"]))
        except (ValueError, exceptions.BadSignatureError) as e:
            raise Refuse("signature_wrong") from e
        del self.codes[code]
        self.passes.clear()  # one person has one pass
        given = secrets.token_urlsafe(32)
        self.passes[given] = body["public_key"]
        return {**self.standing(), contract.PASS_FIELD: given}

    def message(self, seen: Seen) -> Iterator[bytes]:
        self.refuse_next("messages")
        body = seen.json()
        if body.get("model") not in MODELS or body.get("max_tokens", 0) > 16_000:
            raise Refuse("not_allowed")
        if self.state == "stopped":
            raise Refuse("stopped")
        if self.paused:
            raise Refuse("paused")
        if self.left <= 0:
            raise Refuse("used_up", plan_offered=self.plan_offered)
        self.spend(self.costs_micro)
        return self._answer(body["model"])

    def _answer(self, model: str) -> Iterator[bytes]:
        def event(data: dict[str, Any]) -> bytes:
            return f"event: {data['type']}\ndata: {json.dumps(data)}\n\n".encode()

        usage = {"input_tokens": 1000, "output_tokens": 1}
        yield event({"type": "message_start", "message": {"id": "msg_1", "model": model, "usage": usage}})
        yield event(
            {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}}
        )
        for word in self.says.split(" "):
            delta = {"type": "text_delta", "text": word + " "}
            yield event({"type": "content_block_delta", "index": 0, "delta": delta})
        if self.breaks_with is not None:
            yield event({"type": "error", "error": self.breaks_with})
            return
        yield event({"type": "content_block_stop", "index": 0})
        yield event(
            {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 50}}
        )
        yield event({"type": "message_stop"})


def _handler(gateway: Gateway) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _send(self, status: int, body: bytes, kind: str = "application/json", **more: str) -> None:
            self.send_response(status)
            self.send_header("content-type", kind)
            self.send_header("content-length", str(len(body)))
            for name, value in more.items():
                self.send_header(name.replace("_", "-"), value)
            self.end_headers()
            self.wfile.write(body)

        def _refused(self, code: str, more: dict[str, Any]) -> None:
            error = {"type": "athena_trial", "code": code, "message": "in the gateway's own words", **more}
            headers = {"x_should_retry": "false"} if code in FINAL else {}
            if gateway.retry_after and code not in FINAL:
                headers["retry_after"] = gateway.retry_after
            self._send(contract.STATUS[code], json.dumps({"error": error}).encode(), **headers)

        def _page(self, query: dict[str, str]) -> None:
            """The site: it signs nobody in, and sends the browser back at once."""
            back = {"state": query["state"]}
            if gateway.page_says:
                back["error"] = gateway.page_says
            else:
                back["code"] = gateway.new_code(query["code_challenge"])
            where = f"{query['redirect_uri']}?{urllib.parse.urlencode(back)}"
            self._send(302, b"", location=where)

        def _do(self) -> None:
            url = urllib.parse.urlsplit(self.path)
            body = self.rfile.read(int(self.headers.get("content-length") or 0))
            seen = Seen(self.command, url.path, {k.lower(): v for k, v in self.headers.items()}, body)
            if url.path == "/page":
                return self._page(dict(urllib.parse.parse_qsl(url.query)))
            with gateway.lock:
                gateway.seen.append(seen)
                if gateway.down:
                    self.close_connection = True
                    return None
                try:
                    if (seen.method, url.path) == ("POST", PATHS["passes"]):
                        return self._send(200, json.dumps(gateway.redeem(seen.json())).encode())
                    gateway.check(seen)
                    match (seen.method, url.path):
                        case ("GET", "/v1/pass"):
                            gateway.refuse_next("pass")
                            return self._send(200, json.dumps(gateway.standing()).encode())
                        case ("DELETE", "/v1/pass"):
                            gateway.passes.clear()
                            return self._send(200, b"{}")
                        case ("POST", "/v1/plan"):
                            if gateway.plan is None and not gateway.plan_offered:
                                raise Refuse("no_plan")
                            page = "manage" if gateway.plan is not None else "take"
                            where = {"url": f"{gateway.url}/pay", "page": page}
                            return self._send(200, json.dumps(where).encode())
                        case ("POST", "/v1/messages"):
                            if gateway.anthropic is not None:
                                status, said = gateway.anthropic
                                return self._send(status, json.dumps(said).encode())
                            answer = b"".join(gateway.message(seen))
                            return self._send(200, answer, "text/event-stream")
                    raise Refuse("not_found")
                except Refuse as e:
                    return self._refused(e.code, e.more)

        do_GET = do_POST = do_DELETE = _do

        def log_message(self, format: str, *args: Any) -> None:
            return

    return Handler


@contextmanager
def serving(port: int = 0, gateway: Gateway | None = None) -> Iterator[Gateway]:
    gateway = gateway or Gateway()
    server = ThreadingHTTPServer(("127.0.0.1", port), _handler(gateway))
    server.daemon_threads = True
    gateway.url = f"http://127.0.0.1:{server.server_address[1]}"
    thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.02}, daemon=True)
    thread.start()
    try:
        yield gateway
    finally:
        server.shutdown()
        server.server_close()


class Person:
    """Somebody at an Athena with a folder of its own, and the gateway its variables name."""

    def __init__(self, daemon: Daemon, client: TestClient, gateway: Gateway) -> None:
        self.daemon, self.client, self.gateway = daemon, client, gateway

    def view(self) -> dict[str, Any]:
        found: dict[str, Any] = self.client.get("/trial").json()
        return found

    def takes(self) -> dict[str, Any]:
        """The invitation, by a typed code."""
        got = self.client.post("/trial/code", json={"code": self.gateway.new_code()})
        assert got.status_code == 200, got.text
        found: dict[str, Any] = got.json()
        return found

    def chooses(self, engine: str = "athena_trial") -> None:
        got = self.client.post("/settings/engine", json={"engine": engine})
        assert got.status_code == 200, got.text

    def asks(self, text: str = "What should I do first?") -> list[dict[str, Any]]:
        """One turn outside any project, its events."""
        got = self.client.post("/run", json={"text": text, "space_id": ""})
        assert got.status_code == 200, got.text
        return [json.loads(line) for line in got.text.splitlines()]


@pytest.fixture
def gateway(monkeypatch: pytest.MonkeyPatch) -> Iterator[Gateway]:
    with serving() as stand_in:
        monkeypatch.setenv("ATHENA_TRIAL_URL", stand_in.url)
        monkeypatch.setenv("ATHENA_TRIAL_PAGE", f"{stand_in.url}/page")
        monkeypatch.setattr(part, "SETTLES_S", 0.0)
        monkeypatch.setattr(part, "AGAIN_S", 0.05)
        yield stand_in


@pytest.fixture
def person(disk: Daemon, gateway: Gateway) -> Iterator[Person]:
    client = TestClient(create_app(disk, token="t"), headers={"Authorization": "Bearer t"})
    yield Person(disk, client, gateway)
    disk.trial.close()


def until(true: Callable[[], object], seconds: float = 8.0) -> None:
    """Waits for something another thread does."""
    end = time.monotonic() + seconds
    while not true():
        assert time.monotonic() < end, "it did not happen in time"
        time.sleep(0.01)


def main() -> None:
    """Serves one to look at the app with. `--code` may be typed as often as wanted, and `--spent` is what is
    gone of the package already, in dollars."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--code", default="TRYA-2345")
    ap.add_argument("--spent", type=float, default=1.8)
    ap.add_argument("--plan-offered", action="store_true")
    args = ap.parse_args()
    gateway = Gateway(plan_offered=args.plan_offered)
    gateway.grants = [
        {
            "kind": "gift",
            "granted_micro": GIFT,
            "spent_micro": int(args.spent * 1_000_000),
            "until": in_days(23),
        }
    ]
    gateway.says = "(Made up) Here is a thought about that."
    with serving(args.port, gateway):
        print(f"a stand-in gateway at {gateway.url}, code {args.code}", flush=True)
        while True:
            gateway.codes.setdefault(args.code, "")
            time.sleep(0.2)


if __name__ == "__main__":
    main()
