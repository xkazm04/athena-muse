"""A twin for a project, by its two doors (ADR 0207): the paper of a build-up whose plan calls for one,
and `twin_add` in the project's own chat. One signature makes one twin, still to be set up, where what was
agreed already stands; it writes to nobody before it is live."""

from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena import mcp, operations, taint, turn
from athena.app import Daemon
from athena.buildup import plan as plans
from athena.buildup import session
from athena.buildup.mend import mend
from athena.contracts import CATALOG, ROUTES, TWIN_WHY_MAX, TWINS_MAX, Card
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.links.asked import Asked
from athena.memory import Source
from athena.needs import lifecycle
from athena.twins import missions, propose, setup
from buildup_kit import draft, events, started, written
from grown_kit import ready
from links_kit import Engine, use
from taint_kit import live, signing, waiting
from twins_kit import World

__all__ = ["signing", "written"]

WHY = "Your twin could answer the routine questions in your support inbox, in your own words."
TWIN = {"why": WHY, "channels": ["gmail"]}
Write = Callable[[dict[str, Any]], None]


def project(daemon: Daemon) -> str:
    return daemon.spaces.create({"name": "Support"})["id"]


def close(daemon: Daemon, space: str) -> None:
    daemon.spaces.set_phase(space, "delivered")
    daemon.spaces.set_phase(space, "closed")


def ask(daemon: Daemon, space: str, source: Source, **args: Any) -> Any:
    call = ToolCall("t1", "twin_add", {"why": WHY, "channels": ["gmail"], **args})
    return turn.dispatch(daemon, space, call, source=source)


def filed(daemon: Daemon, space: str) -> Card:
    with live() as source:
        got = ask(daemon, space, source)
    assert got.card is not None and not got.refused
    card: Card = got.card
    return card


def sign(client: TestClient, b: Any, **body: Any) -> dict[str, Any]:
    out = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"], **body})
    assert out.status_code == 200, out.text
    answer: dict[str, Any] = out.json()
    return answer


# --- in the project's chat -------------------------------------------------------------------------------


def test_a_proposal_changes_nothing_until_it_is_signed(signing: Daemon) -> None:
    space = project(signing)
    assert CATALOG["twin_add"] == "gated"
    card = filed(signing, space)
    assert waiting(signing) == [card] and WHY in card["label"] and signing.twins.ids() == []
    done = signing.gate.resolve(card["id"], "approve")
    assert done["state"] == "approved"
    [twin] = signing.twins.ids()
    row = signing.twins.row(twin)
    assert (row["space_id"], row["state"]) == (space, "setting_up")
    assert propose.offered(signing, space) == []


def test_a_declined_proposal_makes_no_twin(signing: Daemon) -> None:
    card = filed(signing, project(signing))
    signing.gate.resolve(card["id"], "decline")
    assert signing.twins.ids() == [] and waiting(signing) == []


def test_a_second_proposal_says_that_one_waits_or_that_a_twin_is_there(signing: Daemon) -> None:
    space = project(signing)
    card = filed(signing, space)
    with live() as source:
        again = ask(signing, space, source)
    assert again.refused and "waits" in again.result and len(waiting(signing)) == 1
    signing.gate.resolve(card["id"], "approve")
    with live() as source:
        late = ask(signing, space, source)
    assert late.refused and "has a twin already" in late.result and waiting(signing) == []


def test_a_card_signed_when_a_twin_came_meanwhile_is_set_aside_with_a_word(
    signing: Daemon,
) -> None:
    space = project(signing)
    card = filed(signing, space)
    mine = setup.create(signing, space)
    done = signing.gate.resolve(card["id"], "approve")
    assert done["state"] == "superseded" and "has a twin already" in done["outcome"]
    assert signing.twins.ids() == [mine]


def test_two_signatures_at_once_make_one_twin(disk: Daemon) -> None:
    disk.gate.set_executor(lambda card: turn.execute(disk, card))
    space = project(disk)
    args = (space, WHY, ["gmail"])
    cards = [propose.file(disk, *args), propose.file(disk, *args)]  # type: ignore[arg-type]
    start, ended = threading.Barrier(2), []

    def press(card: Card) -> None:
        start.wait()
        ended.append(disk.gate.resolve(card["id"], "approve")["state"])

    hands = [threading.Thread(target=press, args=(c,)) for c in cards]
    for hand in hands:
        hand.start()
    for hand in hands:
        hand.join(20)
    assert sorted(ended) == ["approved", "superseded"] and len(disk.twins.ids()) == 1


def test_a_twin_that_cannot_be_made_leaves_the_card_waiting_with_the_reason(signing: Daemon) -> None:
    space = project(signing)
    card = filed(signing, space)
    for _ in range(TWINS_MAX):
        setup.create(signing, project(signing))
    with pytest.raises(ApiError, match=str(TWINS_MAX)):
        signing.gate.resolve(card["id"], "approve")
    assert [c["id"] for c in waiting(signing)] == [card["id"]] and signing.twins.of_space(space) is None


def test_a_turn_that_read_outside_words_shows_that_on_the_card(signing: Daemon) -> None:
    space = project(signing)
    with live() as source:
        taint.raised(source, "a page at example.test")
        card = ask(signing, space, source).card
    assert "example.test" in card["label"] and card["args"]["read"]


def test_a_signature_whose_end_nobody_saw_is_told_by_the_twin_it_left(signing: Daemon) -> None:
    space, other = project(signing), project(signing)
    card, theirs = filed(signing, space), filed(signing, other)
    assert propose.signed(signing, card) is None
    setup.create(signing, other)  # a twin begun otherwise is not this card's
    assert propose.signed(signing, theirs) is None
    signing.gate.resolve(card["id"], "approve")
    assert propose.signed(signing, card)
    look = operations.checkers(signing)["twin_add"]  # what a restart asks
    assert look(card, cast("Any", None)) is not None and look(theirs, cast("Any", None)) is None


def test_what_she_sends_is_checked_before_a_card_is_filed(signing: Daemon) -> None:
    space = project(signing)
    with live() as source:
        for why in ("", "  ", 7, "x" * (TWIN_WHY_MAX + 1)):
            assert ask(signing, space, source, why=why).refused
        assert waiting(signing) == []
        card = ask(signing, space, source, channels=["Gmail", "fax", "gmail", 3]).card
    assert card["args"]["channels"] == ["gmail"]


def test_it_is_offered_in_an_open_kept_project_without_a_twin_and_nowhere_else(signing: Daemon) -> None:
    space, closed = project(signing), project(signing)
    close(signing, closed)
    once = lifecycle.start(signing, "What is a tomato?")["id"]
    talk = lifecycle.start(signing, "I have an idea", talk=True)["id"]
    assert [t["function"]["name"] for t in propose.offered(signing, space)] == ["twin_add"]
    for place in ("", closed, once, talk):
        assert propose.offered(signing, place) == []
        with live() as source:
            assert ask(signing, place, source).refused
    assert waiting(signing) == []


def test_nobody_but_her_in_a_turn_of_hers_may_ask(signing: Daemon) -> None:
    space = project(signing)
    gone = Source(turn_id="turn_00000000gone")  # a lease that outlived its turn
    outsiders = [Source(by="agent"), Source(), gone]
    call = ToolCall("t1", "twin_add", dict(TWIN))
    for source in outsiders:
        assert ask(signing, space, source).refused
    with live() as source:
        by_app = Asked(signing.links, signing.receipts, "lnk_1", "Notes", space)
        assert turn.dispatch(signing, space, call, source=source, by_app=by_app).refused
    outside = signing.mcp.mint(space)
    listed: Any = mcp.handle(signing, outside, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert "twin_add" not in [t["name"] for t in listed["result"]["tools"]]
    assert mcp.call_tool(signing, outside, "twin_add", dict(TWIN))["isError"] is True
    assert waiting(signing) == [] and signing.twins.ids() == []


def test_a_chat_turn_on_the_scripted_engine_files_the_card(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    said = {"text": "I want a twin that answers people in Gmail", "space_id": space}
    got = events(client.post("/run", json=said))
    [card] = [e["card"] for e in got if e["type"] == "card"]
    assert card["action"] == "twin_add" and card["args"]["channels"] == ["gmail"]
    assert "imulated" in card["args"]["why"] and daemon.twins.ids() == []
    done = client.post(f"/decisions/{card['id']}", json={"verdict": "approve"})
    assert done.status_code == 200 and len(daemon.twins.ids()) == 1


# --- where its setup begins ------------------------------------------------------------------------------


def test_the_setup_begins_with_what_was_agreed_and_asks_who_it_speaks_as(
    client: TestClient, daemon: Daemon
) -> None:
    world, space = World(daemon, client), project(daemon)
    twin = propose.make(daemon, space, WHY, ["gmail"])
    before = world.get(twin)
    assert before["purpose"].startswith(WHY[:60]) and before["state"] == "setting_up"
    pieces = {p["place"]: p for p in before["pieces"]}
    assert pieces["who"]["origin"] == "athena" and pieces["who"]["confirmed"]
    # proposed: only connecting the account makes it theirs
    assert pieces["channels"]["label"] == "Gmail" and not pieces["channels"]["confirmed"]
    assert before["channels"] == []
    asked = [e for e in world.say(twin, "Let's set it up") if e["type"] == "ask"]
    assert asked[0]["ask"]["place"] == "who"
    after = world.get(twin)
    assert after["purpose"] == before["purpose"]  # their first words did not become what it is for


def test_her_frame_holds_the_words_that_were_signed_whole(
    client: TestClient, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    world, engine = World(daemon, client), use(monkeypatch, Engine("Who does it speak as?"))
    twin = propose.make(daemon, project(daemon), WHY, [])
    world.say(twin, "Let's begin")
    assert len(WHY) > 80 and WHY in str(engine.prompts[0][0]["content"])


def test_a_new_twin_sends_nothing_before_it_is_live(client: TestClient, daemon: Daemon) -> None:
    world, space = World(daemon, client), project(daemon)
    world.connect_gmail()
    twin = propose.make(daemon, space, WHY, ["gmail"])
    world.say(twin, "Let's set it up")
    with pytest.raises(ApiError, match="live"):
        missions.create(daemon, twin, {"thread": "mira@soleil.example", "goal": "Answer the question"})
    world.post(twin, "twin_golive", status=400)
    assert daemon.twins.row(twin)["state"] == "setting_up" and waiting(daemon) == []
    assert world.seen("gmail.googleapis.com", "POST") == []


def test_the_route_makes_a_twin_only_in_an_open_kept_project_without_one(
    client: TestClient, daemon: Daemon
) -> None:
    space, closed = project(daemon), project(daemon)
    close(daemon, closed)
    once = lifecycle.start(daemon, "What is a tomato?")["id"]
    assert client.post(ROUTES["twins"], json={"space_id": space}).status_code == 201
    for place in (space, closed, once):
        got = client.post(ROUTES["twins"], json={"space_id": place})
        assert got.status_code == 409 and got.json()["reason"], got.text
    assert len(daemon.twins.ids()) == 1


# --- on the paper of a build-up --------------------------------------------------------------------------


def test_the_paper_proposes_it_and_the_one_signature_makes_it(
    client: TestClient, daemon: Daemon, written: Write
) -> None:
    written(draft(twin=TWIN))
    assert WHY in started(client)["says"]  # said once, in one sentence
    b = ready(client)
    assert b["plan"]["twin"] == TWIN and daemon.twins.ids() == []
    out = sign(client, b)
    assert daemon.twins.ids() == [out["twin"]]
    row = daemon.twins.row(out["twin"])
    assert (row["space_id"], row["state"]) == (out["space"]["id"], "setting_up")
    # the same signature again builds nothing more
    assert client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"]}).status_code >= 400
    assert daemon.twins.ids() == [out["twin"]]


def test_taken_off_the_paper_none_is_made(client: TestClient, daemon: Daemon, written: Write) -> None:
    written(draft(twin=TWIN))
    b = ready(client)
    odd = client.post(f"/buildups/{b['id']}/sign", json={"rev": b["rev"], "twin": "no"})
    assert odd.status_code == 400 and daemon.spaces.list() == []
    out = sign(client, b, twin=False)
    assert "twin" not in out and "twin" not in out["buildup"]["plan"]
    assert daemon.twins.ids() == [] and waiting(daemon) == []


def test_a_twin_that_fails_does_not_lose_the_signed_project(
    client: TestClient, daemon: Daemon, written: Write
) -> None:
    others = [setup.create(daemon, project(daemon)) for _ in range(TWINS_MAX)]
    written(draft(twin=TWIN))
    out = sign(client, ready(client))
    space = out["space"]["id"]
    assert "twin" not in out and daemon.twins.of_space(space) is None
    [card] = waiting(daemon)  # how it is told, and how it is tried again
    assert (card["action"], card["space_id"], card["args"]) == ("twin_add", space, TWIN)
    daemon.spaces.erase(daemon.twins.row(others[0])["space_id"])
    done = client.post(f"/decisions/{card['id']}", json={"verdict": "approve"})
    assert done.status_code == 200 and daemon.twins.of_space(space) is not None


def test_a_signature_that_fails_leaves_neither_a_project_nor_a_twin(
    client: TestClient, daemon: Daemon, written: Write, monkeypatch: pytest.MonkeyPatch
) -> None:
    written(draft(twin=TWIN))
    b = ready(client)
    real = propose.make

    def fails(*args: Any) -> str:
        real(*args)
        raise KeyboardInterrupt  # the program ends right after the twin was written

    monkeypatch.setattr(propose, "make", fails)
    with pytest.raises(KeyboardInterrupt):
        session.sign(daemon, KeyStore(None), b["id"], b["rev"])
    assert daemon.twins.ids() == [] and daemon.spaces.list() == []
    monkeypatch.setattr(propose, "make", real)
    signed = sign(client, b)
    assert daemon.twins.ids() == [signed["twin"]] and len(daemon.spaces.list()) == 1


def test_growing_a_project_proposes_one_only_when_it_has_none(
    client: TestClient, daemon: Daemon, written: Write
) -> None:
    space = sign(client, ready(client))["space"]["id"]
    written(draft(twin=TWIN))
    late = ready(client, "Write to them for me.", grows=space)
    out = sign(client, late)
    assert daemon.twins.ids() == [out["twin"]] and out["space"]["id"] == space
    assert WHY not in started(client, "Write more of them.", grows=space)["says"]
    again = ready(client, "Write more of them.", grows=space)
    assert "twin" not in again["plan"]
    assert "twin" not in sign(client, again)
    assert len(daemon.twins.ids()) == 1 and waiting(daemon) == []


def test_a_project_that_got_its_twin_after_the_plan_was_read_gets_no_second_one(
    client: TestClient, daemon: Daemon, written: Write
) -> None:
    space = sign(client, ready(client))["space"]["id"]
    written(draft(twin=TWIN))
    b = ready(client, "Write to them for me.", grows=space)
    mine = setup.create(daemon, space)
    assert "twin" not in client.get(f"/buildups/{b['id']}").json()["plan"]
    assert "twin" not in sign(client, b) and daemon.twins.ids() == [mine] and waiting(daemon) == []


@pytest.mark.parametrize("raw", [None, "yes", {}, {"why": ""}, {"why": 3, "channels": ["gmail"]}, []])
def test_a_twin_the_model_wrote_wrong_is_no_twin_and_costs_no_plan(raw: Any) -> None:
    read = plans.read(draft(twin=raw)).plan
    assert read is not None and "twin" not in read


def test_a_long_reason_is_cut_and_an_unknown_channel_left_out() -> None:
    read = plans.read(mend(draft(twin={"why": "word " * 100, "channels": ["Slack", "fax", "slack"]}))).plan
    assert read is not None and len(read["twin"]["why"]) <= TWIN_WHY_MAX
    assert read["twin"]["channels"] == ["slack"]
