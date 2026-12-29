"""A project keeps what is its own: a set that may grow and never loses anything silently, and records that
know what nobody told, where each field came from and what they held before."""

from __future__ import annotations

import copy
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import OWN_RESERVED, OWN_WAS_MAX, OwnSet
from athena.errors import ApiError
from athena.own import check, kinds
from athena.records.kinds import CATALOG, KINDS
from athena.report.forget import forget_source
from own_kit import DAY, held, line, made, on, pottery, put


@pytest.fixture(autouse=True)
def _day(monkeypatch: pytest.MonkeyPatch) -> None:
    on(monkeypatch, DAY)


def _refused(call: Any, *args: Any, **kwargs: Any) -> ApiError:
    with pytest.raises(ApiError) as e:
        call(*args, **kwargs)
    return e.value


def _set(daemon: Daemon, space: str, own: OwnSet, change: int | None = None) -> int:
    return kinds.put_set(daemon, space, own, by="person", words="", change=change or line(daemon, space))


# --- the set -------------------------------------------------------------------------------------------


def test_a_set_comes_back_as_it_was_kept(daemon: Daemon) -> None:
    empty = kinds.of(daemon, daemon.spaces.create({"name": "Another"})["id"])
    assert (empty["rev"], empty["language"], empty["kinds"]) == (0, "en", [])
    own = {**pottery(), "region": "CZ"}
    own["readings"] = [{"word": "glazed", "read": "through the glaze firing", "changes": ["pieces"]}]
    own["figures"][0]["signed"] = DAY
    space = made(daemon, own)  # type: ignore[arg-type]
    assert kinds.of(daemon, space) == {**own, "rev": 1}
    assert _set(daemon, space, kinds.of(daemon, space)) == 2
    assert daemon.records.kinds(space) == []
    assert "own" not in KINDS
    assert "own" not in CATALOG


def test_adding_is_free_and_taking_away_what_holds_something_is_refused(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "A", "pieces": 3})
    put(daemon, space, "kiln:b", {"name": "B", "pieces": 4})
    put(daemon, space, "value:limit", {"value": 40})
    own = kinds.of(daemon, space)
    own["kinds"][1]["fields"].append({"key": "cone", "label": "cone", "type": "number"})
    assert _set(daemon, space, own) == 2
    without = copy.deepcopy(own)
    without["kinds"][1]["fields"] = [f for f in own["kinds"][1]["fields"] if f["key"] != "pieces"]
    without["figures"] = []
    e = _refused(_set, daemon, space, without)
    assert (e.status, e.reason) == (409, "2 records still hold something under “pieces”, so it stays.")
    assert e.code == {"code": "own.holds.field", "values": {"name": "pieces", "n": 2}}
    unkind = {**own, "kinds": own["kinds"][:1], "figures": [], "lists": []}
    assert "2 of “firings”" in _refused(_set, daemon, space, unkind).reason
    unvalued = {**own, "values": own["values"][1:], "figures": []}
    assert "places in the kiln" in _refused(_set, daemon, space, unvalued).reason
    narrow = copy.deepcopy(own)
    narrow["kinds"][1]["fields"][0]["type"] = "number"  # "A" would be no name any more
    assert "“what”" in _refused(_set, daemon, space, narrow).reason
    assert kinds.of(daemon, space)["rev"] == 2
    own["kinds"][1]["fields"] = [f for f in own["kinds"][1]["fields"] if f["key"] != "cone"]
    assert _set(daemon, space, own) == 3  # nothing was ever put into it


def test_a_field_can_be_retired_or_called_something_else(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "A", "pieces": 3}, origin="model", by="athena")
    first = kinds.of(daemon, space)
    own = copy.deepcopy(first)
    kiln = own["kinds"][1]
    kiln.update({"key": "firing", "was": ["kiln"]})
    kiln["fields"][1].update({"key": "count", "was": ["pieces"], "retired": True})
    own["figures"][0]["rule"] = {"sum": "firing", "of": ["count"]}
    own["lists"][0]["kind"] = "firing"  # type: ignore[typeddict-unknown-key]
    _set(daemon, space, own)
    [record] = kinds.records(daemon, space)
    assert (record["kind"], record["fields"]["count"]) == ("firing", 3)
    assert "count" in record["guessed"]
    put(daemon, space, "firing:a", {"count": 5})
    assert daemon.store.query("SELECT DISTINCT key FROM records WHERE kind = 'own'")[0]["key"] == "kiln:a"
    _set(daemon, space, first)  # the older set reads what was kept since under the newer names
    [record] = kinds.records(daemon, space)
    assert (record["kind"], record["fields"]["pieces"], record["was"][0]["fields"]["pieces"]) == (
        "kiln",
        5,
        3,
    )


def test_a_sentence_that_was_changed_is_signed_no_longer(daemon: Daemon) -> None:
    own = pottery()
    own["figures"][0]["signed"] = own["figures"][1]["signed"] = DAY
    own["readings"] = [{"word": "glazed", "read": "through", "changes": ["pieces"], "signed": DAY}]
    space = made(daemon, own)
    own["figures"][0]["rule"] = {"count": "kiln"}
    own["readings"][0]["read"] = "only once"
    _set(daemon, space, own)
    now = kinds.of(daemon, space)
    assert [("signed" in f) for f in now["figures"]] == [False, True]
    assert "signed" not in now["readings"][0]
    now["figures"][0]["signed"] = "2027-01-12"  # the person says yes to the new one
    _set(daemon, space, now)
    assert kinds.of(daemon, space)["figures"][0]["signed"] == "2027-01-12"


def _wrong(change: Any) -> list[str]:
    own: Any = pottery()
    change(own)
    return check.faults(own)


def test_a_set_that_cannot_hold_is_told_a_line_for_each_fault() -> None:
    assert check.faults(pottery()) == []

    def rule(r: Any) -> list[str]:
        return _wrong(lambda o: o["figures"][0].update(rule=r))

    def kiln(**what: Any) -> list[str]:
        return _wrong(lambda o: o["kinds"][1].update(what))

    for word in OWN_RESERVED:
        assert any("taken" in w for w in _wrong(lambda o, w=word: o["kinds"][0]["fields"][1].update(key=w)))
    assert any('no kind is called "value"' in w for w in _wrong(lambda o: o["kinds"][0].update(key="value")))
    assert any("no such field" in w for w in kiln(title="nobody"))
    assert any("passed" in w for w in kiln(passed={"day": "name", "asks": "?", "field": "state"}))
    assert any("done" in w for w in kiln(done="state")) and any("done" in w for w in kiln(done="nobody"))
    often = {"key": "often", "label": "often", "type": "rhythm", "begins": "state"}
    assert any("begins is a field" in w for w in _wrong(lambda o: o["kinds"][1]["fields"].append(often)))
    assert any("no such kind" in w for w in _wrong(lambda o: o["kinds"].pop(0)))
    assert any("twice" in w for w in _wrong(lambda o: o["figures"].append(o["figures"][0])))
    assert any("no kind" in w for w in rule({"count": "pot"}))
    assert any(
        '"burnt" is no choice' in w
        for w in rule({"count": "kiln", "where": [{"field": "state", "is": "burnt"}]})
    )
    assert any("currency" in w for w in _wrong(lambda o: o["values"][0].update(type="money")))
    assert any(
        "type must be one of" in w for w in _wrong(lambda o: o["kinds"][0]["fields"][0].update(type="colour"))
    )
    assert _wrong(lambda o: o.update(region="Czech Republic"))


def test_two_measures_are_never_added() -> None:
    def rule(units: list[tuple[str, str]], r: Any) -> list[str]:
        return _wrong(
            lambda o: (
                o.update(
                    values=[
                        {"key": k, "label": k, "type": t, "unit": u}
                        for k, (t, u) in zip("ab", units, strict=True)
                    ]
                ),
                o.update(figures=[{"key": "n", "label": "n", "says": "n", "rule": r}]),
            )
        )

    a, b = {"value": "a"}, {"value": "b"}
    crowns, euros, hours = ("money", "CZK"), ("money", "EUR"), ("number", "hours")
    assert "two measures" in rule([crowns, euros], {"plus": [a, b]})[0]
    assert "two measures" in rule([crowns, hours], {"minus": [a, b]})[0]
    assert "two measures" in rule([hours, ("number", "minutes")], {"plus": [a, b]})[0]
    assert "two measures" in rule([crowns, euros], {"plus": [{"times": [a, 2]}, {"divide": [b, 3]}]})[0]
    assert rule([crowns, crowns], {"plus": [a, b]}) == []
    assert rule([hours, ("number", "hour")], {"plus": [a, b, 1]}) == []
    assert rule([("number", "weeks"), ("number", "days")], {"minus": [{"times": [a, 7]}, b]}) == []


# --- the records ---------------------------------------------------------------------------------------


def test_what_nobody_told_is_marked_field_by_field_until_it_is_confirmed(daemon: Daemon) -> None:
    space = made(daemon)
    told = line(daemon, space)
    put(daemon, space, "kiln:a", {"name": "A"}, change=told, by="athena")
    [a] = kinds.put_own(
        daemon,
        space,
        [{"kind": "kiln", "key": "a", "fields": {"pieces": 12, "on": "2027-01-20", "name": "A"}}],
        by="athena",
        origin="model",
        change=told,
        usual={"kiln:a": {"pieces": "small potteries", "name": "nowhere"}},
    )
    assert (a["guessed"], a["usual"]) == (["pieces", "on"], {"pieces": "small potteries"})
    assert (a["source"], a["sources"]["pieces"]["origin"]) == ({"origin": "person", "day": DAY}, "model")
    assert a["fields"]["state"] == "not fired yet"
    a = put(daemon, space, "kiln:a", {"pieces": 14})
    assert (a["guessed"], "usual" in a, "pieces" in a["sources"]) == (["on"], False, False)
    a = put(daemon, space, "kiln:a")  # "That's right"
    assert ("guessed" in a, "sources" in a, a["turn"]) == (False, False, told + 1)


def test_a_press_leaves_the_other_fields_where_they_came_from(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "Bowls", "pieces": 12}, origin="file:fil_1", by="file")
    a = put(daemon, space, "kiln:a", {"state": "fired"})
    assert a["source"] == {"origin": "file:fil_1", "day": DAY}
    assert a["sources"] == {"state": {"origin": "person", "day": DAY}}


def test_what_does_not_belong_in_a_field_is_refused_and_nothing_is_kept(daemon: Daemon) -> None:
    space = made(daemon)
    good = {"kind": "kiln", "key": "good", "fields": {"name": "Good"}}
    for fields in (
        {"name": "A", "pieces": "about ten"},
        {"on": "2027-02-30"},
        {"state": "burnt"},
        {"glaze": "nobody"},
        {"colour": "red"},
        {"name": "x" * 10**5},
    ):
        bad = {"kind": "kiln", "key": "bad", "fields": fields}
        _refused(kinds.put_own, daemon, space, [good, bad], by="person", origin="person", change=9)
    assert "no field" in _refused(put, daemon, space, "kiln:a", {"colour": "red"}).reason
    assert "no kind" in _refused(put, daemon, space, "pot:a", {"name": "A"}).reason
    assert "no value" in _refused(put, daemon, space, "value:rent", {"value": 1}).reason
    assert kinds.records(daemon, space) == []
    a = put(daemon, space, "kiln:a", {"name": " A ", "pieces": "12.50"})
    assert a["fields"] == {"name": "A", "pieces": 12.5, "state": "not fired yet"}


def test_records_of_one_act_point_to_each_other(daemon: Daemon) -> None:
    space = made(daemon)
    rows: Any = [
        {"kind": "kiln", "key": "a", "fields": {"name": "A", "glaze": "glaze:blue"}},
        {"kind": "glaze", "key": "blue", "fields": {"name": "Blue"}},
    ]
    out = kinds.put_own(daemon, space, rows, by="person", origin="person", change=line(daemon, space))
    assert [r["fields"].get("glaze") for r in out] == ["blue", None]


def test_her_own_calls_leave_alone_what_keeps_somebody_safe(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "glaze:blue", {"name": "Blue"})
    put(
        daemon, space, "glaze:blue", {"lead": "yes, a lot"}, by="athena"
    )  # it was empty: she may write it down
    e = _refused(put, daemon, space, "glaze:blue", {"lead": "none"}, by="athena")
    assert (e.status, e.code and e.code["code"]) == (409, "own.careful")
    _refused(put, daemon, space, "glaze:blue", empty=["lead"], by="athena")
    put(daemon, space, "glaze:blue", {"lead": "yes, a lot", "name": "Deep blue"}, by="athena")
    assert put(daemon, space, "glaze:blue", {"lead": "none"})["fields"]["lead"] == "none"


def test_many_rows_are_one_change_and_no_report_is_told(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, told, counted = made(daemon), [], []
    monkeypatch.setattr(daemon.events, "publish", told.append)
    monkeypatch.setattr(daemon.records, "on_change", lambda *a: counted.append(a))
    rows: Any = [{"kind": "glaze", "key": f"g{n}", "fields": {"name": f"G{n}"}} for n in range(5)]
    kinds.put_own(daemon, space, rows, by="person", origin="person", change=line(daemon, space))
    assert [(e["type"], e["kinds"], e["revisions"]) for e in told] == [("records_changed", ["own"], 5)]
    assert counted == []
    kinds.put_own(daemon, space, rows, by="person", origin="person", change=line(daemon, space))
    assert len(told) == 1  # it stands so already
    assert [r["key"] for r in kinds.records(daemon, space)] == [f"g{n}" for n in range(5)]


def test_the_past_holds_and_a_day_can_be_asked_for(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = made(daemon)
    first = put(daemon, space, "kiln:a", {"name": "A", "pieces": 1})
    on(monkeypatch, "2027-01-13")
    put(daemon, space, "kiln:a", {"pieces": 2})
    on(monkeypatch, "2027-01-15")
    assert kinds.taken(daemon, space, ["kiln:a", "kiln:b"], by="person", change=line(daemon, space)) == [
        "kiln:a"
    ]
    assert (held(daemon, space), held(daemon, space, "2027-01-10")) == ({}, {})
    [before] = kinds.records(daemon, space, day="2027-01-14")
    assert (before["fields"]["pieces"], before["changed"], before["source"]["day"]) == (2, "2027-01-13", DAY)
    assert before["was"] == [{"day": DAY, "turn": first["turn"], "fields": first["fields"]}]
    anew = put(daemon, space, "kiln:a", {"name": "Another A"})
    assert ("was" in anew, anew["source"]["day"]) == (False, "2027-01-15")


def test_a_line_that_is_taken_back_leaves_what_stood_before_it(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = made(daemon)
    put(daemon, space, "value:sold", {"value": 3})
    put(daemon, space, "kiln:a", {"name": "A", "pieces": 1})
    there = kinds.records(daemon, space)
    on(monkeypatch, "2027-01-13")
    press = line(daemon, space)
    rows: Any = [
        {"kind": "kiln", "key": "a", "fields": {"pieces": 2}},
        {"kind": "kiln", "key": "b", "fields": {"name": "B"}},
    ]
    kinds.put_own(daemon, space, rows, by="person", origin="person", change=press)
    own = kinds.of(daemon, space)
    own["figures"][0]["rule"] = {"count": "kiln"}
    own["kinds"][0]["fields"].append({"key": "cone", "label": "cone", "type": "number"})
    _set(daemon, space, own, press)
    put(daemon, space, "glaze:blue", {"name": "Blue", "cone": 9})
    stand, gone = kinds.back(daemon, space, press)
    assert ([(r["key"], r["fields"]["pieces"]) for r in stand], gone) == ([("a", 1)], ["kiln:b"])
    assert [r for r in kinds.records(daemon, space) if r["kind"] != "glaze"] == there
    now = kinds.of(daemon, space)
    assert now["figures"][0]["rule"] == pottery()["figures"][0]["rule"]
    assert [(f["key"], f.get("retired")) for f in now["kinds"][0]["fields"]][-1] == ("cone", True)
    out = line(daemon, space)
    kinds.taken(daemon, space, ["kiln:a"], by="person", change=out)
    assert kinds.back(daemon, space, out)[1] == []
    assert held(daemon, space)["kiln:a"]["pieces"] == 1


def test_a_long_past_keeps_the_first_the_newest_and_what_a_total_was_told_over(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "A", "pieces": 0})
    for n in range(1, 101):
        if n == 21:
            put(daemon, space, "value:sold", {"value": 7})
        put(daemon, space, "kiln:a", {"pieces": n})
    was = next(r for r in kinds.records(daemon, space) if r["kind"] == "kiln")["was"]
    pieces = [w["fields"]["pieces"] for w in was]
    assert len(was) == OWN_WAS_MAX
    assert (pieces[0], pieces[-1], 20 in pieces, sorted(pieces)) == (0, 99, True, pieces)


def test_what_its_day_brought_is_asked_once_whatever_the_answer(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "A", "on": "2027-01-12"})
    assert "asked" not in put(daemon, space, "kiln:a", {"state": "not fired yet"})
    on(monkeypatch, "2027-01-14")
    a = put(daemon, space, "kiln:a", {"state": "not fired yet"})  # "no" leaves the field at its start
    assert (a["asked"], a["changed"]) == ("2027-01-14", DAY)


def test_a_thing_that_got_its_name_says_how_it_was_counted(daemon: Daemon) -> None:
    space = made(daemon)
    a = put(daemon, space, "kiln:a", {"name": "A", "state": "fired"}, was={"state": "fired", "x": 1})
    assert a["was"] == [{"day": DAY, "turn": a["turn"] - 1, "fields": {"state": "fired"}}]


def test_forgetting_a_file_takes_its_words_out_of_what_was_written_after_it(daemon: Daemon) -> None:
    space = made(daemon)
    put(daemon, space, "kiln:a", {"name": "Grandmother's bowls", "pieces": 5}, origin="file:fil_1", by="file")
    put(daemon, space, "kiln:a", {"state": "fired"})
    put(daemon, space, "kiln:b", {"name": "Cups", "pieces": 2})
    put(daemon, space, "kiln:b", {"pieces": 9}, origin="file:fil_1", by="file")
    put(daemon, space, "kiln:b", {"state": "fired"})
    put(daemon, space, "kiln:c", {"name": "Plates"}, origin="file:fil_1", by="file")
    forget_source(daemon, space, {"origin": {"kind": "file", "ref": "fil_1"}})
    assert held(daemon, space) == {
        "kiln:a": {"state": "fired"},
        "kiln:b": {"name": "Cups", "pieces": 2, "state": "fired"},
    }
    assert not daemon.store.query("SELECT 1 FROM records WHERE body LIKE '%Grandmother%'")


def test_a_shared_project_never_sends_them(daemon: Daemon) -> None:
    space = made(daemon)
    for n in range(4):
        put(daemon, space, f"glaze:g{n}", {"name": f"G{n}"})
    daemon.records.put(space, "note", {"title": "Mill", "text": "Closed"}, "person")
    assert [r["kind"] for r in daemon.records.unshared(space, 2)] == ["note"]
