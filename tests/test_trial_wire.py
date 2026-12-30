"""What this computer says to our service is what the service's own contract says. The app does not carry that
file, so what it repeats of it (`trial/wire.py`) is held to it here; and what the service answers is typed
again before anything reads it."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, get_args

import pytest

from athena.codes import REGISTRY
from athena.trial import address, custody, wire
from athena_trial import contract

SRC = Path(__file__).resolve().parents[1] / "src/athena"


def test_the_names_are_the_contracts() -> None:
    assert set(wire.REFUSALS) == set(get_args(contract.Refusal)) == set(contract.STATUS)
    assert {k: contract.PATHS[k] for k in wire.PATHS} == wire.PATHS
    assert (wire.CODE_LETTERS, wire.CODE_LENGTH) == (contract.CODE_LETTERS, contract.CODE_LENGTH)
    assert wire.TYPE in get_args(contract.RefusedError.__annotations__["type"]) or wire.TYPE == "athena_trial"
    # "All but `busy` and `paused` are final for this call"
    assert set(wire.PASSING) == {"busy", "paused"}


def test_what_is_signed_is_what_the_service_checks() -> None:
    call = ("post", "/v1/messages", "2026-12-30T10:00:00Z", "abc", "00" * 32)
    assert wire.signed_text(*call) == contract.signed_text(*call)
    assert wire.redeem_text("ABCD-2345", "key") == contract.redeem_text("ABCD-2345", "key")
    key = custody.NewKey()
    held = custody.Custody(None)
    held.keep("a-pass", key)
    pair = held.held()
    assert pair is not None
    assert set(pair.headers("GET", "/v1/pass")) == set(contract.PASS_HEADERS)


def test_every_refusal_has_its_own_words() -> None:
    words = [REGISTRY[f"trial.refused.{r}"] for r in wire.REFUSALS]
    assert len(set(words)) == len(wire.REFUSALS)


def test_the_daemon_does_not_import_the_service() -> None:
    """It does not ship with the app."""
    for path in SRC.rglob("*.py"):
        assert not re.search(r"^\s*(from|import) athena_trial\b", path.read_text(encoding="utf-8"), re.M), (
            path
        )


@pytest.mark.parametrize(
    ("typed", "code"),
    [
        ("ABCD-2345", "ABCD-2345"),
        ("abcd2345", "ABCD-2345"),
        (" ab cd\u20112345 ", "ABCD-2345"),
        ("ABCD-234", None),
        ("ABCD-23456", None),
        ("ABCD-2I45", None),  # no letter that looks like another is in a code
        ("", None),
        (None, None),
        (12345678, None),
        ("A" * 400, None),
    ],
)
def test_a_typed_code_has_one_writing(typed: object, code: str | None) -> None:
    assert wire.code_of(typed) == code


def _standing(**over: Any) -> dict[str, Any]:
    return {
        "state": "active",
        "paused": False,
        "left_micro": 3_200_000,
        "grants": [{"kind": "gift", "granted_micro": 5_000_000, "spent_micro": 1_800_000}],
        "plan_offered": False,
        **over,
    }


def test_a_standing_is_read_in_dollars() -> None:
    plan = {"state": "ending", "until": "2027-01-30T10:00:00Z"}
    got = wire.standing_of(_standing(plan=plan, plan_offered=True))
    assert got is not None
    assert (got.left_usd, got.grants[0]["spent_usd"], got.plan, got.plan_offered) == (3.2, 1.8, plan, True)


@pytest.mark.parametrize(
    "answer",
    [
        None,
        [],
        "ok",
        {},
        _standing(left_micro=-1),
        _standing(left_micro=True),
        _standing(left_micro="3"),
        _standing(left_micro=float("nan")),
        _standing(grants=None),
        _standing(state=None),
    ],
)
def test_an_answer_that_is_no_standing_is_none(answer: object) -> None:
    assert wire.standing_of(answer) is None


def test_a_grant_or_a_plan_that_cannot_be_read_is_left_out() -> None:
    bad = [{"kind": "gold", "granted_micro": 1, "spent_micro": 1}, {"kind": "gift"}, 4]
    got = wire.standing_of(_standing(grants=bad, plan={"state": "active", "until": "soon"}))
    assert got is not None and got.grants == () and got.plan is None


@pytest.mark.parametrize("raw", ["", " ", "a b", "ab\r\nx-evil: 1", "é", "x" * 600, None, 7])
def test_a_pass_that_cannot_stand_in_a_header_is_none(raw: object) -> None:
    assert wire.pass_of({"pass": raw}) is None


@pytest.mark.parametrize(
    ("url", "here", "opened"),
    [
        ("https://pay.example/x", False, True),
        ("http://pay.example/x", False, False),
        ("http://127.0.0.1:80/x", False, False),
        ("http://127.0.0.1:80/x", True, True),
        ("javascript:alert(1)", True, False),
        ("file:///c:/x", True, False),
    ],
)
def test_only_an_address_a_browser_may_be_sent_to_is_a_page(url: str, here: bool, opened: bool) -> None:
    assert (wire.page_of({"url": url, "page": "take"}, here=here) is not None) is opened


# --- where it is ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("said", "used"),
    [
        ("http://127.0.0.1:9000/", "http://127.0.0.1:9000"),
        ("http://localhost:9000", "http://localhost:9000"),
        ("https://trial.example", ""),
        ("http://192.0.2.1:9000", ""),
        ("http://localhost.example.com", ""),
        ("ftp://127.0.0.1", ""),
        ("http://[", ""),
        ("nonsense", ""),
    ],
)
def test_the_variable_points_at_this_computer_or_is_not_read(
    said: str, used: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(address.GATEWAY_ENV, said)
    monkeypatch.setenv(address.PAGE_ENV, said)
    assert (address.gateway(), address.page()) == (used, used)
    assert address.offered() is bool(used)


def test_there_is_no_service_yet() -> None:
    assert (address.GATEWAY, address.PAGE, address.hosts()) == ("", "", ())
    assert not address.offered()


def test_the_host_the_engine_may_call_is_the_addresss(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(address, "GATEWAY", "https://trial.example")
    assert address.hosts() == ("trial.example",)
