"""The admin keys' custody (ADR 0071): sealed under their own names, the environment first, `locked` is not
"no key", and the key is in no refusal, repr or log."""

from __future__ import annotations

import logging
from pathlib import Path

import pytest

from athena.connectors.seal import FileSeal, MemorySeal, SealUnavailable
from athena.errors import ApiError
from athena.keys import KEY_MAX, KeyStore
from athena.usage.admin_keys import AdminKeys

ADMIN = "sk-ant-admin01-very-secret-0001"
OPENAI = "sk-admin-very-secret-0002"


class LockedSeal(MemorySeal):
    kind = "keyring"

    def seal(self, name: str, value: str) -> None:
        raise SealUnavailable("the keystore is locked")

    def unseal(self, name: str) -> str | None:
        raise SealUnavailable("the keystore is locked")


def test_each_key_is_kept_under_its_own_name_and_comes_back(tmp_path: Path) -> None:
    keys = AdminKeys(tmp_path)
    assert keys.source("anthropic") == "absent" and keys.get("anthropic") is None
    keys.save("anthropic", f"  {ADMIN}\n")
    keys.save("openai", OPENAI)
    again = AdminKeys(tmp_path)
    assert (again.get("anthropic"), again.get("openai")) == (ADMIN, OPENAI)
    assert again.source("anthropic") == "saved"
    # The model keys share the folder, and neither reads the other's.
    model = KeyStore(tmp_path)
    assert model.source("anthropic") == "absent"
    model.save("sk-ant-api03-model", "anthropic")
    assert again.get("anthropic") == ADMIN
    again.delete("anthropic")
    assert again.source("anthropic") == "absent" and again.get("openai") == OPENAI
    assert model.get("anthropic") == "sk-ant-api03-model"


def test_the_environment_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = AdminKeys(None)
    keys.save("anthropic", ADMIN)
    monkeypatch.setenv("ANTHROPIC_ADMIN_KEY", " sk-ant-admin01-shell ")
    monkeypatch.setenv("OPENAI_ADMIN_KEY", "sk-admin-shell")
    assert keys.get("anthropic") == "sk-ant-admin01-shell" and keys.source("anthropic") == "env"
    assert keys.get("openai") == "sk-admin-shell"


def test_a_seal_that_cannot_be_read_is_locked_not_no_key(monkeypatch: pytest.MonkeyPatch) -> None:
    keys = AdminKeys(None, seal=LockedSeal())
    assert keys.source("anthropic") == "locked" and keys.get("anthropic") is None
    assert keys.locked("anthropic") == "the keystore is locked"
    with pytest.raises(ApiError) as e:
        keys.save("anthropic", ADMIN)
    assert e.value.error == "engine_unavailable" and ADMIN not in str(e.value)
    with pytest.raises(ApiError) as e:
        keys.delete("anthropic")
    assert "not fully removed" in e.value.reason
    monkeypatch.setenv("ANTHROPIC_ADMIN_KEY", ADMIN)
    assert keys.source("anthropic") == "env" and keys.locked("anthropic") == ""


def test_a_sealed_file_that_will_not_open_is_locked(tmp_path: Path) -> None:
    """What another Windows user's DPAPI file does: the seal answers nothing, though a key is there."""
    keys = AdminKeys(None, seal=FileSeal(tmp_path))
    keys.save("openai", OPENAI)
    (tmp_path / "admin-key.openai.sealed").write_bytes(b"\xff\xfe\xff")
    assert keys.source("openai") == "locked" and keys.source("anthropic") == "absent"
    keys.delete("openai")
    assert keys.source("openai") == "absent"


@pytest.mark.parametrize(
    ("provider", "key", "says"),
    [
        ("meta", ADMIN, "Meta has no cost report"),
        ("nobody", ADMIN, "Anthropic and OpenAI only"),
        ("anthropic", None, "as text"),
        ("anthropic", "   ", "empty"),
        ("anthropic", "sk-ant-admin01 split", "no spaces"),
        ("anthropic", "sk-ant-admin01-" + "x" * KEY_MAX, "too long"),
        ("openai", "sk-admin-\u00e9", "plain letters"),
        ("openai", "sk-admin-\x00", "plain letters"),
        ("anthropic", "sk-ant-api03-ordinary-secret", "normal Anthropic key"),
    ],
    ids=range(9),  # the test's name goes in the environment, which cannot hold every one of these
)
def test_what_cannot_be_an_admin_key_is_refused_without_quoting_it(
    provider: str, key: object, says: str
) -> None:
    keys = AdminKeys(None)
    with pytest.raises(ApiError) as e:
        keys.save(provider, key)
    assert e.value.error == "bad_request" and says in e.value.reason
    if isinstance(key, str) and key.strip():
        assert key not in repr(e.value) and key not in e.value.reason
    assert keys.source("anthropic") == keys.source("openai") == "absent"


def test_the_refusal_of_a_normal_key_says_where_an_admin_key_is_made() -> None:
    with pytest.raises(ApiError) as e:
        AdminKeys(None).save("anthropic", "sk-ant-api03-x")
    for words in ("Claude Console", "Admin keys", "organisation"):
        assert words in e.value.reason
    AdminKeys(None).save("anthropic", "x" * KEY_MAX)  # the longest there may be, and no known start


def test_clearing_metas_is_refused_too() -> None:
    with pytest.raises(ApiError, match="Meta has no cost report"):
        AdminKeys(None).delete("meta")


def test_the_key_is_in_no_repr_or_log(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    keys = AdminKeys(None)
    keys.save("anthropic", ADMIN)
    assert repr(keys) == "AdminKeys(anthropic=saved, openai=absent, key=***)"
    assert ADMIN not in caplog.text


def test_a_claude_enterprise_admin_key_is_taken() -> None:
    keys = AdminKeys(None)
    keys.save("anthropic", "sk-ant-api01-enterprise")
    assert keys.source("anthropic") == "saved"
