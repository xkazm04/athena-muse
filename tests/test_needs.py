"""A need answered once (docs/features/needs.md): parts with no project, forgotten after its days with
nothing in memory, kept with its page as it stands."""

from __future__ import annotations

import json
from datetime import timedelta
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock, mcp, pending, turn
from athena.app import Daemon
from athena.buildup import golden
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import Source
from athena.needs import lifecycle, offer
from athena.needs import records as need_records
from athena.needs import turn as need_turn
from athena.people import members
from athena.usage.params import Params
from needs_kit import Engine

FLAT = golden.by_id("sell-flat")["request"]  # type: ignore[index]


def _need(client: TestClient, text: str) -> str:
    made = client.post("/needs", json={"text": text})
    assert made.status_code == 201, made.text
    return str(made.json()["need"]["id"])


def _run(client: TestClient, text: str, space: str, **extra: Any) -> list[dict[str, Any]]:
    r = client.post("/run", json={"text": text, "space_id": space, **extra})
    assert r.status_code == 200, r.text
    return [json.loads(line) for line in r.text.splitlines() if line]


def _of(events: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [e for e in events if e["type"] == kind]


def test_a_need_starts_from_words_and_is_no_project(client: TestClient, daemon: Daemon) -> None:
    need = client.post("/needs", json={"text": "  " + FLAT + "  "}).json()["need"]
    assert need["life"] == "once" and need["brief"] == FLAT and need["expires"] > clock.now_iso()
    assert len(need["name"]) <= 60 and FLAT.startswith(need["name"].rstrip("…"))
    assert client.get("/spaces").json()["spaces"] == []
    assert [n["id"] for n in client.get("/needs").json()["needs"]] == [need["id"]]
    for bad in (
        {"text": ""},
        {"text": "   "},
        {},
        {"text": 3},
        {"text": FLAT, "title": ""},
        {"text": FLAT, "title": 3},
    ):
        assert client.post("/needs", json=bad).status_code == 400


def test_a_need_is_headed_by_what_it_is_about_when_its_words_hold_more(client: TestClient) -> None:
    words = "My sister's wedding in May\n\nYou asked me: “Who has to be there?”\nMy answer: Just the family."
    need = client.post("/needs", json={"text": words, "title": " My sister's wedding in May "}).json()["need"]
    assert need["name"] == need["brief"] == "My sister's wedding in May"


def test_a_need_shows_parts_with_no_project_and_writes_nothing_to_memory(
    client: TestClient, daemon: Daemon
) -> None:
    need = _need(client, FLAT)
    events = _run(client, FLAT, need)

    blocks = _of(events, "blocks")[0]["shown"]
    assert [b["kind"] for b in blocks["blocks"]] == ["list"] and blocks["dropped"] == 0
    value = blocks["values"][blocks["blocks"][0]["id"]]
    assert len(value["items"]) == value["assumed"] == 3  # every figure she made up says so
    assert "(Simulated)" in "".join(e["delta"] for e in _of(events, "text"))
    asks = _of(events, "shape")[0]["asks"]
    assert 1 <= len(asks) <= 5 and all(2 <= len(a["options"]) <= 6 for a in asks)  # asks_max, options_max
    assert _of(events, "offer")[0]["life"] == "static"
    assert not _of(events, "card")  # nothing to sign for an answer
    assert events.index(_of(events, "offer")[0]) < events.index(_of(events, "done")[0])

    records = daemon.records.every(need, "note")
    assert {(r["origin"]["kind"], r["origin"]["ref"]) for r in records} == {("model", "assumed")}
    assert daemon.records.kinds(need) == ["note"]
    stored = daemon.conversation.list(need)[-1]["parts"] or []
    assert [p["kind"] for p in stored if p["kind"] in ("blocks", "shape", "offer")] == [
        "blocks",
        "shape",
        "offer",
    ]
    for space in (need, ""):
        for kind in ("episode", "fact"):
            assert daemon.memory.page(space, kind, 10)["rows"] == []  # type: ignore[arg-type]
    assert client.get("/spaces").json()["spaces"] == []
    assert pending.view(daemon, need, clock.now())["items"] == []


def test_a_pick_redraws_and_is_the_persons_picked_words(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, FLAT)
    first = _of(_run(client, FLAT, need), "shape")[0]["asks"]
    ask = first[0]
    option = ask["options"][0]
    events = _run(client, f"{ask['ask']} {option['label']}", need, answers={ask["id"]: option["id"]})
    assert _of(events, "blocks")
    # answered, it folds on the panel: the option picked, there to be reopened
    assert {a["id"]: a.get("resolved") for a in _of(events, "shape")[0]["asks"]}[ask["id"]] == option["id"]
    typed, picked = daemon.conversation.persons(need)
    assert typed == [FLAT] and picked == [f"{ask['ask']} {option['label']}"]
    for bad in ([1], {"a": 1}, "a"):
        r = client.post("/run", json={"text": "hi", "space_id": need, "answers": bad})
        assert r.status_code == 400


def _ask(ask_id: str, words: str) -> dict[str, Any]:
    return {"id": ask_id, "ask": words, "options": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}]}


def _id(words: str) -> str:
    """An ask's id on the page: the daemon's, from its words (the model's own `id` is not kept)."""
    return offer.ask_id(words)


def test_asks_not_answered_stay_after_a_pick_until_answered(daemon: Daemon) -> None:
    """Played on Sonnet (22 Dec 2026): after one pick she redrew with one new ask, and the second ask, not
    answered yet, was gone from the page."""
    need = lifecycle.start(daemon, "Write a job ad")["id"]
    shaped = {
        "asks": [_ask("tone", "Which tone?"), _ask("pay", "Show the pay?")],
        "recurrence": "one_off",
        "horizon": "weeks",
    }
    list(
        turn.run_turn(
            daemon, Engine([ToolCall("c1", "shape_need", shaped)], "A draft."), "Write a job ad", need
        )
    )  # type: ignore[arg-type]

    def asks_after(engine: Engine, words: str, answers: dict[str, str]) -> list[str]:
        events = list(turn.run_turn(daemon, engine, words, need, answers=answers))  # type: ignore[arg-type]
        shape = [e for e in events if e["type"] == "shape"]
        asks = shape[0]["asks"] if shape else []
        return [a["ask"] for a in asks if "resolved" not in a and a.get("kind") != "keep"]  # open ones

    again = {**shaped, "asks": [_ask("where", "Where is the job?")]}
    assert asks_after(
        Engine([ToolCall("c2", "shape_need", again)], "Redrawn."), "Which tone? A", {_id("Which tone?"): "a"}
    ) == [
        "Show the pay?",
        "Where is the job?",
    ]
    # asked again in the model's own words, it is one ask; with no shape_need at all, it still stays
    same = {**shaped, "asks": [_ask("pay2", "show the pay?")]}
    assert asks_after(
        Engine([ToolCall("c3", "shape_need", same)], "Redrawn."),
        "Where is the job? A",
        {_id("Where is the job?"): "a"},
    ) == ["show the pay?"]
    assert asks_after(Engine("Redrawn."), "Which tone? B", {_id("Which tone?"): "b"}) == ["show the pay?"]
    assert (
        asks_after(Engine("Redrawn."), "Show the pay? A", {_id("Show the pay?"): "a"}) == []
    )  # answered, it folds
    # words of their own are no pick: what she sets then is what stands
    list(turn.run_turn(daemon, Engine([ToolCall("c4", "shape_need", shaped)], "Again."), "Start over", need))  # type: ignore[arg-type]
    assert asks_after(Engine("Fine."), "Make it shorter", {}) == []


def test_she_is_told_which_asks_still_stand_so_she_does_not_ask_them_again(daemon: Daemon) -> None:
    """Played on Sonnet (22 Dec 2026): with "What is the mortgage for?" carried after a pick, she asked
    "Is this a purchase or a remortgage?" beside it."""
    need = lifecycle.start(daemon, "Mortgage papers")["id"]
    shaped = {
        "asks": [_ask("paid", "How are the borrowers paid?"), _ask("for", "What is the mortgage for?")],
        "recurrence": "one_off",
        "horizon": "weeks",
    }
    list(
        turn.run_turn(
            daemon, Engine([ToolCall("c1", "shape_need", shaped)], "A list."), "Mortgage papers", need
        )
    )  # type: ignore[arg-type]
    second = Engine("Redrawn.")
    list(
        turn.run_turn(
            daemon,
            second,
            "How are the borrowers paid? A",
            need,
            answers={_id("How are the borrowers paid?"): "a"},
        )
    )  # type: ignore[arg-type]
    system = second.sent[0][0][0]["content"]
    assert "- How are the borrowers paid? → A" in system
    still = system.split("## Still asked beside your answer")[1]
    assert "- What is the mortgage for?" in still and "How are the borrowers paid?" not in still


def test_the_model_is_told_the_picks_and_offered_no_memory_writes(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Price my flat")["id"]
    shaping = {
        "asks": [
            {
                "id": "speed",
                "ask": "How fast?",
                "options": [{"id": "now", "label": "Now"}, {"id": "later", "label": "Later"}],
            }
        ],
        "recurrence": "one_off",
        "horizon": "months",
    }
    first = Engine([ToolCall("c1", "shape_need", shaping)], "A first pass.")
    list(turn.run_turn(daemon, first, "Price my flat", need))  # type: ignore[arg-type]
    second = Engine("Redrawn.")
    list(turn.run_turn(daemon, second, "How fast? Now", need, answers={_id("How fast?"): "now", "gone": "x"}))  # type: ignore[arg-type]

    messages, tools = second.sent[0]
    system = messages[0]["content"]
    assert "- How fast? → Now" in system and "## This is a need" in system
    # Played on Sonnet (22 Dec 2026): with the survey answers not given, it answered only with what it would
    # need ("I can't tell yet, because I don't have the answers").
    assert "Never answer only with what you would need" in system
    # Asked to answer, then shape it, Sonnet wrote the answer again after the call, or a line on it (3 of 3
    # turns), whatever the tool answered; asked to shape it first, it wrote the answer once (3 of 3).
    assert system.index("call shape_need once") < system.index("Then write the answer")
    assert {"shape_need", "record_put", "record_list", "show_blocks", "recall", "add_app"} <= set(tools)
    assert not {"remember", "forget", "propose_brief"} & set(tools)
    assert [t["function"]["name"] for t in mcp.chat_tools(daemon, need, hers=True)] == tools


def test_an_untouched_need_is_gone_after_its_days_with_nothing_left(
    client: TestClient, daemon: Daemon
) -> None:
    need = _need(client, FLAT)
    _run(client, FLAT, need)
    assert lifecycle.sweep(daemon, clock.now() + timedelta(days=6)) == 0
    assert lifecycle.sweep(daemon, clock.now() + timedelta(days=8)) == 1
    assert client.get("/needs").json()["needs"] == []
    assert not daemon.spaces.exists(need)
    assert daemon.conversation.list(need) == []
    assert daemon.store.query("SELECT 1 FROM records WHERE space_id = ?", (need,)) == []
    for space in (need, ""):
        assert daemon.memory.page(space, "episode", 10)["rows"] == []
        assert daemon.memory.page(space, "fact", 10)["rows"] == []


def test_a_turn_pushes_the_expiry_out_and_the_days_are_a_setting(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, "What does APR mean?")
    soon = clock.iso(clock.now() + timedelta(hours=1))
    daemon.store.run("UPDATE spaces SET expires = ? WHERE id = ?", (soon, need))
    _run(client, "What does APR mean?", need)
    [listed] = client.get("/needs").json()["needs"]
    assert listed["expires"] > clock.iso(clock.now() + timedelta(days=6))

    Params(daemon.settings).set("need_keep_days", 1)
    [listed] = client.get("/needs").json()["needs"]  # a change reaches the needs already there
    assert listed["expires"] < clock.iso(clock.now() + timedelta(days=2))


def test_a_list_that_is_ticked_stays_though_nobody_writes_a_word(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    need = _need(client, FLAT)
    item = daemon.records.put(need, "item", {"text": "Milk", "list": "Shop"}, "athena")
    six = clock.iso(clock.now() + timedelta(days=6))
    with monkeypatch.context() as later:
        later.setattr("athena.records.store.now_iso", lambda: six)
        daemon.records.tick(item["id"], {"done": True})
    assert lifecycle.sweep(daemon, clock.now() + timedelta(days=8)) == 0
    assert lifecycle.sweep(daemon, clock.now() + timedelta(days=14)) == 1


def test_a_need_begun_while_the_sweep_reads_is_left_alone(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The list of needs sweeps first, and the person may start one just then, from another window."""
    first = lifecycle.start(daemon, "Plan our wedding")["id"]
    read, begun = daemon.store.query, list[str]()

    def meanwhile(sql: str, params: tuple[Any, ...] = ()) -> Any:
        rows = read(sql, params)
        if not begun:
            begun.append("")
            begun[0] = lifecycle.start(daemon, "Plan a trip")["id"]
        return rows

    monkeypatch.setattr(daemon.store, "query", meanwhile)
    assert {need["id"] for need in lifecycle.listed(daemon)} == {first, *begun}


def test_forget_now_erases_it_and_only_a_need(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, "Draft a note")
    project = daemon.spaces.create({"name": "Tea"})["id"]
    assert client.delete(f"/needs/{need}").json() == {"ok": True}
    assert client.delete(f"/needs/{need}").status_code == 404
    assert client.delete(f"/needs/{project}").status_code == 404
    assert daemon.spaces.exists(project)


def test_keep_makes_a_project_and_keeps_the_page(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, FLAT)
    shown = _of(_run(client, FLAT, need), "blocks")[0]["shown"]["blocks"]
    reply = daemon.conversation.list(need)[-1]

    kept = client.post(f"/needs/{need}/keep", json={"life": "static"}).json()["space"]
    assert "life" not in kept and "expires" not in kept and kept["kept_turn"] == reply["id"]
    assert kept["kinds"] == ["note"]
    assert [s["id"] for s in client.get("/spaces").json()["spaces"]] == [need]
    assert client.get("/needs").json()["needs"] == []
    report = client.get(f"/spaces/{need}/report").json()
    [block] = report["spec"]["blocks"]
    assert (block["kind"], block["title"]) == (shown[0]["kind"], shown[0]["title"])
    assert report["pinned"] == [block["id"]] and report["values"][block["id"]]["assumed"] == 3
    # nothing was signed to run, so nothing does
    assert client.get(f"/spaces/{need}/routines").json()["routines"] == []
    assert lifecycle.sweep(daemon, clock.now() + timedelta(days=400)) == 0
    assert client.post(f"/needs/{need}/keep", json={"life": "static"}).status_code == 404


def test_keep_open_ended_and_a_bad_life(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, "What does APR mean?")
    assert client.post(f"/needs/{need}/keep", json={"life": "once"}).status_code == 400
    kept = client.post(f"/needs/{need}/keep", json={"life": "open", "name": "Loans"}).json()["space"]
    assert (kept["life"], kept["name"], kept["kept_turn"]) == ("open", "Loans", "")


def test_what_a_need_refuses(client: TestClient, daemon: Daemon) -> None:
    need = _need(client, "Plan the week")
    with pytest.raises(ApiError) as refused:
        daemon.memory.add(need, "They like tea")
    assert refused.value.error == "bad_request"
    assert client.get(f"/spaces/{need}/routines").json()["routines"] == []
    with pytest.raises(ApiError) as unshared:
        members.share(daemon.store, None, need, "Ann")  # type: ignore[arg-type]  # refused before any key
    assert "Keep this need" in unshared.value.reason


def test_a_record_is_assumed_unless_its_figures_are_where_it_says(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "The flat is 62 m2 and I want 7,900,000")["id"]
    daemon.conversation.append(need, "person", "The flat is 62 m2 and I want 7,900,000")

    def origin(body: dict[str, Any], source: str | None, read: list[tuple[str, str]] = []) -> str:  # noqa: B006
        got = need_records.origin_of(daemon, need, body, source, read)
        return f"{got['kind']}:{got['ref']}"

    reading = {"metric": "price", "value": 7_900_000, "measured_at": "2026-12-01"}
    assert origin(reading, "you") == "person:you"
    assert origin({**reading, "value": 8_100_000}, "you") == "model:assumed"
    assert origin(reading, None) == "model:assumed"
    page = [("the page on example.org", "Offered at 8 100 000, 62 m2")]
    assert origin({**reading, "value": 8_100_000}, "read", page) == "site:the page on example.org"
    assert origin(reading, "read", page) == "model:assumed"
    assert origin({"title": "Lift", "text": "No lift"}, "you") == "model:assumed"
    assert need_records.numbers_in("7.9M and 12k") >= {7_900_000.0, 12_000.0}


def test_a_put_in_a_need_is_kept_at_once_whatever_its_kind(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Track my reading")["id"]
    body = {"claim": "Short chapters help", "source": "a guess", "holds": "missing"}
    with need_turn.drawing() as drawn:
        drawn.serves("turn_x")
        put = turn.dispatch(
            daemon,
            need,
            ToolCall("c1", "record_put", {"kind": "finding", "body": body}),
            source=Source(turn_id="turn_x"),
        )
    assert not put.refused and put.card is None and "assumed" in put.result
    assert daemon.records.kinds(need) == ["finding"]
    bad = need_records.put(daemon, need, {"kind": "stat", "body": {"metric": "x"}}, [])
    assert bad.refused and daemon.records.kinds(need) == ["finding"]  # a refused put adds no kind
    assert need_records.put(daemon, need, {"kind": "nothing", "body": {}}, []).refused


def test_shape_need_says_what_each_life_is_for(daemon: Daemon) -> None:
    """Played on Sonnet (22 Dec 2026), told only the enums: a wedding, a café's stock and a flat sale were
    "ongoing" for "months", so offered open-ended, the life for work she does alone between visits; a
    week of dinners was a one-off of hours, so offered nothing. The owner's table says static for all four."""
    params = need_turn.shape_need_tool(daemon)["function"]["parameters"]["properties"]
    recurrence = params["recurrence"]["description"]
    assert "a wedding" in recurrence and "each week's dinners" in recurrence and "software" in recurrence
    assert "come back to it" in params["horizon"]["description"]
    assert "between visits" in params["offer"]["description"]


def test_shape_need_is_only_for_a_need_being_answered(daemon: Daemon) -> None:
    project = daemon.spaces.create({"name": "Tea"})["id"]
    call = ToolCall("c1", "shape_need", {"recurrence": "one_off", "horizon": "hours"})
    assert turn.dispatch(daemon, project, call, source=Source(turn_id="t")).refused


def test_the_default_offer_and_the_models_own() -> None:
    assert offer.default_life("one_off", "hours") is None
    assert offer.default_life("ongoing", "months") == "open"
    for recurrence, horizon in (("one_off", "weeks"), ("recurring", "hours"), ("ongoing", "weeks")):
        assert offer.default_life(recurrence, horizon) == "static"
    assert offer.default_life("", "months") is None
    assert offer.offer({"recurrence": "ongoing", "horizon": "months", "offer": {"life": "none"}}) is None
    judged = offer.offer({"offer": {"life": "open", "why": "It will take a season."}})
    assert judged == {"kind": "offer", "life": "open", "why": "It will take a season."}
    worded = offer.offer({"recurrence": "one-off", "horizon": "weeks"})
    assert worded is not None and worded["why_code"]["code"] == "needs.why.static"
    many = [{"ask": f"Q{n}?", "options": [{"label": "a"}, {"label": "b"}]} for n in range(5)]
    assert [a["id"] for a in offer.asks(many, asks_max=3, options_max=5).asks] == [
        offer.ask_id(f"Q{n}?") for n in range(3)
    ]
    one = [{"ask": "Only one?", "options": [{"label": "a"}]}, "nonsense"]
    assert offer.asks(one, asks_max=3, options_max=5).asks == []
