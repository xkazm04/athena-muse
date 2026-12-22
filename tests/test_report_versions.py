"""Versions, rollback, pruning and reuse of a project's report (ADR 0045): a version is saved on each
composition, pin, edit, rollback, reuse and forgotten source; pruning keeps the pinned ones and a
bounded number of others; each part says whether it was composed, reused or edited; a saved layout
answers a named question before any model is asked, another project's only as an empty pattern and
only when the person names it; and forgetting a source takes the parts that read only it."""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import VERSIONS_KEPT, RecordKind
from athena.engine import EngineError
from athena.errors import ApiError
from athena.report import compose, patterns
from athena.report.forget import forget_source
from athena.report.versions import listing
from athena.server import create_app
from athena.store import Store
from report_kit import HEAD, QUESTION, Fake, answer, block, project, spec, use_sql_records

QUEUE = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track", "filter": {"verdict": None}})
CARDS = block("c", "cards", "For your signature", 4)
LATEST = block("l", "list", "Latest tracks", 12, binding={"kind": "track"}, config={"fields": ["title"]})
H = {"Authorization": "Bearer t"}


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers=H)


def _no_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    def build(*_: object, **__: object) -> object:
        raise EngineError("no model may be asked here")

    monkeypatch.setattr("athena.engine.build_engine", build)


def _engine(monkeypatch: pytest.MonkeyPatch, fake: Fake) -> None:
    monkeypatch.setattr("athena.engine.build_engine", lambda *_, **__: fake)


def _rows(daemon: Daemon, sid: str) -> list[dict[str, Any]]:
    return [
        dict(r)
        for r in daemon.store.query("SELECT * FROM reports WHERE space_id = ? ORDER BY version", (sid,))
    ]


# --- versions and marks -----------------------------------------------------------------------------


def test_each_part_says_whether_it_was_composed_or_reused(daemon: Daemon) -> None:
    sid = project(daemon)
    first = compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    assert first["version"] == 1 and first["made"] == {"h": "composed", "q": "composed", "c": "composed"}
    # She keeps the answer and the queue as they were, retitles the cards and adds a list.
    second = compose.compose(
        daemon, Fake([json.dumps(answer(QUEUE, {**CARDS, "title": "To sign"}, LATEST))]), sid
    )
    assert second["version"] == 2
    assert second["made"] == {"h": "composed", "q": "composed", "c": "composed", "l": "composed"}
    third = compose.compose(daemon, Fake([json.dumps(answer(QUEUE, LATEST))]), sid)
    # Unchanged parts keep the mark they had; nothing new was composed this time.
    assert third["made"] == {"h": "composed", "q": "composed", "l": "composed"}
    # The default layout is the kit's fixed pattern: every part of it is reused.
    other = project(daemon, name="Untouched")
    assert set(compose.view(daemon, other)["made"].values()) == {"reused"}
    assert "version" not in compose.view(daemon, other)
    # A part carried over unchanged from the default layout is reused, a new one composed.
    kept = compose.compose(
        daemon, Fake([json.dumps(spec({**HEAD, "id": "d-creators"}, question=QUESTION))]), other
    )
    assert kept["made"] == {"d-creators": "composed"}  # same id, but it now reads tracks, not creators
    rows = _rows(daemon, sid)
    assert [(r["by"], r["saved"], r["question"]) for r in rows] == [("athena", "composed", QUESTION)] * 3
    assert json.loads(rows[0]["kinds"]) == ["track"]


def test_a_pin_saves_a_version_kept_from_pruning(daemon: Daemon) -> None:
    sid = project(daemon)
    # On the default layout a pin saves no version: the default is made again from the kinds kept.
    compose.set_pins(daemon, sid, {"pinned": ["d-queue"]})
    assert _rows(daemon, sid) == []
    # Her queue only repeats the pinned one, so the pinned one stays in its place.
    composed = compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    assert [b["id"] for b in composed["spec"]["blocks"]] == ["h", "d-queue", "c"]
    view = compose.set_pins(daemon, sid, {"pinned": ["d-queue", "c"]})
    assert view["version"] == 2 and view["pinned"] == ["d-queue", "c"]
    rows = _rows(daemon, sid)
    assert [(r["by"], r["saved"], r["pinned"]) for r in rows] == [
        ("athena", "composed", 0),
        ("person", "pinned", 1),
    ]
    assert json.loads(rows[1]["spec"]) == json.loads(rows[0]["spec"])
    # Taking a pin away saves nothing new.
    compose.set_pins(daemon, sid, {"pinned": ["c"]})
    assert len(_rows(daemon, sid)) == 2


def test_pruning_keeps_the_pinned_versions_and_the_newest_others(daemon: Daemon) -> None:
    sid = project(daemon)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE))]), sid)
    compose.set_pins(daemon, sid, {"pinned": ["q"]})  # version 2, pinned
    for _ in range(VERSIONS_KEPT + 5):
        compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    kept = listing(daemon.store, sid)
    unpinned = [v["version"] for v in kept if not v["pinned"]]
    assert len(unpinned) == VERSIONS_KEPT and [v["version"] for v in kept if v["pinned"]] == [2]
    newest = VERSIONS_KEPT + 7
    assert unpinned == list(range(newest, newest - VERSIONS_KEPT, -1))  # the current and its rollback point
    assert kept[0]["current"] and not any(v["current"] for v in kept[1:])


def test_the_versions_route_lists_newest_first(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    compose.set_pins(daemon, sid, {"pinned": ["c"]})
    got = client.get(f"/spaces/{sid}/report/versions").json()["versions"]
    assert [(v["version"], v["saved"], v["by"], v["pinned"], v["current"]) for v in got] == [
        (2, "pinned", "person", True, True),
        (1, "composed", "athena", False, False),
    ]
    assert got[0]["question"] == QUESTION and got[0]["kinds"] == ["track"] and got[0]["blocks"] == 3
    assert client.get("/spaces/spc_nope/report/versions").status_code == 404


# --- rollback and edit ------------------------------------------------------------------------------


def test_a_rollback_saves_an_earlier_layout_as_the_newest(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    compose.compose(daemon, Fake([json.dumps(answer(LATEST))]), sid)
    r = client.post(f"/spaces/{sid}/report/versions/1/rollback")
    assert r.status_code == 200
    view = r.json()
    assert view["version"] == 3 and [b["id"] for b in view["spec"]["blocks"]] == ["h", "q", "c"]
    assert set(view["made"].values()) == {"reused"}
    [three, *_] = client.get(f"/spaces/{sid}/report/versions").json()["versions"]
    assert three["saved"] == "rollback" and three["reused"] == {"space_id": sid, "version": 1, "fit": "exact"}
    assert client.post(f"/spaces/{sid}/report/versions/9/rollback").status_code == 404
    assert client.post(f"/spaces/{sid}/report/versions/one/rollback").status_code == 400


def test_the_persons_edit_is_a_version_and_marks_what_it_changed(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    view = compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    edited = {**view["spec"], "blocks": [view["spec"]["blocks"][0], {**QUEUE, "config": {"limit": 3}}]}
    del edited["question"]  # an edit that names no question keeps the report's
    r = client.put(f"/spaces/{sid}/report/spec", json={"spec": edited})
    assert r.status_code == 200
    out = r.json()
    assert out["version"] == 2 and out["spec"]["question"] == QUESTION
    assert out["made"] == {"h": "composed", "q": "edited"}
    assert _rows(daemon, sid)[-1]["by"] == "person" and _rows(daemon, sid)[-1]["saved"] == "edited"
    # Whole or not at all: a part the door would drop, or a broken rule, refuses the edit with why.
    figure = {**edited, "blocks": [HEAD, {**CARDS, "title": "Sign these 3"}]}
    bad = client.put(f"/spaces/{sid}/report/spec", json={"spec": figure})
    assert bad.status_code == 400 and "has a number in it" in bad.json()["reason"]
    late = client.put(f"/spaces/{sid}/report/spec", json={"spec": {**edited, "blocks": [QUEUE, HEAD]}})
    assert late.status_code == 400 and "does not open with its answer" in late.json()["reason"]
    assert client.put(f"/spaces/{sid}/report/spec", json={"spec": "x"}).status_code == 400
    assert (
        client.put(f"/spaces/{sid}/report/spec", json={"spec": {**edited, "blocks": []}}).status_code == 400
    )
    assert len(_rows(daemon, sid)) == 2


# --- reuse ------------------------------------------------------------------------------------------


def test_a_named_question_reuses_this_projects_layout_without_a_model(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = project(daemon, kinds=["track"])
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)
    compose.compose(daemon, Fake([json.dumps(answer(LATEST, question="What came in lately?"))]), sid)
    calls = len(daemon.ledger.page(50, sid)["rows"])
    _no_engine(monkeypatch)
    r = client.post(f"/spaces/{sid}/report/compose", json={"question": "  what waits for the OWNER  "})
    assert r.status_code == 200
    view = r.json()
    assert [b["id"] for b in view["spec"]["blocks"]] == ["h", "q", "c"]
    assert view["spec"]["question"] == "what waits for the OWNER" and set(view["made"].values()) == {"reused"}
    assert len(daemon.ledger.page(50, sid)["rows"]) == calls  # no tokens spent on layout
    [latest, *_] = listing(daemon.store, sid)
    assert latest["saved"] == "reused" and latest["reused"] == {"space_id": sid, "version": 1, "fit": "exact"}


def test_a_reused_layout_keeps_its_key_words_only_where_they_stand_in_the_question(daemon: Daemon) -> None:
    sid = project(daemon, kinds=["track"])
    keyed = {**answer(QUEUE, CARDS), "question_key": "the owner"}
    compose.compose(daemon, Fake([json.dumps(keyed)]), sid)
    compose.compose(daemon, Fake([json.dumps(answer(LATEST, question="What came in lately?"))]), sid)
    same = patterns.reuse(daemon, sid, QUESTION, None)
    assert same is not None and same["spec"]["question_key"] == "the owner"
    compose.compose(daemon, Fake([json.dumps(answer(LATEST, question="What came in lately?"))]), sid)
    # the same layout for the question as the person typed it: its key words no longer stand in it
    other = patterns.reuse(daemon, sid, "what waits for the OWNER", None)
    assert other is not None and "question_key" not in other["spec"]


def test_an_exact_layout_wins_over_a_compatible_one_and_the_page_now_is_never_reused(daemon: Daemon) -> None:
    sid = project(daemon, kinds=["track", "creator"])
    creators = block("cr", "stat", "Creators", 4, binding={"kind": "creator"})
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE))]), sid)  # v1: tracks only (compatible)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, creators))]), sid)  # v2: both (exact)
    compose.compose(daemon, Fake([json.dumps(answer(LATEST, question="Something else?"))]), sid)
    view = patterns.reuse(daemon, sid, QUESTION, None)
    assert view is not None and [b["id"] for b in view["spec"]["blocks"]] == ["h", "q", "cr"]
    assert listing(daemon.store, sid)[0]["reused"] == {"space_id": sid, "version": 2, "fit": "exact"}
    # Asked again, the exact layout is the page now: the compatible one is the only other answer.
    again = patterns.reuse(daemon, sid, QUESTION, None)
    assert again is not None and [b["id"] for b in again["spec"]["blocks"]] == ["h", "q"]
    assert listing(daemon.store, sid)[0]["reused"] == {"space_id": sid, "version": 1, "fit": "compatible"}
    assert patterns.reuse(daemon, sid, "Nobody asked this?", None) is None


def test_another_projects_layout_is_reused_only_on_request_and_only_empty(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    kinds: list[RecordKind] = ["track", "creator"]
    a = project(daemon, kinds=kinds, name="Moss Arcade label")
    by_moss = {"kind": "track", "filter": {"creator_key": "moss-arcade"}}
    one_creator = block(
        "mine", "list", "Songs by one creator", 12, binding=by_moss, config={"fields": ["title"]}
    )
    followed = block("f", "stat", "Followed", 4, binding={"kind": "creator", "filter": {"followed": True}})
    note = block("n", "callout", "Note")
    compose.compose(
        daemon,
        Fake([json.dumps(answer(QUEUE, followed, one_creator, note, callout="Moss leads the week."))]),
        a,
    )
    b = project(daemon, kinds=kinds, name="Night Drive Music")
    fake = Fake([json.dumps(answer(CARDS))])
    _engine(monkeypatch, fake)
    # Without naming project A, B composes afresh: A's layouts are never looked at.
    assert client.post(f"/spaces/{b}/report/compose", json={"question": QUESTION}).status_code == 200
    assert len(fake.asked) == 1
    r = client.post(f"/spaces/{b}/report/compose", json={"question": QUESTION, "reuse_from": a})
    assert r.status_code == 200 and len(fake.asked) == 1  # no model this time
    view = r.json()
    assert [b_["id"] for b_ in view["spec"]["blocks"]] == ["h", "q", "f"]
    assert view["spec"]["title"] == "Night Drive Music" and "callout" not in view["spec"]
    assert "moss" not in json.dumps(view).casefold()
    assert listing(daemon.store, b)[0]["reused"] == {"space_id": a, "version": 1, "fit": "exact"}
    nowhere = {"question": QUESTION, "reuse_from": "spc_nope"}
    assert client.post(f"/spaces/{b}/report/compose", json=nowhere).status_code == 404


def test_compose_refuses_a_question_with_a_figure_and_a_reuse_without_a_question(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = project(daemon)
    other = project(daemon, name="Other")
    _no_engine(monkeypatch)
    r = client.post(f"/spaces/{sid}/report/compose", json={"question": "Did we pass 1000 views?"})
    assert r.status_code == 400 and "words only" in r.json()["reason"]
    # The default layout's question stands when none is named: nothing fits, so a model is asked.
    assert client.post(f"/spaces/{sid}/report/compose", json={"reuse_from": other}).status_code == 503
    assert client.post(f"/spaces/{sid}/report/compose", json={"reuse_from": 3}).status_code == 400
    # A report stored before questions has none: the person must name one to reuse a layout.
    daemon.store.run(
        "INSERT INTO reports(space_id, version, spec, composed_at, by) VALUES (?,?,?,?,?)",
        (sid, 1, json.dumps(spec(QUEUE, CARDS)), "2026-10-01T00:00:00Z", "athena"),
    )
    r = client.post(f"/spaces/{sid}/report/compose", json={"reuse_from": other})
    assert r.status_code == 400 and r.json()["reason"] == "name the question the layout should answer"


def test_a_named_question_with_no_saved_layout_is_composed_as_the_persons(daemon: Daemon) -> None:
    sid = project(daemon)
    fake = Fake([json.dumps(answer(QUEUE, question="What should the model call it?"))])
    out = compose.compose(daemon, fake, sid, "Which tracks wait for me")
    assert out["spec"]["question"] == "Which tracks wait for me"
    assert "The owner asks: Which tracks wait for me" in str(fake.asked[0][1]["content"])


def test_empty_patterns_are_given_on_request_with_no_record_words(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon, kinds=["track", "creator"])
    by_moss = {"kind": "track", "filter": {"creator_key": "moss-arcade"}}
    mine = block("mine", "stat", "One creator's songs", 4, binding=by_moss)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, mine, callout="Moss leads."))]), sid)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE, CARDS))]), sid)  # same question and kinds
    got = client.get(f"/spaces/{sid}/report/patterns").json()["patterns"]
    assert len(got) == 1
    [one] = got
    assert one["question"] == QUESTION and one["kinds"] == ["track"] and one["version"] == 2
    assert one["spec"]["title"] == "" and "callout" not in one["spec"]
    assert "moss" not in json.dumps(got).casefold()
    old = patterns.empty(json.loads(_rows(daemon, sid)[0]["spec"]))
    assert old[1] == ["mine"] and [b["id"] for b in old[0]["blocks"]] == ["h", "q"]
    assert client.get("/spaces/spc_nope/report/patterns").status_code == 404


# --- forgetting a source ----------------------------------------------------------------------------

SITE = {"kind": "site", "ref": "https://analytics.example"}


def _views(daemon: Daemon, sid: str, value: float, at: str, origin: dict[str, str] | None = SITE) -> None:
    body = {"metric": "views", "value": value, "measured_at": at}
    by = "routine" if origin is not None else "person"
    daemon.records.put(sid, "stat", body, by, origin)  # type: ignore[arg-type]


def test_forgetting_a_source_takes_its_records_and_the_parts_that_read_only_them() -> None:
    daemon = Daemon.open(None)  # the real records, which keep each revision's origin
    try:
        sid = project(daemon, kinds=["stat", "track"])
        _views(daemon, sid, 10, "2026-10-01T00:00:00Z")
        _views(daemon, sid, 12, "2026-10-02T00:00:00Z")
        likes = {"metric": "likes", "value": 3, "measured_at": "2026-10-02T00:00:00Z"}
        daemon.records.put(sid, "stat", likes, "person")
        views = {"kind": "stat", "filter": {"metric": "views"}, "field": "value"}
        trend = block("v", "trend", "Views", 6, binding=views)
        every = block("all", "stat", "Readings", 4, binding={"kind": "stat"})
        stages = [
            {"label": "Views", "binding": {"kind": "stat", "filter": {"metric": "views"}}},
            {"label": "Likes", "binding": {"kind": "stat", "filter": {"metric": "likes"}}},
        ]
        funnel = block("p", "pipeline", "Readings by metric", 12, config={"stages": stages})
        raw = spec(every, trend, funnel, question="How is the channel read?")
        compose.compose(daemon, Fake([json.dumps(raw)]), sid)
        compose.set_pins(daemon, sid, {"pinned": ["v"]})
        seen: list[dict[str, Any]] = []
        daemon.events.publish = seen.append  # type: ignore[method-assign]
        out = forget_source(daemon, sid, {"origin": SITE})  # type: ignore[typeddict-item]
        assert out == {"revisions": 2, "dropped": ["v"], "version": 3}
        view = compose.view(daemon, sid)
        assert [b["id"] for b in view["spec"]["blocks"]] == ["all", "p"]
        assert [s["label"] for s in view["spec"]["blocks"][1]["config"]["stages"]] == ["Likes"]
        assert view["values"]["all"] == {"count": 1} and view["pinned"] == []
        assert view["made"] == {"all": "composed", "p": "edited"}
        assert listing(daemon.store, sid)[0]["saved"] == "forgot"
        # the removal and the report each move the project on (ADR 0050), records first
        changed, arranged = seen
        assert changed == {
            "type": "records_changed",
            "space_id": sid,
            "kinds": ["stat"],
            "revisions": 2,
            "region": "records",
            "region_rev": arranged["region_rev"] - 1,
        }
        assert (arranged["type"], arranged["region"]) == ("report", "report")
        # Nothing more came from it; an origin that is not one is refused.
        with pytest.raises(ApiError) as e:
            forget_source(daemon, sid, {"origin": SITE})  # type: ignore[typeddict-item]
        assert e.value.reason == "nothing this project keeps came from that source"
        with pytest.raises(ApiError):
            forget_source(daemon, sid, {"origin": {"kind": "rumour", "ref": ""}})  # type: ignore[typeddict-item]
    finally:
        daemon.store.close()


def test_a_record_the_person_wrote_first_keeps_their_revision() -> None:
    daemon = Daemon.open(None)
    try:
        app = TestClient(create_app(daemon, token="t"), headers=H)
        sid = project(daemon, kinds=["track"])
        url = "https://example.test/song/1"
        body = {"url": url, "title": "Song", "creator_key": "c1", "found_at": "2026-10-01T00:00:00Z"}
        daemon.records.put(sid, "track", body, "person")
        daemon.records.put(sid, "track", {**body, "title": "Song (site)"}, "routine", SITE)  # type: ignore[arg-type]
        r = app.post(f"/spaces/{sid}/records/forget", json={"origin": SITE})
        assert r.status_code == 200 and r.json()["revisions"] == 1
        [kept] = daemon.records.latest(sid, "track")
        assert kept["body"]["title"] == "Song" and kept["rev"] == 1
        assert app.post(f"/spaces/{sid}/records/forget", json={"origin": "site"}).status_code == 400
        assert app.post("/spaces/spc_nope/records/forget", json={"origin": SITE}).status_code == 404
    finally:
        daemon.store.close()


# --- an older database ------------------------------------------------------------------------------


def test_a_version_saved_before_reads_as_a_composition(tmp_path: Path) -> None:
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    old.executescript(
        "CREATE TABLE reports (space_id TEXT NOT NULL, version INTEGER NOT NULL, spec TEXT NOT NULL, "
        "composed_at TEXT NOT NULL, by TEXT NOT NULL, PRIMARY KEY (space_id, version));"
    )
    old.execute(
        "INSERT INTO reports VALUES ('spc_old', 1, ?, '2026-10-01T00:00:00Z', 'athena')",
        (json.dumps(spec(QUEUE, CARDS)),),
    )
    old.commit()
    old.close()
    store = Store(path)  # the migration adds the columns, empty
    have = {r["name"] for r in store.query("PRAGMA table_info(reports)")}
    assert {"question", "kinds", "made", "saved", "pinned", "reused"} <= have
    [one] = listing(store, "spc_old")
    assert one["saved"] == "composed" and one["kinds"] == ["track"] and not one["pinned"]
    assert "question" not in one and "reused" not in one
    store.close()
