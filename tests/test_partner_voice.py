"""ADR NEXT-pa: how she talks outside any project, the line that says what an exchange is about, and that the
line is never shown, however her words were split."""

from __future__ import annotations

from typing import Any

import pytest

from athena import manner, spoken
from athena.app import Daemon
from athena.contracts import Focus, MannerCheckins
from athena.engine import ToolCall
from athena.partner import marker, talk, voice
from athena.partner.marker import HELD_MAX, Marker, resolve, without
from partner_kit import ABOUT_ALL, ABOUT_FREE, Script, about, last, project, say, shown

#: What she wrote, what shows, and what the marker said.
WRITTEN = (
    ("<about>Relay</about>\nHi.", "Hi.", "Relay"),
    ("<About>Relay</ABOUT>\r\n\r\nHi.", "Hi.", "Relay"),
    ("\n\n<about>Relay</about> Hi.", "Hi.", "Relay"),
    ("<about>\n Relay \n</about>\nHi.", "Hi.", "Relay"),
    ("Let me look.\n<about>Relay</about>\nHere.", "Let me look.\nHere.", "Relay"),
    ("Let me look.<about>Relay</about>\nHere.", "Let me look.\nHere.", "Relay"),
    ("<about>Relay</about>a<about>Garden</about> b", "a b", "Relay"),
    ("<about></about><about>Garden</about>a", "a", "Garden"),
    ("a < b, <b>so</b> <abo", "a < b, <b>so</b> <abo", ""),
    ("<<about>Relay</about>a", "<a", "Relay"),
    ("\u0130zmir <about>Relay</about>a", "\u0130zmir a", "Relay"),  # its lower case is two characters
    # the end tag left out: her words after the line are hers, and one never closed goes
    ("<about>Relay\nHi there.", "Hi there.", "Relay"),
    ("<about>Relay\n<b>Hi</b>", "<b>Hi</b>", "Relay"),
    ("<about>Relay", "", ""),
    ("<about>Relay\n", "", ""),
    # no marker is that long, so it was no marker
    (f"<about>{'x' * HELD_MAX}</about>a", "a", "x" * HELD_MAX),
    (f"<about>{'x' * HELD_MAX}y</about>a", f"<about>{'x' * HELD_MAX}y</about>a", ""),
    (f"<about>{'x' * HELD_MAX}y <about>Relay</about>a", f"<about>{'x' * HELD_MAX}y a", "Relay"),
)


def read(parts: list[str]) -> tuple[str, str]:
    one = Marker()
    out = "".join(one.feed(p) for p in parts) + one.end()
    assert one.end() == one.end() == ""  # called at every event that is no text
    return out, one.words


@pytest.mark.parametrize(("wrote", "shows", "says"), WRITTEN)
def test_a_marker_is_taken_out_in_every_split(wrote: str, shows: str, says: str) -> None:
    assert read(list(wrote)) == (shows, says)
    step = 1 if len(wrote) < 60 else 7
    for i in range(0, len(wrote) + 1, step):
        for j in range(i, len(wrote) + 1, step):
            assert read([wrote[:i], wrote[i:j], wrote[j:]]) == (shows, says), (i, j)
    assert without(wrote) == shows.strip()


def test_nothing_that_could_still_be_a_marker_shows_early() -> None:
    one = Marker()
    assert [one.feed(c) for c in "ok <about>R"] == ["o", "k", " ", *[""] * 8]
    assert one.feed("elay</about") == "" and one.words == ""
    assert one.feed("> yes") == "yes" and one.words == "Relay"


# --- what it names ------------------------------------------------------------------------------------


def test_a_marker_names_a_kind_or_the_one_open_project_by_that_name(daemon: Daemon) -> None:
    relay, garden = project(daemon, "Relay  Radio"), project(daemon, "\u062d\u062f\u064a\u0642\u0629")
    project(daemon, "Just talking")  # a reserved word is never a project
    twins = [project(daemon, "Thesis one"), project(daemon, "Thesis two")]
    cases: dict[str, Focus | None] = {
        "just talking": ABOUT_FREE,
        " All  PROJECTS ": ABOUT_ALL,
        "something new": {"kind": "new"},
        "relay radio": about(relay),
        '"Relay Radio"': about(relay),
        "rel": about(relay),
        "re": None,  # two characters say too little
        "\u062d\u062f\u064a\u0642\u0629": about(garden),
        "thesis one": about(twins[0]),
        "thesis": None,  # two match
        "Zebra": None,
        "": None,
    }
    assert {said: resolve(daemon, said) for said in cases} == cases


def test_a_marker_never_names_a_project_closed_to_her(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    daemon.spaces.set_partner_sight(relay, False)
    assert resolve(daemon, "Relay") is None
    assert resolve(daemon, "Relay (closed to you)") is None
    daemon.spaces.set_partner_sight(relay, True)
    assert resolve(daemon, "Relay") == about(relay)


# --- in a turn ----------------------------------------------------------------------------------------


@pytest.mark.parametrize("size", [1, 2, 5, 400])
@pytest.mark.parametrize("aloud", [False, True])
def test_a_reply_loses_its_marker_and_its_spoken_line_together(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch, size: int, aloud: bool
) -> None:
    if aloud:
        monkeypatch.setattr("athena.spoken.section", lambda _: spoken.HEADING)
    relay = project(daemon, "Relay")
    said = "<about>Relay</about>\nThe intro is weak."
    engine = Script(said + ("\n<spoken>Fix the intro.</spoken>" if aloud else ""), size=size)
    events = say(daemon, engine, "what about Relay?")
    kinds = [e["type"] for e in events if e["type"] != "start"]
    assert shown(events).strip() == "The intro is weak."
    assert [e["focus"] for e in events if e["type"] == "focus"] == [about(relay)]
    assert kinds.index("focus") < kinds.index("text")
    assert [e["line"] for e in events if e["type"] == "spoken"] == (["Fix the intro."] if aloud else [])
    asked, reply = last(daemon)
    assert reply["text"] == "The intro is weak."
    assert asked["focus"] == reply["focus"] == about(relay)
    (part,) = [p for p in reply["parts"] if p["kind"] == "text"]
    assert part["text"].strip() == "The intro is weak."


def test_a_marker_after_a_tool_round_still_counts(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    look = ToolCall("c1", "recall", {"query": "relay"})
    events = say(daemon, Script(["Let me look.", look], "<about>Relay</about>\nNothing yet."), "and Relay?")
    assert "about>" not in shown(events) and shown(events).endswith("Nothing yet.")
    assert last(daemon)[1]["focus"] == about(relay)


def test_the_first_marker_stands_and_a_later_one_is_not_shown(daemon: Daemon) -> None:
    project(daemon, "Relay")
    look = ToolCall("c1", "recall", {"query": "relay"})
    events = say(
        daemon, Script(["<about>just talking</about>\nHm.", look], "<about>Relay</about>\nNo."), "hm"
    )
    assert [e["focus"] for e in events if e["type"] == "focus"] == [ABOUT_FREE]
    assert last(daemon)[1]["text"] == "Hm.\nNo." and last(daemon)[1]["focus"] == ABOUT_FREE


def test_no_marker_and_one_naming_nothing_leave_the_exchange_unmarked(daemon: Daemon) -> None:
    project(daemon, "Relay")
    for wrote in ("Which one do you mean?", "<about>Zebra</about>\nWhich one do you mean?"):
        events = say(daemon, Script(wrote), "it is slow")
        assert shown(events) == "Which one do you mean?"
        assert not [e for e in events if e["type"] == "focus"]
        assert all("focus" not in t for t in last(daemon))


def test_inside_a_project_her_words_are_as_she_wrote_them(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    engine = Script("<about>Relay</about>\nHi.")
    assert shown(say(daemon, engine, "hello", relay)) == "<about>Relay</about>\nHi."
    assert voice.HEADING not in engine.system() and marker.OPEN not in engine.system()
    assert all("focus" not in t for t in last(daemon, relay))


# --- what she reads -----------------------------------------------------------------------------------


def test_her_instructions_there_are_short_and_hold_both_ways_of_talking(daemon: Daemon) -> None:
    relay = project(daemon, "R" * 60)
    befores: tuple[Focus | None, ...] = (None, ABOUT_FREE, ABOUT_ALL, {"kind": "new"}, about(relay))
    for before in befores:
        said = voice.section(daemon, before)
        for part in (voice.TALKING, voice.PARTNER, voice.ALWAYS, voice.JUDGE):
            assert part in said
        for word in (marker.FREE, marker.PROJECTS, marker.NEW, "NAME"):
            assert f"{marker.OPEN}{word}{marker.CLOSE}" in said
        assert len(said) + len(manner.TALKING) + 3 < 2200
    assert "Until now it was about " + "R" * 60 in voice.section(daemon, about(relay))
    assert "Until now" not in voice.section(daemon, None)


def test_what_holds_in_every_talk() -> None:
    """The limits of care, whatever the settings say: her instructions name each of them."""
    said = voice.ALWAYS
    for held in ("diagnosis", "therapy", "medicine", "keep them talking", "people in their life"):
        assert held in said
    for held in ("in danger", "local emergency help", "people they trust", "watch over", "told anyone"):
        assert held in said


def test_the_talk_is_in_every_core_turn_and_no_other(daemon: Daemon) -> None:
    relay = project(daemon, "Relay")
    core, inside = Script(), Script()
    say(daemon, core, "hello")
    say(daemon, inside, "hello", relay)
    assert voice.HEADING in core.system() and manner.TALKING in core.system()
    assert voice.HEADING not in inside.system() and manner.TALKING not in inside.system()


@pytest.mark.parametrize("checkins", ["off", "sometimes", "often"])
def test_the_length_and_tone_give_way_and_nothing_else_does(checkins: MannerCheckins) -> None:
    held: Any = {"length": "detailed", "warmth": "plain", "challenge": "often", "checkins": checkins}
    ordinary, talking = manner.instructions(held), manner.instructions(held, talk=True)
    assert manner.instructions(held, talk=False) == ordinary
    assert talking == f"{ordinary}\n- {manner.TALKING}"
    assert ordinary.splitlines()[3:] == [
        f"- {manner.CHALLENGE['often']}",
        f"- {manner.CHECKINS[checkins]}",
        f"- {manner.NEVER}",
    ]


def test_the_turn_is_told_what_the_talk_was_about(daemon: Daemon) -> None:
    project(daemon, "Relay")
    say(daemon, Script("<about>Relay</about>\nHi."), "about Relay")
    engine = Script("<about>just talking</about>\nHa.")
    say(daemon, engine, "ha")
    assert "Until now it was about Relay. " in engine.system()
    again = Script()
    say(daemon, again, "so")
    assert "Until now you were just talking. " in again.system()


def test_a_talk_is_what_the_turn_goes_through(daemon: Daemon) -> None:
    """Only her own chat outside any project: `turn` wires it, and a project's turn has none of its tools."""
    project(daemon, "Relay")
    engine = Script()
    say(daemon, engine, "hello")
    offered = {t["function"]["name"] for t in engine.tools[0]}
    assert offered >= {t["function"]["name"] for t in talk.tools(daemon)}
    [remember] = [t["function"] for t in engine.tools[0] if t["function"]["name"] == "remember"]
    assert "for" in remember["parameters"]["properties"] and "for" not in remember["parameters"]["required"]
    inside = Script()
    say(daemon, inside, "hello", daemon.spaces.list()[0]["id"])
    [remember] = [t["function"] for t in inside.tools[0] if t["function"]["name"] == "remember"]
    assert "for" not in remember["parameters"]["properties"]
