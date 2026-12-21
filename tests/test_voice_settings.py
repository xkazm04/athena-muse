"""What the person chose for the voice, and what the daemon says about it."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.settings import VOICE_ROWS

OFF = {"engine": "off", "state": "off"}


def test_both_sides_are_off_at_first(client: TestClient) -> None:
    assert client.get("/voice").json() == {"hear": OFF, "speak": OFF, "voice": "", "voices": [], "rate": 100}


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
