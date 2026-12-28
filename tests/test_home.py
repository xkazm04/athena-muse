"""GET /home: everything at one moment, for the page the window opens on. What waits on the person, what
happened since they were last here, what is going on and what comes, each told as the module that has the
say in it tells it, whatever the number of projects, and without writing a thing. (Its days are in
test_home_days.py.)"""

from __future__ import annotations

import json
import logging
import threading
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from athena import clock, home, turn
from athena.codes import said
from athena.contracts import (
    HOME_BACK_DAYS,
    HOME_MARKS_MAX,
    HOME_OPTIONS_MAX,
    HOME_TITLE_MAX,
    HOME_WAITS_MAX,
    Card,
    HomeView,
)
from athena.errors import ApiError
from athena.needs import lifecycle
from athena.needs import turn as need_turn
from athena.openwork import store as openwork
from athena.report import compute
from home_kit import FARES, Home, at_home
from needs_kit import Engine, _turn
from runs_kit import Fakes
from shape_kit import conforms
from standing_kit import road
from store_kit import selects

__all__ = ["at_home"]


@pytest.fixture
def whole_lists(monkeypatch: pytest.MonkeyPatch) -> None:
    """Everything is listed, for a test of what is on the page and not of how much."""
    monkeypatch.setattr(home, "HOME_WAITS_MAX", 1_000)
    monkeypatch.setattr(home, "HOME_MARKS_MAX", 1_000)


def _kinds(entries: Any) -> list[str]:
    return [entry["kind"] for entry in entries]


# --- what waits -------------------------------------------------------------------------------------


def test_each_kind_waits_once_with_its_words_and_since_when(at_home: Home) -> None:
    """The most urgent first, however long the others wait: here what stands still waits longest. Of what
    waits for a yes, and of what stands still, the second comes after the first of all the others."""
    h = at_home
    flat, thesis, choir = h.project("Flat"), h.project("Thesis"), h.project("Choir")
    with h.ago(days=9) as found_at:
        h.ran(h.routine(flat, "Two rooms"), new=3)
    with h.ago(days=8) as failed_at:
        failing = h.routine(thesis, "New papers")
        h.ran(failing, "failed", note="The page did not answer.")
    with h.ago(days=7) as held_at:
        held = h.routine(flat, "What the bank asks")
        h.ran(held, "skipped", reason="signed_out")
    late = h.request(thesis, "the second chapter", h.at(days=-6))
    with h.ago(days=5) as asked_at:
        wedding = h.need("Plan our wedding", ("Where?", "Here", "There"), ("When?", "Soon", "Later"))
    with h.ago(days=4) as sent_at:
        unknown = h.receipt(choir, "routine", "unknown")
    with h.ago(days=3) as filed_at:
        card = h.card(choir, "Add the spring concert")
    with h.ago(days=2) as drafted_at:
        who = said("cards.twin.send.reply", who="Lenka")
        draft = h.card(choir, who, "twin_send", to="lenka@example.org", text="The secret words")
    view = h.view()
    conforms(view, HomeView)
    asked = h.daemon.conversation.list(wedding)[-1]
    first = need_turn.newest_asks(h.daemon, wedding)[0]["id"]
    title = "Send a reply to Lenka as you"
    options = [{"id": "here", "label": "Here"}, {"id": "there", "label": "There"}]
    assert view["waits"] == [
        {"kind": "overdue", "space_id": thesis, "ref": late, "title": "the second chapter"}
        | {"since": h.at(days=-6), "owed": {"by": "Ada"}},
        {"kind": "unknown", "space_id": choir, "ref": unknown, "title": "Send the invoice", "since": sent_at},
        {"kind": "card", "space_id": choir, "ref": card, "since": filed_at}
        | {"title": "Add the spring concert"},
        {"kind": "ask", "space_id": wedding, "ref": asked["id"], "title": "Where?", "since": asked_at}
        | {"n": 2, "options": options, "ask": first},
        {"kind": "failing", "space_id": thesis, "ref": failing, "title": "New papers", "since": failed_at},
        {"kind": "draft", "space_id": choir, "ref": draft, "title": title, "since": drafted_at}
        | {"title_code": {"code": "cards.twin.send.reply", "values": {"who": "Lenka"}}},
        {"kind": "blocked", "space_id": flat, "ref": held, "title": "What the bank asks", "since": held_at}
        | {"reason": "signed_out"},
    ]
    assert view["waits_total"] == 7
    # what a schedule found is news: it waits on nobody
    assert view["finds"] == [{"space_id": flat, "n": 3, "at": found_at}]
    assert "secret" not in json.dumps(view)  # never a message's body


def test_many_of_one_kind_hide_none_of_another(at_home: Home) -> None:
    """Each place in the order takes its turn, over all projects, with what waits longest in it."""
    h = at_home
    flat, thesis = h.project("Flat"), h.project("Thesis")
    for days in (9, 8, 7):
        with h.ago(days=days):
            h.card(flat, f"Card {days}")
    for days in (5, 6):
        h.request(thesis, f"Late {days}", h.at(days=-days))
    with h.ago(days=4):
        h.ran(h.routine(thesis, "Fails"), "failed")
    with h.ago(days=10):
        h.ran(h.routine(flat, "Held"), "skipped", reason="signed_out")
    told = [wait["title"] for wait in h.view()["waits"]]
    assert told == ["Late 6", "Card 9", "Held", "Late 5", "Card 8", "Fails", "Card 7"]


def test_past_the_limit_what_waits_is_counted_and_not_listed(at_home: Home) -> None:
    space, many = at_home.project(), HOME_WAITS_MAX + 3
    for n in range(many):
        with at_home.ago(hours=n + 1):
            at_home.card(space, f"Card {n}")
    late = at_home.project("Late")
    at_home.request(late, "a quote", at_home.at(days=-20))
    view = at_home.view()
    assert view["waits_total"] == many + 1
    assert view["waits_in"] == {space: many, late: 1}
    assert [w["title"] for w in view["waits"]] == ["a quote"] + [f"Card {n}" for n in range(many - 1, 3, -1)]
    assert len(view["waits"]) == HOME_WAITS_MAX


def _everything_that_waits(h: Home) -> list[str]:
    """Projects with one of each kind that waits, and one of each rule that leaves something out."""
    full, quiet, closed = h.project("Full"), h.project("Quiet"), h.project("Closed")
    for space in (full, closed):
        h.card(space, "Add it")
        h.card(space, "Send it", "twin_send", to="ada@example.org", text="x")
        h.receipt(space, "routine", "unknown")
        h.request(space, "a quote", h.at(days=-2))
        h.ran(h.routine(space, "Fails"), "failed")
        h.ran(h.routine(space, "Held"), "skipped", reason="no_engine")
        h.ran(h.routine(space, "Finds"), new=2, changed=1)
        both = h.routine(space, "Failed, then held")
        with h.ago(hours=1):
            h.ran(both, "failed")
        h.ran(both, "skipped", reason="signed_out")
    h.receipt(quiet, "routine", "unknown", key="k_went")
    h.receipt(quiet, "routine", "ok", key="k_went")  # it went after all
    again = h.card(quiet, "Send it again", "twin_send", to="ada@example.org", text="x")
    h.receipt(quiet, "person", "unknown", key="k_card", card_id=again)  # its card says it
    twin = h.daemon.twins.create(quiet)
    h.receipt(quiet, "twin", "unknown", key="k_kept")
    h.daemon.twins.save("missions", twin, quiet, "msn_1", {"state": "open", "_pending": {"key": "k_kept"}})
    h.receipt(quiet, "twin", "unknown", key="k_let_go")  # its mission asks for it no more
    h.request(quiet, "a call", h.at(days=-2), "done")
    h.request(quiet, "a visit", h.at(days=2))
    paused = h.routine(quiet, "Paused")
    h.ran(paused, "failed")
    h.daemon.routines.change(paused, {"state": "paused"})
    h.ran(h.routine(quiet, "Waits for her"), "skipped", reason="live_turn")  # it goes on by itself
    h.ran(h.routine(quiet, "Looked"))
    h.close(closed)
    return ["", full, quiet, closed]


def test_home_and_every_project_say_the_same(at_home: Home, whole_lists: None) -> None:
    """The project's own view and the counts on its row are asked for beside it, over the wire."""
    spaces, client = _everything_that_waits(at_home), at_home.client
    view = at_home.view()
    waits = view["waits"]
    told = {
        "twin_draft": "draft",
        "overdue_request": "overdue",
        "routine_failing": "failing",
        "routine_blocked": "blocked",
    }
    for space in spaces:
        items = client.get(f"/spaces/{space or 'core'}/pending").json()["items"]
        there = [
            (told.get(i["kind"], i["kind"]), i["ref"], i.get("since"))
            for i in items
            if i["kind"] != "routine_missed"
        ]
        own = [w for w in waits if w["space_id"] == space]
        assert sorted((w["kind"], w["ref"], w.get("since")) for w in own) == sorted(there)
    rows = client.get("/spaces").json()["spaces"]
    assert {r["id"]: r["pending"]["total"] for r in rows if r.get("pending")} == view["waits_in"]
    assert sum(view["waits_in"].values()) == view["waits_total"]
    finds = {found["space_id"]: found["n"] for found in view["finds"]}
    assert {r["id"]: r["finds"] for r in rows if r.get("finds")} == finds
    assert set(finds) == {spaces[1], spaces[3]}


def test_a_second_try_of_what_may_have_happened_says_so(at_home: Home) -> None:
    space = at_home.project()
    at_home.card(space, "Send again", "twin_send", to="ada@example.org", text="x", pending={"key": "k1"})
    assert at_home.only("waits")["tried"] is True


def test_a_title_is_cut_and_any_script_is_kept_whole(at_home: Home) -> None:
    space = at_home.project()
    at_home.card(space, "أرسل العرض إلى سامي 👩‍👧‍👦")
    with at_home.ago(hours=1):
        at_home.card(space, "word " * 100)
    long, short = (w["title"] for w in at_home.view()["waits"])
    assert short == "أرسل العرض إلى سامي 👩‍👧‍👦"
    assert len(long) == HOME_TITLE_MAX and long.endswith("…")


def test_a_day_without_an_hour_is_late_when_it_is_over(at_home: Home) -> None:
    space, today = at_home.project(), compute.local_day(at_home.now)
    at_home.request(space, "due today", today.isoformat())
    at_home.request(space, "due yesterday", (today - timedelta(days=1)).isoformat())
    late = at_home.only("waits")
    assert late["title"] == "due yesterday" and late["day"] == (today - timedelta(days=1)).isoformat()
    assert late["since"] == clock.iso(compute.day_begins(today))


# --- her questions ----------------------------------------------------------------------------------


def _answer(h: Home, space: str, wait: dict[str, Any]) -> None:
    """What the window sends for a pick made on Home: the option's words, and its id under the question's."""
    pick = wait["options"][0]
    list(
        _turn(
            h.daemon,
            Engine("Good."),
            f"{wait['title']} {pick['label']}",
            space,
            answers={wait["ask"]: pick["id"]},
        )
    )


def test_a_pick_made_from_home_answers_her_question(at_home: Home) -> None:
    h = at_home
    space = h.need("Plan our wedding", ("Where?", "Here", "There"), ("When?", "Soon", "Later"))
    first = h.only("waits")
    assert (first["title"], first["n"]) == ("Where?", 2)
    _answer(h, space, first)
    second = h.only("waits")
    assert (second["title"], second["n"]) == ("When?", 1) and second["ask"] != first["ask"]
    assert second["ref"] != first["ref"]  # it is asked in her newest answer now
    _answer(h, space, second)
    assert h.view()["waits"] == []


def test_only_so_many_options_come_along(at_home: Home) -> None:
    labels = [f"Option {n}" for n in range(HOME_OPTIONS_MAX + 2)]
    space = at_home.need("Plan our wedding", ("Which?", *labels))
    options = need_turn.newest_asks(at_home.daemon, space)[0]["options"]
    assert at_home.only("waits")["options"] == options[:HOME_OPTIONS_MAX]


def test_a_kept_project_asks_on_and_is_answered_in_words(at_home: Home) -> None:
    """Its page shows the question no more, and its turn takes no pick, so Home names none."""
    space = at_home.need("Plan our wedding", ("Where?", "Here", "There"))
    lifecycle.keep(at_home.daemon, space, {"life": "static"})
    wait = at_home.only("waits")
    assert (wait["kind"], wait["title"], wait["n"]) == ("ask", "Where?", 1) and "ask" not in wait
    at_home.close(space)
    assert at_home.view()["waits"] == []


def test_a_question_rests_while_she_answers_there(at_home: Home) -> None:
    space = at_home.need("Plan our wedding", ("Where?", "Here", "There"))
    with at_home.daemon.busy.chat(space, "Here, please"):
        view = at_home.view()
        assert view["waits"] == [] and _kinds(view["going"]) == ["answering"]
    assert _kinds(at_home.view()["waits"]) == ["ask"]


def test_whether_to_keep_a_need_is_no_question_of_homes(at_home: Home) -> None:
    space = at_home.need("Plan our wedding", ("Where?", "Here", "There"))
    _answer(at_home, space, at_home.only("waits"))
    left = [ask for ask in need_turn.newest_asks(at_home.daemon, space) if "resolved" not in ask]
    assert [ask.get("kind") for ask in left] == ["keep"]
    assert at_home.view()["waits"] == []


# --- since ------------------------------------------------------------------------------------------


def test_since_is_what_was_asked_within_what_home_goes_back(at_home: Home) -> None:
    h = at_home
    assert h.view(h.at(hours=-3))["since"] == h.at(hours=-3)
    assert h.view(h.at(days=-HOME_BACK_DAYS - 5))["since"] == h.at(days=-HOME_BACK_DAYS)
    assert h.view(h.at(days=2))["since"] == h.at()  # a window whose clock is ahead
    elsewhere = (h.now - timedelta(hours=3)).astimezone(clock.UTC) + timedelta(hours=5, minutes=30)
    assert h.view(f"{elsewhere:%Y-%m-%dT%H:%M:%S}+05:30")["since"] == h.at(hours=-3)
    assert h.view()["since"] == clock.iso(compute.day_begins(compute.local_day(h.now)))


@pytest.mark.parametrize("since", ["", "yesterday", "2026-13-01T00:00:00Z"])
def test_a_since_that_is_no_time_is_refused(at_home: Home, since: str) -> None:
    with pytest.raises(ApiError, match="since"):
        at_home.view(since)
    for name in ("since", "seen"):
        r = at_home.client.get("/home", params={name: since})
        assert r.status_code == 400 and r.json()["error"] == "bad_request" and name in r.text


def test_the_route_answers_the_view(at_home: Home) -> None:
    at_home.card(at_home.project(), "Add it")
    asked = {"since": at_home.at(hours=-2), "seen": at_home.at(hours=-1)}
    r = at_home.client.get("/home", params=asked)
    assert r.status_code == 200 and r.json() == at_home.view(**asked)
    assert at_home.client.get("/home", headers={"Authorization": ""}).status_code == 401


# --- what happened ----------------------------------------------------------------------------------


def test_a_projects_answers_are_one_mark_and_a_need_goes_by_its_name(at_home: Home) -> None:
    h = at_home
    space = h.project()
    for hours, words in ((30, "Before"), (5, "What is open?"), (4, "Who brings it?"), (3, "And the cake?")):
        with h.ago(hours=hours):
            h.said(space, words, f"Lenka has it, since {words[-5:-1]}.")
    with h.ago(hours=2):
        h.said(space, "Read the list", app="Claude Code")  # an app's exchange is not the person's
        h.daemon.conversation.append(space, "athena", "Good morning")  # nobody asked
        asked = h.daemon.conversation.append(space, "person", "Stop")
        h.daemon.conversation.append(space, "athena", "Hal", answers=asked["id"], stopped="person")
        need = h.need("Plan our wedding")
    with h.ago(hours=1) as at:
        h.said(need, "Shorter, please")
    view = h.view(h.at(hours=-6))
    assert view["done"] == [
        {
            "kind": "answered",
            "space_id": need,
            "at": at,
            "title": "Plan our wedding",
            "n": 2,
            "came": "Done.",
        },
        {"kind": "answered", "space_id": space, "at": h.at(hours=-3), "title": "And the cake?", "n": 3}
        | {"came": "Lenka has it, since cake."},
    ]


@pytest.mark.parametrize(
    ("answer", "told"),
    [
        ("Nobody has taken them. Lenka drives that way.", "Nobody has taken them. Lenka drives that way."),
        ("Two of the three flats have a lift. The third is cheaper.", "Two of the three flats have a lift."),
        ("## Flats\n\n**In short**\n\nYes. The bank asks for payslips.", "Yes. The bank asks for payslips."),
        (
            "| Flat | Rent |\n| --- | --- |\n| A | 1 |\n\nThe first is the best by far.",
            "The first is the best by far.",
        ),
        (
            "Here is what I found:\n\n- Vienna, 89 EUR\n- Porto, 120 EUR\n- Rome",
            "Vienna, 89 EUR; Porto, 120 EUR",
        ),
        (
            "Here is my draft:\n\n> Dear Ada,\n> thank you\n\nShall I send it to her now?",
            "Shall I send it to her now?",
        ),
        ("Write to ada@example.org today. She answers within a day.", "She answers within a day."),
        ("```\nrm notes\n```\nThe old notes are in the trash.", "The old notes are in the trash."),
        ("```\nonly code", None),
        ("> only a quote", None),
    ],
)
def test_an_answer_is_told_by_how_it_begins(at_home: Home, answer: str, told: str | None) -> None:
    """In whole sentences of hers, and never a draft, code or an address; else only what was asked."""
    at_home.said(at_home.project(), "What is new?", answer)
    [mark] = at_home.view()["done"]
    assert (mark["title"], mark.get("came")) == ("What is new?", told)


def test_a_long_first_sentence_is_cut_like_a_title(at_home: Home) -> None:
    at_home.said(at_home.project(), "Why?", "Because " + "it is so " * 60 + "- and that is all.")
    [mark] = at_home.view()["done"]
    assert len(mark["came"]) == HOME_TITLE_MAX and mark["came"].endswith("…")


def test_a_schedules_finds_are_one_mark_and_a_look_in_vain_is_none(at_home: Home) -> None:
    h = at_home
    space = h.project()
    rooms, rates, quiet, begun = (
        h.routine(space, name) for name in ("Two rooms", "The rate", "Quiet", "Its first look")
    )
    for hours, routine, came in (
        (9, rooms, {"new": 5}),
        (3, rooms, {"new": 2, "newest": "By the river, 1,100 EUR"}),
        (2, rates, {"changed": 1}),  # kept before a run said what it found
        (1, rooms, {"new": 1, "changed": 1, "newest": "On Long Street, 900 EUR"}),
        (0.5, rooms, {}),
        (0.5, quiet, {}),
        (0.5, begun, {"start": True, "found": 12, "kept": 12}),  # what was there before is not new
    ):
        with h.ago(hours=hours):
            h.ran(routine, **came)
    found = [(m["title"], m["n"], m["at"], m.get("came")) for m in h.view(h.at(hours=-6))["done"]]
    assert found == [
        ("Two rooms", 4, h.at(hours=-1), "On Long Street, 900 EUR"),
        ("The rate", 1, h.at(hours=-2), None),
    ]


def test_a_goal_is_told_by_its_newest_run(at_home: Home) -> None:
    h = at_home
    space = h.project()
    for hours, goal, status, night in (
        (9, "g1", "failed", "2026-12-26"),
        (8, "g2", "stopped", None),
        (7, "g1", "review", "2026-12-26"),
        (6, "g3", "done", None),
        (1, "g3", "running", None),
    ):
        with h.ago(hours=hours):
            h.worked(space, goal, status, night)
    marks = [(m["title"], m["how"], m.get("night"), m["at"]) for m in h.view(h.at(hours=-10))["done"]]
    ten = timedelta(minutes=10) / timedelta(hours=1)
    assert marks == [
        ("Goal g3", "done", None, h.at(hours=-6 + ten)),
        ("Goal g1", "review", True, h.at(hours=-7 + ten)),
        ("Goal g2", "stopped", None, h.at(hours=-8 + ten)),
    ]


def test_a_goal_is_told_when_its_run_ended_since_and_not_when_it_began(at_home: Home) -> None:
    h = at_home
    space = h.project()
    for hours, goal in ((5, "g1"), (2, "g2")):
        with h.ago(hours=hours):
            h.worked(space, goal)  # for ten minutes
    assert h.only("done", h.at(hours=-2, minutes=5))["title"] == "Goal g2"
    assert h.view(h.at(hours=-1))["done"] == []


def test_what_a_twin_sent_by_itself_is_counted_and_what_was_signed_is_not(at_home: Home) -> None:
    h = at_home
    space = h.project("Choir")
    twin = h.daemon.twins.create(space)
    name = {"id": "n1", "kind": "name", "slot": "need", "label": "The choir's letters"}
    for hours in (30, 3, 2):
        with h.ago(hours=hours):
            h.receipt(space)
    h.receipt(space, card_id="card_1")
    h.receipt(space, outcome="failed")
    h.receipt(space, "routine")
    sent = h.only("done", h.at(hours=-6))
    assert sent == {"kind": "sent", "space_id": space, "at": h.at(hours=-2), "title": "Choir", "n": 2}
    h.daemon.twins.put(twin, sketch={"nodes": [{**name, "origin": "you", "confirmed": True}], "edges": []})
    assert h.only("done", h.at(hours=-6))["title"] == "The choir's letters"


def test_a_failure_is_told_once_where_it_waits_or_else_as_done(at_home: Home) -> None:
    h = at_home
    routine = h.routine(h.project(), "Two rooms")
    with h.ago(hours=1) as at:
        h.ran(routine, "failed")
    assert (h.only("waits")["kind"], h.view()["done"]) == ("failing", [])
    h.daemon.routines.change(routine, {"state": "paused"})  # nothing is asked of the person any more
    failed = h.only("done")
    assert (failed["kind"], failed["title"], failed["at"]) == ("failed", "Two rooms", at)
    assert h.view()["waits"] == []
    h.daemon.routines.change(routine, {"state": "on"})
    h.ran(routine, "skipped", reason="signed_out")  # it is held now, which only the person can end
    assert (h.only("waits")["kind"], h.view()["done"]) == ("blocked", [])
    h.ran(routine)  # it went well since
    assert h.view()["done"] == h.view()["waits"] == []


def test_a_failure_that_was_mended_is_not_told_beside_what_holds_it_now(at_home: Home) -> None:
    """Its page had moved, the person signed for the new address, and now the site asks them to sign in."""
    h = at_home
    routine = h.routine(h.project(), "Two rooms")
    h.ran(routine, "failed", moved=f"{FARES}/")
    h.daemon.store.run("UPDATE routines SET url = ? WHERE id = ?", (f"{FARES}/new", routine))
    assert (h.view()["waits"], h.only("done")["kind"]) == ([], "failed")
    h.ran(routine, "skipped", reason="signed_out")
    assert (h.only("waits")["kind"], h.view()["done"]) == ("blocked", [])


def test_every_signature_that_was_done_is_told_and_nothing_else(at_home: Home) -> None:
    h = at_home
    space = h.project()
    label = said("runs.merge_card", goal="The first page", branch="main")
    for hours, words in ((30, "Before"), (2, label), (1, "The brief")):
        with h.ago(hours=hours):
            h.sign(h.card(space, words))
    declined = h.card(space, "Not this")
    h.client.post(f"/decisions/{declined}", json={"verdict": "decline"})
    h.card(space, "Not yet")
    signed = [m for m in h.view(h.at(hours=-6))["done"] if m["kind"] == "signed"]
    assert [(m["title"], m["at"]) for m in signed] == [
        ("The brief", h.at(hours=-1)),
        ('Merge "The first page" into main', h.at(hours=-2)),
    ]
    assert signed[1]["title_code"]["code"] == "runs.merge_card" and "title_code" not in signed[0]


def test_a_signature_is_told_when_what_it_allowed_is_done(at_home: Home) -> None:
    """Not while it runs, and not when it broke: then the card waits again."""
    h = at_home
    space, during = h.project(), list[HomeView]()

    def looked_at(card: Card) -> str | None:
        during.append(h.view())
        return turn.execute(h.daemon, card)

    def broken(card: Card) -> str | None:
        raise ApiError("bad_request", "The page is gone.")

    h.daemon.gate.set_executor(looked_at)
    h.sign(h.card(space, "Add it"))
    assert during[0]["waits"] == during[0]["done"] == []
    assert h.only("done")["title"] == "Add it"
    h.daemon.gate.set_executor(broken)
    r = h.client.post(f"/decisions/{h.card(space, 'Add that')}", json={"verdict": "approve"})
    assert r.status_code == 400
    assert (h.only("waits")["title"], h.only("done")["title"]) == ("Add that", "Add it")


def test_past_the_limit_no_kind_hides_another(at_home: Home) -> None:
    h = at_home
    space, many = h.project(), HOME_MARKS_MAX + 5
    with h.ago(hours=5):
        h.ran(h.routine(space, "Two rooms"), new=1)
    for n in range(many):
        with h.ago(minutes=n + 1):
            h.sign(h.card(space, f"Card {n}"))
    view = h.view(h.at(hours=-6))
    assert view["done_total"] == many + 1 and len(view["done"]) == HOME_MARKS_MAX
    assert _kinds(view["done"]) == ["signed"] * (HOME_MARKS_MAX - 1) + ["found"]
    times = [m["at"] for m in view["done"]]
    assert times == sorted(times, reverse=True) and times[0] == h.at(minutes=-1)


def test_the_news_are_what_came_of_hers_after_they_were_last_here_listed_or_not(at_home: Home) -> None:
    h = at_home
    many = HOME_MARKS_MAX + 3
    fares, dinners = h.project("Fares"), h.project()
    for n in range(many):
        routine = h.routine(fares, f"Fares {n}")
        with h.ago(hours=2, minutes=n):
            h.ran(routine, new=1)
    with h.ago(hours=5):
        h.said(dinners, "Seen already")
        h.ran(h.routine(dinners, "Seen as well"), new=1)
    with h.ago(hours=1):
        h.sign(h.card(dinners, "Their own"))
        h.need("Plan our wedding")
    view = h.view(since=h.at(hours=-12), seen=h.at(hours=-4))
    need = next(m["space_id"] for m in view["done"] if m["title"] == "Plan our wedding")
    assert view["news"] == {fares: many, need: 1} and view["done_total"] == many + 4
    assert h.view(h.at(hours=-12))["news"] == {}  # who was never here has missed nothing
    assert h.view(h.at(hours=-3), h.at(hours=-9))["news"] == {fares: many, need: 1}  # no further than `done`


# --- what is going on -------------------------------------------------------------------------------


def test_what_runs_now_is_told_with_since_when(at_home: Home) -> None:
    h = at_home
    space, need = h.project(), h.need("Plan our wedding")
    routine = h.routine(space, "Two rooms")
    h.now += timedelta(hours=1)
    h.worked(space, "g1", "running", "2026-12-27")
    h.now += timedelta(minutes=1)
    assert h.daemon.routines.claim(routine)
    h.now += timedelta(minutes=1)
    with h.daemon.busy.chat(space, "What is open?"), h.daemon.busy.chat(""):  # an app asks: no words
        h.now += timedelta(minutes=1)
        with h.daemon.busy.chat(need, "Shorter, please"):
            h.now += timedelta(minutes=1)
            going = h.view()["going"]
    assert [(m["kind"], m["space_id"], m["title"], m["at"]) for m in going] == [
        ("answering", need, "Plan our wedding", h.at(minutes=-1)),
        ("answering", space, "What is open?", h.at(minutes=-2)),
        ("answering", "", "", h.at(minutes=-2)),
        ("looking", space, "Two rooms", h.at(minutes=-3)),
        ("working", space, "Goal g1", h.at(minutes=-4)),
    ]
    assert going[-1]["night"] is True
    h.daemon.routines.release(routine)
    assert _kinds(h.view()["going"]) == ["working"]


# --- what comes -------------------------------------------------------------------------------------


def test_what_is_due_on_a_day_comes_before_what_begins_with_the_next(at_home: Home) -> None:
    h = at_home
    space = h.project()
    today = compute.local_day(h.now)
    first, then = ((today + timedelta(days=n)).isoformat() for n in (2, 3))
    h.request(space, "Late on Thursday", first)
    h.event(space, "Friday", then)
    coming = [(m["title"], m.get("day")) for m in h.view()["next"]]
    assert coming == [("Late on Thursday", first), ("Friday", then)]


def test_each_schedule_comes_once_when_its_project_says_it_runs(at_home: Home) -> None:
    h = at_home
    flat, closed = h.project("Flat"), h.project("Old")
    with h.ago(hours=30):
        due = h.routine(flat, "Due since the night")
        weekly = h.routine(flat, "Once in ten days", every=10 * 24 * 3600)
        paused, gone = h.routine(flat, "Paused"), h.routine(closed, "Closed")
        moved = h.routine(flat, "On a site that is not trusted")
        for routine in (due, weekly, paused, gone, moved):
            h.ran(routine)
    with h.ago(minutes=20):
        h.ran(h.routine(flat, "Hourly"))
        h.ran(h.routine(flat, "Every morning", every=24 * 3600, at="07:00"))
    h.daemon.routines.change(paused, {"state": "paused"})
    h.daemon.store.run("UPDATE routines SET url = 'https://else.example/' WHERE id = ?", (moved,))
    h.close(closed)
    coming = {m["title"]: m["at"] for m in h.view()["next"]}
    assert coming["Due since the night"] == h.at()  # never a time that has passed
    assert coming["Hourly"] == h.at(minutes=40)
    assert set(coming) == {"Due since the night", "Hourly", "Every morning"}
    there = {r["name"]: r for r in h.daemon.routines.of_space(flat)}
    for name in ("Hourly", "Every morning"):
        assert there[name]["next_at"] == coming[name]
    assert h.daemon.routines.claim(due)  # it runs: what comes is the run after this one
    assert {m["title"]: m["at"] for m in h.view()["next"]}["Due since the night"] == h.at(hours=1)


def test_a_schedule_that_cannot_run_is_told_no_time_for(at_home: Home) -> None:
    """What it waits for is the person's to do, so any time would be a promise nobody can keep."""
    h = at_home
    space = h.project()
    with h.ago(hours=3):
        held, moved = h.routine(space, "Held"), h.routine(space, "Its page moved")
        h.ran(held)
        h.ran(moved)
    with h.ago(hours=1):
        h.ran(held, "skipped", reason="signed_out")
    h.card(space, "Trust its new address", "site_trust", routine=moved)
    h.daemon.records.set_kinds(space, {"kinds": ["thread"]})
    (inbox,) = [r for r in h.daemon.routines.ensure_defaults(space) if r["kind"] == "inbox"]
    assert inbox["state"] == "on" and "url" not in inbox  # nobody has named its page yet
    view = h.view()
    assert (_kinds(view["waits"]), view["next"]) == (["card", "blocked"], [])


def test_what_is_late_and_what_comes_due_say_who_waits_for_whom(at_home: Home) -> None:
    """By the names the record has. The person themself is nobody's name: the window says "you"."""
    h = at_home
    space = h.project()
    h.daemon.settings.set_person({"name": "Magda Nová"})
    for day, by, to in ((-3, "You", "Dr. Veselá"), (-2, "Jan", " magda nová "), (-1, "Petr", "Jan")):
        h.promise(space, "the chapter", h.at(days=day), by, to, made=h.at(days=-30))
        h.promise(space, "the maps", h.at(days=-day), by, to, made=h.at(days=-20))
    owed = [{"by": "", "to": "Dr. Veselá"}, {"by": "Jan", "to": ""}, {"by": "Petr", "to": "Jan"}]
    view = h.view()
    assert [wait.get("owed") for wait in view["waits"]] == owed
    assert [mark.get("owed") for mark in view["next"]] == owed[::-1]
    conforms(view, HomeView)


def test_what_begins_and_comes_due_within_the_span(at_home: Home) -> None:
    h = at_home
    space, today = h.project(), compute.local_day(h.now)
    h.event(space, "The viewing", h.at(hours=20))
    h.event(space, "Some time today", today.isoformat())
    h.event(space, "This morning", h.at(hours=-6))
    h.event(space, "Called off", h.at(hours=5), "cancelled")
    h.event(space, "In a month", h.at(days=30))
    h.request(space, "a quote", (today + timedelta(days=2)).isoformat())
    h.request(space, "a call", h.at(days=1), "done")
    ends = clock.iso(compute.day_begins(today + timedelta(days=3)))
    entry = {"space_id": space}
    assert h.view()["next"] == [
        {"kind": "event", **entry, "at": h.at(), "title": "Some time today", "day": today.isoformat()},
        {"kind": "event", **entry, "at": h.at(hours=20), "title": "The viewing"},
        {"kind": "due", **entry, "at": ends, "title": "a quote"}
        | {"day": (today + timedelta(days=2)).isoformat(), "owed": {"by": "Ada"}},
    ]
    h.close(space)
    assert h.view()["next"] == []


def test_a_need_is_told_with_the_day_it_is_forgotten(at_home: Home) -> None:
    with at_home.ago(days=2):
        space = at_home.need("Plan our wedding")
    listed = at_home.client.get("/needs").json()["needs"][0]
    forgets = at_home.only("next")
    assert forgets == {"kind": "forgets", "space_id": space, "at": at_home.at(days=5)} | {
        "title": "Plan our wedding"
    }
    assert listed["expires"] == forgets["at"]
    at_home.daemon.usage.params.set("need_keep_days", 30)
    assert at_home.view()["next"] == []
    at_home.now += timedelta(days=22)
    assert at_home.only("next")["at"] == at_home.at(days=6)


def _studio(h: Home, folder: Path, name: str, goals: int) -> str:
    """An open-ended project whose folder and agent a night's run could start with."""
    head = folder / name / ".git" / "HEAD"
    head.parent.mkdir(parents=True)
    head.write_text("ref: refs/heads/main\n", encoding="utf-8")
    h.daemon.runs.agents = Fakes(folder).agents()
    space = h.project(name)
    openwork.point_at(h.daemon, space, folder / name)
    openwork.agree(h.daemon, space, dict(road(*[("p1", "queued")] * goals, ("p1", "done"))))
    return space


@pytest.fixture
def studio(at_home: Home, tmp_path: Path) -> str:
    return _studio(at_home, tmp_path, "site", 2)


def test_the_next_night_is_told_with_as_many_goals_as_it_would_take(at_home: Home, studio: str) -> None:
    h = at_home
    ten = clock.iso(h.now.replace(hour=22))
    assert h.only("next") == {"kind": "night", "space_id": studio, "at": ten, "title": "G", "n": 2}
    there = h.client.get(f"/spaces/{studio}/runs").json()["tonight"]["runs"]
    assert len(there) == 2
    h.daemon.usage.params.set("night_max_runs", 1)
    assert h.only("next")["n"] == 1
    h.now = h.now.replace(hour=23)  # the night is under way, and its one run has not been
    assert (h.only("next")["at"], h.only("next")["n"]) == (h.at(), 1)
    h.worked(studio, "g0", "review", night=h.now.date().isoformat())
    assert h.only("next")["at"] == clock.iso(h.now.replace(hour=22) + timedelta(days=1))


def test_projects_share_the_runs_of_one_night_as_the_host_gives_them(at_home: Home, tmp_path: Path) -> None:
    """One at a time, the project left longest first, and the night's number of runs is for all of them."""
    h = at_home
    never, lately = _studio(h, tmp_path, "site", 3), _studio(h, tmp_path, "shop", 3)
    with h.ago(days=1):
        h.worked(lately, "g9", "done")

    def shared(most: int) -> dict[str, int]:
        h.daemon.usage.params.set("night_max_runs", most)
        return {m["space_id"]: m["n"] for m in h.view()["next"]}

    assert shared(1) == {never: 1}
    assert shared(3) == {never: 2, lately: 1}
    assert shared(20) == {never: 3, lately: 3}


def test_a_night_that_found_nothing_to_start_is_over(at_home: Home, studio: str) -> None:
    """The folder only looks like a repository, so the host starts nothing in it and looks no more."""
    h = at_home
    h.now = h.now.replace(hour=23)
    assert h.only("next")["at"] == h.at()
    assert h.daemon.runs.tick(h.now) is None
    assert h.only("next")["at"] == clock.iso(h.now.replace(hour=22) + timedelta(days=1))


def test_a_night_with_nothing_to_do_is_not_told(at_home: Home, studio: str, tmp_path: Path) -> None:
    h = at_home

    def agreed(*goals: tuple[str, str], **over: Any) -> list[Any]:
        openwork.agree(h.daemon, studio, dict(road(*goals, **over)))
        return h.view()["next"]

    assert agreed(("p1", "done"), ("p1", "review")) == []
    assert agreed(("p1", "queued"), agents=[]) == []
    assert len(agreed(("p1", "queued"))) == 1
    h.daemon.settings.set_local_only(True)  # an agent would send the code out
    assert h.view()["next"] == []
    h.daemon.settings.set_local_only(False)
    from_hour = h.daemon.usage.params.number("night_from_hour")
    h.daemon.usage.params.set("night_until_hour", from_hour)  # hours that never open
    assert h.view()["next"] == []
    h.daemon.usage.params.set("night_until_hour", 6)
    (tmp_path / "site" / ".git" / "HEAD").write_text("0" * 40, encoding="utf-8")  # no branch to work from
    assert h.view()["next"] == []
    (tmp_path / "site" / ".git" / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")
    h.close(studio)
    assert h.view()["next"] == []


# --- the whole page ---------------------------------------------------------------------------------


def test_an_empty_store_is_an_empty_page(at_home: Home) -> None:
    today = compute.local_day(at_home.now)
    assert at_home.view() == {
        "at": at_home.at(),
        "since": clock.iso(compute.day_begins(today)),
        "waits": [],
        "waits_total": 0,
        "waits_in": {},
        "finds": [],
        "done": [],
        "done_total": 0,
        "news": {},
        "going": [],
        "next": [],
        "next_total": 0,
        "days": {"until": today.isoformat(), "spaces": {}},
    }


def test_the_first_evening_is_one_need(at_home: Home) -> None:
    with at_home.ago(minutes=20) as began:
        need = at_home.need("Plan our wedding", ("Where?", "Here", "There", "Abroad"))
    view = at_home.view()
    conforms(view, HomeView)
    assert [_kinds(view[part]) for part in ("waits", "done", "going", "next")] == [
        ["ask"],
        ["answered"],
        [],
        ["forgets"],
    ]
    assert view["days"]["spaces"] == {need: [[0, 2]]} and view["first"] == began


def _full(h: Home, name: str, *, twin: bool = True) -> str:
    """A project with something for every part of the page."""
    space = h.project(name)
    with h.ago(hours=2):
        h.card(space, said("cards.twin.send.reply", who="Ada"), "twin_send", to="a@example.org", text="x")
        h.receipt(space, "routine", "unknown", key=f"k_{space}")
        h.request(space, "a quote", h.at(days=-2))
        h.event(space, "The viewing", h.at(days=1))
        h.said(space, "What is open?")
        h.sign(h.card(space, said("runs.merge_card", goal="It", branch="main")))
        h.receipt(space)
        h.worked(space, "g1", "review")
        h.ran(h.routine(space, "Finds"), new=2)
        h.ran(h.routine(space, "Fails"), "failed")
        h.ran(h.routine(space, "Held"), "skipped", reason="no_engine")
        if twin:
            h.daemon.twins.create(space)
    return space


def _asking(h: Home, words: str) -> str:
    with h.ago(hours=1):
        return h.need(words, ("Where?", "Here", "There"))


def test_reading_home_writes_nothing(at_home: Home) -> None:
    _full(at_home, "Full")
    _asking(at_home, "Plan our wedding")
    db = at_home.daemon.store.db
    before, changes = list(db.iterdump()), db.total_changes
    at_home.view()
    at_home.view(at_home.at(days=-3))
    at_home.client.get("/home")
    assert db.total_changes == changes and list(db.iterdump()) == before


def test_the_page_costs_the_same_at_6_and_at_40_projects(at_home: Home) -> None:
    def cost() -> tuple[int, int]:
        at_home.view()  # the days that are over are counted
        with selects(at_home.daemon.store.db) as seen:
            view = at_home.view()
        return len(seen), view["waits_total"]

    for n in range(6):
        _full(at_home, f"Project {n}")
    _asking(at_home, "Plan our wedding")
    few, waits = cost()
    assert waits == 6 * 5 + 1
    for n in range(6, 40):
        _full(at_home, f"Project {n}", twin=n < 15)
    for n in range(5):
        _asking(at_home, f"Need {n}")
    many, waits = cost()
    assert waits == 40 * 5 + 6 and many == few, (few, many)


def test_no_read_of_the_days_walks_all_that_was_ever_said(at_home: Home) -> None:
    """Each is answered from its own index, so its cost is what lies in the span and not three years."""
    plans = {
        home.DAYS: ("turns_created", "records_created", "receipts_at", "lab_rounds_created"),
        home.ANSWERED: ("turns_created",),
        home.SENT: ("receipts_at",),
    }
    given: dict[str, tuple[Any, ...]] = {home.DAYS: ("[]",)}
    for sql, indexes in plans.items():
        rows = at_home.daemon.store.query(f"EXPLAIN QUERY PLAN {sql}", given.get(sql, (at_home.at(),)))
        plan = "\n".join(str(r["detail"]) for r in rows)
        for index in indexes:
            assert f"INDEX {index} (" in plan, plan  # a search by its first column, not a scan
    with selects(at_home.daemon.store.db) as seen:  # what may have happened has a small index of its own
        at_home.daemon.receipts.unknown()
    (unknown,) = seen
    plan = at_home.daemon.store.query(f"EXPLAIN QUERY PLAN {unknown}")
    assert "receipts_unknown" in str(plan[0]["detail"])


#: What the page is read from, where words can stand in place of the JSON or the time that was kept.
BROKEN = [
    ("cards", "args"),
    ("cards", "label_code"),
    ("records", "body"),
    ("routine_runs", "body"),
    ("agent_runs", "body"),
    ("agent_runs", "place"),
    ("twins", "sketch"),
    ("turns", "parts"),
    ("spaces", "kinds"),
    ("open_projects", "body"),
    ("routines", "created"),
]


@pytest.mark.parametrize(("table", "column"), BROKEN)
def test_what_cannot_be_read_is_left_out_and_the_rest_stands(
    at_home: Home, whole_lists: None, caplog: pytest.LogCaptureFixture, table: str, column: str
) -> None:
    h = at_home
    whole, broken = _full(h, "Whole"), _full(h, "Broken")
    need, other = _asking(h, "Plan our wedding"), _asking(h, "Plan a trip")
    for space in (whole, broken):
        openwork.agree(h.daemon, space, dict(road(("p1", "queued"))))
        openwork.point_at(h.daemon, space, Path("repo"))
    since = h.at(hours=-6)
    before = h.view(since)

    def of(view: HomeView, spaces: tuple[str, ...]) -> list[Any]:
        # what cannot be read gives up its turn, so the order of the rest may be another
        waits = sorted(view["waits"], key=lambda wait: (wait["kind"], wait["ref"]))
        parts = (waits, view["done"], view["going"], view["next"])
        entries: list[Any] = [entry for part in parts for entry in part if entry["space_id"] in spaces]
        return [*entries, *(view["days"]["spaces"].get(space) for space in spaces)]

    with caplog.at_level(logging.WARNING):
        h.daemon.store.run(
            f"UPDATE {table} SET {column} = 'not {{ it' WHERE space_id IN (?, ?)"
            if table != "spaces"
            else f"UPDATE {table} SET {column} = 'not {{ it' WHERE id IN (?, ?)",
            (broken, other),
        )
        after = h.view(since)
    conforms(after, HomeView)
    assert of(after, (whole, need)) == of(before, (whole, need))
    assert caplog.records or of(after, (broken, other)) != of(before, (broken, other))  # it was broken
    assert "not { it" not in caplog.text  # what is logged is the kind of error, never what was kept


def test_it_reads_beside_turns_that_are_being_written(at_home: Home) -> None:
    h = at_home
    space, begun, stop = h.project(), threading.Event(), threading.Event()

    def talk() -> None:
        while not stop.is_set():
            h.said(space, "What is open?")
            begun.set()

    writer = threading.Thread(target=talk)
    writer.start()
    try:
        assert begun.wait(10)
        counts = [h.view()["days"]["spaces"][space][0][1] for _ in range(20)]
    finally:
        stop.set()
        writer.join()
    assert counts == sorted(counts) and counts[0] >= 2


def test_what_is_kept_under_no_project_is_not_on_the_page(at_home: Home) -> None:
    """A computer's own setup talk lies in the same tables, under a space nobody can open."""
    at_home.said("setup", "Which phone is it?")
    at_home.card("setup", "Pair the phone")
    with at_home.daemon.busy.chat("setup", "And the watch?"):
        view = at_home.view()
    assert view["waits"] == view["done"] == view["going"] == [] and view["days"]["spaces"] == {}
