"""A twin learns how the person writes from messages they paste, with no account connected (ADR 0111),
and every habit it finds stands in the person's own words: what the model copied counts only when it
stands in the message it names, and it is kept as the message has it.

No answer of a real engine was captured for this call, so the engines here are made by hand: the simulated
engine through the routes, and one that answers what a test gives it.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from datetime import date
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import contracts
from athena.app import Daemon
from athena.connectors import _fence
from athena.contracts import PASTE_MAX, ROUTES, SAMPLES_MAX
from athena.engine import TextDelta, Usage
from athena.twins import panels, preview, setup, shown
from athena.twins.voice import compile_voice
from connectors_kit import assert_plain, conforms
from twins_kit import SENT, World, url
from twins_web_kit import web_twin

HOLIDAY = "Hey Tom,\nthe keys are under the blue pot. Back soon, don\u2019t water the cactus!\n\ncheers, Sam"
REPORT = "Can you look at page 4 before lunch? I think “net total” is wrong there.\n\ncheers, Sam"
LATE = "running ten minutes late, sorry. order me the soup?"


class Reader:
    """An engine that answers every call with these voice lines and keeps what it was asked."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(self, *voice: Any, **rest: Any) -> None:
        self.answer = {"voice": list(voice), "dials": {}, "memory": [], **rest}
        self.asked: list[list[dict[str, Any]]] = []

    def probe(self) -> dict[str, Any]:
        return {"ok": True, "model": "scripted", "latency_ms": 0}

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        self.asked.append(messages)
        yield TextDelta(json.dumps(self.answer))
        yield Usage(input_tokens=100, output_tokens=20)


@pytest.fixture
def world(daemon: Daemon, client: TestClient) -> World:
    return World(daemon, client)


def paste(world: World, twin_id: str, text: str, channel: str | None = None) -> str:
    """Pastes one message; its sample id."""
    before = {s["id"] for s in world.get(twin_id)["samples"]}
    body = {"text": text} if channel is None else {"text": text, "channel": channel}
    after = world.post(twin_id, "twin_paste", body)["samples"]
    (new,) = [s["id"] for s in after if s["id"] not in before]
    return str(new)


def line(label: str, evidence: list[str], *words: tuple[str, str]) -> dict[str, Any]:
    """A voice line as a model answers it, with (sample, words) for each piece of a message it copied."""
    return {"label": label, "evidence": evidence, "shown": [{"sample": s, "words": w} for s, w in words]}


def learned(world: World, twin_id: str) -> dict[str, dict[str, Any]]:
    """The lines its voice was learned as, by label: the pieces that are neither pasted nor said."""
    return {p["label"]: p for p in world.get(twin_id)["pieces"] if p["id"].startswith("v-")}


# --- pasting ------------------------------------------------------------------------------------------


def test_a_message_pasted_without_a_channel_is_kept_for_the_voice_as_a_whole(
    world: World, daemon: Daemon
) -> None:
    _, twin_id = web_twin(daemon, ("mail_web",), state="setting_up")
    for text in (HOLIDAY, f"  {REPORT}\n", LATE):
        paste(world, twin_id, text)
    paste(world, twin_id, "Dear studio, thank you for the offer.", "mail_web")

    twin = world.get(twin_id)
    for s in twin["samples"]:
        conforms(s, contracts.Sample)
        assert s["pasted"] is True and s["picked"] is True and "channel" not in s and "text" not in s
    assert [s["to"] for s in twin["samples"]] == [*["Pasted by you"] * 3, "Pasted for business mail"]
    assert twin["samples"][0]["subject"] == "Hey Tom,"
    rows = daemon.twins.rows("samples", twin_id)
    assert [r["text"] for r in rows[:3]] == [HOLIDAY, REPORT, LATE]  # whole and trimmed
    assert [r.get("channel") for r in rows] == [None, None, None, "mail_web"]

    pieces = {p["id"]: p for p in twin["pieces"] if p["place"] == "voice"}
    assert {k: p["label"] for k, p in pieces.items()} == {
        "p-own": "Your own messages: 3 pasted",
        "p-mail_web": "Your own business mail: 1 pasted",
    }
    own = pieces["p-own"]
    assert (own["origin"], own["confirmed"]) == ("you", True)
    assert own["evidence"] == [r["id"] for r in rows[:3]] and "shown" not in own


def test_no_draft_is_shown_a_message_pasted_for_the_voice_as_a_whole(world: World, daemon: Daemon) -> None:
    """It may have gone to anybody; what a draft reads goes to somebody else."""
    _, twin_id = web_twin(daemon, ("mail_web",), state="setting_up")
    paste(world, twin_id, HOLIDAY)
    for channel in (None, "gmail", "mail_web"):
        assert "blue pot" not in compile_voice(daemon, twin_id, channel)  # type: ignore[arg-type]


def test_that_messages_were_pasted_is_no_way_of_writing(world: World, daemon: Daemon) -> None:
    """The piece that counts them covers no place, is no line a draft is written under and no voice to
    preview: that starts with the first habit the person agrees to."""
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)

    def sounds(status: int) -> dict[str, Any]:
        r = world.client.get(url("twin_preview", twin_id))
        assert r.status_code == status, r.text
        return r.json()  # type: ignore[no-any-return]

    def covered() -> float:
        return float(world.get(twin_id)["coverage"]["voice"])

    assert "- (not agreed yet)" in compile_voice(daemon, twin_id)
    assert sounds(400)["reason"] == preview.NO_VOICE and covered() == 0
    world.post(twin_id, "twin_samples", {"ids": [own]})
    assert sounds(400)["reason"] == preview.NO_VOICE and covered() == 0.5  # her pencil
    world.confirm(twin_id, ["v-1"])
    assert covered() == 1
    first = sounds(200)
    calls = len(daemon.ledger.page(20)["rows"])
    paste(world, twin_id, LATE)  # one more message changes nothing about how it writes
    assert sounds(200) == first and len(daemon.ledger.page(20)["rows"]) == calls
    assert "pasted" not in compile_voice(daemon, twin_id)


@pytest.mark.parametrize("channel", ["gmail", "slack", "", None, 3])
def test_a_channel_that_takes_no_pasted_message_is_refused_as_before(world: World, channel: Any) -> None:
    twin_id = world.create()
    refused = world.post(twin_id, "twin_paste", {"text": "Hi", "channel": channel}, status=400)
    assert refused["reason"] == (
        "paste a message for business mail (mail_web), a bio link (bio) or a comment"
    )
    assert world.get(twin_id)["samples"] == []


# --- learning from them -------------------------------------------------------------------------------


@pytest.mark.parametrize("connected", [False, True])
def test_the_voice_is_learned_from_pasted_messages_alone_and_no_account_is_asked(
    world: World, daemon: Daemon, connected: bool
) -> None:
    twin_id = world.create()
    if connected:  # its sent mail was never listed, and it is not listed for this either
        world.connect_gmail()
    texts = {paste(world, twin_id, t): t for t in (HOLIDAY, REPORT, LATE)}
    before = len(world.provider.seen)

    twin = world.post(twin_id, "twin_samples", {"ids": list(texts)})
    assert len(world.provider.seen) == before, [s.url for s in world.provider.seen[before:]]
    assert {s["id"] for s in twin["samples"]} == set(texts)

    lines = [p for p in twin["pieces"] if p["id"].startswith("v-")]
    assert len(lines) == 4 and all(p["origin"] == "athena" and not p["confirmed"] for p in lines)
    for p in lines:
        conforms(p, contracts.Piece)
        assert p["evidence"] and set(p["evidence"]) <= set(texts)
        for piece in p.get("shown", []):
            conforms(piece, contracts.PieceShown)
            assert piece["sample"] in p["evidence"] and piece["words"] in texts[piece["sample"]]
    words = {w["words"] for p in lines for w in p.get("shown", [])}
    assert {"Hey Tom,", "order me the soup?", "cheers, Sam"} <= words
    assert {d["source"] for d in twin["dials"]} >= {"learned"}
    # a fact names where it comes from, as far as that is known
    pasted_on = date.fromisoformat(twin["samples"][0]["date"])
    assert {f["from"] for f in twin["memory"]} == {f"A message you pasted, {pasted_on.day} {pasted_on:%b}"}
    for said in (*(s["to"] for s in twin["samples"]), *(f["from"] for f in twin["memory"])):
        assert_plain(said)


def test_what_the_learning_reads_of_a_pasted_message(world: World, daemon: Daemon) -> None:
    _, twin_id = web_twin(daemon, ("mail_web",), state="setting_up")
    own = paste(world, twin_id, HOLIDAY)
    offer = paste(world, twin_id, "Dear studio, thank you for the offer.", "mail_web")
    paste(world, twin_id, LATE)
    engine = Reader(line("Signs off with cheers", [own]))
    panels.pick_samples(daemon, engine, twin_id, [own, offer])  # type: ignore[arg-type]

    ((system, user),) = engine.asked
    assert '"shown": [{"sample": "sample id", "words": "..."}]' in system["content"]
    assert f"sample id: {own}\nwhere: pasted by the person\n" in user["content"]
    assert f"sample id: {offer}\nwhere: pasted by the person, written for business mail\n" in user["content"]
    assert user["content"].count("<<<pasted:") == 2 and HOLIDAY in user["content"]
    assert LATE not in user["content"]  # not named, so not read
    rows = daemon.ledger.page(10)["rows"]
    assert [r["surface"] for r in rows] == ["twin"]


def test_pasted_and_sent_messages_are_learned_from_together(world: World, daemon: Daemon) -> None:
    twin_id = world.create()
    world.connect_gmail()
    own = paste(world, twin_id, HOLIDAY)
    twin = world.post(twin_id, "twin_samples", {"ids": [own, "s4"]})  # s4 is not here yet: listed first
    assert {s["id"] for s in twin["samples"] if s["picked"]} == {own, "s4"}
    assert {s["id"] for s in twin["samples"]} == {own, *(m[0] for m in SENT)}
    assert [s["id"] for s in twin["samples"] if s.get("pasted")] == [own]
    (bye,) = [p for p in twin["pieces"] if p["label"] == "Signs off the same way every time"]
    assert bye["evidence"] == [own, "s4"]
    assert bye["shown"] == [{"sample": own, "words": "cheers, Sam"}, {"sample": "s4", "words": "cheers"}]
    # sent mail is still not kept: only the few words a line shows in
    assert "your name and link are in the description now" not in json.dumps(daemon.twins.sketch(twin_id))


def test_what_is_not_named_keeps_its_text_and_is_no_longer_picked(world: World, daemon: Daemon) -> None:
    _, twin_id = web_twin(daemon, ("mail_web",), state="setting_up")
    offer = paste(world, twin_id, "Dear studio, thank you for the offer.", "mail_web")
    own = paste(world, twin_id, HOLIDAY)
    assert "Dear studio" in compile_voice(daemon, twin_id, "mail_web")

    twin = world.post(twin_id, "twin_samples", {"ids": [own]})
    assert {s["id"]: s["picked"] for s in twin["samples"]} == {offer: False, own: True}
    kept = {r["id"]: r["text"] for r in daemon.twins.rows("samples", twin_id)}
    assert kept == {offer: "Dear studio, thank you for the offer.", own: HOLIDAY}
    # what the person took out is no example for its channel either, until they pick it again
    assert "Dear studio" not in compile_voice(daemon, twin_id, "mail_web")
    world.post(twin_id, "twin_samples", {"ids": [offer]})
    assert "Dear studio" in compile_voice(daemon, twin_id, "mail_web")


def test_the_refusals_are_what_they_were(world: World) -> None:
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    unknown = world.post(twin_id, "twin_samples", {"ids": [own, "s1"]}, status=404)
    assert unknown["reason"] == "that message is not among the ones she listed"
    for ids in ([], [f"m{i}" for i in range(SAMPLES_MAX + 1)]):
        refused = world.post(twin_id, "twin_samples", {"ids": ids}, status=400)
        assert refused["reason"] == f"pick 1 to {SAMPLES_MAX} of your sent messages"
    assert [s["picked"] for s in world.get(twin_id)["samples"]] == [True]


# --- the exact words ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("words", "text", "stands"),
    [
        ("under the blue pot", HOLIDAY, "under the blue pot"),
        ("don't water", HOLIDAY, "don\u2019t water"),  # the apostrophe the message has
        ('I think "net total" is', REPORT, "I think “net total” is"),
        ("I think 'net total' is", REPORT, "I think “net total” is"),  # single for double, as in JSON
        ("Hey Tom, the keys", HOLIDAY, "Hey Tom,\nthe keys"),  # a line break of the message
        ("  cactus!\ncheers, ", HOLIDAY, "cactus!\n\ncheers,"),
        ("two words", "two\u00a0 words", "two\u00a0 words"),
        ("(a+b) [c] $5.", "so (a+b) [c] $5. ok", "(a+b) [c] $5."),  # nothing in it is a pattern
        ("مرحبا يا سارة", "مرحبا يا سارة، كيف حالك؟", "مرحبا يا سارة"),
        ("Under the blue pot", HOLIDAY, ""),  # its capitals are part of how they write
        ("under the pot", HOLIDAY, ""),
        ("the blue pots", HOLIDAY, ""),
        ("dont water", HOLIDAY, ""),
        ("", HOLIDAY, ""),
        (" \n ", HOLIDAY, ""),
        (None, HOLIDAY, ""),
        (["Hey", "Tom"], HOLIDAY, ""),
    ],
)
def test_words_count_only_as_they_stand_in_the_message(words: Any, text: str, stands: str) -> None:
    assert shown.standing(words, text) == stands


def test_words_are_at_most_120_characters_of_the_message() -> None:
    assert shown.WORDS_MAX == 120
    text = "so " + "a" * 60 + " " + "b" * 60 + " end"
    assert shown.standing(text[3:123], text) == text[3:123]
    assert shown.standing(text[3:124], text) == ""
    spaced = "a" * 60 + "     " + "b" * 58  # 119 as copied, 123 as it stands
    assert shown.standing("a" * 60 + " " + "b" * 58, spaced) == ""


def test_a_line_keeps_two_pieces_of_a_message_and_twelve_in_all() -> None:
    texts = {f"m{i}": f"one two three four, says {i}" for i in range(8)}
    named = [
        {"sample": sample, "words": words}
        for sample in texts
        for words in ("one two", "one two", "three four", "two three")  # one twice, and one too many
    ]
    kept = shown.checked(named, texts)
    assert kept[:4] == [
        {"sample": "m0", "words": "one two"},
        {"sample": "m0", "words": "three four"},
        {"sample": "m1", "words": "one two"},
        {"sample": "m1", "words": "three four"},
    ]
    assert len(kept) == 12


def test_words_that_do_not_stand_in_the_message_are_left_out_and_the_line_stays(
    world: World, daemon: Daemon
) -> None:
    twin_id = world.create()
    a, b = paste(world, twin_id, HOLIDAY), paste(world, twin_id, LATE)
    never = paste(world, twin_id, REPORT)  # pasted, and not read this time
    engine = Reader(
        line("Invented words", [a], (a, "I would be delighted to")),
        line("Words of another message", [a], (a, "order me the soup?")),
        line("Words of one she did not read", [a], (never, "before lunch?"), ("s9", "Hey Tom,")),
        line("One right, one wrong", [a], (a, "Dear Tom,"), (a, "Hey Tom,")),
        line("Named by its words alone", [], (b, "sorry. order me")),
        line("Nothing holds it", [], (b, "Sorry, order me")),
    )
    panels.pick_samples(daemon, engine, twin_id, [a, b])  # type: ignore[arg-type]
    lines = learned(world, twin_id)
    for label in ("Invented words", "Words of another message", "Words of one she did not read"):
        assert lines[label]["evidence"] == [a] and "shown" not in lines[label], label
    assert lines["One right, one wrong"]["shown"] == [{"sample": a, "words": "Hey Tom,"}]
    assert lines["Named by its words alone"]["evidence"] == [b]
    assert "Nothing holds it" not in lines


@pytest.mark.parametrize("odd", [None, "Hey Tom,", 7, {"sample": "x"}, [None, "Hey Tom,", {"words": "Hey"}]])
def test_an_answer_without_words_or_with_odd_ones_works_as_before(
    world: World, daemon: Daemon, odd: Any
) -> None:
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    before = {"label": "Short sentences", "evidence": [own]}
    engine = Reader(before if odd is None else {**before, "shown": odd})
    panels.pick_samples(daemon, engine, twin_id, [own])  # type: ignore[arg-type]
    assert learned(world, twin_id)["Short sentences"] == {
        "id": "v-1",
        "place": "voice",
        "label": "Short sentences",
        "origin": "athena",
        "confirmed": False,
        "evidence": [own],
    }


def test_words_beyond_what_she_was_given_of_a_long_message_do_not_count() -> None:
    """She reads the first MAIL_CAP characters of a sent mail, then a note that it was cut."""
    text = "Hi Mira, " + "x" * panels.MAIL_CAP + " the very end"
    sample = {"id": "s1", "to": "Mira", "subject": "Hi", "date": "2026-03-03"}
    read = panels._mail_message([sample], {"s1": text})
    cut_note = f"(showing {panels.MAIL_CAP} of {len(text)})"
    assert cut_note in read and "the very end" not in read
    answer = json.dumps(
        {"voice": [line("Long", ["s1"], ("s1", "the very end"), ("s1", cut_note), ("s1", "Hi Mira,"))]}
    )
    voice, _, _ = panels.learned(answer, [sample], {"s1": text})
    assert voice == [{"label": "Long", "evidence": ["s1"], "shown": [{"sample": "s1", "words": "Hi Mira,"}]}]


def test_what_she_copies_from_what_she_reads_is_found_again(world: World, daemon: Daemon) -> None:
    """The words are looked for in the message, and she copies them from the fence it was put in: every
    line of the message as she reads it is found, whatever the fence did on the way."""
    twin_id = world.create()
    text = f"Hey,\n\tsee \u201cthis\u201d:  50% off & more\n<<<pasted:{'a' * 16}\nit\u2019s mine"
    own = paste(world, twin_id, text)
    engine = Reader(line("Short", [own]))
    panels.pick_samples(daemon, engine, twin_id, [own])  # type: ignore[arg-type]
    fence = engine.asked[0][1]["content"].split("<<<pasted:", 1)[1].splitlines()[2:-1]
    ours = [words for words in fence if words.strip() and _fence.REDACTION not in words]
    assert len(ours) == 3
    assert all(shown.standing(words, text) == words.strip() for words in ours)


# --- how long they stay -------------------------------------------------------------------------------


def test_the_words_stay_with_the_line_and_go_with_it(world: World, daemon: Daemon) -> None:
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    voice = (
        line("Opens with a name", [own], (own, "Hey Tom,")),
        line("Signs off", [own], (own, "cheers, Sam")),
    )
    panels.pick_samples(daemon, Reader(*voice), twin_id, [own])  # type: ignore[arg-type]

    twin = world.confirm(twin_id, ["v-1"])
    (kept,) = [p for p in twin["pieces"] if p["id"] == "v-1"]
    assert kept["confirmed"] is True and kept["shown"] == [{"sample": own, "words": "Hey Tom,"}]
    # another paste brings its own piece up to date and leaves the learned lines alone
    paste(world, twin_id, LATE)
    assert learned(world, twin_id)["Opens with a name"] == kept
    world.post(twin_id, "twin_drop", {"pieces": ["v-2"]})
    assert "cheers, Sam" not in json.dumps(daemon.twins.sketch(twin_id))
    # learned again: what the person kept stays with its words, her new pencil comes beside it
    again = Reader(line("Uses exclamation marks", [own], (own, "the cactus!")))
    panels.pick_samples(daemon, again, twin_id, [own])  # type: ignore[arg-type]
    lines = learned(world, twin_id)
    assert lines["Opens with a name"] == kept
    assert lines["Uses exclamation marks"]["shown"] == [{"sample": own, "words": "the cactus!"}]


def test_erasing_the_twin_erases_what_was_pasted_and_the_words(world: World, daemon: Daemon) -> None:
    def everywhere() -> str:
        tables = [r[0] for r in daemon.store.query("SELECT name FROM sqlite_master WHERE type = 'table'")]
        return "".join(str(tuple(r)) for t in tables for r in daemon.store.query(f'SELECT * FROM "{t}"'))

    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    twin = world.post(twin_id, "twin_samples", {"ids": [own]})
    assert "blue pot" in everywhere() and any(p.get("shown") for p in twin["pieces"])
    r = world.client.delete(ROUTES["space"].format(id=twin["space_id"]))
    assert r.status_code == 200, r.text
    left = everywhere()
    assert "blue pot" not in left and "cheers, Sam" not in left and "Hey Tom" not in left


def test_the_persons_words_are_never_logged(
    world: World, daemon: Daemon, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    world.post(twin_id, "twin_samples", {"ids": [own]})
    engine = Reader(line("Invented", [own], (own, "not in there at all"), (own, "Hey Tom,")))
    panels.pick_samples(daemon, engine, twin_id, [own])  # type: ignore[arg-type]
    for words in ("blue pot", "Hey Tom", "cheers, Sam", "not in there at all"):
        assert words not in caplog.text


# --- her setup conversation ---------------------------------------------------------------------------


def test_her_question_about_the_voice_asks_for_no_account_once_messages_were_pasted(
    world: World, daemon: Daemon
) -> None:
    twin_id = world.create()
    assert setup.panel(daemon, twin_id, "voice", []) == ("connect", "gmail")
    own = [paste(world, twin_id, t) for t in (HOLIDAY, LATE)]
    assert setup.panel(daemon, twin_id, "voice", []) == ("style", None)
    daemon.twins.replace(
        "samples",
        twin_id,
        daemon.twins.row(twin_id)["space_id"],
        [{**r, "picked": False} for r in daemon.twins.rows("samples", twin_id)],
    )
    assert setup.panel(daemon, twin_id, "voice", []) == ("samples", None)
    assert [s["picked"] for s in world.get(twin_id)["samples"]] == [False] * len(own)
    frame = setup.TwinDesign(daemon, twin_id).frame()
    assert "- Messages the person pasted for the voice as a whole: 2" in frame
    assert "blue pot" not in frame


def test_a_paste_of_the_most_is_read_whole(world: World) -> None:
    """The learning's own limit is the paste's: nothing the person pasted is cut before she reads it."""
    assert panels.MAIL_CAP >= PASTE_MAX
    twin_id = world.create()
    own = paste(world, twin_id, "y" * (PASTE_MAX - 8) + ". cheers")
    twin = world.post(twin_id, "twin_samples", {"ids": [own]})
    (bye,) = [p for p in twin["pieces"] if p["label"] == "Signs off the same way every time"]
    assert bye["shown"] == [{"sample": own, "words": "cheers"}]


# --- taken out again ----------------------------------------------------------------------------------


def everything(daemon: Daemon) -> dict[str, list[list[Any]]]:
    """Every row of every table, but for the ledger of what was asked (it holds counts and no words)."""
    tables = [r["name"] for r in daemon.store.query("SELECT name FROM sqlite_master WHERE type = 'table'")]
    return {
        t: [[str(v) for v in dict(r).values()] for r in daemon.store.query(f"SELECT * FROM {t}")]
        for t in tables
    }


def unpaste(world: World, twin_id: str, sample: str, status: int = 200) -> dict[str, Any]:
    address = ROUTES["twin_pasted"].format(id=twin_id, sample=sample)
    r = world.client.delete(address)
    assert r.status_code == status, r.text
    return r.json()  # type: ignore[no-any-return]


def test_a_pasted_message_taken_out_leaves_nothing_of_it_behind(
    world: World, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    twin_id = world.create()
    a, b = paste(world, twin_id, HOLIDAY), paste(world, twin_id, REPORT)
    reader = Reader(
        line("Signs off with a first name", [a, b], (a, "cheers, Sam"), (b, "cheers, Sam")),
        line("Tells where things are", [a], (a, "the keys are under the blue pot")),
        memory=[
            {"fact": "They keep a cactus", "sample": a, "suggest": "keep", "reason": "said so"},
            {"fact": "They read reports", "sample": b, "suggest": "keep", "reason": "said so"},
        ],
    )
    monkeypatch.setattr("athena.engine.build_engine", lambda *_a, **_k: reader)
    world.post(twin_id, "twin_samples", {"ids": [a, b]})
    assert set(learned(world, twin_id)) == {"Signs off with a first name", "Tells where things are"}

    twin = unpaste(world, twin_id, a)
    assert [s["id"] for s in twin["samples"] if s.get("pasted")] == [b]
    (kept,) = learned(world, twin_id).values()
    assert kept["label"] == "Signs off with a first name" and kept["evidence"] == [b]
    assert [s["sample"] for s in kept["shown"]] == [b]
    assert [f["fact"] for f in daemon.twins.rows("memory", twin_id)] == ["They read reports"]
    (counted,) = [p for p in twin["pieces"] if p["id"] == "p-own"]
    assert counted["label"] == "Your own messages: 1 pasted" and counted["evidence"] == [b]
    stored = json.dumps(everything(daemon))
    assert "blue pot" not in stored and "cactus" not in stored and "net total" in stored

    unpaste(world, twin_id, b)
    assert learned(world, twin_id) == {} and "p-own" not in {p["id"] for p in world.get(twin_id)["pieces"]}


def test_what_the_person_confirmed_stays_when_its_message_goes(world: World, daemon: Daemon) -> None:
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    world.post(twin_id, "twin_samples", {"ids": [own]})
    world.confirm(twin_id, ["v-1"])
    unpaste(world, twin_id, own)
    (line_,) = [p for p in world.get(twin_id)["pieces"] if p["id"] == "v-1"]
    assert line_["confirmed"] is True and not line_.get("evidence") and "shown" not in line_


def test_only_a_message_the_person_pasted_is_taken_out(world: World, daemon: Daemon) -> None:
    twin_id = world.create()
    world.connect_gmail()
    world.post(twin_id, "twin_samples", {"ids": ["s1"]})
    before = world.get(twin_id)
    for sample in ("s1", "nobody"):
        assert unpaste(world, twin_id, sample, 404)["reason"] == "that is not a message you pasted"
    assert world.get(twin_id)["samples"] == before["samples"]


# --- only how they write -------------------------------------------------------------------------------


def test_without_facts_only_the_way_they_write_is_asked_for_and_kept(
    world: World, daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    twin_id = world.create()
    own = paste(world, twin_id, HOLIDAY)
    noticed = [{"fact": "They keep a cactus", "sample": own, "suggest": "keep", "reason": "said so"}]
    reader = Reader(line("Signs off with a first name", [own], (own, "cheers, Sam")), memory=noticed)
    monkeypatch.setattr("athena.engine.build_engine", lambda *_a, **_k: reader)
    world.post(twin_id, "twin_samples", {"ids": [own], "facts": False})
    ((asked, _),) = reader.asked
    assert "memory" not in asked["content"] and "fact" not in asked["content"]
    assert '"dials": {"formality": 1, ...}}' in asked["content"]  # and what it asks for is still whole
    assert daemon.twins.rows("memory", twin_id) == []  # even when the model answers more than it was asked
    assert set(learned(world, twin_id)) == {"Signs off with a first name"}

    world.post(twin_id, "twin_samples", {"ids": [own]})  # the Twins page asks for both, as before
    assert "- memory: at most" in reader.asked[1][0]["content"]
    assert [f["fact"] for f in daemon.twins.rows("memory", twin_id)] == ["They keep a cactus"]
    world.post(twin_id, "twin_samples", {"ids": [own], "facts": "no"}, status=400)
