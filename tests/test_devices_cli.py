"""``athena-devices``: what each command says and how it ends, and that nothing an app or a script is given
leads to an approval (ADR 0202)."""

from __future__ import annotations

import ast
import importlib.util
import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.links import tools as link_tools
from athena.peer import check, cli, plain
from athena.peer import connect as peer_connect
from athena.peer.listener import PeerHost
from athena.server import create_app
from links_kit import Engine, use
from peer_kit import TOKEN, free_port, knockable

HOLDER = {"port": 1, "token": "never-printed"}
LAPTOP = {"peer_id": "dev_bbbbbbbbbbbb", "name": "Laptop", "kind": "pc", "presence": "online"}
PHONE = {"peer_id": "dev_cccccccccccc", "name": "Phone", "kind": "phone", "presence": None}


def connecting(state: str, **more: Any) -> dict[str, Any]:
    return {
        "connect_id": "job_1",
        "state": state,
        "name": "LAPTOP",
        "address": "100.64.0.9",
        "started": "2026-12-30T10:00:00+00:00",
        "expires_at": "2026-12-30T10:30:00+00:00",
        **more,
    }


def devices(**more: Any) -> dict[str, Any]:
    return {
        "ok": True,
        "self": {"device_id": "dev_aaaaaaaaaaaa", "name": "Desk"},
        "peers": [],
        "pending": [],
        "overlay": {"state": "up"},
        "listener": {"up": True},
        **more,
    }


class App:
    """The app's side in the shapes of the contract: an answer for each route, and what was asked."""

    def __init__(self, **answers: Any) -> None:
        self.asked: list[tuple[str, str, Any]] = []
        self.answers = answers
        self.client = httpx.Client(transport=httpx.MockTransport(self._answer), base_url="http://app")

    def _answer(self, request: httpx.Request) -> httpx.Response:
        self.asked.append((request.method, request.url.path, json.loads(request.content or b"null")))
        found = self.answers[f"{request.method} {request.url.path}"]
        if isinstance(found, list):
            found = found.pop(0) if len(found) > 1 else found[0]
        status, body = found if isinstance(found, tuple) else (200, found)
        return httpx.Response(status, json=body)

    def run(self, *argv: str) -> int:
        return cli.main(["--data", "nowhere", *argv], client=self.client)


def app(answers: dict[str, Any]) -> App:
    made = App()
    made.answers = answers
    return made


NETWORK = {
    "state": "up",
    "peers": [
        {"name": "LAPTOP", "ip": "100.64.0.9", "os": "windows", "online": True},
        {"name": "Twin", "ip": "100.64.0.10", "os": "windows", "online": True},
        {"name": "Twin", "ip": "100.64.0.11", "os": "windows", "online": False},
        {"name": "Pocket", "ip": "100.64.0.12", "os": "iOS", "online": True},
    ],
}


@pytest.mark.parametrize(
    ("state", "more", "code", "words"),
    [
        ("asking", {}, 3, "Open Athena there"),
        ("waiting_there", {}, 3, "Approve it there"),
        ("waiting_here", {}, 3, "on this computer"),
        ("connected", {"peer_id": "dev_bbbbbbbbbbbb"}, 0, "Connected with LAPTOP"),
        ("declined", {}, 1, "declined"),
        ("expired", {}, 1, "in time"),
        ("wire_mismatch", {"older": "here"}, 1, "Update it here"),
        ("wire_mismatch", {"older": "there"}, 1, "Update it there"),
    ],
)
def test_each_step_says_what_to_do_and_ends_as_it_stands(
    capsys: pytest.CaptureFixture[str], state: str, more: dict[str, Any], code: int, words: str
) -> None:
    view = connecting(state, **more)
    made = app(
        {"POST /devices/connect": {"ok": True, "connect": view}, "GET /devices": devices(connect=view)}
    )
    assert made.run("connect") == code
    assert words in capsys.readouterr().out
    assert made.asked == [("POST", "/devices/connect", {})]
    assert made.run("wait", "--seconds", "0") == code
    assert words in capsys.readouterr().out
    assert made.run("wait", "--seconds", "0", "--json") == code
    assert json.loads(capsys.readouterr().out)["connect"]["state"] == state


def test_waiting_ends_as_soon_as_a_person_answered(monkeypatch: pytest.MonkeyPatch) -> None:
    slept: list[float] = []
    monkeypatch.setattr(cli.time, "sleep", slept.append)
    steps = [devices(connect=connecting(s)) for s in ("waiting_there", "waiting_here", "connected")]
    assert app({"GET /devices": steps}).run("wait", "--seconds", "30") == 0
    assert len(slept) == 2 and max(slept) <= cli.LOOK_EVERY_S
    assert app({"GET /devices": devices()}).run("wait") == 1  # it asks for nothing


def test_a_computer_is_named_or_given_by_its_address(capsys: pytest.CaptureFixture[str]) -> None:
    made = app(
        {
            "GET /devices/overlay": NETWORK,
            "POST /devices/connect": {"ok": True, "connect": connecting("asking")},
        }
    )
    for said in ("laptop", "100.64.0.9"):
        assert made.run("connect", "--to", said) == 3
        assert made.asked[-1] == ("POST", "/devices/connect", {"address": "100.64.0.9"})
    capsys.readouterr()
    asked = len([a for a in made.asked if a[0] == "POST"])
    assert made.run("connect", "--to", "Twin") == 1
    assert "100.64.0.10, 100.64.0.11" in capsys.readouterr().err
    assert made.run("connect", "--to", "Pocket") == 1  # a phone has a code of its own
    err = capsys.readouterr().err
    assert "No computer is called Pocket" in err and "LAPTOP" in err
    assert len([a for a in made.asked if a[0] == "POST"]) == asked


def test_more_than_one_computer_is_listed_and_one_already_connected_is_done(
    capsys: pytest.CaptureFixture[str],
) -> None:
    choices = [{"name": "LAPTOP", "address": "100.64.0.9", "online": True}]
    no = {"ok": False, "error": "choose_computer", "reason": "Which one?", "choices": choices}
    assert app({"POST /devices/connect": (409, no)}).run("connect") == 1
    assert "LAPTOP (100.64.0.9), on" in capsys.readouterr().out
    assert app({"POST /devices/connect": (409, no)}).run("connect", "--json") == 1
    assert json.loads(capsys.readouterr().out)["choices"] == choices
    done = {"ok": False, "error": "already_connected", "reason": "They are connected."}
    assert app({"POST /devices/connect": (409, done)}).run("connect") == 0
    absent = {"ok": False, "error": "overlay_absent", "reason": "Tailscale is not installed."}
    assert app({"POST /devices/connect": (409, absent)}).run("connect", "--json") == 1
    assert json.loads(capsys.readouterr().out.splitlines()[-1])["error"] == "overlay_absent"


def test_status_tells_what_is_there_and_what_waits(capsys: pytest.CaptureFixture[str]) -> None:
    seen = devices(peers=[LAPTOP, PHONE], pending=[{}], overlay={"state": "logged_out"})
    assert app({"GET /devices": seen}).run("status") == 0
    out = capsys.readouterr().out
    assert "Laptop: answers now" in out and "not signed in" in out and "Phone" not in out
    assert "A request waits for you in Athena's window" in out


def test_the_check_reads_its_lines_out(capsys: pytest.CaptureFixture[str]) -> None:
    lines = [
        {"what": "hello_out", "state": "works"},
        {"what": "apps", "state": "not_ready", "reason": "Laptop offers no app yet."},
    ]
    route = f"POST /devices/{LAPTOP['peer_id']}/check"
    seen = devices(peers=[LAPTOP, PHONE])
    assert app({"GET /devices": seen, route: {"ok": True, "lines": lines}}).run("check") == 0
    out = capsys.readouterr().out
    assert "This computer reaches Laptop: works" in out
    assert "Apps Laptop offers: not ready. Laptop offers no app yet." in out
    lines[0] = {"what": "hello_out", "state": "failed", "reason": "Laptop did not answer."}
    assert app({"GET /devices": seen, route: {"ok": True, "lines": lines}}).run("check", "LAPTOP") == 1
    two = devices(peers=[LAPTOP, {**LAPTOP, "peer_id": "dev_dddddddddddd", "name": "Attic"}])
    capsys.readouterr()
    assert app({"GET /devices": two}).run("check") == 1
    assert "Say which computer you mean" in capsys.readouterr().err
    assert app({"GET /devices": devices(peers=[PHONE])}).run("check") == 1


def test_an_app_that_is_closed_is_not_a_refusal(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert cli.main(["--data", str(tmp_path), "status"]) == 2
    (tmp_path / "daemon.json").write_text(json.dumps(HOLDER), encoding="utf-8")
    assert cli.main(["--data", str(tmp_path), "status", "--json"]) == 2  # nothing listens on that port
    said = capsys.readouterr()
    assert HOLDER["token"] not in said.out + said.err


def test_stopping_says_whether_it_was_asking(capsys: pytest.CaptureFixture[str]) -> None:
    for stopped, words in ((True, "stopped asking"), (False, "was not asking")):
        assert app({"DELETE /devices/connect": {"ok": True, "stopped": stopped}}).run("stop") == 0
        assert words in capsys.readouterr().out


def test_what_another_computer_calls_itself_is_one_plain_line() -> None:
    assert plain.shown("Lap\u202etop\n\x1b[31mApprove") == "Lap top [31mApprove"
    assert plain.shown("") == "a computer"


# --- nothing here approves ------------------------------------------------------------------------------

#: The doors a person's yes goes through, by route and by the call behind it.
YES = ("/devices/pending", "/decisions", "/peer/decisions")
CALLS = {"answer_pending", "approve", "resolve", "admit", "mint_token", "deliver", "sign"}


def _calls(source: str) -> set[str]:
    return {
        node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Call)
    }


def test_there_is_no_command_that_approves() -> None:
    assert set(cli.COMMANDS) == {"status", "connect", "wait", "check", "stop"}
    for word in ("approve", "accept", "yes", "decline"):
        with pytest.raises(SystemExit):
            cli.parser().parse_args(["--data", "x", word])


@pytest.mark.parametrize("part", [cli, plain, check, link_tools])
def test_neither_the_command_line_nor_a_link_tool_leads_to_an_approval(part: Any) -> None:
    source = Path(part.__file__).read_text(encoding="utf-8")
    assert [door for door in YES if door in source] == []
    # `Path.resolve` is the one harmless namesake, in the check
    assert _calls(source) & CALLS <= ({"resolve"} if part is check else set())


def test_no_command_calls_a_door_of_the_persons() -> None:
    view = connecting("waiting_here")
    route = f"POST /devices/{LAPTOP['peer_id']}/check"
    made = app(
        {
            "GET /devices": devices(connect=view, peers=[LAPTOP], pending=[{"pairing_id": "pair_1"}]),
            "GET /devices/overlay": NETWORK,
            "POST /devices/connect": {"ok": True, "connect": view},
            "DELETE /devices/connect": {"ok": True, "stopped": True},
            route: {"ok": True, "lines": []},
        }
    )
    every: dict[str, list[str]] = {"connect": ["--to", "LAPTOP"], "wait": ["--seconds", "0"]}
    for command in cli.COMMANDS:
        made.run(command, *every.get(command, []))
    assert not [path for _, path, _ in made.asked if path.startswith(YES)]
    assert {path for _, path, _ in made.asked} == {
        "/devices",
        "/devices/overlay",
        "/devices/connect",
        f"/devices/{LAPTOP['peer_id']}/check",
    }


def test_the_states_told_are_the_contracts() -> None:
    from typing import get_args

    for state in get_args(peer_connect.ConnectState):
        assert "does not know" not in plain.standing(connecting(state))
    assert "does not know" in plain.standing(connecting("new"))
    assert set(plain.CHECKS) == set(get_args(check.CheckWhat))


# --- what the /connect skill finds out first ------------------------------------------------------------


def test_the_skill_finds_the_athena_that_answers(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    script = Path(__file__).parents[1] / "scripts" / "connect.py"
    spec = importlib.util.spec_from_file_location("connect_script", script)
    assert spec is not None and spec.loader is not None
    skill = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(skill)
    monkeypatch.setenv("APPDATA", str(tmp_path))
    monkeypatch.delenv("ATHENA_DATA_DIR", raising=False)
    monkeypatch.setattr(skill, "let_in", lambda: False)
    assert skill.main([]) == 2
    assert json.loads(capsys.readouterr().out)["running"] == []
    data = tmp_path / skill.FOLDERS["source"]
    data.mkdir()
    (data / "daemon.json").write_text(json.dumps(HOLDER), encoding="utf-8")

    def health(url: str, **_k: Any) -> httpx.Response:
        assert url == "http://127.0.0.1:1/health"
        return httpx.Response(200, json={"ok": True})

    monkeypatch.setattr(skill.httpx, "get", health)
    assert skill.main([]) == 0
    out = capsys.readouterr().out
    assert json.loads(out)["running"] == [{"kind": "source", "data": str(data), "port": 1}]
    assert HOLDER["token"] not in out
    assert "localport=17491" in json.loads(out)["firewall_command"]
    # the folders are the app's own
    tauri = script.parents[1] / "apps" / "desktop" / "src-tauri"
    for kind, name in (("source", "tauri.conf.json"), ("installed", "tauri.release.conf.json")):
        assert json.loads((tauri / name).read_text(encoding="utf-8"))["identifier"] == skill.FOLDERS[kind]


# --- the whole way ---------------------------------------------------------------------------------------


@pytest.fixture
def two_athenas(tmp_path: Path) -> Iterator[tuple[Daemon, Daemon]]:
    """Two whole Athenas that know nothing of each other and find each other by a knock."""
    made: list[Daemon] = []
    ports = {"Desk": free_port(), "Laptop": free_port()}
    for name, port in ports.items():
        daemon = Daemon.open(tmp_path / name)
        daemon.peers = peers = knockable(tmp_path / f"peer-{name}", name, port=port)
        create_app(daemon, TOKEN)
        peers.same_account = lambda _address: True  # the app put the real question there
        peers.connecting.port = next(p for n, p in ports.items() if n != name)
        peers.reconcile()
        made.append(daemon)
    yield made[0], made[1]
    for daemon in made:
        assert daemon.peers is not None
        daemon.peers.close()
        daemon.store.close()


def test_the_whole_way_from_asking_to_the_check(
    two_athenas: tuple[Daemon, Daemon], monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    from athena.peer import devices as peer_devices
    from athena.peer import replicate

    desk, laptop = two_athenas
    a, b = desk.peers, laptop.peers
    assert a is not None and b is not None
    client = TestClient(create_app(desk, TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    a.same_account = lambda _address: True

    def run(*argv: str) -> tuple[int, str]:
        code = cli.main(["--data", "nowhere", *argv], client=client)
        said = capsys.readouterr()
        return code, said.out + said.err

    def beat() -> None:
        for _ in range(2):
            a.tick()
            b.tick()

    def yes(host: PeerHost) -> None:  # the person, in the window of that computer
        [record] = host.pairings.pending()
        assert peer_devices.answer_pending(host, {"choice": "approve"}, record.pairing_id)[0] == 200

    assert run("wait", "--seconds", "0")[0] == 1
    assert run("connect", "--to", "127.0.0.1")[0] == 3
    beat()
    code, said = run("wait", "--seconds", "0")
    assert code == 3 and "Approve it there" in said
    assert a.pairings.pending() == [] and b.registry.rows() == []  # nothing without a yes
    yes(b)
    beat()
    code, said = run("wait", "--seconds", "0")
    assert code == 3 and "Approve it here too" in said and "A request waits for you" in run("status")[1]
    yes(a)
    beat()
    assert run("wait", "--seconds", "0")[0] == 0
    assert run("connect", "--to", "127.0.0.1")[0] == 0  # they are connected already

    b.presence.probe_all()
    look = replicate._PULLERS[b]
    monkeypatch.setattr(a, "wait", lambda _s: look.pull_all())
    monkeypatch.setattr(check, "MEMORY_WAIT_S", 5.0)
    engine = Engine("Yes.")
    engine.simulated = False
    use(monkeypatch, engine)
    code, said = run("check", "laptop")
    assert code == 0, said
    assert said.count(": works") == 5 and said.count(": not ready") == 2
    assert run("stop")[0] == 0
