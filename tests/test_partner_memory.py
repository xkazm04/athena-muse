"""ADR 0119: what core's memory lets out. What is personal reaches no project, no agent, no host and no
other computer; an exchange reaches the one project it was about; erasing a project takes what was said about
it outside it, here and on a paired computer."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from typing import Any, NamedTuple

import pytest
from starlette.testclient import TestClient

from athena import turn
from athena.app import Daemon
from athena.contracts import MemoryRow
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.memory import LOCAL, Source, forget_about, memory_sha
from memory_kit import branch
from partner_kit import (
    Script,
    about,
    handed,
    heard,
    last,
    nudge,
    opening,
    project,
    say,
    shown,
)
from taint_kit import live, signing

__all__ = ["branch", "signing"]

WORD = "kestrel"
PEER = "dev_bbbbbbbbbbbb"


def one(daemon: Daemon, name: str) -> MemoryRow:
    """The row whose words are `kestrel <name>`."""
    (row,) = daemon.store.query("SELECT id FROM memory WHERE text = ?", (f"{WORD} {name}",))
    return daemon.memory.get(row["id"])


def put(
    daemon: Daemon, name: str, kind: Any, space: str = "", personal: bool = False, of: str | None = None
) -> None:
    """A row as it stands in the table, those nothing in the product makes too."""
    daemon.memory._insert(kind, space, f"{WORD} {name}", Source(), personal=personal, about=of)


# --- where each row reaches ---------------------------------------------------------------------------

#: row -> who sees it: core, core asked by an outsider, project A, A asked by an outsider (an agent let into
#: it), project B, A with core kept out, and a project that is not on record.
VIEWERS = ("core", "outsider", "a", "a, outsider", "b", "a, core out", "unknown")
SEEN: dict[str, tuple[int, int, int, int, int, int, int]] = {
    "core fact": (1, 1, 1, 1, 1, 0, 0),
    "personal fact": (1, 0, 0, 0, 0, 0, 0),
    "core exchange": (1, 0, 0, 0, 0, 0, 0),
    "exchange about a": (1, 0, 1, 1, 0, 0, 0),
    "fact about a": (1, 0, 1, 1, 0, 0, 0),
    "personal fact about a": (1, 0, 0, 0, 0, 0, 0),
    "personal exchange about a": (1, 0, 0, 0, 0, 0, 0),
    "a's fact": (0, 0, 1, 1, 0, 1, 0),
    "a's exchange": (0, 0, 1, 1, 0, 1, 0),
    "b's fact": (0, 0, 0, 0, 1, 0, 0),
}


class World(NamedTuple):
    a: str
    b: str


@pytest.fixture
def world(daemon: Daemon) -> World:
    a, b = project(daemon, "Relay"), project(daemon, "Garden")
    put(daemon, "core fact", "fact")
    put(daemon, "personal fact", "fact", personal=True)
    put(daemon, "core exchange", "episode")
    put(daemon, "exchange about a", "episode", of=a)
    put(daemon, "fact about a", "fact", of=a)
    put(daemon, "personal fact about a", "fact", personal=True, of=a)
    put(daemon, "personal exchange about a", "episode", personal=True, of=a)
    put(daemon, "a's fact", "fact", a)
    put(daemon, "a's exchange", "episode", a)
    put(daemon, "b's fact", "fact", b)
    return World(a, b)


@pytest.mark.parametrize("viewer", VIEWERS)
def test_each_row_reaches_exactly_whom_it_is_for(
    daemon: Daemon, world: World, branch: str, viewer: str
) -> None:
    at = VIEWERS.index(viewer)
    outsider = "outsider" in viewer
    space = {"a": world.a, "b": world.b, "u": "spc_nowhere"}.get(viewer[0], "")
    if viewer == "a, core out":
        daemon.spaces.set_core_recall(world.a, False)
    expected = {name for name, seen in SEEN.items() if seen[at]}

    found = daemon.memory.recall(space, WORD, limit=50, outsider=outsider)
    assert {r["line"].removeprefix(f"{WORD} ") for r in found} == expected

    scope = daemon.memory.scope(space, outsider=outsider)
    for name in SEEN:
        row = one(daemon, name)
        (raw,) = daemon.store.query("SELECT * FROM memory WHERE id = ?", (row["id"],))
        assert scope.sees_row(raw) is (name in expected), name
        if name in expected:
            assert daemon.memory.seen(space, row["id"], outsider=outsider) == row
            continue
        with pytest.raises(ApiError) as e:
            daemon.memory.seen(space, row["id"], outsider=outsider)
        assert e.value.error == "unknown_ref"


def test_a_row_says_what_it_is(daemon: Daemon, world: World) -> None:
    assert one(daemon, "personal fact")["personal"] is True
    assert one(daemon, "exchange about a")["about"] == world.a
    for name in ("core fact", "a's fact"):
        assert not {"personal", "about"} & set(one(daemon, name))


def test_a_personal_fact_is_in_no_project_turn_and_in_her_own_talk(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    inside, outside = Script(), Script()
    say(daemon, inside, "what about the kestrel?", relay)
    say(daemon, outside, "what about the kestrel?")
    assert "my father's name" not in str(inside.sent) and "my father's name" in outside.system()
    with live() as source:
        call = ToolCall("c1", "recall", {"query": "kestrel father"})
        assert "father's name" not in turn.dispatch(daemon, relay, call, source=source).result
        assert "father's name" in turn.dispatch(daemon, "", call, source=source).result


def test_an_exchange_is_recalled_in_the_project_it_was_about(daemon: Daemon) -> None:
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    say(daemon, Script("<about>Relay</about>\nThe kestrel intro drags."), "is the kestrel intro any good?")
    say(daemon, Script("<about>just talking</about>\nA kestrel hovers."), "tell me of the kestrel")
    say(daemon, Script("Which one?"), "the kestrel thing is odd")
    say(daemon, Script("<about>all projects</about>\nBoth need a kestrel."), "kestrel, everywhere?")
    inside, elsewhere = Script(), Script()
    say(daemon, inside, "the kestrel?", relay)
    say(daemon, elsewhere, "the kestrel?", garden)
    assert "intro drags" in inside.system() and "intro drags" not in elsewhere.system()
    for private in ("hovers", "thing is odd", "Both need"):
        assert private not in inside.system() and private not in elsewhere.system()


# --- the person's own hand ------------------------------------------------------------------------------


def test_made_core_or_moved_by_hand_a_fact_is_personal_no_more(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    fact = daemon.memory.write_fact("", "the kestrel sleeps at noon", personal=True)
    moved = daemon.memory.move("", fact["id"], relay)
    assert moved["space_id"] == relay and "personal" not in moved
    back = daemon.memory.make_core(relay, fact["id"])
    assert back["space_id"] == "" and not {"personal", "about"} & set(back)


def test_the_trash_an_edit_and_a_replacement_keep_a_facts_reach(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    fact = daemon.memory.write_fact("", "the kestrel sleeps at noon", personal=True)
    assert daemon.memory.edit("", fact["id"], "the kestrel sleeps at one")["personal"] is True
    assert daemon.memory.delete("", fact["id"])["personal"] is True
    assert daemon.memory.restore("", fact["id"])["personal"] is True
    new = daemon.memory.add("", "the kestrel sleeps at two", replaces=fact["id"])
    assert new["personal"] is True  # the person's new words for it are no less personal
    said = daemon.memory.append_episode("", "Person: kestrel?\nAthena: yes", about=relay)
    daemon.memory.delete("", said["id"])
    assert daemon.memory.restore("", said["id"])["about"] == relay
    assert "personal" not in daemon.memory.write_fact(relay, "a project's own", personal=True)


# --- outsiders ------------------------------------------------------------------------------------------


@pytest.fixture
def leased(client: TestClient, daemon: Daemon) -> Iterator[Any]:
    """`(name, arguments)` -> the text a host's own lease on core is answered with."""
    daemon.mcp_url = "http://127.0.0.1:9/mcp"
    lease = client.post("/mcp/lease", json={"space_id": ""}).json()

    def call(name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call"}
        body["params"] = {"name": name, "arguments": arguments}
        head = {"Authorization": f"Bearer {lease['token']}"}
        out: dict[str, Any] = client.post("/mcp", json=body, headers=head).json()["result"]
        return out

    yield call


def test_a_hosts_lease_on_core_finds_neither_what_is_personal_nor_what_was_said(
    daemon: Daemon, leased: Any
) -> None:
    project(daemon, "Relay")
    daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    daemon.memory.write_fact("", "the kestrel logo is blue")
    say(daemon, Script("<about>Relay</about>\nThe kestrel intro drags."), "the kestrel intro?")
    say(daemon, Script("A kestrel hovers."), "the kestrel?")
    found = leased("recall", {"query": "kestrel father intro hovers"})["content"][0]["text"]
    assert found.count("- [mem_") == 1 and "logo is blue" in found


def test_an_agent_and_an_ended_turn_are_outsiders_too(daemon: Daemon) -> None:
    daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    call = ToolCall("c1", "recall", {"query": "kestrel"})
    for source in (Source(by="agent"), Source(turn_id="turn_0000000000ff"), Source()):
        assert turn.dispatch(daemon, "", call, source=source).result == "Nothing found."


def test_an_outsider_is_told_of_no_project_and_replaces_nothing_personal(daemon: Daemon, leased: Any) -> None:
    project(daemon, "Relay")
    mine = daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    named = [leased("remember", {"text": "x", "for": name}) for name in ("Relay", "Zebra")]
    assert named[0] == named[1] and named[0]["isError"]
    refused = leased("remember", {"text": "x", "replaces": mine["id"]})
    assert refused["isError"] and "no such memory" in refused["content"][0]["text"]
    assert daemon.gate.list("waiting") == []


# --- other computers --------------------------------------------------------------------------------------


def test_what_is_personal_never_leaves_and_nothing_tells_of_it(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    fact = daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    plain = daemon.memory.write_fact("", "the kestrel logo is blue")
    said = daemon.memory.append_episode("", "Person: kestrel?\nAthena: yes", about=relay)
    page = daemon.memory.replicable_page(None, None, 50)
    assert {r["id"] for r in page} == {plain["id"], said["id"]}
    assert all(set(r) == {"id", "kind", "text", "created"} for r in page)  # it leaves without `about`
    assert daemon.memory.replicable(fact["id"]) is None
    daemon.memory.edit("", fact["id"], "the kestrel is my name")
    daemon.memory.delete("", fact["id"])
    assert daemon.memory.marks_page(None, None, 50) == []  # no peer holds it, so no peer hears of it


def test_a_peer_can_neither_write_over_nor_withdraw_what_is_personal(daemon: Daemon) -> None:
    fact = daemon.memory.write_fact("", "the kestrel is my father's name for me", personal=True)
    row = {"id": fact["id"], "kind": "fact", "text": "other words", "created": fact["created"]}
    assert daemon.memory.receive(row, peer_id=PEER) == LOCAL
    sha = memory_sha("the kestrel is my father's name for me")
    mark = {"id": fact["id"], "kind": "fact", "created": fact["created"], "sha256": sha, "why": "deleted"}
    assert daemon.memory.withdraw({**mark, "at": fact["created"]}, peer_id=PEER) == LOCAL
    assert daemon.memory.get(fact["id"])["personal"] is True


# --- `remember` outside any project ---------------------------------------------------------------------


def remembers(daemon: Daemon, *, before: str | None = None, **args: Any) -> list[dict[str, Any]]:
    """A turn that asks to keep a fact before it says a word, in a talk that was about `before`."""
    if before is not None:
        say(daemon, Script(f"<about>{before}</about>\nYes."), "about it")
    call = ToolCall("r1", "remember", {"text": "The launch is on 4 May", **args})
    return say(daemon, Script([call], "Noted."), "keep that")


def kept(daemon: Daemon) -> MemoryRow:
    (row,) = daemon.store.query("SELECT id FROM memory WHERE kind = 'fact'")
    return daemon.memory.get(row["id"])


def line(events: list[dict[str, Any]]) -> str:
    return str(next(e["label"] for e in events if e["type"] == "tool"))


@pytest.mark.parametrize("given", [{}, {"for": ""}, {"for": "me"}, {"for": " Me "}])
def test_what_she_keeps_there_is_between_them_unless_she_says_otherwise(
    daemon: Daemon, given: dict[str, str]
) -> None:
    project(daemon, "Relay")
    events = remembers(daemon, before="Relay", **given)  # the talk was about Relay, and still it stays
    assert kept(daemon)["personal"] is True and kept(daemon)["space_id"] == ""
    assert line(events) == "Kept between us: The launch is on 4 May"
    assert kept(daemon)["turn_id"] == last(daemon)[0]["id"]


def test_everywhere_is_a_core_fact(daemon: Daemon) -> None:
    events = remembers(daemon, **{"for": "everywhere"})
    assert kept(daemon)["space_id"] == "" and "personal" not in kept(daemon)
    assert line(events) == "Kept for all projects: The launch is on 4 May"


def test_a_named_project_gets_it_whatever_the_talk_was_about_before(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The project is named in the call: the one the talk has just left never gets it."""
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    told = heard(monkeypatch, daemon)
    events = remembers(daemon, before="Relay", **{"for": "garden"})
    assert kept(daemon)["space_id"] == garden != relay and "personal" not in kept(daemon)
    assert line(events) == "Kept for Garden: The launch is on 4 May"
    assert [e["space_id"] for e in told if e["type"] == "memory_changed"] == [garden]  # its page reads again


def test_a_name_that_is_no_one_open_project_keeps_nothing_and_says_no_more(daemon: Daemon) -> None:
    project(daemon, "Relay")
    project(daemon, "Thesis one")
    project(daemon, "Thesis two")
    shut = project(daemon, "Diary")
    daemon.spaces.set_partner_sight(shut, False)
    said = set()
    with live() as source:
        for name in ("Zebra", "Thesis", "Diary", "Re", "project", 7, ["Relay"]):
            call = ToolCall("r1", "remember", {"text": "x", "for": name})
            done = turn.dispatch(daemon, "", call, source=source)
            assert done.refused and done.card is None, name
            said.add(done.result)
    assert said == {turn.NOT_KEPT}  # the same words, so a closed project is told from none by nothing
    assert daemon.store.query("SELECT 1 FROM memory") == []


def test_inside_a_project_for_is_ignored(daemon: Daemon) -> None:
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    with live() as source:
        for name in ("me", "everywhere", "Garden", "Zebra"):
            call = ToolCall("r1", "remember", {"text": f"fact for {name}", "for": name})
            done = turn.dispatch(daemon, relay, call, source=source)
            assert done.result.startswith("Kept as [") and done.events[0]["label"].startswith("Remembered: ")
        old = daemon.memory.kept(relay)[0]["id"]
        call = ToolCall("r2", "remember", {"text": "new words", "for": "Garden", "replaces": old})
        done = turn.dispatch(daemon, relay, call, source=source)
        assert done.card is None and "as what held until now" in done.result
    assert {r["space_id"] for r in daemon.store.query("SELECT space_id FROM memory")} == {relay}
    assert daemon.memory.counts(garden)["facts"] == 0
    assert not [r for r in daemon.memory.kept(relay) if "personal" in r]


@pytest.mark.parametrize("whom", ["me", "everywhere", "Relay"])
def test_a_tainted_turn_files_a_card_that_keeps_it_for_the_same(signing: Daemon, whom: str) -> None:
    relay = project(signing, "Relay")
    with live() as source:
        turn.dispatch(signing, "", ToolCall("c1", "no_such_tool", {}), source=source)
        call = ToolCall("r1", "remember", {"text": "The launch is on 4 May", "for": whom})
        done = turn.dispatch(signing, "", call, source=source)
    assert done.card is not None and signing.store.query("SELECT 1 FROM memory") == []
    assert ("It is kept in Relay." in done.card["label"]) is (whom == "Relay")
    signing.spaces.update(relay, {"name": "Radio"})  # a rename, and another project of that name
    project(signing, "Relay")
    assert signing.gate.resolve(done.card["id"], "approve")["state"] == "approved"
    row = kept(signing)
    assert row["space_id"] == (relay if whom == "Relay" else "")
    assert ("personal" in row) is (whom == "me")


def test_a_card_for_a_project_closed_to_her_since_goes_back_to_waiting(signing: Daemon) -> None:
    relay = project(signing, "Relay")
    with live() as source:
        turn.dispatch(signing, "", ToolCall("c1", "no_such_tool", {}), source=source)
        call = ToolCall("r1", "remember", {"text": "The launch is on 4 May", "for": "Relay"})
        done = turn.dispatch(signing, "", call, source=source)
    assert done.card is not None
    signing.spaces.set_partner_sight(relay, False)
    with pytest.raises(ApiError) as e:
        signing.gate.resolve(done.card["id"], "approve")
    assert e.value.code is not None and e.value.code["code"] == "partner.focus.closed"
    assert signing.gate.get(done.card["id"])["state"] == "waiting"
    assert signing.store.query("SELECT 1 FROM memory") == []
    signing.spaces.set_partner_sight(relay, True)
    signing.gate.resolve(done.card["id"], "approve")
    assert kept(signing)["space_id"] == relay


def test_a_fact_that_takes_the_place_of_another_reaches_no_further(signing: Daemon) -> None:
    mine = signing.memory.write_fact("", "The launch is on 3 May", personal=True)
    ours = signing.memory.write_fact("", "The logo is blue")
    with live() as source:

        def replace(old: MemoryRow, **more: str) -> Any:
            call = ToolCall("r1", "remember", {"text": "new words", "replaces": old["id"], **more})
            return turn.dispatch(signing, "", call, source=source)

        assert replace(mine, **{"for": "everywhere"}).result == turn.OLD_REACH
        assert replace(ours, **{"for": "me"}).result == turn.OLD_REACH
        assert replace(mine).card is None
        turn.dispatch(signing, "", ToolCall("c1", "no_such_tool", {}), source=source)
        waits = replace(ours, **{"for": "everywhere"}).card
    signing.gate.resolve(waits["id"], "approve")
    rows = {"personal" in r for r in signing.memory.kept("")}
    assert rows == {True, False} and signing.memory.counts("")["facts"] == 2


# --- erasing a project ------------------------------------------------------------------------------------


def holds(db: sqlite3.Connection, words: str) -> list[str]:
    """Every table with a row whose values hold `words`."""
    names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")]
    tables = [n for n in names if not n.startswith(("sqlite_", "memory_fts"))]
    return [t for t in tables if any(words in str(tuple(r)) for r in db.execute(f"SELECT * FROM {t}"))]


def test_erasing_a_project_takes_what_was_said_about_it_outside(signing: Daemon) -> None:
    daemon = signing
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    say(daemon, Script("<about>Relay</about>\nThe kestrel intro drags."), "is the kestrel intro any good?")
    trashed = daemon.memory.append_episode("", "Person: old kestrel\nAthena: yes", about=relay)
    daemon.memory.delete("", trashed["id"])
    daemon.spaces.set_core_recall(relay, False)  # said about it, and not recalled there: it goes all the same
    say(daemon, Script("<about>Relay</about>\nThe kestrel outro too."), "and the kestrel outro?")
    daemon.spaces.set_core_recall(relay, True)
    note = ToolCall("r1", "remember", {"text": "kestrel budget is small", "for": "Relay"})
    say(daemon, Script([note], "<about>just talking</about>\nNoted."), "keep the budget there")
    with live() as source:  # two cards that would keep a fact in it, one signed
        turn.dispatch(daemon, "", ToolCall("c1", "no_such_tool", {}), source=source)
        for text in ("kestrel one", "kestrel two"):
            call = ToolCall("r1", "remember", {"text": text, "for": "Relay"})
            done = turn.dispatch(daemon, "", call, source=source)
    assert done.card is not None
    daemon.gate.resolve(done.card["id"], "approve")
    say(daemon, Script("<about>Garden</about>\nThe roses are fine."), "and the roses?")
    stays = daemon.memory.write_fact("", "my own words", personal=True)

    erased = daemon.spaces.erase(relay)
    assert (erased["episodes"], erased["facts"], erased["turns"]) == (2, 2, 4)
    db = daemon.store.db
    for words in (
        "intro drags",
        "outro",
        "old kestrel",
        "kestrel budget",
        "kestrel one",
        "kestrel two",
        relay,
    ):
        assert holds(db, words) == [], words
    assert holds(db, relay) == []
    assert [t["text"] for t in daemon.conversation.list("")] == [
        "keep the budget there",  # what the person said in a talk about something else is theirs
        "Noted.",
        "and the roses?",
        "The roses are fine.",
    ]
    assert daemon.memory.get(stays["id"]) and daemon.spaces.exists(garden)
    assert [r["about"] for r in daemon.memory.page("", "episode", 10)["rows"] if "about" in r] == [garden]


def test_erasing_a_project_takes_what_she_said_first_about_it(daemon: Daemon) -> None:
    """Such a turn answers nothing, says no focus, and its words are the project's name and maybe a goal of
    its. A reply stored before `answers` was kept answers nothing either, and stays."""
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    for make in (opening, nudge, handed):
        for space_id, name in ((relay, "Relay"), (garden, "Garden")):
            part = make(space_id, name)
            daemon.conversation.append("", "athena", f"{name}, said first", parts=[part])
    say(daemon, Script("Relay is a fine name."), "an old question")
    say(daemon, Script("Fine."), "another")
    daemon.store.run("UPDATE turns SET answers = NULL")
    erased = daemon.spaces.erase(relay)
    assert erased["turns"] == 3
    assert [t["text"] for t in daemon.conversation.list("")] == [
        *["Garden, said first"] * 3,
        "an old question",
        "Relay is a fine name.",
        "another",
        "Fine.",
    ]
    assert holds(daemon.store.db, relay) == holds(daemon.store.db, "Relay, said first") == []


def test_erasing_a_project_takes_the_cards_that_would_do_something_in_it(signing: Daemon) -> None:
    """Waiting or settled, and the lines that quote them in a talk that was not about it."""
    daemon = signing
    relay, garden = project(daemon, "Relay"), project(daemon, "Garden")
    for name, space_id in (("Relay", relay), ("Garden", garden)):
        say(daemon, Script("Hello."), "hello", space_id)
        task = ToolCall("h1", "hand_over", {"project": name, "task": f"count the {name} herons"})
        say(daemon, Script(["I can. ", task], "Sign it."), "somebody should count")
        read = ToolCall("c1", "look_into", {"project": name, "at": "talk"})  # so the fact waits
        note = ToolCall("r1", "remember", {"text": f"The {name} herons nest in May", "for": name})
        say(daemon, Script([read], [note], "Sign that too."), "remember the nests")
    cards = {c["id"]: c for c in daemon.gate.list("waiting")}
    assert sorted(c["action"] for c in cards.values()) == ["hand_over", "hand_over", "remember", "remember"]
    declined = next(i for i, c in cards.items() if c["args"]["space_id"] == relay)
    daemon.gate.resolve(declined, "decline")

    daemon.spaces.erase(relay)
    db = daemon.store.db
    assert holds(db, relay) == holds(db, "Relay herons") == holds(db, declined) == []
    left = {c["id"] for c in daemon.gate.list("waiting")}
    assert left == {i for i, c in cards.items() if c["args"]["space_id"] == garden} and len(left) == 2
    kinds = [[p["kind"] for p in t["parts"]] for t in daemon.conversation.list("") if "parts" in t]
    whole = [k for k in kinds if "card" in k]
    assert len(kinds) == 4 and len(whole) == 2  # each reply stays, with the cards that are left
    assert daemon.conversation.list("")[1]["text"] == "I can. \n\nSign it."


def test_an_exchange_erased_with_its_project_does_not_come_back(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    text = "Person: kestrel?\nAthena: yes"
    said = daemon.memory.append_episode("", text, about=relay)
    trashed = daemon.memory.append_episode("", f"{text} indeed", about=relay)
    daemon.memory.delete("", trashed["id"])
    copies = [daemon.memory.replicable(said["id"]) or {}, {**trashed, "text": f"{text} indeed"}]
    daemon.spaces.erase(relay)
    for copy in copies:
        row = {k: copy[k] for k in ("id", "kind", "text", "created")}
        assert daemon.memory.receive(row, peer_id=PEER) == LOCAL
    assert daemon.store.query("SELECT 1 FROM memory") == []
    marks = daemon.memory.marks_page(None, None, 10)  # and a paired computer is told to let it go
    assert {m["id"] for m in marks} == {said["id"], trashed["id"]}
    assert {m["why"] for m in marks} == {"deleted"}
    assert all("kestrel" not in str(m) and relay not in str(m) for m in marks)


def test_forget_about_leaves_what_is_personal(daemon: Daemon, world: World) -> None:
    with daemon.store.tx() as db:
        gone = forget_about(db, world.a, "2026-12-27T00:00:00Z")
    assert gone == {"episodes": 1, "facts": 1}
    assert one(daemon, "personal fact about a") and one(daemon, "core exchange") and one(daemon, "core fact")


def test_a_personal_fact_is_marked_in_no_way_when_its_talks_project_goes(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    events = say(
        daemon,
        Script(
            ["<about>Relay</about>\nOh.", ToolCall("r1", "remember", {"text": "I am tired of it"})], "Noted."
        ),
        "I am tired of Relay",
    )
    assert "Noted." in shown(events) and last(daemon)[1]["focus"] == about(relay)
    daemon.spaces.erase(relay)
    assert kept(daemon)["personal"] is True and daemon.memory.marks_page(None, None, 10) != []
    assert kept(daemon)["id"] not in {m["id"] for m in daemon.memory.marks_page(None, None, 10)}


def test_an_outsider_cannot_ask_to_forget_what_is_personal(daemon: Daemon) -> None:
    """The card would show it the words: a personal fact is not there for it, whatever id it knows."""
    fact = daemon.memory.write_fact("", "They are tired of the winter", personal=True)
    call = ToolCall("c1", "forget", {"id": fact["id"]})
    for outside in (Source(by="agent"), Source()):
        done = turn.dispatch(daemon, "", call, source=outside)
        assert done.refused and "winter" not in done.result and done.card is None
