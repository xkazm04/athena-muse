"""Her spoken line (voicelines): while speaking is on, a chat turn the person asked asks for what she says
aloud, worded by the talking tone; the line is taken out of her words as they stream, never shown or kept
as text, and sent once as `spoken` before `done`. Speaking off leaves her instructions exactly as they
were. A spoken line never holds a draft, a quote, code, an address or a key; the scripted engine's is
labelled simulated, as its text is."""

from __future__ import annotations

import itertools
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import spoken, turn
from athena.app import Daemon
from athena.contracts import SPOKEN_MAX, SpokenEvent
from athena.engine import TextDelta, ToolCall, Usage
from athena.engine.scripted import ScriptedEngine
from athena.links.asked import Asked
from shape_kit import conforms


class Writes:
    """An engine that writes its answer in the deltas given, and keeps what it was sent."""

    id = "scripted"
    model = "test"
    simulated = True
    cost_estimated = False

    def __init__(self, *deltas: str) -> None:
        self.deltas = deltas or ("Fine.",)
        self.sent: list[list[dict[str, Any]]] = []

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        self.sent.append([dict(m) for m in messages])
        for d in self.deltas:
            yield TextDelta(d)

    def probe(self) -> Any:
        return {"ok": True}


def run(daemon: Daemon, engine: Any, text: str = "what waits?", space: str = "") -> list[dict[str, Any]]:
    return list(turn.run_turn(daemon, engine, text, space))


def shown(events: list[dict[str, Any]]) -> str:
    return "".join(e["delta"] for e in events if e["type"] == "text")


def said(events: list[dict[str, Any]]) -> list[str]:
    return [e["line"] for e in events if e["type"] == "spoken"]


def talk(client: TestClient, **talking: str) -> None:
    r = client.post("/settings/tone", json={"talking": {"mode": "summaries", **talking}})
    assert r.status_code == 200, r.text


def test_speaking_off_adds_nothing_and_her_instructions_are_as_they_were(daemon: Daemon) -> None:
    assert spoken.section(daemon.settings) is None  # text only until the person turns speaking on
    engine = Writes("Two cards wait.\n\n<spoken>Two cards wait.</spoken>")
    events = run(daemon, engine)
    system = str(engine.sent[0][0]["content"])
    assert spoken.HEADING not in system and spoken.OPEN not in system
    assert not said(events)  # nothing was asked, so nothing is taken out of her words either
    assert spoken.OPEN in shown(events)


@pytest.mark.parametrize(
    ("detail", "delivery"), list(itertools.product(spoken.DETAIL, spoken.DELIVERY)), ids=str
)
def test_speaking_on_adds_one_section_worded_by_the_talking_tone(
    client: TestClient, daemon: Daemon, detail: str, delivery: str
) -> None:
    off = Writes()
    run(daemon, off)
    talk(client, detail=detail, delivery=delivery)
    on = Writes()
    run(daemon, on)
    before, after = str(off.sent[0][0]["content"]), str(on.sent[0][0]["content"])
    section = spoken.section(daemon.settings)
    assert section is not None and section.startswith(spoken.HEADING)
    assert f"- {spoken.DETAIL[detail]}" in section and f"- {spoken.DELIVERY[delivery]}" in section  # type: ignore[index]
    assert [line for d, line in spoken.DETAIL.items() if d != detail and line in section] == []
    assert [line for d, line in spoken.DELIVERY.items() if d != delivery and line in section] == []
    assert after.replace("\n\n" + section, "") == before  # one section added, nothing else moved
    assert spoken.asked(after) == detail
    talk(client, mode="text")
    plain = Writes()
    run(daemon, plain)
    assert str(plain.sent[0][0]["content"]) == before  # off again: exactly as it was


def test_the_spoken_line_is_taken_out_of_her_words_and_sent_once_before_done(
    client: TestClient, daemon: Daemon
) -> None:
    talk(client)
    space = daemon.spaces.create({"name": "Garden"})["id"]
    engine = Writes(
        "Two cards wait for you: the brief and the app.", "\n\n<spo", "ken>Two cards ", "wait.</spoken>"
    )
    events = run(daemon, engine, space=space)
    assert shown(events).strip() == "Two cards wait for you: the brief and the app."
    assert said(events) == ["Two cards wait."]
    kinds = [e["type"] for e in events]
    assert kinds[-2:] == ["spoken", "done"] and kinds.count("spoken") == 1
    conforms(next(e for e in events if e["type"] == "spoken"), SpokenEvent)
    reply = daemon.conversation.said(space, 1)[-1]
    assert reply["role"] == "athena" and reply["text"] == "Two cards wait for you: the brief and the app."
    assert spoken.OPEN not in str(reply.get("parts")) and "Two cards wait." not in str(reply.get("parts"))


def test_without_a_spoken_line_nothing_is_sent_and_the_window_reads_her_text(
    client: TestClient, daemon: Daemon
) -> None:
    talk(client)
    events = run(daemon, Writes("Nothing waits."))
    assert shown(events) == "Nothing waits." and not said(events)


@pytest.mark.parametrize(
    "line",
    [
        "Your key sk-ant-api03-abcdefghijklmnopqrstuv is stored.",
        "The token ghp_abcdefghijklmnop1234 is in the vault.",
        "Open https://example.com/settings to look.",
        "Write to anna@example.com today.",
        "Run `rm -rf build` first.",
        "The id is 9f8e7d6c5b4a39281706f5e4d3c2b1a0 now.",
    ],
)
def test_a_key_an_address_or_code_never_reaches_a_spoken_line(line: str) -> None:
    cleaned = spoken.clean(f"{line} Nothing else moved.")
    assert cleaned == "Nothing else moved."


def test_a_draft_or_a_quote_never_reaches_a_spoken_line() -> None:
    draft = "Here is the draft:\n> Hi Jonas, Friday at three works for me. See you then.\nWant me to send it?"
    assert spoken.clean(draft) == "Want me to send it?"
    fenced = "I wrote it out.\n```\nHi Jonas, Friday works.\n```\nIt waits for you."
    assert spoken.clean(fenced) == "I wrote it out. It waits for you."
    quoted = "Mara wrote “Could we move the review to Thursday at ten?” Shall I say yes?"
    assert spoken.clean(quoted) == "Shall I say yes?"
    assert spoken.clean("“Hi Jonas, Friday at three works for me.”") == ""


def test_what_a_spoken_line_held_back_is_not_said_and_a_line_of_nothing_else_is_not_sent(
    client: TestClient, daemon: Daemon
) -> None:
    talk(client)
    key = "sk-ant-api03-abcdefghijklmnopqrstuv"
    reply = f"I stored the key {key}. Here is the draft:\n> Hi Jonas, see you Friday at three.\n"
    events = run(
        daemon,
        Writes(
            reply + f"<spoken>The key {key} is stored. Draft: “Hi Jonas, see you Friday at three.” "
            "It waits for you.</spoken>"
        ),
    )
    assert said(events) == ["It waits for you."]
    assert key in shown(events)  # her text keeps it on screen
    events = run(daemon, Writes(reply + f"<spoken>Your key is {key}.</spoken>"))
    assert said(events) == [] and spoken.OPEN not in shown(events)


def test_a_spoken_line_is_markdown_free_and_at_most_its_cap() -> None:
    assert spoken.clean("**Three** things today.\n- The review moved.\n- Rain from five.") == (
        "Three things today. The review moved. Rain from five."
    )
    long = " ".join(f"Sentence number {i} is here." for i in range(100))
    cut = spoken.clean(long)
    assert len(cut) <= SPOKEN_MAX and cut.endswith("here.") and len(cut) > SPOKEN_MAX - 40


def test_the_block_is_taken_out_wherever_a_delta_breaks_it() -> None:
    text = "Two things wait.\n\n<spoken>Two things.</spoken>"
    for i, j in itertools.combinations(range(1, len(text)), 2):
        split = spoken.Split()
        out = split.feed(text[:i]) + split.feed(text[i:j]) + split.feed(text[j:]) + split.end()
        assert out == "Two things wait.\n\n" and split.line == "Two things.", (i, j)


def test_the_last_line_she_wrote_wins_and_one_left_open_still_counts() -> None:
    split = spoken.Split()
    out = split.feed("A. <spoken>First.</spoken> B. <SPOKEN>Second.</Spoken> C.") + split.end()
    assert out == "A.  B.  C." and split.line == "Second."
    split = spoken.Split()
    assert split.feed("Done.\n<spoken>Done, and the rest") + split.end() == "Done.\n"
    assert split.line == "Done, and the rest"
    split = spoken.Split()
    assert split.feed("a < b and <sp") + split.end() == "a < b and <sp"  # a tag never begun shows
    assert spoken.without("One.<spoken>x</spoken> Two.<spoken>y") == "One. Two."


def test_only_a_chat_turn_the_person_asked_asks_for_one(client: TestClient, daemon: Daemon) -> None:
    talk(client)
    space = daemon.spaces.create({"name": "Garden"})["id"]
    asked = Asked(daemon.links, daemon.receipts, "lnk_test", "Notes", space)
    engine = Writes("Fine.<spoken>Fine.</spoken>")
    with asked.acting():
        events = list(turn.run_turn(daemon, engine, "what waits?", space, by_app=asked))  # type: ignore[arg-type]
    assert spoken.HEADING not in str(engine.sent[0][0]["content"])  # an app reads her words, never hears them
    assert not said(events)


@pytest.mark.parametrize("detail", list(spoken.DETAIL))
def test_the_scripted_engine_gives_a_spoken_line_labelled_simulated(
    client: TestClient, daemon: Daemon, detail: str
) -> None:
    talk(client, detail=detail)
    events = run(daemon, ScriptedEngine(), "hello there. how are you? and the rest")
    text = shown(events)
    assert text.startswith("(Simulated") and spoken.OPEN not in text
    [line] = said(events)
    assert line.startswith("Simulated.")
    rest = spoken.sentences(line)[1:]
    assert len(rest) == {"gist": 1, "short": 2, "full": 3}[detail], line
    assert len(line) < len(text)


def test_the_scripted_line_after_a_call_says_the_whole_reply(client: TestClient, daemon: Daemon) -> None:
    talk(client, detail="full")
    events = run(daemon, ScriptedEngine(), "remember that the review moved to Thursday")
    [line] = said(events)
    # the words before the call and after it, her label said once, none of her written labels
    assert line.startswith("Simulated. I will keep that.") and line.count("Simulated") == 1, line
    assert "(" not in line and len(spoken.sentences(line)) >= 3, line


def test_the_scripted_engine_says_its_label_in_arabic_under_arabic(
    client: TestClient, daemon: Daemon
) -> None:
    talk(client)
    client.post("/settings/locale", json={"locale": "ar"})
    [line] = said(run(daemon, ScriptedEngine(), "hello there"))
    assert line.startswith("محاكاة.") and "Simulated" not in line
