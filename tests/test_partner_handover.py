"""A task handed over from the talk outside any project (ADR NEXT-pa): the card, its one turn in the project,
and what core hears of how it ended. And `begin`, which shows a button and does nothing else."""

from __future__ import annotations

import contextlib
import json
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import receipts, taint, turn
from athena.app import Daemon
from athena.contracts import BEGIN_TEXT_MAX, HAND_TASK_MAX, Card, Turn
from athena.engine import EngineError, ToolCall
from athena.errors import ApiError
from athena.gate import Gate
from athena.memory import Source
from athena.operations import NOT_RUN, checkers
from athena.partner import handover, sight
from crash_kit import Crash, die, dies_before_the_receipt, reopen, unsettled
from partner_kit import Round, Script, project, say

TASK = "Draw the new map.\nIt is done when the coast is right."


def signs(daemon: Daemon) -> Daemon:
    daemon.gate.set_executor(lambda card: turn.execute(daemon, card))
    return daemon


@pytest.fixture
def signing(daemon: Daemon) -> Daemon:
    daemon.gate.start(checkers(daemon))  # as the app starts
    return signs(daemon)


class Held(Script):
    """An engine that waits, before its first word, until the test lets it go."""

    def __init__(self, *rounds: Any) -> None:
        super().__init__(*rounds)
        self.began, self.go = threading.Event(), threading.Event()

    def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
        self.began.set()
        assert self.go.wait(20), "the test never let the turn go on"
        yield from super().complete(messages, tools)


def runs_on(monkeypatch: pytest.MonkeyPatch, engine: Any) -> Any:
    """Each project's own engine is this one."""
    monkeypatch.setattr(handover, "_engine", lambda *_: engine)
    return engine


def ask(daemon: Daemon, *, read: str | None = None, **args: Any) -> Any:
    """`hand_over` (or `name`) called in a turn of hers that runs now, and had read `read`."""
    name = args.pop("name", "hand_over")
    with taint.turn() as held:
        held.serves("turn_0000000000h1")
        if read is not None:
            held.read(read)
        source = Source(turn_id="turn_0000000000h1")
        return turn.dispatch(daemon, "", ToolCall("c1", name, args), source=source)


def filed(daemon: Daemon, name: str = "Relay", task: str = TASK) -> Card:
    card: Card = ask(daemon, project=name, task=task).card
    return card


def until(done: Callable[[], Any], what: str) -> Any:
    end = time.monotonic() + 20
    while time.monotonic() < end:
        if found := done():
            return found
        time.sleep(0.005)
    raise AssertionError(f"never: {what}")


def running() -> bool:
    """Whether the thread of a driven turn is still there."""
    return any(t.name == "athena-turn" for t in threading.enumerate())


def heard(daemon: Daemon) -> list[Turn]:
    """Her turns in core that say how a handed task ended."""
    return [t for t in daemon.conversation.list("") if any(p["kind"] == "handed" for p in t.get("parts", []))]


def told(daemon: Daemon) -> Turn:
    """The one telling, once it is there and the project's turn is over."""
    until(lambda: heard(daemon) and not running(), "core heard how the task ended")
    [only] = heard(daemon)
    return only


def handed(daemon: Daemon) -> list[Any]:
    """The rows of the tasks handed over since the app started."""
    return daemon.store.query("SELECT * FROM settings WHERE key LIKE 'partner_handed:%'")


def owed(daemon: Daemon) -> list[Any]:
    """Those whose end core has not heard."""
    return [r for r in handed(daemon) if not json.loads(r["value"])["told"]]


# --- the card -------------------------------------------------------------------------------------------


def test_handing_over_files_a_card_and_starts_nothing(signing: Daemon) -> None:
    space = project(signing, "Relay")
    long = "Draw the coast. " * 60
    done = ask(signing, project="rel", task=f"  {long} ")
    [card] = signing.gate.list("waiting")
    assert done.card == card and done.read is None and not done.refused
    assert (card["space_id"], card["action"]) == ("", "hand_over")
    assert card["args"] == {"space_id": space, "name": "Relay", "task": long.strip()}
    assert card["label"].startswith("Hand this to Relay: Draw the coast.") and len(card["label"]) < 260
    assert [e["type"] for e in done.events] == ["tool", "card"]
    assert signing.conversation.list(space) == [] and owed(signing) == []


def test_what_cannot_be_handed_over_files_nothing(signing: Daemon) -> None:
    project(signing, "Relay")
    shut = project(signing, "Kiln")
    sight.switch(signing, shut, False)
    for args in (
        {"project": "Kiln", "task": TASK},
        {"project": shut, "task": TASK},
        {"project": "Nowhere", "task": TASK},
        {"project": "Relay", "task": "  "},
        {"project": "Relay", "task": "x" * (HAND_TASK_MAX + 1)},
        {"project": "Relay"},
        {"task": TASK},
    ):
        assert ask(signing, **args).refused, args
    assert signing.gate.list() == []
    assert not ask(signing, project="Relay", task="x" * HAND_TASK_MAX).refused


@pytest.mark.parametrize("looks_first", [True, False])
def test_what_the_talk_had_read_goes_with_the_task(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch, looks_first: bool
) -> None:
    """She reads Relay's conversation, then hands over the fix: the card says what was read, and the
    project's turn has read it too, so what it would remember waits for the person. A task from a talk that
    read nothing leaves it free."""
    space = project(signing, "Relay")
    say(signing, Script("The coast is wrong."), "How is the map?", space)
    look = ToolCall("c1", "look_into", {"project": "Relay", "at": "talk"})
    hand = ToolCall("c2", "hand_over", {"project": "Relay", "task": TASK})
    calls: list[Round] = [[look], [hand]] if looks_first else [[hand]]
    say(signing, Script(*calls, "Sign it and I start."), "Get the map fixed.")
    [card] = signing.gate.list("waiting")
    assert card["args"] == {"space_id": space, "name": "Relay", "task": TASK} | (
        {"read": "Relay's conversation"} if looks_first else {}
    )

    fact = "The coast runs north"
    runs_on(monkeypatch, Script([ToolCall("r1", "remember", {"text": fact})], "Done."))
    signing.gate.resolve(card["id"], "approve")
    end = told(signing)
    waits = signing.gate.list("waiting")
    kept = [r["line"] for r in signing.memory.kept(space)]
    if looks_first:
        assert [(c["space_id"], c["action"], c["args"]["read"]) for c in waits] == [
            (space, "remember", "Relay's conversation")
        ]
        assert kept == []
        assert end["parts"][0]["line_code"] == {
            "code": "partner.hand.waits",
            "values": {"name": "Relay", "n": 1},
        }
    else:
        assert waits == [] and kept == [fact]
        assert end["parts"][0]["line_code"]["code"] == "partner.hand.done"


def test_a_lease_that_outlived_its_turn_hands_nothing_over(signing: Daemon) -> None:
    """What that turn had read is out of sight, and nobody is talking with her any more."""
    project(signing, "Relay")
    call = ToolCall("c1", "hand_over", {"project": "Relay", "task": TASK})
    done = turn.dispatch(signing, "", call, source=Source(turn_id="turn_0000000000h9"))
    assert done.refused and done.card is None and signing.gate.list("waiting") == []


# --- the signature --------------------------------------------------------------------------------------


def test_a_signed_task_runs_in_the_project_and_core_hears_it_ended(
    signing: Daemon, client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(signing, "Relay", brief="Maps of the north")
    seen: list[dict[str, Any]] = []
    signing.events.listen(seen.append)  # type: ignore[arg-type]
    engine = runs_on(monkeypatch, Script("SECRET: the coast is drawn."))
    say(signing, Script("I would hand it to Relay."), "Who draws the map?")
    before = signing.conversation.list("")
    card = signing.gate.resolve(filed(signing)["id"], "approve")
    assert (card["state"], card["outcome"]) == ("approved", "Handed to Relay. It is being worked on there.")
    end = told(signing)

    asked, reply = signing.conversation.list(space)
    assert (asked["role"], asked["text"]) == ("person", TASK)
    assert signing.conversation.persons(space) == ([], [TASK])  # told apart from what they typed
    assert reply["text"] == "SECRET: the coast is drawn."
    assert "Maps of the north" in engine.system()  # under that project's brief, not core's words
    assert "Who draws the map?" not in json.dumps(engine.sent)
    assert (end["role"], end["text"]) == ("athena", "Relay finished what you handed over.")
    [part] = end["parts"]
    assert part == {
        "kind": "handed",
        "line": end["text"],
        "line_code": {"code": "partner.hand.done", "values": {"name": "Relay"}},
        "space_id": space,
        "ok": True,
    }
    assert "SECRET" not in json.dumps(signing.conversation.list(""))
    assert signing.conversation.list("") == [*before, end]
    assert [e for e in seen if e["type"] == "partner"] == [
        {"type": "partner", "space_id": "", "turn_id": end["id"]}
    ]
    assert owed(signing) == [] and signing.turns.running(reply["id"]) is None
    rows = signing.store.query("SELECT space_id, action FROM receipts WHERE card_id = ?", (card["id"],))
    assert [tuple(r) for r in rows] == [("", "hand_over")]


def test_what_still_waits_there_is_said_by_its_number(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(signing, "Relay")
    fact = signing.memory.write_fact(space, "The coast is long")
    calls = [ToolCall("f1", "forget", {"id": fact["id"]})]
    runs_on(monkeypatch, Script([*calls], "Sign that, please."))
    signing.gate.file(space, "add_app", {}, "Another card, not of this turn")
    signing.gate.resolve(filed(signing)["id"], "approve")
    end = told(signing)
    assert end["parts"][0]["line_code"] == {
        "code": "partner.hand.waits",
        "values": {"name": "Relay", "n": 1},
    }
    assert end["parts"][0]["ok"] is True


@pytest.mark.parametrize(
    "ends",
    [
        EngineError("SECRET: the key was refused"),
        RuntimeError("SECRET: a fault of ours"),
        SystemExit("SECRET: the thread died"),
    ],
)
@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_a_turn_that_fails_is_heard_without_its_words(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch, ends: BaseException
) -> None:
    project(signing, "Relay")

    class Fails(Script):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            raise ends
            yield

    runs_on(monkeypatch, Fails())
    signing.gate.resolve(filed(signing)["id"], "approve")
    end = told(signing)
    assert end["text"] == "Relay stopped before it finished what you handed over. Open it to see why."
    assert end["parts"][0]["ok"] is False
    assert "SECRET" not in json.dumps(signing.conversation.list(""))
    assert owed(signing) == []


def test_a_task_the_person_stops_is_heard_as_stopped(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    project(signing, "Relay")
    engine = runs_on(monkeypatch, Held("Half of it, and more."))
    signing.gate.resolve(filed(signing)["id"], "approve")
    assert engine.began.wait(20)
    [row] = owed(signing)
    assert signing.turns.stop(row["key"].removeprefix("partner_handed:"))
    engine.go.set()
    assert told(signing)["parts"][0]["ok"] is False


def test_the_project_runs_on_its_own_engine(signing: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(signing, "Relay")
    asked: list[Any] = []

    def chosen(_daemon: Any, _keys: Any, **options: Any) -> Any:
        asked.append(options["space_id"])
        return Script("Done.")

    monkeypatch.setattr("athena.engine.for_daemon", chosen)
    signing.gate.resolve(filed(signing)["id"], "approve")
    told(signing)
    assert asked == [space]

    def none(*_: Any, **__: Any) -> Any:
        raise EngineError("There is no key for it.")

    monkeypatch.setattr("athena.engine.for_daemon", none)
    card = filed(signing)
    with pytest.raises(ApiError, match="There is no key"):
        signing.gate.resolve(card["id"], "approve")
    assert signing.gate.get(card["id"])["state"] == "waiting" and len(heard(signing)) == 1


# --- once, or not at all --------------------------------------------------------------------------------


def test_two_signatures_at_once_start_one_turn(signing: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(signing, "Relay")
    engine = runs_on(monkeypatch, Held("Done."))
    card = filed(signing)
    together = threading.Barrier(6)

    def sign() -> None:
        together.wait()
        with contextlib.suppress(ApiError):
            signing.gate.resolve(card["id"], "approve")

    hands = [threading.Thread(target=sign) for _ in range(6)]
    for h in hands:
        h.start()
    for h in hands:
        h.join()
    engine.go.set()
    told(signing)
    assert [t["role"] for t in signing.conversation.list(space)] == ["person", "athena"]
    assert len(engine.sent) == 1 and signing.gate.get(card["id"])["state"] == "approved"


def test_two_tasks_signed_at_once_for_one_project_start_one(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(signing, "Relay")
    engine = Held("Done.")
    both = threading.Barrier(2)

    def slow(*_: Any) -> Any:
        """The project was found free: time for the other signature to find it free too, if it may."""
        with contextlib.suppress(threading.BrokenBarrierError):
            both.wait(0.5)
        return engine

    monkeypatch.setattr(handover, "_engine", slow)
    cards = [filed(signing, task=f"Task {n}") for n in range(2)]
    refused: list[ApiError] = []

    def sign(card: Card) -> None:
        try:
            signing.gate.resolve(card["id"], "approve")
        except ApiError as e:
            refused.append(e)

    hands = [threading.Thread(target=sign, args=(c,)) for c in cards]
    for h in hands:
        h.start()
    for h in hands:
        h.join()
    engine.go.set()
    told(signing)
    assert [e.error for e in refused] == ["space_busy"]
    assert len(signing.gate.list("waiting")) == 1
    assert len(signing.conversation.list(space)) == 2


def test_a_busy_project_returns_the_card_to_waiting(signing: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space = project(signing, "Relay")
    runs_on(monkeypatch, Script("Done."))
    card = filed(signing)
    for held in (signing.busy.chat, signing.busy.closing):  # the person's own talk there; an erase
        with held(space), pytest.raises(ApiError) as said:
            signing.gate.resolve(card["id"], "approve")
        assert said.value.error == "space_busy"
        assert said.value.reason == "Relay is busy with another talk now. Sign again once it is done."
        assert signing.gate.get(card["id"])["state"] == "waiting"
    assert signing.conversation.list(space) == [] and owed(signing) == []
    signing.gate.resolve(card["id"], "approve")  # free again: the same card runs
    assert told(signing)["parts"][0]["ok"] is True


@pytest.mark.parametrize("how", ["switch", "local", "closed", "erased"])
def test_a_project_closed_since_the_card_was_filed_gets_nothing(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch, how: str
) -> None:
    space = project(signing, "Relay")
    engine = runs_on(monkeypatch, Script("Done."))
    card = filed(signing)
    if how == "switch":
        sight.switch(signing, space, False)
    elif how == "local":
        signing.settings.set_engine("claude_api")
        signing.spaces.set_engine(space, "local")
    elif how == "closed":
        signing.spaces.set_phase(space, "delivered")
        signing.spaces.set_phase(space, "closed")
    else:  # its card in core may go with the project; signing the one the window still shows does nothing
        signing.spaces.erase(space)
        with pytest.raises(ApiError):
            handover.sign(signing, card)
        assert signing.conversation.list(space) == [] and engine.sent == []
        return
    with pytest.raises(ApiError, match="Relay is closed to this conversation, so nothing was handed over"):
        signing.gate.resolve(card["id"], "approve")
    assert signing.gate.get(card["id"])["state"] == "waiting"
    assert signing.conversation.list(space) == [] and engine.sent == [] and heard(signing) == []


def test_a_turn_that_cannot_be_driven_leaves_nothing(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(signing, "Relay")
    runs_on(monkeypatch, Script("Done."))
    card = filed(signing)

    def full(*_: Any) -> Any:
        raise RuntimeError("can't start new thread")

    with monkeypatch.context() as m:
        m.setattr(type(signing.turns), "drive", full)
        with pytest.raises(ApiError):
            signing.gate.resolve(card["id"], "approve")
    assert signing.gate.get(card["id"])["state"] == "waiting"
    assert signing.conversation.list(space) == [] and owed(signing) == []
    assert not signing.busy.any_running() and heard(signing) == []


def test_what_the_projects_turn_does_is_not_told_as_the_cards_doing(
    signing: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A write in the project's turn keeps a receipt of its own: inside the signature's it would be lost."""
    space = project(signing, "Relay")

    class Writes(Script):
        def complete(self, messages: Any, tools: Any) -> Iterator[Any]:
            receipts.outbound(
                signing.receipts,
                actor="athena",
                action="page_write",
                target="a page",
                summary="Wrote",
                outcome="ok",
            )
            yield from super().complete(messages, tools)

    runs_on(monkeypatch, Writes([ToolCall("r1", "remember", {"text": "The coast is long"})], "Kept."))
    card = signing.gate.resolve(filed(signing)["id"], "approve")
    told(signing)
    assert [r["line"] for r in signing.memory.kept(space)] == ["The coast is long"]
    assert signing.memory.kept("") == []
    rows = signing.store.query("SELECT action, target, card_id FROM receipts WHERE action != 'remember'")
    kept = sorted((r["action"], r["target"], r["card_id"]) for r in rows)
    assert kept == [
        ("hand_over", "", card["id"]),
        ("page_write", "a page", None),
        ("page_write", "a page", None),
    ]


# --- the app closes in the middle ----------------------------------------------------------------------


@pytest.fixture
def opened(tmp_path: Path) -> Iterator[list[Daemon]]:
    """A daemon on a folder; what a test opens after it is closed at the end too."""
    out = [signs(Daemon.open(tmp_path / "data"))]
    yield out
    for d in out:
        with contextlib.suppress(BaseException):  # a dead one's connection is gone already
            d.store.close()


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_a_crash_before_the_turn_began_gives_the_card_back(
    opened: list[Daemon], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = opened[0]
    space = project(first, "Relay")
    runs_on(monkeypatch, Script("Done."))
    card = filed(first)
    with monkeypatch.context() as m:
        m.setattr(type(first.turns), "drive", lambda *_: die(first, "before the turn ran"))
        with pytest.raises(Crash):
            first.gate.resolve(card["id"], "approve")
    again = signs(reopen(first, tmp_path / "data"))
    opened.append(again)
    back = again.gate.get(card["id"])
    [receipt] = again.store.query("SELECT outcome, reason FROM receipts WHERE card_id = ?", (card["id"],))
    assert (back["state"], receipt["outcome"], receipt["reason"]) == ("waiting", "failed", NOT_RUN)
    assert unsettled(again) == [] and again.conversation.list(space) == []
    assert heard(again) == [] and handed(again) == []  # it never began, so nothing ended
    assert handover.recover(again) == 0  # the start took the row away
    again.gate.resolve(card["id"], "approve")
    assert told(again)["parts"][0]["ok"] is True
    assert len(again.conversation.list(space)) == 2


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_a_crash_after_the_turn_began_is_never_begun_again(
    opened: list[Daemon], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = opened[0]
    space = project(first, "Relay")
    engine = runs_on(monkeypatch, Held("Done."))
    card = filed(first)
    dying = Gate._close
    dies_before_the_receipt(monkeypatch, first)
    closes = Gate._close

    def after_it_began(self: Gate, *args: Any, **kwargs: Any) -> Card:
        assert engine.began.wait(20)  # the person's turn is in the project
        return closes(self, *args, **kwargs)

    monkeypatch.setattr(Gate, "_close", after_it_began)
    with pytest.raises(Crash):
        first.gate.resolve(card["id"], "approve")
    engine.go.set()
    until(lambda: not running(), "the dead daemon's thread ended")
    monkeypatch.setattr(Gate, "_close", dying)

    again = signs(reopen(first, tmp_path / "data"))
    opened.append(again)
    done = again.gate.get(card["id"])
    assert (done["state"], done["outcome"]) == ("approved", "Handed to Relay. It is being worked on there.")
    assert unsettled(again) == []
    asked, reply = again.conversation.list(space)
    assert asked["text"] == TASK and "stopped" in reply
    assert told(again)["parts"][0]["line_code"]["code"] == "partner.hand.stopped"
    assert len(engine.sent) <= 1


@pytest.mark.filterwarnings("ignore::pytest.PytestUnhandledThreadExceptionWarning")
def test_core_hears_once_of_a_task_the_app_closed_on(
    opened: list[Daemon], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The card was signed and done with; the app closes while the project's turn runs, and opens twice."""
    first = opened[0]
    space = project(first, "Relay")
    engine = runs_on(monkeypatch, Held("Done."))
    card = first.gate.resolve(filed(first)["id"], "approve")
    assert card["state"] == "approved" and engine.began.wait(20)
    with contextlib.suppress(Crash):
        die(first, "while the project's turn ran")
    engine.go.set()
    until(lambda: not running(), "the dead daemon's thread ended")

    daemon = first
    for _start in range(2):
        daemon = signs(reopen(daemon, tmp_path / "data"))
        opened.append(daemon)
        [end] = heard(daemon)  # told as it opened, and by the second start no more
        assert end["text"] == "Relay stopped before it finished what you handed over. Open it to see why."
        assert (end["parts"][0]["space_id"], end["parts"][0]["ok"]) == (space, False)
        assert handed(daemon) == []
        asked, reply = daemon.conversation.list(space)
        assert asked["text"] == TASK and "stopped" in reply
        assert daemon.gate.get(card["id"])["state"] == "approved"


def test_nothing_is_told_of_a_project_that_is_gone(
    opened: list[Daemon], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = opened[0]
    space = project(first, "Relay")
    runs_on(monkeypatch, Script("Done."))
    first.gate.resolve(filed(first)["id"], "approve")
    told(first)
    first.spaces.erase(space)
    assert heard(first) == []  # what core said of it went with it
    row = {"space_id": space, "card_id": "card_gone", "after": 0, "told": False}
    first.settings.set("partner_handed:turn_gone", json.dumps(row))  # one it had not told yet
    again = reopen(first, tmp_path / "data")
    opened.append(again)
    assert heard(again) == [] and handed(again) == []


def test_the_same_task_twice_is_never_taken_for_one(signing: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    """Both signed in one second, with one wording: the second did not run because the first one did."""
    space = project(signing, "Relay")
    engine = runs_on(monkeypatch, Held("Done."))
    first, second = filed(signing), filed(signing)
    signing.gate.resolve(first["id"], "approve")
    assert engine.began.wait(20)
    with pytest.raises(ApiError):
        signing.gate.resolve(second["id"], "approve")
    assert signing.gate.get(second["id"])["state"] == "waiting"
    assert handover.signed(signing, first) == "Handed to Relay. It is being worked on there."
    assert handover.signed(signing, second) is None
    engine.go.set()
    told(signing)
    assert handover.signed(signing, first) is not None  # it ended before its card did: still told apart
    signing.store.run("UPDATE turns SET picked = 0 WHERE space_id = ?", (space,))
    assert handover.signed(signing, first) is None  # the person typed those words there themselves


# --- something new -------------------------------------------------------------------------------------


@pytest.mark.parametrize("what", ["page", "project"])
def test_begin_shows_a_button_and_starts_nothing(signing: Daemon, what: str) -> None:
    before = list(signing.store.db.iterdump())
    done = ask(signing, name="begin", what=what, text=" Plan the\nboat trip ")
    assert done.events == [{"type": "begin", "what": what, "text": "Plan the boat trip"}]
    assert (done.read, done.card, done.refused) == (None, None, False)
    assert "Nothing has started" in done.result
    assert list(signing.store.db.iterdump()) == before
    after = ask(signing, name="begin", read="the page on maps.example", what=what, text="Plan it")
    assert after.events and after.read is None


def test_begin_says_what_was_wrong_and_shows_no_button(signing: Daemon) -> None:
    for args in (
        {"what": "folder", "text": "Plan it"},
        {"what": "page", "text": "  "},
        {"what": "page", "text": "x" * (BEGIN_TEXT_MAX + 1)},
        {"what": "page"},
    ):
        done = ask(signing, name="begin", **args)
        assert done.refused and done.events == [], args
    assert ask(signing, name="begin", what="page", text="x" * BEGIN_TEXT_MAX).events
