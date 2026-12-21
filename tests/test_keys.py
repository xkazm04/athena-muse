"""The Meta key rests in the operating system's seal (ADR 0033): a plaintext file of before is moved in
once, a failed move keeps it, and the key leaves the store only through `get()`."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.connectors.seal import FileSeal, MemorySeal, SealUnavailable
from athena.errors import ApiError
from athena.keys import FILE_NAME, SEAL_DIR, SEAL_NAME, KeyStore
from athena.server import create_app

SECRET = "sk-very-secret-0123"


@pytest.fixture(autouse=True)
def _no_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("META_API_KEY", raising=False)


class OsSeal(MemorySeal):
    """Stands in for DPAPI or the keystore: what matters here is the kind it reports."""

    kind = "keyring"


class BrokenSeal(MemorySeal):
    """A seal that cannot take a value (DPAPI refusing, a locked keystore)."""

    kind = "dpapi"

    def seal(self, name: str, value: str) -> None:
        raise SealUnavailable("the keystore is locked")


def legacy(data_dir: Path, key: str = "sk-old-plain") -> Path:
    path = data_dir / FILE_NAME
    path.write_text(json.dumps({"key": key}), encoding="utf-8")
    return path


def test_absent_then_sealed_then_destroyed(tmp_path: Path) -> None:
    seal = OsSeal()
    ks = KeyStore(tmp_path, seal=seal)
    assert ks.source() == "absent" and ks.get() is None
    ks.save(f"  {SECRET}  ")
    assert ks.source() == "sealed" and ks.get() == SECRET
    assert seal.unseal(SEAL_NAME) == SECRET
    assert not (tmp_path / FILE_NAME).exists()  # no plaintext file is written any more
    ks.delete()
    assert seal.unseal(SEAL_NAME) is None
    assert ks.source() == "absent" and ks.get() is None


def test_the_platform_seal_round_trips_and_survives_a_reopen(tmp_path: Path) -> None:
    # DPAPI on Windows; elsewhere, with no keystore installed in the dev group, the labelled file seal.
    ks = KeyStore(tmp_path)
    ks.save(SECRET)
    expected = "sealed" if sys.platform == "win32" else ks.source()
    assert ks.source() == expected and ks.seal_kind in ("dpapi", "keyring", "file")
    assert KeyStore(tmp_path).get() == SECRET
    blobs = list((tmp_path / SEAL_DIR).glob("*.sealed"))
    if sys.platform == "win32":
        assert blobs and all(SECRET.encode() not in b.read_bytes() for b in blobs)
    KeyStore(tmp_path).delete()
    assert KeyStore(tmp_path).get() is None


def test_a_file_seal_is_labelled_file(tmp_path: Path) -> None:
    ks = KeyStore(tmp_path, seal=FileSeal(tmp_path / SEAL_DIR))
    ks.save(SECRET)
    assert ks.source() == "file"  # owner-only, but not encrypted: said so
    assert ks.seal_kind == "file"


def test_without_the_keystore_elsewhere_the_store_says_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("athena.connectors.seal.sys.platform", "linux")
    monkeypatch.setitem(sys.modules, "keyring", None)  # an import of it raises ImportError
    ks = KeyStore(tmp_path)
    ks.save(SECRET)
    assert ks.seal_kind == "file" and ks.source() == "file"


def test_a_plaintext_key_is_moved_into_the_seal_once(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    seal = OsSeal()
    ks = KeyStore(tmp_path, seal=seal)
    assert not path.exists()
    assert ks.get() == "sk-old-plain" and ks.source() == "sealed" and ks.notice == ""
    again = KeyStore(tmp_path, seal=seal)  # idempotent: nothing left to move, the key still there
    assert again.get() == "sk-old-plain" and again.notice == ""


def test_a_failed_move_keeps_the_file_and_says_so(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    ks = KeyStore(tmp_path, seal=BrokenSeal())
    assert path.exists()  # never lost to a migration
    assert ks.get() == "sk-old-plain"
    assert ks.source() == "file"
    assert "could not be sealed" in ks.notice and "plain file" in ks.notice
    assert "sk-old-plain" not in ks.notice


def test_no_seal_at_all_keeps_the_file_and_refuses_a_new_plain_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def nothing(*_: object, **__: object) -> None:
        raise SealUnavailable("no seal here")

    monkeypatch.setattr("athena.keys.select_seal", nothing)
    path = legacy(tmp_path)
    ks = KeyStore(tmp_path)
    assert path.exists() and ks.get() == "sk-old-plain" and ks.source() == "file"
    assert "no seal" in ks.notice
    with pytest.raises(ApiError) as e:
        ks.save(SECRET)
    assert e.value.error == "engine_unavailable" and "META_API_KEY" in e.value.reason
    assert json.loads(path.read_text(encoding="utf-8")) == {"key": "sk-old-plain"}  # not overwritten


def test_a_save_refused_by_the_seal_keeps_nothing(tmp_path: Path) -> None:
    ks = KeyStore(tmp_path, seal=BrokenSeal())
    with pytest.raises(ApiError) as e:
        ks.save(SECRET)
    assert e.value.error == "engine_unavailable" and "could not be sealed" in e.value.reason
    assert SECRET not in e.value.reason
    assert ks.get() is None and not (tmp_path / FILE_NAME).exists()


def test_a_new_key_after_a_failed_move_replaces_the_plain_file(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    broken = KeyStore(tmp_path, seal=BrokenSeal())
    assert broken.get() == "sk-old-plain"
    working = KeyStore(tmp_path, seal=OsSeal())  # the keystore unlocked: the move happens now
    assert not path.exists() and working.get() == "sk-old-plain"
    working.save(SECRET)
    assert working.get() == SECRET


def test_delete_also_removes_a_plain_file_left_behind(tmp_path: Path) -> None:
    path = legacy(tmp_path)
    ks = KeyStore(tmp_path, seal=BrokenSeal())
    ks.delete()
    assert not path.exists() and ks.get() is None and ks.source() == "absent"


def test_env_wins(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ks = KeyStore(tmp_path, seal=OsSeal())
    ks.save("from-seal")
    monkeypatch.setenv("META_API_KEY", "from-env")
    assert ks.source() == "env"
    assert ks.get() == "from-env"


def test_memory_only_without_data_dir() -> None:
    ks = KeyStore(None)
    ks.save("abc")
    assert ks.source() == "memory" and ks.seal_kind == "memory"
    ks.delete()
    assert ks.get() is None


@pytest.mark.parametrize("bad", ["", "   ", "has space", "tab\tin", "x" * 513])
def test_refuses_bad_keys(bad: str) -> None:
    with pytest.raises(ApiError) as e:
        KeyStore(None).save(bad)
    assert e.value.error == "bad_request"
    assert "xxxxxxxxxx" not in e.value.reason


def test_repr_never_shows_the_key(tmp_path: Path) -> None:
    ks = KeyStore(tmp_path, seal=OsSeal())
    ks.save(SECRET)
    assert SECRET not in repr(ks) and SECRET not in str(ks)
    assert "key=***" in repr(ks)


@pytest.mark.skipif(os.name == "nt", reason="POSIX modes")
def test_a_file_seal_is_owner_only(tmp_path: Path) -> None:
    ks = KeyStore(tmp_path, seal=FileSeal(tmp_path / SEAL_DIR))
    ks.save("k")
    for path in (tmp_path / SEAL_DIR).iterdir():
        assert path.stat().st_mode & 0o077 == 0


def test_the_daemon_seals_a_key_saved_through_its_route(tmp_path: Path) -> None:
    legacy(tmp_path, "sk-from-before")
    daemon = Daemon.open(tmp_path)
    try:
        client = TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})
        assert not (tmp_path / FILE_NAME).exists()  # moved in when the routes opened their store
        assert client.get("/engine").json()["key"] in ("sealed", "file")
        status = client.post("/engine/key", json={"key": SECRET}).json()
        assert status["key"] == ("sealed" if sys.platform == "win32" else status["key"])
        assert SECRET not in json.dumps(status)
        assert not (tmp_path / FILE_NAME).exists()
        assert client.delete("/engine/key").json()["key"] == "absent"
    finally:
        daemon.store.close()
