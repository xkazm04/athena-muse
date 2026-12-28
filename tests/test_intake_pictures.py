"""ADR NEXT-in: a photo goes to an engine only once the person agreed, and what is unsure in it is asked."""

from __future__ import annotations

import base64
import json
import struct
import zlib
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest

import claude_kit
import files_kit as kit
from athena import admission
from athena.app import Daemon
from athena.contracts import FileItem
from athena.engine import EngineError, TextDelta, Usage
from athena.engine.claude_code import ClaudeCodeEngine
from athena.engine.cli import CliCall, CliResult
from athena.engine.scripted import ScriptedEngine
from athena.errors import ApiError
from athena.intake import compare, draw, look, reading
from athena.spend import PICTURE_TOKENS, guess
from athena.turn import execute
from files_kit import by_place, read, unread

#: 05/06/2026 in the figures an Arabic letter is written with.
ARABIC = "05/06/2026".translate({48 + n: 0x660 + n for n in range(10)})
LETTER = "Dr Rana Haddad\nVisit on 05/06/2026\nAmoxicillin 500 mg"


@pytest.fixture
def seen(monkeypatch: pytest.MonkeyPatch) -> list[tuple[bytes, str]]:
    """What the scripted engine was shown."""
    monkeypatch.setenv("ATHENA_ENGINE", "scripted")
    shown: list[tuple[bytes, str]] = []
    see = ScriptedEngine.see

    def noted(self: ScriptedEngine, picture: bytes, mime: str, system: str, words: str) -> Any:
        shown.append((picture, mime))
        return see(self, picture, mime, system, words)

    monkeypatch.setattr(ScriptedEngine, "see", noted)
    return shown


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    d.gate.set_executor(lambda card: execute(d, card))
    yield d
    d.intake.shutdown()
    d.store.close()


@pytest.fixture
def space(daemon: Daemon) -> str:
    return daemon.spaces.create({"name": "Letters"})["id"]


def agree(daemon: Daemon, item: FileItem) -> None:
    assert daemon.gate.resolve(item["ask"], "approve")["state"] == "approved"


def test_nothing_is_looked_at_before_a_yes(daemon: Daemon, space: str, seen: list[tuple[bytes, str]]) -> None:
    item, found = read(daemon, space, "letter.png", kit.png(says=LETTER))
    assert (item["reading"], unread(item), found, seen) == ("cannot", ["asks"], [], [])
    card = daemon.gate.get(item["ask"])
    assert (card["action"], card["state"]) == ("source_read", "waiting")
    other, _ = read(daemon, space, "second.png", kit.png(says="More"))
    assert other["ask"] == item["ask"]  # one question for the project, not one for each photo
    agree(daemon, item)
    now = kit.settled(daemon, item)
    assert now["reading"] == "read" and "ask" not in now
    got = reading.parts(daemon, space, item["id"])["parts"]
    assert [p["text"] for p in got] == LETTER.splitlines()
    assert got[1]["at"] == "i2" and got[1]["place"] == {"line": 2}
    assert kit.settled(daemon, other)["reading"] == "read" and len(seen) == 2
    booked = daemon.store.query("SELECT surface, tag, engine FROM ledger")
    assert [tuple(r) for r in booked] == [("reading_file", "picture", "scripted")] * 2


def test_a_no_and_a_yes_taken_back_are_kept_to(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]]
) -> None:
    item, _ = read(daemon, space, "letter.png", kit.png(says=LETTER))
    daemon.gate.resolve(item["ask"], "decline")
    assert "ask" not in daemon.files.get(space, item["id"]) and seen == []
    daemon.gate.resolve(admission.ask(daemon, space, look.source("scripted"))["id"], "approve")
    kit.settled(daemon, item)
    assert len(seen) == 1
    admission.take_back(daemon, space, "picture", "scripted")
    late, _ = read(daemon, space, "late.png", kit.png(says="Later"))
    assert late["unread_code"][0]["code"] == "reads.gone" and "ask" not in late and len(seen) == 1
    reading.ask_again(daemon, space, late)  # only the person asks anew
    assert admission.waiting(daemon, space, look.source("scripted")) is not None


def test_a_yes_is_for_one_engine(daemon: Daemon, space: str, seen: list[tuple[bytes, str]]) -> None:
    item, _ = read(daemon, space, "letter.png", kit.png(says=LETTER))
    agree(daemon, item)
    kit.settled(daemon, item)
    assert admission.may_read(daemon, space, look.source("scripted")) is None
    assert admission.may_read(daemon, space, look.source("claude_api")) is not None


def test_a_scan_in_a_pdf_stands_between_its_pages(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]]
) -> None:
    data = kit.pdf([["First"], [], ["Third"]], scans={2: kit.SCAN})
    item, found = read(daemon, space, "half.pdf", data)
    assert item["reading"] == "partly" and set(by_place(found)) == {"p1.1", "p3.1"}
    agree(daemon, item)
    kit.settled(daemon, item)
    got = reading.parts(daemon, space, item["id"])["parts"]
    assert [p["at"] for p in got] == ["p1.1", "p2.i1", "p3.1"] and got[1]["place"]["page"] == 2
    [(picture, mime)] = seen
    assert mime == "image/png" and max(struct.unpack(">II", picture[16:24])) == draw.SIDE_MAX


def test_a_large_photo_is_sent_upright_and_small(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]]
) -> None:
    for name, data in (("side.jpg", kit.jpeg(4000, 3000, held=6)), ("small.jpg", kit.jpeg(640, 480))):
        item, _ = read(daemon, space, name, data)
        if "ask" in item:
            agree(daemon, item)
            kit.settled(daemon, item)
    (large, mime), (small, as_it_was) = seen
    wide, high = struct.unpack(">II", large[16:24])
    assert (mime, high) == ("image/png", draw.SIDE_MAX) and wide < high  # it was held on its side
    assert as_it_was == "image/jpeg" and b"Exif" not in small  # where it was taken stays here
    assert small[-1000:] == kit.jpeg(640, 480)[-1000:] and len(kit.jpeg(640, 480)) - len(small) < 60


@pytest.mark.parametrize(("held", "white"), [(6, "left"), (8, "right"), (3, "top")])
def test_a_photo_is_turned_the_right_way(tmp_path: Path, held: int, white: str) -> None:
    """Its lower half is white as the camera saw it."""
    (tmp_path / "a.jpg").write_bytes(kit.jpeg(320, 160, held=held))
    data, _ = draw.photo(tmp_path / "a.jpg", "jpeg")
    wide, high = struct.unpack(">II", data[16:24])
    size = struct.unpack(">I", data[33:37])[0]
    grey = zlib.decompress(data[41 : 41 + size])

    def at(x: float, y: float) -> int:
        return grey[int(y * high) * (wide + 1) + 1 + int(x * wide)]

    sides = {"left": at(0.1, 0.5), "right": at(0.9, 0.5), "top": at(0.5, 0.1), "bottom": at(0.5, 0.9)}
    opposite = {"left": "right", "right": "left", "top": "bottom"}[white]
    assert sides[white] > 240 and sides[opposite] < 150


def test_an_engine_that_cannot_look_says_so(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ScriptedEngine, "see", None)
    item, _ = read(daemon, space, "letter.png", kit.png(says=LETTER))
    assert unread(item) == ["no_eyes"] and daemon.gate.list("waiting") == []


def test_a_look_that_fails_ends_the_looking(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[int] = []

    def broken(*_: Any) -> Iterator[Any]:
        calls.append(1)
        raise EngineError("the line is down")
        yield

    daemon.gate.resolve(admission.ask(daemon, space, look.source("scripted"))["id"], "approve")
    monkeypatch.setattr(ScriptedEngine, "see", broken)
    item, found = read(daemon, space, "s.pdf", kit.pdf([["Words"], [], []], scans={2: kit.SCAN, 3: kit.SCAN}))
    assert unread(item) == ["look_failed"] and len(calls) == 1 and by_place(found) == {"p1.1": "Words"}


def test_two_readings_are_set_side_by_side(
    daemon: Daemon, space: str, seen: list[tuple[bytes, str]], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert look.READ_TWICE is False  # off until it is measured on a real engine
    answers = iter(["Dose 5 mg\nPaid 1,640.00\nRoom 4", "Dose 5mg\nPaid 1640.00\nRoom 9"])
    monkeypatch.setattr(look, "READ_TWICE", True)
    monkeypatch.setattr(
        ScriptedEngine,
        "see",
        lambda *_: iter([TextDelta(next(answers)), Usage(input_tokens=1, output_tokens=1)]),
    )
    daemon.gate.resolve(admission.ask(daemon, space, look.source("scripted"))["id"], "approve")
    item, found = read(daemon, space, "a.png", kit.png())
    assert unread(item) == ["differs"]
    assert [(p["text"], p.get("other")) for p in found] == [
        ("Dose 5 mg", None),
        ("Paid 1,640.00", None),
        ("Room 4", "Room 9"),
    ]


def test_readings_that_differ_by_whole_lines() -> None:
    assert compare.differing(["a", "b", "c"], ["a", "c"]) == {1: ""}
    assert compare.differing(["a", "c"], ["a", "b", "c"]) == {0: "a / b"}
    assert compare.differing(["a", "b1", "b2"], ["a", "x"]) == {1: "x", 2: ""}
    assert compare.differing([], ["a"]) == {}
    assert compare.differing(["Item  2 pcs"], ["item | 2 pcs"]) == {}


# --- days ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("lines", "found"),
    [
        (["Visit 05/06/2026"], ("ask", "05/06/2026")),
        (["Visit 05/06/2026", "and 25/06/2026"], ("day_first", "05/06/2026")),
        (["Visit 05/06/2026", "and 06/25/2026"], ("month_first", "05/06/2026")),
        (["05/06/2026", "25/06/2026", "06/25/2026"], ("ask", "05/06/2026")),
        ([ARABIC], ("ask", ARABIC)),
        (["05/05/2026", "25/12/2026", "1/2 cup", "2026-06-05", "a/05/06/2026"], None),
    ],
)
def test_a_day_with_slashes_is_never_guessed(lines: list[str], found: tuple[str, str] | None) -> None:
    got = compare.days_in(lines)
    assert (tuple(got) if got is not None else None) == found


def test_a_day_stays_as_printed_and_is_asked(daemon: Daemon, space: str, seen: Any) -> None:
    item, found = read(daemon, space, "a.txt", b"Visit on 05/06/2026")
    assert found[0]["text"] == "Visit on 05/06/2026"
    assert item["days"] == {"order": "ask", "shown": "05/06/2026"}
    assert reading.told(daemon, space, item["id"]).words.endswith("Copy them as printed, and ask.")
    said = reading.order_days(daemon, space, item["id"], "day_first")
    assert said["days"]["order"] == "day_first"
    assert reading.told(daemon, space, item["id"]).words.endswith("have the day first.")
    assert reading.parts(daemon, space, item["id"])["parts"][0]["text"] == "Visit on 05/06/2026"
    for wrong in ("us", "ask"):
        with pytest.raises(ApiError):
            reading.order_days(daemon, space, item["id"], wrong)


# --- what is sent ------------------------------------------------------------------------------------------


def test_the_claude_api_is_sent_the_picture_before_the_words() -> None:
    bodies: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(request.content))
        text = [
            claude_kit.start(),
            claude_kit.block(0, {"type": "text", "text": ""}),
            claude_kit.delta(0, {"type": "text_delta", "text": "Room 4"}),
            claude_kit.stop_block(0),
        ]
        return claude_kit.sse(*text, *claude_kit.end())

    out = list(claude_kit.engine(handler).see(b"\x89PNG", "image/png", "Copy.", "This one."))
    assert out[0] == TextDelta("Room 4") and isinstance(out[-1], Usage)
    [body] = bodies
    picture, words = body["messages"][0]["content"]
    assert picture["source"] == {
        "type": "base64",
        "media_type": "image/png",
        "data": base64.b64encode(b"\x89PNG").decode(),
    }
    assert (
        words == {"type": "text", "text": "This one."} and body["system"] == "Copy." and "tools" not in body
    )


def test_claude_code_is_sent_one_message_and_no_tools() -> None:
    calls: list[CliCall] = []

    def run(call: CliCall) -> CliResult:
        calls.append(call)
        said = {"type": "assistant", "message": {"content": [{"type": "text", "text": "Room 4"}]}}
        end = {"type": "result", "result": "Room 4", "usage": {"input_tokens": 5, "output_tokens": 2}}
        return CliResult([json.dumps(said), json.dumps(end)], "", 0)

    engine = ClaudeCodeEngine("claude", model="sonnet", runner=run)
    out = list(engine.see(b"\x89PNG", "image/png", "Copy.", "This one."))
    assert TextDelta("Room 4") in out
    [call] = calls
    assert call.argv[-2:] == ["--input-format", "stream-json"]
    assert call.argv[call.argv.index("--tools") + 1] == ""
    [line] = str(call.stdin).splitlines()
    assert [c["type"] for c in json.loads(line)["message"]["content"]] == ["image", "text"]


def test_a_picture_counts_against_the_limit_before_it_is_sent() -> None:
    engine = claude_kit.engine(lambda _: httpx.Response(500))
    words = [{"role": "user", "content": "Copy."}]
    with_one, without = guess(engine, words, [], 1), guess(engine, words, [])
    assert with_one.input_tokens - without.input_tokens == PICTURE_TOKENS
