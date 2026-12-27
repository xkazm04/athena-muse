"""What the person chose for the voice, and what the daemon says about it."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.server import create_app
from athena.settings import VOICE_ROWS
from athena.voice.manifest import MIB, Download, Package

OFF = {"engine": "off", "state": "off"}


def pack(size_mb: int) -> Package:
    one = Download("https://a.example/m", "0" * 64, size_mb * MIB, "file", ("model.bin",))
    return Package((one,), "run.exe", "0" * 64, size_mb * MIB)


PACKS = {"hear": pack(149), "speak": pack(357)}


def test_both_sides_are_off_at_first(client: TestClient) -> None:
    status = client.get("/voice").json()
    status.pop("here", None)  # by system: the next tests
    assert status == {"hear": OFF, "speak": OFF, "voice": "", "voices": [], "rate": 100}


@pytest.mark.parametrize("engine", ["off", "chatgpt", "on_device"])
def test_what_this_computer_would_need_is_told_whichever_engine_is_chosen(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, engine: str
) -> None:
    """ADR 0112: the size is on the card before the person chooses, and it is the one the install takes."""
    daemon = Daemon.open(tmp_path)
    installer = daemon.voice.installer
    monkeypatch.setattr(installer, "_package_of", PACKS.get)
    fetched: list[str] = []
    monkeypatch.setattr(installer, "_run", lambda side, *_: fetched.append(side))
    told: list[Any] = []
    daemon.events.listen(lambda e: told.append(e) if e["type"] == "voice" else None)
    http = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
    chosen = http.post("/settings/voice", json={"hear": engine, "speak": engine}).json()
    here = {"hear": {"state": "absent", "size_mb": 149}, "speak": {"state": "absent", "size_mb": 357}}
    assert chosen["here"] == http.get("/voice").json()["here"] == told[-1]["voice"]["here"] == here
    if engine == "on_device":
        assert [chosen[side]["size_mb"] for side in ("hear", "speak")] == [149, 357]
    begun = http.post("/voice/install", json={"side": "hear", "size_mb": here["hear"]["size_mb"]})
    assert begun.status_code == 200 and begun.json()["here"]["hear"] == {
        "state": "installing",
        "size_mb": 149,
    }
    assert begun.json()["hear"]["engine"] == engine  # a download chooses nothing
    daemon.store.close()


def test_a_ready_side_still_says_its_size(client: TestClient, daemon: Daemon, monkeypatch: Any) -> None:
    installer = daemon.voice.installer
    monkeypatch.setattr(installer, "_package_of", PACKS.get)
    monkeypatch.setattr(installer, "side", lambda side: {"engine": "on_device", "state": "ready"})
    status = client.get("/voice").json()
    assert status["here"]["hear"] == {"state": "ready", "size_mb": 149} and status["hear"] == OFF


def test_nothing_is_told_where_there_is_nothing_to_download(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(daemon.voice.installer, "_package_of", lambda side: None)
    assert "here" not in client.get("/voice").json()


def test_the_sides_are_chosen_apart_and_kept(tmp_path: Path) -> None:
    daemon = Daemon.open(tmp_path)
    daemon.voice.choose({"hear": "on_device", "speak": "chatgpt"})
    daemon.store.close()
    again = Daemon.open(tmp_path)
    status = again.voice.status()
    assert (status["hear"]["engine"], status["speak"]["engine"]) == ("on_device", "chatgpt")
    assert status["voice"] == "account" and [v["id"] for v in status["voices"]] == ["account"]
    again.voice.choose({"hear": "off"})
    assert again.voice.status()["speak"]["engine"] == "chatgpt"
    again.store.close()


def test_the_state_is_never_a_stored_one(client: TestClient, daemon: Daemon) -> None:
    client.post("/settings/voice", json={"hear": "on_device"})
    rows = [r[0] for r in daemon.store.query("SELECT key FROM settings WHERE key LIKE 'voice%'")]
    assert set(rows) <= set(VOICE_ROWS.values())
    assert client.get("/voice").json()["hear"]["state"] != "ready"


def test_a_voice_belongs_to_its_engine(client: TestClient) -> None:
    client.post("/settings/voice", json={"speak": "on_device", "voice": "bf_emma", "rate": 90})
    status = client.get("/voice").json()
    assert (status["voice"], status["rate"]) == ("bf_emma", 90)
    assert client.post("/settings/voice", json={"speak": "chatgpt", "voice": "bf_emma"}).status_code == 400
    assert client.get("/voice").json()["speak"]["engine"] == "on_device"
    assert client.post("/settings/voice", json={"speak": "chatgpt"}).json()["voice"] == "account"


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"hear": "cloud"},
        {"hear": None},
        {"speak": "off", "voice": "af_heart"},
        {"rate": 79},
        {"rate": 121},
        {"rate": True},
        {"rate": "100"},
        {"volume": 3},
        {"hear": "on_device", "rate": 500},
    ],
)
def test_one_bad_value_changes_nothing(client: TestClient, body: dict[str, Any]) -> None:
    before = client.get("/voice").json()
    assert client.post("/settings/voice", json=body).status_code == 400
    assert client.get("/voice").json() == before


def test_a_row_that_does_not_read_is_off(client: TestClient, daemon: Daemon) -> None:
    daemon.settings.set("voice_hear", "cloud")
    daemon.settings.set("voice_rate", "fast")
    status = client.get("/voice").json()
    assert status["hear"] == OFF and status["rate"] == 100


def test_every_change_is_told_to_the_windows(client: TestClient, daemon: Daemon) -> None:
    told: list[Any] = []
    daemon.events.listen(lambda e: told.append(e) if e["type"] == "voice" else None)
    client.post("/settings/voice", json={"speak": "chatgpt"})
    client.post("/settings/local-only", json={"local_only": True})
    assert [e["voice"]["speak"]["state"] for e in told] == ["absent", "refused"]
    client.post("/settings/local-only", json={"local_only": False})
    assert told[-1]["voice"]["speak"] == client.get("/voice").json()["speak"]


def test_local_only_leaves_the_models_on_this_computer_alone(client: TestClient) -> None:
    client.post("/settings/local-only", json={"local_only": True})
    assert client.post("/settings/voice", json={"hear": "on_device", "speak": "on_device"}).status_code == 200
    assert client.get("/voice").json()["hear"]["state"] != "refused"
