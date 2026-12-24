"""How a page comes together (COMPOSITION.md): the seams the panel, detail and overview packages fill. Each
stub answers nothing, or says it is not built, until its package fills it; the reply's mode and its fourth
thread are wired in `needs/threads.py`; a look carries its palette; a checklist line keeps its cost and
its layer."""

from __future__ import annotations

from typing import Any

import pytest

from athena import pictures, web
from athena.app import Daemon
from athena.contracts import CHARACTER_PRESETS, OverviewSpec
from athena.engine import TextDelta, Usage
from athena.errors import ApiError
from athena.needs import detail, lifecycle, part_prompts, threads
from athena.needs import overview as need_overview
from athena.records.kinds import validate
from athena.report import chat
from athena.spaces import character_of
from athena.usage.params import Params
from test_need_threads import OUTLINE, Threaded, _of, _turn

SPEC: OverviewSpec = {
    "kind": "collage",
    "title": "The trip at a glance",
    "tiles": [{"id": "t1", "label": "Flights", "price": 2400.0, "currency": "EUR"}],
    "assumed": True,
}


def test_nothing_is_found_kept_or_drawn_before_it_was_made(daemon: Daemon) -> None:
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    engine = Threaded()
    assert pictures.from_site(daemon, need, "https://example.com/cakes", limit=4) == []
    assert pictures.generate(daemon, need, "a three-tier white cake", n=2) == []
    assert pictures.path_of(daemon, need, "pic_x") is None
    assert web.find(daemon, engine, "wedding cakes Prague", limit=5) == []  # type: ignore[arg-type]
    assert detail.get(daemon, need, "Wedding/Cake") is None
    assert need_overview.latest(daemon, need) is None


def test_the_part_prompts_moved_unchanged() -> None:
    slot = {"id": "s", "kind": "checklist", "title": "Papers", "holds": "x", "variant": "groups"}
    assert part_prompts.lines_for(slot) == (  # type: ignore[arg-type]
        part_prompts.LINES_OF["checklist"] + "\n" + part_prompts.DRAWN_AS["groups"]
    )
    assert part_prompts.lines_for({**slot, "variant": "plain"}) == part_prompts.LINES_OF["checklist"]  # type: ignore[arg-type]
    assert not hasattr(threads, "LINES_OF") and not hasattr(threads, "DRAWN_AS")


def test_the_outline_names_the_mode_only_while_questions_come_first(daemon: Daemon) -> None:
    need, events = _turn(daemon, Threaded({**OUTLINE, "mode": "questions"}))
    assert _of(events, "outline")[0]["mode"] == "questions"
    [kept] = [p for p in daemon.conversation.list(need)[-1]["parts"] or [] if p["kind"] == "outline"]
    assert kept["mode"] == "questions"
    _, answered = _turn(daemon, Threaded({**OUTLINE, "mode": "later"}))
    assert "mode" not in _of(answered, "outline")[0]  # omitted: answered first
    Params(daemon.settings).set("questions_first", False)
    off, plain = _turn(daemon, Threaded({**OUTLINE, "mode": "questions"}))
    assert "mode" not in _of(plain, "outline")[0]
    assert all("mode" not in p for p in daemon.conversation.list(off)[-1]["parts"] or [])
    assert threads.mode_of("questions", True) == "questions" and threads.mode_of(None, True) == "answer"


class Drawing(Threaded):
    """Threaded, with the overview's one call answered too."""

    def plain(self, messages: list[dict[str, Any]]) -> Any:
        if messages[0]["content"] == "Draw the overview.":
            self.sent.append(("overview", messages, []))
            return iter([TextDelta("{}"), Usage(1, 1, self.cost)])
        return super().plain(messages)


def test_the_overview_is_drawn_once_the_parts_are_in_and_counted_like_a_part(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[need_overview.OverviewContext] = []

    def draw(_d: Daemon, _e: Any, _s: str, context: need_overview.OverviewContext) -> OverviewSpec:
        seen.append(context)
        context["call"](
            [{"role": "system", "content": "Draw the overview."}, {"role": "user", "content": "."}]
        )
        return SPEC

    monkeypatch.setattr(need_overview, "draw", draw)
    engine = Drawing()
    engine.cost = 0.01
    need, events = _turn(daemon, engine)
    [context] = seen
    route, book = threads.slot_id("The route"), threads.slot_id("Book first")
    assert [s["id"] for s in context["slots"]] == [route, book] and context["mode"] == "answer"
    assert {b["id"] for b in context["blocks"]} == {route, book} == set(context["values"])
    assert "Japan" in context["need"]
    parts = [e for e in _of(events, "blocks")]
    drawn = parts[-1]["shown"]
    assert drawn["blocks"] == [
        {"id": "overview", "kind": "overview", "title": SPEC["title"], "span": 12, "config": {}}
    ]
    assert drawn["values"] == {"overview": {"overview": SPEC}} and len(parts) == 3
    kinds = [e["type"] for e in events]
    assert kinds.index("blocks") < len(kinds) - 1 and kinds[-1] == "done"
    calls = len(engine.sent)  # the outline, two parts, the overview and the talk's two rounds
    assert calls == 6 and _of(events, "done")[0]["cost_usd"] == pytest.approx(0.01 * calls)
    stored = daemon.conversation.list(need)[-1]["parts"] or []
    assert [p["shown"]["blocks"][0]["id"] for p in stored if p["kind"] == "blocks"][-1] == "overview"


def test_no_overview_while_it_is_off_or_no_checklist_or_table_was_filled(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[Any] = []
    monkeypatch.setattr(need_overview, "draw", lambda *a: seen.append(a) or SPEC)
    timeline = {"slots": [OUTLINE["slots"][0]]}  # type: ignore[index]
    _, only_steps = _turn(daemon, Threaded(timeline))
    failed = {"The route": {"steps": []}, "Book first": "no lines here"}
    _, unfilled = _turn(daemon, Threaded(parts=failed))
    Params(daemon.settings).set("overview_thread", False)
    _, off = _turn(daemon, Threaded())
    assert seen == []
    for events in (only_steps, unfilled, off):
        assert all(b["id"] != "overview" for e in _of(events, "blocks") for b in e["shown"]["blocks"])


def test_a_look_carries_its_palette_and_the_celebration_wears_pearl() -> None:
    p = CHARACTER_PRESETS["celebration"]
    look = {**p["axes"], "preset": "celebration", "hue": p["hue"], "palette": "pearl"}
    assert character_of(look, "person")["palette"] == "pearl"
    assert "palette" not in character_of({**look, "palette": None}, "person")
    with pytest.raises(ApiError) as refused:
        character_of({**look, "palette": "neon"}, "person")
    assert refused.value.code is not None and refused.value.code["code"] == "character.palette"
    assert threads.character_of({"preset": "celebration"})["palette"] == "pearl"  # type: ignore[index]
    assert threads.character_of({"preset": "celebration", "palette": "dune"})["palette"] == "dune"  # type: ignore[index]
    assert "palette" not in threads.character_of({"preset": "journey"})  # type: ignore[operator]


def test_a_checklist_line_keeps_its_cost_and_its_layer(daemon: Daemon) -> None:
    line = validate(
        "item", {"list": "Wedding", "text": "Cake", "cost": 450, "currency": "eur", "detail": "choose"}
    )
    assert (line["cost"], line["currency"], line["detail"]) == (450.0, "EUR", "choose")
    for bad in ({"cost": -1}, {"cost": "a lot"}, {"currency": "euros"}, {"detail": "pick"}):
        with pytest.raises(ApiError):
            validate("item", {"list": "Wedding", "text": "Cake", **bad})
    need = lifecycle.start(daemon, "Plan our wedding")["id"]
    daemon.records.put(need, "item", line, "athena")
    daemon.records.put(need, "item", {"list": "Wedding", "text": "Rings"}, "athena")
    part = {
        "kind": "checklist",
        "title": "Wedding",
        "binding": {"kind": "item", "filter": {"list": "Wedding"}},
    }
    shown = chat.shown(daemon, need, [part])
    lines = {i["text"]: i for i in shown["values"]["part-1"]["checklist"]["items"]}
    cake, rings = lines["Cake"], lines["Rings"]
    assert (cake["cost"], cake["currency"], cake["detail"]) == (450.0, "EUR", "choose")
    assert not {"cost", "currency", "detail"} & set(rings)


def test_a_table_is_told_to_hold_what_is_known_never_a_placeholder_in_every_row() -> None:
    # played (UI night, the appointments): "Add your off-shift times" and "Not booked yet" in every row
    told = part_prompts.LINES_OF["table"]
    assert "never the same words in every row" in told and "leave such a column out" in told


def test_a_checklist_is_told_to_hold_as_many_lines_as_the_person_named() -> None:
    # played (UI night, the mortgage): "a list of 14 documents" drawn as 15 lines beside "check all 14"
    assert "give that many lines, one each" in part_prompts.LINES_OF["checklist"]


def test_a_table_is_told_its_unknowns_its_money_its_answer_and_one_kind_of_row() -> None:
    # played (UI night, critic): "CZK 0" for effects not known, "170,000 CZK" written in a cell beside
    # "CZK 9,200,000", the café's reorder points the last of five columns, and the sale's price table
    # mixing factors with examples
    table = part_prompts.LINES_OF["table"]
    assert "A cell you do not know is null, never 0" in table
    assert "its number goes in a money column" in table
    assert "comes right after the first" in table
    assert "One table holds one kind of row" in table
    # played again (batch 3): told to give examples a table of their own, the sale's redraw kept them, since
    # a part is one table; it is told to leave them out, and that a column only some rows fill is the sign
    assert "leave rows of another kind out" in table
    assert "a column only some rows fill" in table
