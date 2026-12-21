"""A seal that cannot be read is not "no key" (ADR 0059): the store says `locked`, the engine stops with
the reason, and nothing simulated stands in. The old plain file's move into the seal is monotonic: a
sealed key is never overwritten by it, and a deletion that did not finish is said."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
from starlette.testclient import TestClient

from athena import routes_turn
from athena.app import Daemon
from athena.connectors.seal import MemorySeal, SealUnavailable
from athena.engine import EngineError, blocked, build_engine, choose, options, status
from athena.errors import ApiError
from athena.keys import FILE_NAME, SEAL_NAME, SEAL_NAMES, KeyStore
from athena.server import create_app

OLD = "sk-old-plain-0001"
NEW = "sk-new-sealed-0002"


@pytest.fixture(autouse=True)
def _no_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.delenv("META_API_KEY", raising=False)
    routes_turn.TRANSPORT = None
    yield
    routes_turn.TRANSPORT = None


class OsSeal(MemorySeal):
    kind = "keyring"


class LockedSeal(OsSeal):
    """The keystore is there, but locked: every read and write raises."""

    def seal(self, name: str, value: str) -> None:
        raise SealUnavailable("the keystore is locked")

    def unseal(self, name: str) -> str | None:
        raise SealUnavailable("the keystore is locked")

    def destroy(self, name: str) -> None:
        pass  # the keystore swallows a failed delete, as KeyringSeal does


def legacy(data_dir: Path, key: str = OLD) -> Path:
    path = data_dir / FILE_NAME
    path.write_text(json.dumps({"key": key}), encoding="utf-8")
    return path


# --- a locked seal ----------------------------------------------------------------------------------


def test_a_locked_seal_reads_locked_never_absent(tmp_path: Path) -> None:
    keys = KeyStore(tmp_path, seal=LockedSeal())
    assert keys.source() == "locked" and keys.sources() == {
        "meta": "locked",
        "anthropic": "locked",
        "openai": "locked",
    }
    assert keys.get() is None and "locked" in keys.locked("meta")


def test_with_nothing_chosen_a_locked_seal_stops_the_turn_rather_than_simulate(tmp_path: Path) -> None:
    keys = KeyStore(tmp_path, seal=LockedSeal())
    assert choose(keys) == "muse"  # not `scripted`: a key may rest in the seal
    with pytest.raises(EngineError) as e:
        build_engine(keys)
    assert "could not be read" in e.value.reason and "the keystore is locked" in e.value.reason
    assert blocked(keys) == e.value.reason and status(keys)["key"] == "locked"


@pytest.mark.parametrize(("engine", "provider"), [("muse", "Meta"), ("claude_api", "Anthropic")])
def test_a_chosen_keyed_engine_names_the_locked_seal_not_a_missing_key(
    tmp_path: Path, engine: str, provider: str
) -> None:
    keys = KeyStore(tmp_path, seal=LockedSeal())
    with pytest.raises(EngineError) as e:
        build_engine(keys, stored=engine)
    assert f"{provider} key" in e.value.reason and "there is no" not in e.value.reason
    offered = {o["id"]: o for o in options(keys)}
    assert offered[engine]["readiness"] == "no_key"  # it cannot be picked; the reason says why
    assert offered[engine]["reason"] == e.value.reason


def test_the_environment_key_still_wins_over_a_locked_seal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("META_API_KEY", "sk-from-env")
    keys = KeyStore(tmp_path, seal=LockedSeal())
    assert keys.source() == "env" and keys.locked("meta") == "" and keys.get() == "sk-from-env"
    assert build_engine(keys).id == "muse"


def test_a_locked_seal_through_the_daemon_is_engine_unavailable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[httpx.Request] = []
    routes_turn.TRANSPORT = httpx.MockTransport(lambda r: sent.append(r) or httpx.Response(500))
    monkeypatch.setattr("athena.keys.select_seal", lambda _root: LockedSeal())
    daemon = Daemon.open(tmp_path)
    try:
        client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
        run = client.post("/run", json={"text": "hello", "space_id": ""})
        assert run.status_code == 503 and run.json()["error"] == "engine_unavailable"
        assert "the keystore is locked" in run.json()["reason"]
        assert client.get("/engine").json()["key"] == "locked"
        assert client.get("/settings").json()["keys"]["meta"] == "locked"
        assert sent == []  # nothing simulated, nothing sent
    finally:
        daemon.store.close()


# --- the move from the old plain file -----------------------------------------------------------


class Undeletable:
    """Makes the old plain file's unlink fail (an antivirus holding it open, a read-only folder)."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, path: Path) -> None:
        original = Path.unlink

        def unlink(self: Path, missing_ok: bool = False) -> None:
            if self == path:
                raise PermissionError("held open")
            original(self, missing_ok=missing_ok)

        monkeypatch.setattr(Path, "unlink", unlink)


def test_a_newer_sealed_key_is_never_overwritten_by_the_old_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    path = legacy(tmp_path)
    seal = OsSeal()
    Undeletable(monkeypatch, path)
    first = KeyStore(tmp_path, seal=seal)  # moved in, but the file could not be deleted
    assert path.exists() and seal.unseal(SEAL_NAME) == OLD
    assert "could not be deleted" in first.notice
    first.save(NEW)  # the person replaces the key; the file still cannot go
    assert "could not be deleted" in first.notice  # said, not cleared
    again = KeyStore(tmp_path, seal=seal)  # the next start
    assert again.get() == NEW and seal.unseal(SEAL_NAME) == NEW  # the old file did not win
    assert OLD not in again.notice and NEW not in again.notice


def test_the_old_file_is_deleted_once_the_seal_holds_its_key(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    seal = OsSeal()
    seal.seal(SEAL_NAME, OLD)  # moved in by an earlier start whose delete failed
    keys = KeyStore(tmp_path, seal=seal)
    assert not path.exists() and keys.get() == OLD and keys.notice == ""


def test_an_old_file_beside_a_different_sealed_key_is_kept_and_said(tmp_path: Path) -> None:
    # A keystore shared by two data folders: neither key is lost, and the sealed one is used.
    path = legacy(tmp_path)
    seal = OsSeal()
    seal.seal(SEAL_NAME, NEW)
    keys = KeyStore(tmp_path, seal=seal)
    assert path.exists() and keys.get() == NEW and seal.unseal(SEAL_NAME) == NEW
    assert "plain file" in keys.notice and NEW not in keys.notice and OLD not in keys.notice


def test_a_locked_seal_leaves_the_old_file_and_the_seal_alone(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    keys = KeyStore(tmp_path, seal=LockedSeal())
    assert path.exists() and keys.get() is None and keys.source() == "locked"
    assert "could not be read" in keys.notice


def test_a_delete_that_leaves_the_old_file_is_said(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    path = legacy(tmp_path)
    seal = OsSeal()
    seal.seal(SEAL_NAME, OLD)
    Undeletable(monkeypatch, path)
    keys = KeyStore(tmp_path, seal=seal)
    with pytest.raises(ApiError) as e:
        keys.delete()
    assert e.value.error == "engine_unavailable" and "could not be deleted" in e.value.reason
    assert OLD not in e.value.reason and "could not be deleted" in keys.notice
    assert seal.unseal(SEAL_NAME) is None  # the sealed copy went


def test_a_delete_the_seal_cannot_confirm_is_said(tmp_path: Path) -> None:
    keys = KeyStore(tmp_path, seal=LockedSeal())
    with pytest.raises(ApiError) as e:
        keys.delete("anthropic")
    assert "could not be read" in e.value.reason and SEAL_NAMES["anthropic"] not in e.value.reason
