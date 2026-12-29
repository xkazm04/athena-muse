"""Drawing beyond one wide picture (ADR 0192): tall ones, one begun from an earlier one, a round side by
side, and a Stop. Codex is a program on this computer that leaves its picture where the real one does; no
real `codex` is run."""

from __future__ import annotations

import json
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import closing
from pathlib import Path
from typing import Any

import pytest

from athena import pictures
from athena.app import Daemon
from athena.contracts import MAKING_WHO_MAX, MAKING_WORDS_MAX, PictureRef
from athena.engine import EngineError, Usage
from athena.engine.cli import CallLimits, Stop, call_limits
from athena.engine.codex import Given, draw_system
from athena.pictures.rounds import side_by_side
from athena.usage.params import Params
from pictures_kit import FIXTURES, TALL, WIDE, codex, everything


@pytest.fixture
def space(disk: Daemon) -> str:
    Params(disk.settings).set("pictures_generator", "codex")
    return str(disk.spaces.create({"name": "Her"})["id"])


@pytest.fixture
def runs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Where the runs' own folders lie, and Codex's folder with a picture of the person's own in it."""
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / "codex"))
    mine = tmp_path / "codex" / "generated_images" / "mine"
    mine.mkdir(parents=True)
    (mine / "call_0.png").write_bytes(WIDE)
    (tmp_path / "runs").mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path / "runs"))
    return tmp_path / "runs"


@pytest.fixture
def home(tmp_path: Path, runs: Path) -> Path:
    return tmp_path / "codex"


def installed(monkeypatch: pytest.MonkeyPatch, engine: Any) -> None:
    monkeypatch.setattr(pictures.engine_mod, "one_of", lambda *_: engine)
    monkeypatch.setattr(pictures.engine_mod, "why_not", lambda *_: None)


def id_of(ref: PictureRef) -> str:
    return ref["src"].rsplit("/", 1)[1]


def earlier(disk: Daemon, space: str, data: bytes = TALL) -> str:
    kept = pictures.keep(disk, space, data, {"alt": "Her", "origin": "generated", "prompt": "her"})
    assert kept is not None
    return id_of(kept)


class Asked:
    """Codex, by what it is asked."""

    id = "codex"
    model = "gpt"
    cost_estimated = False

    def __init__(self) -> None:
        self.calls: list[tuple[tuple[Any, ...], dict[str, Any]]] = []

    def draw(self, *words: Any, **how: Any) -> Iterator[object]:
        self.calls.append((words, how))
        yield pictures.png(4, 6, bytes([len(self.calls), 0, 0]), "drawn")
        yield Usage(10, 5)


# --- what is asked ---------------------------------------------------------------------------------------


def test_what_drew_before_is_asked_for_as_before(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = Asked()
    installed(monkeypatch, made)
    pictures.draw_one(disk, space, "a  small shed", alt="A shed", surface="design")
    assert made.calls == [(("a small shed",), {})]


def test_a_wide_drawing_hands_codex_what_it_did_before(tmp_path: Path, runs: Path) -> None:
    """The call as it was written down from the code before this change (tests/fixtures)."""
    before = json.loads((FIXTURES / "engine_codex_draw_call.json").read_text(encoding="utf-8"))
    engine, seen = codex(tmp_path / "program"), {}

    def stream(call: Any) -> Iterator[str]:
        seen["argv"] = ["codex", *call.argv[1:]]
        seen["stdin"] = call.stdin
        seen["files"] = sorted(p.name for p in call.cwd.iterdir())
        seen["system"] = (call.cwd / "system.md").read_text(encoding="utf-8")
        yield '{"type":"turn.completed","usage":{}}'

    engine._streamer = stream
    with pytest.raises(EngineError, match="without a picture"):
        list(engine.draw("A small shed at dusk"))
    assert seen == before


def test_a_tall_one_and_one_begun_from_an_earlier_one_say_so(tmp_path: Path, runs: Path) -> None:
    engine, calls = codex(tmp_path / "program"), []

    def stream(call: Any) -> Iterator[str]:
        there = {p.name: p.read_bytes() for p in call.cwd.iterdir()}
        calls.append((call.argv, call.stdin, there["system.md"].decode(), there.get("given.webp")))
        yield '{"type":"turn.completed","usage":{}}'

    engine._streamer = stream
    for like in (None, Given(b"RIFF....WEBP", "image/webp")):
        with pytest.raises(EngineError):
            list(engine.draw("Eyes closed", shape="tall", like=like))
    (new, words, system, none), (argv, change, told, given) = calls
    assert "higher than it is wide" in system and "wider" not in system and none is None and "-i" not in new
    assert words == "The picture: Eyes closed" and change == "What is to be different: Eyes closed"
    # `-i` takes several files, so another option has to follow it, never the `-` that means stdin
    assert argv[1:4] == ["exec", "-i", "given.webp"] and argv[4].startswith("--") and argv[-1] == "-"
    assert given == b"RIFF....WEBP" and "the same face" in told and "higher than it is wide" in told
    for said in (system, told):  # whatever is drawn
        assert "no real person" in said and "no known character" in said and "no writing" in said
    assert not set("".join(argv[1:4])) & set(' "&|<>^%!()')  # nothing cmd.exe would read otherwise
    assert everything(runs) == []


def test_the_shape_comes_from_the_argument() -> None:
    assert "wider than it is high" in draw_system("wide") and "wider" in draw_system("wide", given=True)
    assert "wider" not in draw_system("tall") + draw_system("tall", given=True)


# --- one picture -----------------------------------------------------------------------------------------


def test_a_picture_is_begun_from_one_kept_in_the_project_and_from_no_other(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = Asked()
    installed(monkeypatch, made)
    first = earlier(disk, space)
    kept = pictures.draw_one(disk, space, "Eyes closed", shape="tall", like=first)
    assert made.calls == [(("Eyes closed",), {"shape": "tall", "like": Given(TALL, "image/png")})]
    assert (kept["width"], kept["height"], kept["prompt"]) == (4, 6, "Eyes closed")
    assert pictures.began_from(disk, space, id_of(kept)) == first
    assert pictures.began_from(disk, space, first) is None
    assert (
        "like" not in kept and pictures.picture(disk, space, id_of(kept)) == kept
    )  # not in the contract yet
    other = str(disk.spaces.create({"name": "Another"})["id"])
    for where, like in ((other, first), (space, "pic_0000000000000000"), (space, "../../athena.db")):
        with pytest.raises(pictures.CannotDraw) as e:
            pictures.draw_one(disk, where, "Eyes closed", like=like)
        assert e.value.said.code["code"] == "pictures.unknown"
    assert len(made.calls) == 1


def test_the_words_of_an_athena_have_a_limit_of_their_own(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = Asked()
    installed(monkeypatch, made)
    pictures.draw_one(disk, space, "x" * 9_000)
    pictures.draw_one(disk, space, "x" * 9_000, prompt_max=pictures.PROMPT_MAX_MAKING)
    assert [len(words) for (words,), _ in made.calls] == [pictures.PROMPT_MAX, pictures.PROMPT_MAX_MAKING]
    longest = 2_176 + MAKING_WHO_MAX + MAKING_WORDS_MAX  # words.js at its longest, and all a person may add
    assert pictures.PROMPT_MAX == 1_200 and longest < pictures.PROMPT_MAX_MAKING


# --- a Stop, a failure -----------------------------------------------------------------------------------


def until(true: Callable[[], bool], seconds: float = 10) -> None:
    end = time.monotonic() + seconds
    while not true():
        assert time.monotonic() < end, "it never came"
        time.sleep(0.01)


def test_a_stopped_drawing_leaves_no_picture_no_process_and_not_what_it_was_given(
    disk: Daemon, space: str, tmp_path: Path, runs: Path, home: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    installed(monkeypatch, codex(tmp_path / "program", forever=True))
    first, before, ticks = earlier(disk, space), everything(home), tmp_path / "program" / "ticks"
    stop, seen = Stop(), []

    def press() -> None:
        until(ticks.exists)  # it has drawn, and goes on
        seen.extend(everything(runs))
        stop.set()

    presser = threading.Thread(target=press)
    presser.start()
    with call_limits(CallLimits(cancel=stop)), pytest.raises(pictures.CannotDraw) as e:
        pictures.draw_one(disk, space, "Eyes closed", shape="tall", like=first)
    presser.join()
    assert any(name.endswith("given.png") for name in seen) and everything(runs) == []
    assert everything(home) == before
    after = ticks.stat().st_size
    time.sleep(0.2)
    assert ticks.stat().st_size == after  # nothing goes on
    assert e.value.stopped and not e.value.stands and e.value.said.code["code"] == "pictures.generate.stopped"
    kept = pictures.kept.kept_at(disk, space)
    assert kept is not None and everything(kept) == [first, f"{first}.json"]


@pytest.mark.parametrize(
    ("says", "forever", "why"),
    [
        (
            '{"type":"turn.failed","error":{"message":"The limit of your plan is reached"}}',
            False,
            "of your plan",
        ),
        (
            '{"type":"item.started","item":{"id":"i","type":"command_execution"}}',
            True,
            "tried to run a command",
        ),
        ('{"type":"item.started","item":{"id":"i","type":"web_search"}}', True, "tried to search the web"),
    ],
    ids=["failed", "a command", "a search"],
)
def test_a_failed_and_a_refused_drawing_say_why_and_leave_nothing(
    disk: Daemon,
    space: str,
    tmp_path: Path,
    runs: Path,
    home: Path,
    monkeypatch: pytest.MonkeyPatch,
    says: str,
    forever: bool,
    why: str,
) -> None:
    """It had drawn already, and one that reached for another tool would have gone on."""
    installed(monkeypatch, codex(tmp_path / "program", says=says, forever=forever))
    first, before, ticks = earlier(disk, space), everything(home), tmp_path / "program" / "ticks"
    with pytest.raises(pictures.CannotDraw) as e:
        pictures.draw_one(disk, space, "Eyes closed", like=first)
    assert why in str(e.value) and not e.value.stopped
    assert everything(runs) == [] and everything(home) == before
    then = ticks.stat().st_size if ticks.exists() else 0
    time.sleep(0.1)
    assert (ticks.stat().st_size if ticks.exists() else 0) == then
    kept = pictures.kept.kept_at(disk, space)
    assert kept is not None and everything(kept) == [first, f"{first}.json"]


def test_a_given_picture_the_ended_program_still_holds_for_a_moment_goes_too(
    tmp_path: Path, runs: Path
) -> None:
    """Windows lets go of an ended program's files a little late, and refuses to remove them until then."""
    engine = codex(tmp_path / "program")

    def stream(call: Any) -> Iterator[str]:
        held = (call.cwd / "given.png").open("rb")
        threading.Timer(0.4, held.close).start()
        yield '{"type":"turn.failed","error":{"message":"no"}}'

    engine._streamer = stream
    with pytest.raises(EngineError):
        list(engine.draw("Eyes closed", like=Given(TALL, "image/png")))
    assert everything(runs) == []


# --- a round ---------------------------------------------------------------------------------------------


def test_a_round_draws_side_by_side_and_each_picture_goes_to_its_own_words(
    disk: Daemon, space: str, tmp_path: Path, runs: Path, home: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Six real processes at a time, each with a folder and a thread of its own: none takes another's."""
    installed(monkeypatch, codex(tmp_path / "program", wait=0.3))
    Params(disk.settings).set("pictures_at_once", 6)
    before = everything(home)
    asks = [pictures.Ask(f"number {k} of the round", shape="tall") for k in range(6)]
    came = dict(pictures.draw_many(disk, space, asks))
    assert sorted(came) == [0, 1, 2, 3, 4, 5]
    for k, kept in came.items():
        assert not isinstance(kept, pictures.CannotDraw)
        path = pictures.path_of(disk, space, id_of(kept))
        assert path is not None and f"The picture: number {k} of".encode() in path.read_bytes()
        assert kept["prompt"] == f"number {k} of the round"
    assert everything(runs) == [] and everything(home) == before
    assert len([r for r in disk.ledger.page(9)["rows"] if r.get("tag") == "picture" and r["ok"]]) == 6


class Slowly(Asked):
    """Counts how many draw at once; each waits until it is let go, or stopped."""

    def __init__(self) -> None:
        super().__init__()
        self.now = self.most = 0
        self.go = threading.Event()
        self.lock = threading.Lock()

    def draw(self, *words: Any, **how: Any) -> Iterator[object]:
        from athena.engine.cli import current_limits

        with self.lock:
            self.calls.append((words, how))
            self.now += 1
            self.most = max(self.most, self.now)
        try:
            while not self.go.wait(0.01):
                current_limits().check()
            if words == ("bad",):
                raise EngineError("The line broke.")
            yield pictures.png(4, 6, words[0].encode()[:3].ljust(3), "drawn")
        finally:
            with self.lock:
                self.now -= 1


def test_a_round_keeps_to_the_setting_and_one_that_fails_stops_no_other(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = Slowly()
    installed(monkeypatch, made)
    Params(disk.settings).set("pictures_at_once", 2)
    threading.Timer(0.3, made.go.set).start()
    came = dict(pictures.draw_many(disk, space, [pictures.Ask(w) for w in ("one", "bad", "two", "six")]))
    assert made.most == 2 and [isinstance(came[k], pictures.CannotDraw) for k in range(4)] == [
        False, True, False, False,
    ]  # fmt: skip
    assert "The line broke." in str(came[1])


def test_a_stop_ends_a_whole_round_and_begins_nothing_more(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made, stop = Slowly(), Stop()
    installed(monkeypatch, made)
    Params(disk.settings).set("pictures_at_once", 2)
    threading.Timer(0.2, stop.set).start()
    with call_limits(CallLimits(cancel=stop)):
        came = [got for _, got in pictures.draw_many(disk, space, [pictures.Ask(f"p{k}") for k in range(5)])]
    assert len(came) == 5 and all(isinstance(c, pictures.CannotDraw) and c.stopped for c in came)
    assert len(made.calls) == 2 and made.now == 0
    assert len(disk.ledger.page(9)["rows"]) == 2  # those never begun are no calls


def test_a_reader_that_goes_away_leaves_nothing_drawing(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    made = Slowly()
    installed(monkeypatch, made)

    def first_then_wait(*words: Any, **how: Any) -> Iterator[object]:
        if words == ("one",):
            yield TALL
        else:
            yield from Slowly.draw(made, *words, **how)

    monkeypatch.setattr(made, "draw", first_then_wait)
    asks = [pictures.Ask(w) for w in ("one", "two", "three")]
    with closing(pictures.draw_many(disk, space, asks)) as came:  # type: ignore[type-var]
        assert next(came)[0] == 0
    assert made.now == 0 and not [t for t in threading.enumerate() if t.name.startswith("athena-draw")]


def test_a_fault_nobody_expected_is_raised_and_ends_the_others() -> None:
    ended = threading.Event()

    def bad() -> int:
        raise ZeroDivisionError

    def waits() -> int:
        from athena.engine.cli import current_limits

        while not current_limits().pressed():
            time.sleep(0.01)
        ended.set()
        return 1

    with pytest.raises(ZeroDivisionError):
        list(side_by_side([waits, bad], 2))
    assert ended.is_set() and list(side_by_side([], 3)) == []


def test_the_scripted_drawer_stands_tall_too(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pictures, "DRAW", pictures.scripted)
    space = str(disk.spaces.create({"name": "Her"})["id"])
    [(_, kept)] = pictures.draw_many(disk, space, [pictures.Ask("her", shape="tall")])
    assert not isinstance(kept, pictures.CannotDraw) and (kept["width"], kept["height"]) == (32, 48)
    assert pictures.draw_one(disk, space, "a shed")["width"] == 48
    assert list(pictures.draw_many(disk, space, [])) == [] and pictures.price_of(disk, 4) is None
