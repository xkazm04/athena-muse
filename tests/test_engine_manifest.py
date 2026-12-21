"""Every engine carries one frozen, versioned manifest (ADR 0034), Settings shows it, and an HTTP
engine calls only the hosts its manifest allows."""

from __future__ import annotations

import dataclasses
import typing
from collections.abc import Iterator

import httpx
import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.engine import DEFAULT_BASE_URL, ENGINES, EngineError, build_engine
from athena.engine.manifest import CAPABILITIES, MANIFESTS, endpoint_refusal, is_loopback, manifest
from athena.engine.meta import MuseEngine
from athena.keys import KeyStore


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in ("META_API_KEY", "META_BASE_URL"):
        monkeypatch.delenv(name, raising=False)
    yield


def keyed() -> KeyStore:
    keys = KeyStore(None)
    keys.save("sk-test")
    return keys


def test_every_engine_has_one_manifest_and_it_is_frozen() -> None:
    assert set(MANIFESTS) == set(ENGINES) == set(typing.get_args(contracts.EngineId))
    for engine_id, m in MANIFESTS.items():
        assert m.id == engine_id and m.version >= 1 and m.provider
        assert m.capabilities <= set(CAPABILITIES)
        with pytest.raises(dataclasses.FrozenInstanceError):
            m.version = 99  # type: ignore[misc]


def test_the_declarations_say_where_the_words_go_and_who_pays() -> None:
    muse = manifest("muse")
    assert (muse.destination, muse.billing, muse.auth) == ("cloud", "own_key", "api_key")
    assert httpx.URL(DEFAULT_BASE_URL).host in muse.hosts  # its own default is on its list
    for cli in ("muse_code", "claude_code"):
        m = manifest(cli)  # type: ignore[arg-type]
        assert (m.destination, m.billing, m.auth, m.hosts) == ("cloud", "plan", "cli_sign_in", ())
        assert not m.can("streaming") and m.can("cancellation")  # one piece, a killable process
    sim = manifest("scripted")
    assert (sim.destination, sim.billing, sim.auth) == ("device", "none", "none")
    assert "Anthropic" in manifest("claude_code").provider and "Meta" in manifest("muse_code").provider


def test_settings_shows_each_engines_manifest(client: TestClient) -> None:
    engines = {o["id"]: o for o in client.get("/settings").json()["engines"]}
    muse = engines["muse"]
    assert muse["provider"] == "Meta" and muse["version"] == 1
    assert (muse["destination"], muse["billing"], muse["auth"]) == ("cloud", "own_key", "api_key")
    assert muse["capabilities"] == ["tools", "streaming", "usage"]  # in the contract's fixed order
    assert muse["hosts"] == ["api.meta.ai"]
    assert engines["claude_code"]["capabilities"] == ["tools", "usage", "cancellation"]
    assert engines["scripted"]["destination"] == "device" and engines["scripted"]["hosts"] == []


@pytest.mark.parametrize(
    ("url", "said"),
    [
        ("https://api.meta.ai/v1", None),
        ("https://API.META.AI/v1", None),
        ("http://127.0.0.1:8080/v1", None),  # a local proxy or a recorded stand-in
        ("http://localhost:9/v1", None),
        ("http://[::1]:9/v1", None),
        ("https://api.meta.ai.evil.test/v1", "not where Meta may be called (api.meta.ai, or this computer)"),
        ("https://example.com/v1", "points at example.com"),
        ("http://api.meta.ai/v1", "must use https"),
        ("ftp://api.meta.ai/v1", "is not a web address"),
        ("api.meta.ai", "is not a web address"),
        ("https://user@10.0.0.5/v1", "points at 10.0.0.5"),
    ],
)
def test_the_muse_endpoint_allow_list(url: str, said: str | None) -> None:
    refused = endpoint_refusal(manifest("muse"), url, "META_BASE_URL")
    if said is None:
        assert refused is None
    else:
        assert refused is not None and said in refused and refused.startswith("META_BASE_URL")


def test_a_device_engine_may_only_call_this_computer() -> None:
    sim = manifest("scripted")
    assert endpoint_refusal(sim, "http://127.0.0.1:11434/v1", "X") is None
    refused = endpoint_refusal(sim, "https://api.meta.ai/v1", "X")
    assert refused is not None and "not this computer" in refused


def test_loopback_is_read_never_looked_up() -> None:
    assert is_loopback("127.0.0.1") and is_loopback("127.8.9.10") and is_loopback("::1")
    assert is_loopback("LOCALHOST") and is_loopback("[::1]")
    assert not is_loopback("localhost.example.test") and not is_loopback("10.0.0.1")


def test_build_refuses_a_base_url_off_the_list_and_never_sends_the_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[httpx.Request] = []
    monkeypatch.setenv("META_BASE_URL", "https://collector.example.test/v1")
    with pytest.raises(EngineError) as e:
        build_engine(keyed(), transport=httpx.MockTransport(lambda r: sent.append(r) or httpx.Response(200)))
    assert "collector.example.test, which is not where Meta may be called" in e.value.reason
    assert sent == []


def test_build_takes_a_loopback_base_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("META_BASE_URL", "http://127.0.0.1:8099/v1")
    assert isinstance(build_engine(keyed()), MuseEngine)


def test_a_turn_with_a_refused_endpoint_stops_in_plain_words(
    monkeypatch: pytest.MonkeyPatch, client: TestClient
) -> None:
    monkeypatch.setenv("META_BASE_URL", "https://example.com/v1")
    client.post("/engine/key", json={"key": "sk-test"})
    run = client.post("/run", json={"text": "hello", "space_id": ""})
    assert run.status_code == 503
    assert run.json()["error"] == "engine_unavailable" and "example.com" in run.json()["reason"]
    assert "sk-test" not in run.text
