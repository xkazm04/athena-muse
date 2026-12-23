"""Records carry their origin and their units (ADR 0042): every revision names where it came from; the
same record from two named sources is refused, not a silent new revision; older evidence is refused;
money keeps its currency and an ambiguous one is refused; a stat names its unit, and the report never
adds two units together. Revisions written before origins were kept read back unchanged."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import Block, RecordItem
from athena.errors import ApiError
from athena.records.actions import put_as
from athena.records.store import Records
from athena.report.compute import one_unit, value
from athena.store import Store
from connectors_kit import conforms
from records_kit import CREATOR, WHEN, creator, project, stat

YT = "https://youtube.example"
OTHER = "https://charts.example"


def _thread(last_at: str = WHEN, **extra: Any) -> dict[str, Any]:
    return {"creator_key": CREATOR, "channel": "mail_web", "last_at": last_at, "key": "lumen-offer", **extra}


def _agreement(**extra: Any) -> dict[str, Any]:
    return {"creator_key": CREATOR, "state": "agreed", "thread_key": "lumen-offer", **extra}


# --- origin ------------------------------------------------------------------------------------------


def test_every_revision_names_its_origin_by_who_wrote_it_or_as_given(daemon: Daemon) -> None:
    space = project(daemon)
    by_model = daemon.records.put(space, "creator", creator(), "athena")
    conforms(by_model, RecordItem)
    assert by_model["origin"] == {"kind": "model", "ref": ""}
    by_person = daemon.records.put(space, "creator", {**creator(), "note": "fast"}, "person")
    assert by_person["origin"] == {"kind": "person", "ref": ""}
    read = daemon.records.put(space, "stat", stat(10), "routine", {"kind": "site", "ref": YT})
    assert read["origin"] == {"kind": "site", "ref": YT} and read["by"] == "routine"
    with pytest.raises(ApiError, match="names where it came from"):
        daemon.records.put(space, "stat", stat(11), "daemon")
    with pytest.raises(ApiError, match="origin is one of"):
        daemon.records.put(space, "stat", stat(12), "routine", {"kind": "rumour", "ref": ""})  # type: ignore[typeddict-item]


def test_the_same_record_from_two_named_sources_is_refused_not_a_new_revision(daemon: Daemon) -> None:
    space = project(daemon)
    first = daemon.records.put(space, "thread", _thread(), "routine", {"kind": "site", "ref": YT})
    # the same facts from another source agree: nothing appended, nothing refused
    same = daemon.records.put(space, "thread", _thread(), "routine", {"kind": "site", "ref": OTHER})
    assert same == first
    later = "2026-11-02T09:00:00Z"
    with pytest.raises(ApiError) as clash:
        daemon.records.put(space, "thread", _thread(later), "routine", {"kind": "site", "ref": OTHER})
    assert f"came from the site {YT}" in clash.value.reason and "nothing changed" in clash.value.reason
    assert len(daemon.records.history(first["id"])) == 1
    # its own source may revise it, and so may the person and the model in conversation
    assert (
        daemon.records.put(space, "thread", _thread(later), "routine", {"kind": "site", "ref": YT})["rev"]
        == 2
    )
    noted = daemon.records.put(space, "thread", _thread(later, subject="Offer"), "athena")
    assert noted["rev"] == 3 and noted["origin"]["kind"] == "model"
    # the last named source still holds after the model's revision
    with pytest.raises(ApiError, match="two sources do not revise one record"):
        daemon.records.put(
            space, "thread", _thread("2026-11-03T09:00:00Z"), "routine", {"kind": "site", "ref": OTHER}
        )
    # an unnamed source (no ref) never collides
    assert daemon.records.put(space, "thread", _thread("2026-11-03T09:00:00Z"), "routine")["rev"] == 4


def test_older_evidence_is_refused_except_from_the_person(daemon: Daemon) -> None:
    space = project(daemon)
    daemon.records.put(
        space, "thread", _thread("2026-11-05T10:00:00Z"), "routine", {"kind": "site", "ref": YT}
    )
    with pytest.raises(ApiError, match="older"):
        daemon.records.put(
            space, "thread", _thread("2026-11-04T10:00:00+00:00"), "routine", {"kind": "site", "ref": YT}
        )
    with pytest.raises(ApiError, match="older"):
        daemon.records.put(space, "thread", _thread("2026-11-04T10:00:00Z"), "athena")
    fixed = daemon.records.put(space, "thread", _thread("2026-11-04T10:00:00Z"), "person")
    assert fixed["rev"] == 2 and fixed["body"]["last_at"] == "2026-11-04T10:00:00Z"


def test_a_refused_put_through_the_door_is_said_in_plain_words(daemon: Daemon) -> None:
    space = project(daemon)
    put_as(
        daemon,
        space,
        "thread",
        _thread(),
        by="routine",
        finds=frozenset({"thread"}),
        origin={"kind": "site", "ref": YT},
    )
    done = put_as(
        daemon,
        space,
        "thread",
        _thread("2026-11-02T00:00:00Z"),
        by="routine",
        finds=frozenset({"thread"}),
        origin={"kind": "site", "ref": OTHER},
    )
    assert done.item is None and done.refused.startswith("Not kept: this thread")


def test_revisions_kept_before_origins_read_back_unchanged(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE records (id TEXT PRIMARY KEY, space_id TEXT NOT NULL, kind TEXT NOT NULL,"
        " key TEXT NOT NULL, rev INTEGER NOT NULL, body TEXT NOT NULL, by TEXT NOT NULL,"
        " created TEXT NOT NULL, UNIQUE (space_id, kind, key, rev))"
    )
    body = {"metric": "views", "value": 120.0, "measured_at": WHEN}
    old.execute(
        "INSERT INTO records VALUES (?,?,?,?,?,?,?,?)",
        ("rec_old", "spc_a", "stat", f"views@{WHEN}", 1, json.dumps(body), "routine", WHEN),
    )
    old.commit()
    old.close()
    store = Store(path)
    try:
        records = Records(store)
        item = records.get("rec_old")
        assert item == {
            "id": "rec_old",
            "space_id": "spc_a",
            "kind": "stat",
            "key": f"views@{WHEN}",
            "rev": 1,
            "body": body,
            "by": "routine",
            "created": WHEN,
        }
        conforms(item, RecordItem)
    finally:
        store.close()


# --- money and units -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("fee", "kept"),
    [
        ({"amount": 50, "currency": "eur"}, {"amount": 50.0, "currency": "EUR"}),
        ("€50", {"amount": 50.0, "currency": "EUR"}),
        ("1 200 GBP", {"amount": 1200.0, "currency": "GBP"}),
        ("US$ 40", {"amount": 40.0, "currency": "USD"}),
        ({"amount": "$75", "currency": "CAD"}, {"amount": 75.0, "currency": "CAD"}),
        ("1.200,50 €", {"amount": 1200.5, "currency": "EUR"}),  # ADR 0057: both marks read one way
        ("CZK 1 200", {"amount": 1200.0, "currency": "CZK"}),
    ],
)
def test_money_keeps_its_currency(daemon: Daemon, fee: Any, kept: dict[str, Any]) -> None:
    space = project(daemon)
    assert daemon.records.put(space, "agreement", _agreement(fee=fee), "person")["body"]["fee"] == kept


@pytest.mark.parametrize(
    ("fee", "said"),
    [
        ("$50", "could be any of USD"),
        (50, "say which currency"),
        ({"amount": 5, "currency": "XYZ"}, "not a currency code"),
        ({"amount": "€5", "currency": "USD"}, "in EUR, not USD"),
        ("about fifty", "is not an amount"),
        # ADR 0057: what reads two ways is refused, never guessed (it was read as 1250)
        ("EUR 12,50", "12,50 could mean 12.50 or 1250"),
        ("12,50 CZK", "12,50 could mean 12.50 or 1250"),
        ("€1.200", "1.200 could mean 1.2 or 1200"),
    ],
)
def test_an_ambiguous_or_unknown_currency_is_refused_not_assumed(daemon: Daemon, fee: Any, said: str) -> None:
    space = project(daemon)
    with pytest.raises(ApiError, match=said):
        daemon.records.put(space, "agreement", _agreement(fee=fee), "person")


def test_an_amount_kept_before_the_one_parser_reads_back_as_it_was(daemon: Daemon) -> None:
    """ADR 0057 refuses only new text that reads two ways: a fee kept as a number (as the old parser
    read `12,50 EUR`, 1250) is never read again from text, and a later revision keeps it."""
    space = project(daemon)
    kept = {"amount": 1250.0, "currency": "EUR"}
    first = daemon.records.put(space, "agreement", _agreement(fee=kept), "person")
    assert first["body"]["fee"] == kept
    later = daemon.records.put(space, "agreement", {**first["body"], "state": "declined"}, "person")
    assert later["body"]["fee"] == kept and later["rev"] == 2


def test_a_stat_names_its_unit_and_money_text_brings_its_currency(daemon: Daemon) -> None:
    space = project(daemon)
    pct = daemon.records.put(space, "stat", {**stat(4.5, metric="ctr"), "unit": "Percent"}, "person")
    assert pct["body"]["unit"] == "percent"
    paid = daemon.records.put(space, "stat", {**stat(0, metric="revenue"), "value": "€1,200.50"}, "person")
    assert (paid["body"]["value"], paid["body"]["unit"]) == (1200.5, "EUR")
    dollars = {**stat(0, metric="revenue", at="2026-11-02T00:00:00Z"), "value": "$300", "unit": "usd"}
    assert daemon.records.put(space, "stat", dollars, "person")["body"]["unit"] == "USD"
    for bad, said in (
        ({**stat(0, metric="revenue"), "value": "$300"}, "could be any of"),
        ({**stat(1, metric="views"), "unit": "views"}, "unit must be one of"),
        ({**stat(0, metric="ctr"), "value": "12", "unit": "percent"}, "value must be a number"),
    ):
        with pytest.raises(ApiError, match=said):
            daemon.records.put(space, "stat", bad, "person")


def _b(binding: dict[str, Any], kind: str = "stat") -> Block:
    return {"id": "b", "kind": kind, "title": "t", "span": 6, "config": {}, "binding": binding}  # type: ignore[return-value,typeddict-item]


def test_the_report_adds_one_unit_only_and_says_which(daemon: Daemon) -> None:
    space = project(daemon)
    rev = {"kind": "stat", "filter": {"metric": "revenue"}, "field": "value"}
    for n, (amount, unit) in enumerate([(100, "EUR"), (50, "EUR")]):
        body = {**stat(amount, metric="revenue", at=f"2026-11-0{n + 1}T00:00:00Z"), "unit": unit}
        daemon.records.put(space, "stat", body, "person")
    assert value(daemon.records, space, _b({**rev, "agg": "sum"}), []) == {"value": 150.0, "unit": "EUR"}
    series = value(daemon.records, space, _b({**rev, "agg": "series"}, "trend"), [])
    assert [p["v"] for p in series["series"]] == [100.0, 50.0] and series["unit"] == "EUR"

    dollars = {**stat(70, metric="revenue", at="2026-11-03T00:00:00Z"), "unit": "USD"}
    daemon.records.put(space, "stat", dollars, "person")
    added = value(daemon.records, space, _b({**rev, "agg": "sum"}), [])  # euros and dollars never add
    assert added == {"value": 150.0, "unit": "EUR", "apart": [{"value": 70.0, "count": 1, "unit": "USD"}]}
    drawn = value(daemon.records, space, _b({**rev, "agg": "series"}, "trend"), [])
    assert [p["v"] for p in drawn["series"]] == [100.0, 50.0] and drawn["apart"] == [
        {"count": 1, "unit": "USD"}
    ]
    assert value(daemon.records, space, _b({**rev, "agg": "last"}), []) == {"value": 70.0, "unit": "USD"}

    fees = {"kind": "agreement", "field": "fee", "agg": "sum"}
    daemon.records.put(space, "agreement", _agreement(fee="€20"), "person")
    assert value(daemon.records, space, _b(fees), []) == {"value": 20.0, "unit": "EUR"}


def test_one_unit_is_a_pure_rule() -> None:
    assert one_unit([]) == (True, None)
    assert one_unit([None, None]) == (True, None)
    assert one_unit(["count", None]) == (True, "count")  # an older reading beside a counted one
    assert one_unit(["EUR", "EUR"]) == (True, "EUR")
    assert one_unit(["EUR", "USD"]) == (False, None)
    assert one_unit(["EUR", None]) == (False, None)  # money is never assumed
    assert one_unit(["percent", "count"]) == (False, None)
