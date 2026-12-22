"""A question per view, answer first (ADR 0044): a composition names the one question its report answers
and opens with the part that answers it; an answer that breaks a design rule is refused whole, kept
with its reasons, readable through a route and told to the next composition. A report stored before
questions were kept still reads."""

from __future__ import annotations

import json
from collections.abc import Iterator

import pytest
from starlette.testclient import TestClient

from athena import mcp_views
from athena.app import Daemon
from athena.contracts import QUESTION_MAX, REJECTIONS_KEPT
from athena.errors import ApiError
from athena.export import bundle
from athena.report import compose
from athena.report.validate import answer_first, check, rules
from athena.report.vocab import ANSWER_KINDS, composer_docs
from athena.server import create_app
from report_kit import HEAD, MUSIC, QUESTION, Fake, answer, block, project, spec, track, use_sql_records

QUEUE = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track", "filter": {"verdict": None}})
CARDS = block("c", "cards", "For your signature", 4)


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers={"Authorization": "Bearer t"})


# --- the door ---------------------------------------------------------------------------------------


def test_the_question_is_kept_in_words_and_a_figure_in_it_is_refused() -> None:
    kept = check(spec(CARDS, question="  Where   do the tracks stand?  "), MUSIC)
    assert kept.spec["question"] == "Where do the tracks stand?" and kept.reasons == []
    long = check(spec(CARDS, question="why " * 100), MUSIC)
    assert len(long.spec["question"]) == QUESTION_MAX and long.reasons == []
    figure = check(spec(CARDS, question="Did we pass 1000 views?"), MUSIC)
    assert "question" not in figure.spec
    assert figure.reasons == [
        "The question is not kept: its question has a number in it "
        "(numbers on the report come from what the project keeps)."
    ]
    odd = check({**spec(CARDS), "question": ["a", "list"]}, MUSIC)
    assert "question" not in odd.spec and odd.reasons == [
        "The question is not kept: its question is not words."
    ]
    # An empty question is no question, and no reason either.
    assert "question" not in check(spec(CARDS, question="  "), MUSIC).spec


def test_the_questions_key_words_are_kept_only_as_they_stand_in_it() -> None:
    # The stage's head accents them; words not in the question, the whole question or no question at all
    # keep none, and say nothing (the accent is the head's, never a reason to refuse a report).
    asked = "Where do the tracks stand?"
    kept = check({**spec(CARDS, question=asked), "question_key": " the  tracks "}, MUSIC)
    assert kept.spec["question_key"] == "the tracks" and kept.reasons == []
    for odd in ("the songs", asked, "", 7, None):
        got = check({**spec(CARDS, question=asked), "question_key": odd}, MUSIC)
        assert "question_key" not in got.spec and got.reasons == [], odd
    figure = check({**spec(CARDS, question="Did we pass 1000 views?"), "question_key": "1000 views"}, MUSIC)
    assert "question_key" not in figure.spec


def test_the_design_rules_ask_for_a_question_and_the_answer_first() -> None:
    assert ANSWER_KINDS == ("stat", "range", "gauge")  # a range opens a view too (ADR 0046), and a gauge
    good = check(answer(QUEUE, CARDS), MUSIC).spec
    assert rules(good) == []
    nameless = check(spec(HEAD, QUEUE), MUSIC).spec
    assert rules(nameless) == ["It names no question in words; a view answers one question."]
    late = check(spec(QUEUE, HEAD, question=QUESTION), MUSIC).spec
    assert rules(late) == [
        "It does not open with its answer: its first part is a queue, and a view opens with a stat or range "
        "or gauge."
    ]
    assert len(rules(check(spec(QUEUE, CARDS), MUSIC).spec)) == 2


def test_answer_first_moves_only_the_first_answer() -> None:
    other = {**HEAD, "id": "h2"}
    blocks = check(spec(QUEUE, CARDS, HEAD, other), MUSIC).spec["blocks"]
    assert [b["id"] for b in answer_first(blocks)] == ["h", "q", "c", "h2"]
    assert answer_first(blocks[:2]) == blocks[:2]  # nothing answers: nothing moves


def test_the_composer_is_taught_the_rules_from_the_registry() -> None:
    docs = composer_docs(MUSIC)
    assert "One question per view" in docs and f"at most {QUESTION_MAX} characters" in docs
    assert "Answer first: the first block is the answer to that question, a `stat` or `range`" in docs
    assert '"question":' in docs


# --- refusals, kept and told -------------------------------------------------------------------------


def test_a_composition_without_a_question_is_refused_and_kept(daemon: Daemon) -> None:
    sid = project(daemon)
    track(daemon, sid, 1)
    with pytest.raises(ApiError) as e:
        compose.compose(daemon, Fake([json.dumps(spec(HEAD, QUEUE))]), sid)
    assert e.value.error == "engine_unavailable" and "a view answers one question" in e.value.reason
    assert "the last report stands" in e.value.reason
    assert compose.view(daemon, sid)["default"]  # nothing was stored
    [kept] = compose.rejections(daemon, sid)["rejections"]
    assert kept["id"].startswith("rjc_") and "question" not in kept
    assert kept["reasons"] == ["It names no question in words; a view answers one question."]


def test_a_composition_that_does_not_open_with_its_answer_is_refused_with_its_drops(daemon: Daemon) -> None:
    sid = project(daemon)
    raw = spec(QUEUE, HEAD, block("g", "dial", "Speed"), question=QUESTION)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake([json.dumps(raw)]), sid)
    [kept] = compose.rejections(daemon, sid)["rejections"]
    assert kept["question"] == QUESTION
    assert kept["reasons"] == [
        "It does not open with its answer: its first part is a queue, and a view opens with a stat or range "
        "or gauge.",
        "“Speed”: 'dial' is not a part the report can show.",
    ]


def test_every_whole_refusal_is_kept_but_an_engine_failure_is_not(daemon: Daemon) -> None:
    sid = project(daemon)
    for bad in ("I would rather not.", json.dumps(spec(block("g", "dial", "Speed"), question=QUESTION))):
        with pytest.raises(ApiError):
            compose.compose(daemon, Fake([bad]), sid)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake(fail="the line dropped"), sid)
    newest, oldest = compose.rejections(daemon, sid)["rejections"]
    assert oldest["reasons"] == ["It was not a report: the answer was not a report."]
    assert newest["reasons"] == ["“Speed”: 'dial' is not a part the report can show."]


def test_only_the_newest_refusals_are_kept(daemon: Daemon) -> None:
    sid = project(daemon)
    for _ in range(REJECTIONS_KEPT + 3):
        with pytest.raises(ApiError):
            compose.compose(daemon, Fake([json.dumps(spec(HEAD))]), sid)
    assert len(compose.rejections(daemon, sid)["rejections"]) == REJECTIONS_KEPT
    assert daemon.store.query("SELECT COUNT(*) AS n FROM report_rejections")[0]["n"] == REJECTIONS_KEPT


def test_the_next_composition_is_told_why_the_last_was_refused_until_one_is_stored(daemon: Daemon) -> None:
    sid = project(daemon)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake([json.dumps(spec(QUEUE, question=QUESTION))]), sid)
    fake = Fake([json.dumps(answer(QUEUE)), json.dumps(answer(CARDS))])
    compose.compose(daemon, fake, sid)
    told = str(fake.asked[0][1]["content"])
    assert "Your last answer was refused" in told and "its first part is a queue" in told
    compose.compose(daemon, fake, sid)
    assert "Your last answer was refused" not in str(fake.asked[1][1]["content"])


# --- what is read -----------------------------------------------------------------------------------


def test_a_report_stored_before_questions_reads_as_an_untitled_question(daemon: Daemon) -> None:
    sid = project(daemon)
    daemon.store.run(
        "INSERT INTO reports(space_id, version, spec, composed_at, by) VALUES (?,?,?,?,?)",
        (sid, 1, json.dumps(spec(QUEUE, CARDS)), "2026-10-01T00:00:00Z", "athena"),
    )
    view = compose.view(daemon, sid)
    assert not view["default"] and view["dropped"] == 0 and "question" not in view["spec"]
    assert [b["id"] for b in view["spec"]["blocks"]] == ["q", "c"]  # not held to the rules when shown
    host = mcp_views.host_report(daemon, sid)
    assert "question" not in host["view"] and "Question:" not in host["text"]


def test_the_question_reaches_an_outside_host_first(daemon: Daemon) -> None:
    sid = project(daemon)
    compose.compose(daemon, Fake([json.dumps(answer(QUEUE))]), sid)
    host = mcp_views.host_report(daemon, sid)
    assert host["view"]["question"] == QUESTION
    lines = host["text"].splitlines()
    assert lines[lines.index("Title: Night Drive") + 1] == f"Question: {QUESTION}"


def test_the_route_lists_refusals_newest_first(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake([json.dumps(spec(HEAD))]), sid)
    r = client.get(f"/spaces/{sid}/report/rejections")
    assert r.status_code == 200 and len(r.json()["rejections"]) == 1
    assert client.get("/spaces/spc_nope/report/rejections").status_code == 404
    empty = project(daemon, kinds=[], name="Nothing kept")
    assert client.get(f"/spaces/{empty}/report/rejections").status_code == 400


def test_refusals_leave_with_the_data_and_go_with_the_project(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    with pytest.raises(ApiError):
        compose.compose(daemon, Fake([json.dumps(spec(HEAD))]), sid)
    out = bundle(daemon.store.db)
    assert out["manifest"]["sections"]["report_rejections"] == 1
    assert out["data"]["report_rejections"][0]["reasons"] == [
        "It names no question in words; a view answers one question."
    ]
    assert client.delete(f"/spaces/{sid}").status_code == 200
    assert daemon.store.query("SELECT COUNT(*) AS n FROM report_rejections")[0]["n"] == 0
