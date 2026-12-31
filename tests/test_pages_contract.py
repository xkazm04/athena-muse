"""What a page of her own adds to the contract, and what it leaves as it was."""

from __future__ import annotations

import typing

import pytest

from athena.app import Daemon
from athena.contracts import AppEvent, RecordItem, RecordKind, StoredKind, Surface
from athena.errors import ApiError
from athena.records.kinds import KINDS
from athena.usage.params import BY_KEY, PREFIX, Params


def test_the_shared_kinds_stay_fifteen_and_a_row_may_be_one_of_the_projects_own() -> None:
    shared, own = typing.get_args(StoredKind)
    assert shared == RecordKind and typing.get_args(own) == ("own",)
    assert len(KINDS) == 15 and "own" not in KINDS
    assert typing.get_type_hints(RecordItem)["kind"] == StoredKind
    assert typing.get_type_hints(AppEvent)["kinds"] == list[StoredKind]


def test_an_own_row_is_written_and_taken_out_by_its_page_alone(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Exams"})["id"]
    with pytest.raises(ApiError):
        daemon.records.put(space, "own", {"of": "exam", "fields": {}}, "person")  # type: ignore[arg-type]
    daemon.store.run(
        "INSERT INTO records(id, space_id, kind, key, rev, body, by, created) VALUES (?,?,?,?,?,?,?,?)",
        ("rec_1", space, "own", "exam:law", 1, '{"of": "exam", "fields": {}}', "person", "2027-01-11"),
    )
    with pytest.raises(ApiError) as refused:
        daemon.records.remove("rec_1")
    assert "page" in refused.value.reason
    assert daemon.records.get("rec_1")["kind"] == "own"


@pytest.mark.parametrize(
    ("key", "default", "low", "high"),
    [
        ("page_call_s", 900, 60, 1800),
        ("page_mends", 2, 0, 4),
        ("page_letters_goal", 32000, 8000, 60000),
        ("page_carry_quiet_ms", 2500, 1000, 10000),
        ("trade_asks", 2, 0, 4),
        ("fill_asks_at_once", 2, 0, 5),
    ],
)
def test_the_numbers_of_a_page_have_their_bounds(
    daemon: Daemon, key: str, default: float, low: float, high: float
) -> None:
    params = Params(daemon.settings)
    assert (params.number(key), BY_KEY[key].low, BY_KEY[key].high) == (default, low, high)
    with pytest.raises(ApiError):
        params.set(key, high + 1)


def test_every_part_of_it_has_a_line_of_its_own_on_the_ledger() -> None:
    parts = {"stand", "page", "page_mend", "page_live", "page_read", "page_say", "page_carry", "page_says"}
    parts |= {"page_reread", "trade", "fill", "fill_read", "consult", "reading_file"}
    assert parts <= set(typing.get_args(Surface))


def test_a_setting_that_did_nothing_is_gone_and_a_stored_one_harms_nothing(daemon: Daemon) -> None:
    """Three switches of a page had no reader (ADR NEXT-us); what a person had chosen there stays unread."""
    gone = ("page_read", "page_says", "page_reread")
    for key in gone:
        daemon.settings.set(PREFIX + key, "false")
    params = Params(daemon.settings)
    assert not {row["key"] for row in params.list()} & set(gone)
    for key in gone:
        with pytest.raises(ApiError):
            params.set(key, True)
