"""Owner-judged examples (ADR 0053): a mission's held draft signed as it was, signed with the person's
edit or declined, and a rehearsal's marked draft, each become one redacted example of the project; a draft
set aside never does. The routes list, show (with what the model read, redacted) and delete them; erasing
the project erases them; the bundle carries them and never the raw copies; an older database opens."""

from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import contracts, export
from athena.app import Daemon
from athena.contracts import ROUTES, JudgedExample
from athena.replay import examples
from athena.replay.examples import Drafted
from athena.store import Store
from connectors_kit import conforms
from missions_kit import ACCOUNT, REPLY, THEM, THREAD, MissionEngine, MissionWorld, live_twin, use
from test_twin_missions import asked_thread, sign, start, waiting
from twins_kit import World

GOAL = "Get Lumen Vale's yes to feature 'Glass Harbor'"


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> MissionWorld:
    return MissionWorld(daemon, client)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> MissionEngine:
    found = MissionEngine()
    use(monkeypatch, found)
    return found


def held(world: MissionWorld, engine: MissionEngine) -> tuple[str, dict[str, Any]]:
    """A live twin whose reply waits below the bar: (its project, the card)."""
    twin_id = live_twin(world, engine)
    asked_thread(world)
    engine.draft = {**engine.draft, "confidence": 70}
    start(world, twin_id, THREAD)
    (card,) = waiting(world)
    return str(world.daemon.twins.row(twin_id)["space_id"]), card


def listed(client: TestClient, space_id: str, status: int = 200) -> list[dict[str, Any]]:
    r = client.get(ROUTES["space_examples"].format(id=space_id))
    assert r.status_code == status, r.text
    return r.json()["examples"] if status == 200 else []  # type: ignore[no-any-return]


def one(client: TestClient, space_id: str, ex_id: str, status: int = 200) -> dict[str, Any]:
    r = client.get(ROUTES["space_example"].format(id=space_id, ex_id=ex_id))
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def raw_copies(daemon: Daemon, ref: str) -> int:
    return int(daemon.store.query("SELECT COUNT(*) FROM example_drafts WHERE ref = ?", (ref,))[0][0])


def missions_only(found: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [e for e in found if e["source"] == "mission"]


# --- a mission's held draft ----------------------------------------------------------------------------


def test_a_signed_draft_becomes_a_yes_example_with_what_the_model_read_redacted(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    space_id, card = held(world, engine)
    ref = str(card["args"]["draft"])
    assert listed(world.client, space_id) == []  # waiting is not judged
    assert raw_copies(daemon, ref) == 1

    sign(world, card["id"])
    (ex,) = listed(world.client, space_id)
    conforms(ex, JudgedExample)
    assert (ex["source"], ex["verdict"], ex["kind"], ex["channel"], ex["bar"]) == (
        "mission",
        "yes",
        "reply",
        "gmail",
        80,
    )
    assert (ex["engine"], ex["model"]) == ("scripted", "scripted")
    assert ex["ruling"] == {"decision": "waits", "reason": "below_bar", "confidence": 70, "risks": []}
    assert ex["draft"] == REPLY and "words" not in ex and "context" not in ex
    assert raw_copies(daemon, ref) == 0  # judged once: the raw copy is gone

    full = one(world.client, space_id, ex["id"])
    conforms(full, JudgedExample)
    seen = full["context"]["system"] + full["context"]["user"]
    assert full["context_chars"] == ex["context_chars"] == len(seen)
    assert "<<<gmail:" in full["context"]["user"]  # the conversation is still fenced
    for private in (THEM, ACCOUNT, "Lumen", "Alex"):
        assert private not in seen, private
    assert "contact1@example.invalid" in seen and "Person A" in seen
    assert ex["redacted"]["addresses"] >= 2 and ex["redacted"]["names"] >= 2


def test_an_edited_signature_keeps_the_persons_words_redacted(
    world: MissionWorld, engine: MissionEngine
) -> None:
    space_id, card = held(world, engine)
    mine = "Hi Lumen, you'd get $300 and a credit. Write back to lumen@vale.example if that works."
    sign(world, card["id"], edited=mine)
    (ex,) = listed(world.client, space_id)
    assert ex["verdict"] == "edited" and ex["draft"] == REPLY
    words = re.fullmatch(
        r"Hi (Person [A-Z]), you'd get \$9001 and a credit\. Write back to (contact\d@example\.invalid) if "
        r"that works\.",
        ex["words"],
    )
    assert words is not None, ex["words"]
    # one stand-in per value across the example: the person they wrote to is the one the model was told of
    user = one(world.client, space_id, ex["id"])["context"]["user"]
    assert f"You write to: {words.group(1)}" in user and words.group(2) in user


def test_a_declined_draft_is_a_no_example(world: MissionWorld, engine: MissionEngine) -> None:
    space_id, card = held(world, engine)
    r = world.client.post(ROUTES["decision"].format(card_id=card["id"]), json={"verdict": "decline"})
    assert r.status_code == 200, r.text
    (ex,) = listed(world.client, space_id)
    assert ex["verdict"] == "no" and "words" not in ex


def test_a_draft_set_aside_is_never_an_example(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    space_id, card = held(world, engine)
    world.they_write(THREAD, "Actually, one more question first.")
    assert sign(world, card["id"])["state"] == "superseded"
    assert listed(world.client, space_id) == []
    assert raw_copies(daemon, str(card["args"]["draft"])) == 0


def test_keeping_an_example_never_stops_a_draft(
    world: MissionWorld, engine: MissionEngine, daemon: Daemon
) -> None:
    twin_id = live_twin(world, engine)
    daemon.store.run("DROP TABLE example_drafts")  # every write of an example now fails
    asked_thread(world)
    engine.draft = {**engine.draft, "confidence": 70}
    start(world, twin_id, THREAD)
    (card,) = waiting(world)
    assert sign(world, card["id"])["state"] == "approved"
    assert [s["text"] for s in world.sent] == [REPLY]


# --- a rehearsal's marked drafts -------------------------------------------------------------------------


def test_rehearsal_marks_are_examples_that_follow_the_mark(daemon: Daemon, client: TestClient) -> None:
    w = World(daemon, client)
    twin_id = w.create()
    w.play(twin_id)
    played = [e["turn"] for e in w.stream(twin_id, "twin_rehearse", {"goal": GOAL}) if e["type"] == "turn"]
    first, _, middle, _, alone = played
    space_id = str(daemon.twins.row(twin_id)["space_id"])
    assert listed(client, space_id) == []

    w.post(twin_id, "twin_mark", {"turn": first["id"], "mark": "me"})
    mine = "You'd get a visualizer and a credit, Lumen. Not exclusive."
    w.post(twin_id, "twin_mark", {"turn": middle["id"], "mark": "edited", "edited_text": mine})
    found = {e["draft"][:20]: e for e in listed(client, space_id)}
    assert len(found) == 2 and all(e["source"] == "rehearsal" for e in found.values())
    edited = next(e for e in found.values() if e["verdict"] == "edited")
    assert edited["words"] == "You'd get a visualizer and a credit, Person A. Not exclusive."
    assert edited["ruling"]["reason"] == "risk" and edited["ruling"]["risks"]
    yes = next(e for e in found.values() if e["verdict"] == "yes")
    assert yes["kind"] == "first_message" and yes["ruling"]["reason"] == "first_message"

    # a changed mark changes the same example
    w.post(twin_id, "twin_mark", {"turn": middle["id"], "mark": "not_me"})
    again = {e["id"]: e for e in listed(client, space_id)}
    assert again[edited["id"]]["verdict"] == "no" and "words" not in again[edited["id"]]
    # a draft the rehearsal would have sent alone is judged too, with that decision
    w.post(twin_id, "twin_mark", {"turn": alone["id"], "mark": "me"})
    sent = [e for e in listed(client, space_id) if e["ruling"]["decision"] == "sent_alone"]
    assert len(sent) == 1 and "reason" not in sent[0]["ruling"]

    # the next rehearsal drops the last one's raw copies; what was judged stays
    rehearsal = next(m for m in daemon.twins.rows("missions", twin_id) if m.get("practice"))
    assert raw_copies(daemon, f"{rehearsal['id']}-{first['id']}") == 1
    w.stream(twin_id, "twin_rehearse", {"goal": GOAL})
    assert raw_copies(daemon, f"{rehearsal['id']}-{first['id']}") == 0
    assert len(listed(client, space_id)) == 3


# --- the routes, erasing, the bundle, the cap -------------------------------------------------------------


def drafted(**changes: Any) -> Drafted:
    base: dict[str, Any] = {
        "engine": "scripted",
        "model": "scripted",
        "kind": "reply",
        "channel": "gmail",
        "bar": 80,
        "with_": "Lumen Vale",
        "draft": "Hi Lumen, sounds good.",
        "decision": "waits",
        "reason": "below_bar",
        "confidence": 70,
        "risks": [],
        "system": "You write as Alex.",
        "user": "The goal: say yes\nYou write to: Lumen Vale\n\nHi Alex, are you in?",
        "mine": "say yes",
        "thread": "Hi Alex, are you in?",
        "theirs": ["Hi Alex, are you in?"],
        "people": ["lumen@vale.example"],
        "to": "lumen@vale.example",
        "their_last": "Hi Alex, are you in?",
        "nevers": [],
        "names": ["Lumen Vale", "Alex"],
    }
    return Drafted(**{**base, **changes})


def a_project(client: TestClient) -> str:
    return str(client.post(ROUTES["spaces"], json={"name": "Partnerships"}).json()["id"])


def test_one_example_is_read_and_deleted_and_unknown_ones_are_refused(
    daemon: Daemon, client: TestClient
) -> None:
    space_id = a_project(client)
    examples.held(daemon, space_id, "mission", "dr_1", drafted())
    ex_id = examples.judged(daemon, "dr_1", "yes", "Hi Lumen, sounds good.")
    assert ex_id is not None and ex_id == examples.example_id("dr_1")
    assert examples.judged(daemon, "dr_unknown", "yes") is None  # held by an older build: nothing kept
    full = one(client, space_id, ex_id)
    assert full["context"]["system"] == "You write as Person B."
    one(client, space_id, "ex_000000000000", status=404)
    one(client, a_project(client), ex_id, status=404)  # another project's example is not there
    listed(client, "spc_nothere", status=404)

    r = client.delete(ROUTES["space_example"].format(id=space_id, ex_id=ex_id))
    assert r.status_code == 200 and r.json() == {"id": ex_id, "deleted": True}
    assert listed(client, space_id) == []
    assert client.delete(ROUTES["space_example"].format(id=space_id, ex_id=ex_id)).status_code == 404


def test_erasing_the_project_erases_its_examples_and_raw_copies(daemon: Daemon, client: TestClient) -> None:
    space_id = a_project(client)
    examples.held(daemon, space_id, "mission", "dr_1", drafted())
    examples.held(daemon, space_id, "mission", "dr_2", drafted())
    examples.judged(daemon, "dr_1", "no")
    assert client.delete(ROUTES["space"].format(id=space_id)).status_code == 200
    for table in ("examples", "example_drafts"):
        assert daemon.store.query(f"SELECT COUNT(*) FROM {table}")[0][0] == 0, table


def test_the_bundle_carries_the_judged_examples_and_never_a_raw_copy(
    daemon: Daemon, client: TestClient
) -> None:
    space_id = a_project(client)
    examples.held(daemon, space_id, "mission", "dr_1", drafted())
    examples.held(daemon, space_id, "mission", "dr_2", drafted())
    examples.judged(daemon, "dr_1", "yes")
    with daemon.store.tx() as db:
        made = export.bundle(db)
    (carried,) = made["data"]["examples"]
    assert carried["verdict"] == "yes" and "lumen@vale.example" not in json.dumps(carried)
    assert "example_drafts" not in made["data"]
    assert any(left["what"] == "the table example_drafts" for left in made["manifest"]["left_out"])


def test_only_the_newest_examples_of_a_project_are_kept(
    daemon: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(examples, "EXAMPLES_MAX", 2)
    space_id = a_project(client)
    for n in range(3):
        examples.held(daemon, space_id, "mission", f"dr_{n}", drafted())
        examples.judged(daemon, f"dr_{n}", "yes")
    kept = {e["id"] for e in listed(client, space_id)}
    assert kept == {examples.example_id("dr_1"), examples.example_id("dr_2")}


def test_a_raw_copy_nobody_judged_goes_after_its_days(daemon: Daemon, client: TestClient) -> None:
    space_id = a_project(client)
    examples.held(daemon, space_id, "mission", "dr_old", drafted())
    daemon.store.run("UPDATE example_drafts SET created = '2020-01-01T00:00:00Z'")
    examples.held(daemon, space_id, "mission", "dr_new", drafted())
    assert raw_copies(daemon, "dr_old") == 0 and raw_copies(daemon, "dr_new") == 1


def test_a_database_from_before_examples_opens_and_keeps_its_rows(tmp_path: Path) -> None:
    path = tmp_path / "athena.db"
    old = sqlite3.connect(path)
    old.execute(
        "CREATE TABLE spaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, brief TEXT NOT NULL,"
        " apps TEXT NOT NULL, hue INTEGER NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL)"
    )
    old.execute("INSERT INTO spaces VALUES ('spc_old', 'Old', '', '[]', 1, 'x', 'x')")
    old.commit()
    old.close()
    store = Store(path)
    try:
        assert store.query("SELECT name FROM spaces")[0]["name"] == "Old"
        assert store.query("SELECT COUNT(*) FROM examples")[0][0] == 0
        assert store.query("SELECT COUNT(*) FROM example_drafts")[0][0] == 0
    finally:
        store.close()


def test_the_example_caps_and_routes_are_the_contracts() -> None:
    assert examples.EXAMPLES_MAX == contracts.EXAMPLES_MAX
    assert ROUTES["space_examples"] == "/spaces/{id}/examples"
