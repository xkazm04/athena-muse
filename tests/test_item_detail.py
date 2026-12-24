"""The layer under a checklist line (COMPOSITION.md 4, 6; needs.md "The layer under an item"): composed when
it is first opened and kept; choosing an option moves the line's cost; the plan to the day is a timeline
and its line stays unticked; the letter is a draft; a redraw keeps the layer and the choice. The model is
a scripted fake by frame; the sites a mock transport; the generator the scripted one."""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from athena import pictures, web
from athena.app import Daemon
from athena.engine import EngineError, TextDelta, Usage
from athena.needs import detail, lifecycle
from athena.needs import parts as need_parts
from athena.report import chat
from athena.server import create_app
from athena.usage.params import Params

TOKEN = "t"
WORDS = "We are getting married in Prague on 12 September, about 80 guests, a garden party feel."
CHECKLIST = {
    "kind": "checklist",
    "title": "Wedding checklist",
    "items": [
        {"text": "Book the venue", "cost": 4800, "currency": "EUR", "detail": "choose"},
        {"text": "Order the cake", "cost": 450, "currency": "EUR", "detail": "choose"},
        {"text": "Plan to the day", "detail": "plan"},
        {"text": "Letter to the guests", "detail": "letter"},
        {"text": "Buy the rings", "cost": 900, "currency": "EUR"},
    ],
}
CAKE = {
    "brief": "A cake for 80 turns on tiers, flavour and how it is served.",
    "options": [
        {
            "label": "Three-tier buttercream",
            "note": "The usual in Prague",
            "approach": "usual",
            "cost": 520,
            "currency": "EUR",
            "draw": "A three-tier white buttercream wedding cake on a garden table",
        },
        {
            "label": "Sheet cake and a small show cake",
            "note": "Cut in the kitchen",
            "approach": "economic",
            "cost": 260,
            "currency": "EUR",
        },
        {
            "label": "Naked cake with berries",
            "approach": "special",
            "cost": 480,
            "currency": "EUR",
            "draw": "A naked wedding cake with fresh berries",
        },
    ],
    "find": {"what": "wedding cake bakery", "place": "Prague"},
}
SUPPLIERS = {
    "options": [
        {
            "page": 1,
            "label": "Bakeshop Praha naked cake",
            "note": "From 90 CZK a piece",
            "cost": 7200,
            "currency": "CZK",
            "picture": 2,
        },
        {"page": 1, "label": "Bakeshop Praha drip cake", "cost": 9999, "currency": "CZK", "picture": 9},
        {"page": 7, "label": "A page never read"},
    ]
}
PLAN = {
    "brief": "A relaxed day: the ceremony at two, dinner at six.",
    "steps": [
        {"when": "12:00", "text": "Guests arrive"},
        {"when": "14:00", "text": "Ceremony"},
        {"when": "18:00", "text": "Dinner"},
    ],
}
LETTER = {
    "brief": "An invitation; fill in the address before it goes.",
    "to": "Our guests",
    "subject": "Our wedding, 12 September",
    "body": "Dear friends,\n\nWe are getting married on 12 September in [the garden's address]. "
    "Please let us know by [date].",
}
PAGE = """<html><head><title>Bakeshop Praha: wedding cakes</title>
<meta property="og:image" content="https://bakery.example/hero.jpg"></head><body>
<p>Naked cake for 80 guests: 7 200 CZK. Drip cakes on request.</p>
<img src="/naked.png" alt="Naked cake with berries"></body></html>"""
PNG = pictures.png(4, 3, b"\x40\x50\x60", "the bakery's cake")
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64


class Layered:
    """A scripted engine that makes calls with no tools, answering each layer's frame from a table, and
    searches (as Claude Code does) when `found` is given."""

    id = "scripted"
    model = "scripted"
    simulated = True
    cost_estimated = False

    def __init__(
        self, answers: dict[str, Any] | None = None, found: list[dict[str, str]] | None = None
    ) -> None:
        self.answers = answers or {"choose": CAKE, "suppliers": SUPPLIERS, "plan": PLAN, "letter": LETTER}
        self.found = found
        self.sent: list[tuple[str, list[dict[str, Any]]]] = []
        self.searched: list[str] = []
        if found is not None:
            self.search = self._search

    def plain(self, messages: list[dict[str, Any]]) -> Iterator[TextDelta | Usage]:
        system = messages[0]["content"]
        frame = next(
            k
            for k, f in (
                ("choose", detail.CHOOSE_FRAME),
                ("suppliers", detail.SUPPLIERS_FRAME),
                ("plan", detail.PLAN_FRAME),
                ("letter", detail.LETTER_FRAME),
            )
            if system.startswith(f[:40])
        )
        self.sent.append((frame, messages))
        answer = self.answers[frame]
        if isinstance(answer, Exception):
            raise answer
        yield TextDelta(answer if isinstance(answer, str) else json.dumps(answer))
        yield Usage(10, 10, 0.001)

    def _search(self, query: str, limit: int) -> Iterator[Any]:
        self.searched.append(query)
        yield from (self.found or [])[:limit]
        yield Usage(5, 5, 0.03)

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> Iterator[Any]:
        raise AssertionError("a layer makes calls with no tools")


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    yield d
    d.store.close()


@pytest.fixture(autouse=True)
def _web(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    web._ROBOTS.clear()
    web._LOOSE.clear()
    monkeypatch.setattr(web, "resolve", lambda host: ["93.184.216.34"])
    seen: list[str] = []
    answers = {
        "https://bakery.example/cakes": (PAGE.encode(), "text/html"),
        "https://bakery.example/hero.jpg": (JPEG, "image/jpeg"),
        "https://bakery.example/naked.png": (PNG, "image/png"),
    }

    def answer(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        found = answers.get(str(request.url))
        if found is None:
            return httpx.Response(404)
        return httpx.Response(200, content=found[0], headers={"content-type": found[1]})

    monkeypatch.setattr(web, "TRANSPORT", httpx.MockTransport(answer))
    yield seen
    web._ROBOTS.clear()
    web._LOOSE.clear()


def _need(daemon: Daemon) -> str:
    need = lifecycle.start(daemon, WORDS)["id"]
    daemon.conversation.append(need, "person", WORDS)
    tied = need_parts.keep(daemon, need, json.loads(json.dumps(CHECKLIST)), [])
    assert not isinstance(tied, str)
    return need


def _key(text: str) -> str:
    return f"Wedding checklist/{text}"


def _line(daemon: Daemon, need: str, text: str) -> dict[str, Any]:
    [line] = daemon.records.latest(need, "item", _key(text))
    return dict(line)


def _composed(daemon: Daemon, engine: Any, need: str, text: str) -> list[dict[str, Any]]:
    return list(detail.compose(daemon, engine, need, _key(text)))


def _checklist(daemon: Daemon, need: str) -> dict[str, Any]:
    part = {
        "kind": "checklist",
        "title": "Wedding checklist",
        "binding": {"kind": "item", "filter": {"list": "Wedding checklist"}},
    }
    shown = chat.shown(daemon, need, [part])
    return dict(shown["values"]["part-1"]["checklist"])


def test_a_choose_layer_is_composed_from_what_is_usual_then_the_suppliers_found_and_kept(
    disk: Daemon, monkeypatch: pytest.MonkeyPatch, _web: list[str]
) -> None:
    monkeypatch.setattr(pictures, "DRAW", pictures.scripted)
    need = _need(disk)
    engine = Layered(found=[{"url": "https://bakery.example/cakes", "title": "Bakeshop Praha"}])
    events = _composed(disk, engine, need, "Order the cake")
    assert [e["type"] for e in events] == ["start", "text", "detail", "detail", "done"]
    assert len({e["turn_id"] for e in events}) == 1 and [e["seq"] for e in events] == [1, 2, 3, 4, 5]
    first, last = events[2]["detail"], events[3]["detail"]
    assert [o["approach"] for o in first["options"]] == ["usual", "economic", "special"]
    assert first["assumed"] is True and first["kind"] == "choose" and first["key"] == _key("Order the cake")
    # a general choice's pictures are generated and say so; the option with nothing to draw has none
    drawn = [o.get("picture") for o in first["options"]]
    assert drawn[0]["origin"] == "generated" and drawn[1] is None and drawn[2]["origin"] == "generated"
    # the suppliers come from the page read: its address, only the figure it states, a picture it shows
    suppliers = [o for o in last["options"] if "site" in o]
    assert [o["label"] for o in suppliers] == ["Bakeshop Praha naked cake", "Bakeshop Praha drip cake"]
    naked, drip = suppliers
    assert naked["site"] == "https://bakery.example/cakes" and (naked["cost"], naked["currency"]) == (
        7200,
        "CZK",
    )
    assert naked["picture"]["origin"] == "site" and naked["picture"]["site"] == "https://bakery.example/cakes"
    assert naked["picture"]["alt"] == "Naked cake with berries"
    assert (
        "cost" not in drip and "picture" not in drip
    )  # a figure the page does not state, a picture it does not show
    # the query carries the item and the place only; the suppliers' call reads the page fenced
    assert engine.searched == ["wedding cake bakery Prague"]
    suppliers_call = next(m for f, m in engine.sent if f == "suppliers")
    assert "<<<" in suppliers_call[1]["content"] and "7 200 CZK" in suppliers_call[1]["content"]
    assert "12 September" not in suppliers_call[1]["content"]  # the need's words stay out of it
    assert events[-1]["cost_usd"] == pytest.approx(0.002)
    # kept: read again as composed, no call made
    calls = len(engine.sent)
    kept = detail.get(disk, need, _key("Order the cake"))
    assert kept == last and len(engine.sent) == calls
    reads = [r for r in disk.receipts.page(need, 20)["receipts"] if r["action"] == "page_read"]
    assert [r["target"] for r in reads] == ["https://bakery.example/cakes"]


def test_without_reading_no_search_is_made_and_the_general_options_stand(
    disk: Daemon, _web: list[str]
) -> None:
    need = _need(disk)
    Params(disk.settings).set("read_sites", False)
    engine = Layered(found=[{"url": "https://bakery.example/cakes", "title": "Bakeshop Praha"}])
    events = _composed(disk, engine, need, "Order the cake")
    assert [e["type"] for e in events] == ["start", "text", "detail", "done"]
    assert engine.searched == [] and _web == []
    assert all("picture" not in o for o in events[2]["detail"]["options"])  # no generator set up: none drawn
    # an engine that cannot search adds no supplier either
    Params(disk.settings).set("read_sites", True)
    events = _composed(disk, Layered(), need, "Book the venue")
    assert [e["type"] for e in events] == ["start", "text", "detail", "done"]


def test_choosing_an_option_moves_the_lines_cost_and_the_total(disk: Daemon) -> None:
    need = _need(disk)
    engine = Layered(found=[{"url": "https://bakery.example/cakes", "title": "Bakeshop Praha"}])
    _composed(disk, engine, need, "Order the cake")
    before = _checklist(disk, need)
    assert before["cost_total"] == 6150 and before["cost_currency"] == "EUR"
    economic = next(
        o
        for o in detail.get(disk, need, _key("Order the cake"))["options"]
        if o.get("approach") == "economic"
    )
    chosen = detail.choose(disk, need, _key("Order the cake"), economic["id"])
    assert [o["id"] for o in chosen["options"] if o.get("chosen")] == [economic["id"]]
    line = _line(disk, need, "Order the cake")
    assert (line["body"]["cost"], line["body"]["currency"], line["origin"]["ref"]) == (260, "EUR", "assumed")
    assert _checklist(disk, need)["cost_total"] == 5960
    # a supplier's option: its figure is the page's, kept with the page as its source, in its own currency
    naked = next(o for o in chosen["options"] if o["label"] == "Bakeshop Praha naked cake")
    detail.choose(disk, need, _key("Order the cake"), naked["id"])
    line = _line(disk, need, "Order the cake")
    assert (line["body"]["cost"], line["body"]["currency"]) == (7200, "CZK")
    assert line["origin"] == {"kind": "site", "ref": "https://bakery.example/cakes"}
    after = _checklist(disk, need)
    assert (after["cost_total"], after["cost_apart"]) == (5700, 1)  # never converted: counted apart
    marked = [
        o["label"] for o in detail.get(disk, need, _key("Order the cake"))["options"] if o.get("chosen")
    ]
    assert marked == ["Bakeshop Praha naked cake"]
    with pytest.raises(Exception, match="no option"):
        detail.choose(disk, need, _key("Order the cake"), "opt-nothere")


def test_a_redraw_with_the_same_words_keeps_the_layer_and_the_choice(disk: Daemon) -> None:
    need = _need(disk)
    _composed(disk, Layered(), need, "Order the cake")
    economic = next(
        o
        for o in detail.get(disk, need, _key("Order the cake"))["options"]
        if o.get("approach") == "economic"
    )
    detail.choose(disk, need, _key("Order the cake"), economic["id"])
    redrawn = json.loads(json.dumps(CHECKLIST))
    redrawn["items"][1] = {
        "text": "Order the cake",
        "cost": 600,
        "currency": "EUR",
    }  # a new estimate, no layer named
    need_parts.keep(disk, need, redrawn, [])
    line = _line(disk, need, "Order the cake")
    assert (line["body"]["cost"], line["body"]["detail"], line["origin"]["ref"]) == (260, "choose", "assumed")
    assert detail.get(disk, need, _key("Order the cake")) is not None


def test_the_plan_to_the_day_is_a_timeline_and_its_line_stays_unticked(disk: Daemon) -> None:
    need = _need(disk)
    events = _composed(disk, Layered(), need, "Plan to the day")
    assert [e["type"] for e in events] == ["start", "text", "detail", "done"]
    layer = events[2]["detail"]
    assert layer["kind"] == "plan" and layer["options"] == [] and layer["assumed"] is True
    [part] = layer["plan"]["blocks"]
    assert part["kind"] == "timeline" and part["variant"] == "schedule"
    steps = layer["plan"]["values"]["plan"]["timeline"]["steps"]
    assert [s["text"] for s in steps] == ["Guests arrive", "Ceremony", "Dinner"]
    assert _line(disk, need, "Plan to the day")["body"].get("done") is not True
    assert "never say it is done" in detail.PLAN_FRAME


def test_the_letter_is_a_draft_and_nothing_is_sent(disk: Daemon) -> None:
    need = _need(disk)
    events = _composed(disk, Layered(), need, "Letter to the guests")
    layer = events[2]["detail"]
    assert layer["kind"] == "letter" and layer["letter"]["to"] == "Our guests"
    assert "[the garden's address]" in layer["letter"]["body"]
    assert "Nothing is sent" in detail.LETTER_FRAME
    assert not [
        r
        for r in disk.receipts.page(need, 20)["receipts"]
        if r["action"] not in ("page_read",) and "send" in r["action"]
    ]


def test_a_layer_that_cannot_be_composed_says_why_and_keeps_nothing(disk: Daemon) -> None:
    need = _need(disk)
    events = _composed(disk, Layered({"letter": "no json here"}), need, "Letter to the guests")
    assert [e["type"] for e in events] == ["start", "error"]
    assert events[-1]["reason_code"]["code"] == "detail.unread"
    events = _composed(
        disk, Layered({"letter": EngineError("the plan's limit is reached")}), need, "Letter to the guests"
    )
    assert events[-1]["reason_code"]["code"] == "detail.engine"
    assert detail.get(disk, need, _key("Letter to the guests")) is None
    with pytest.raises(Exception, match="no layer"):
        detail.compose(disk, Layered(), need, _key("Buy the rings"))


def test_the_routes_take_any_revisions_record_id(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    need = _need(disk)
    engine = Layered()
    monkeypatch.setattr("athena.engine.for_daemon", lambda *a, **k: engine)
    client = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    first = _line(disk, need, "Order the cake")["id"]
    url = f"/spaces/{need}/items/{first}/detail"
    assert client.get(url).status_code == 404  # not composed yet
    with client.stream("POST", url) as streamed:
        events = [json.loads(line) for line in streamed.iter_lines() if line]
    assert [e["type"] for e in events] == ["start", "text", "detail", "done"]
    assert client.get(url).json() == events[2]["detail"]
    economic = next(o for o in events[2]["detail"]["options"] if o.get("approach") == "economic")
    chosen = client.post(f"/spaces/{need}/items/{first}/choose", json={"option": economic["id"]})
    assert chosen.status_code == 200
    latest = _line(disk, need, "Order the cake")["id"]
    assert latest != first  # the choice is a new revision; the first one's id still names the line
    assert client.get(f"/spaces/{need}/items/{latest}/detail").json()["key"] == _key("Order the cake")
    other = lifecycle.start(disk, "Sell our flat")["id"]
    assert client.get(f"/spaces/{other}/items/{first}/detail").status_code == 404
    assert client.post(f"/spaces/{need}/items/{first}/choose", json={}).status_code == 400


def test_erasing_the_need_takes_its_layers(disk: Daemon) -> None:
    need = _need(disk)
    _composed(disk, Layered(), need, "Letter to the guests")
    disk.spaces.erase(need)
    assert disk.store.query("SELECT COUNT(*) AS n FROM item_details", ())[0]["n"] == 0


def test_a_layer_offers_at_most_the_options_a_question_does(disk: Daemon) -> None:
    need = _need(disk)
    Params(disk.settings).set("options_max", 2)  # a layer still offers the usual, the economic, the special
    more = {**CAKE, "options": [*CAKE["options"], {"label": "Cupcake tower", "cost": 300, "currency": "EUR"}]}
    engine = Layered({**Layered().answers, "choose": more})
    events = _composed(disk, engine, need, "Order the cake")
    assert len(events[2]["detail"]["options"]) == 3
    assert "3 to 3 ways" in engine.sent[0][1][0]["content"]
    Params(disk.settings).set("options_max", 6)
    events = _composed(disk, engine, need, "Book the venue")
    assert len(events[2]["detail"]["options"]) == 4


def test_a_page_that_cannot_be_read_gives_way_to_the_next_the_search_found(
    disk: Daemon, _web: list[str]
) -> None:
    need = _need(disk)
    found = [
        {"url": "https://gone.example/cakes", "title": "Gone"},
        {"url": "https://bakery.example/cakes", "title": "Bakeshop Praha"},
    ]
    events = _composed(disk, Layered(found=found), need, "Order the cake")
    suppliers = [o for o in events[3]["detail"]["options"] if "site" in o]
    assert suppliers and all(o["site"] == "https://bakery.example/cakes" for o in suppliers)
    reads = [
        (r["target"], r["outcome"])
        for r in disk.receipts.page(need, 20)["receipts"]
        if r["action"] == "page_read"
    ]
    assert sorted(reads) == [("https://bakery.example/cakes", "ok"), ("https://gone.example/cakes", "failed")]
    assert detail.FOUND_MAX > detail.SUPPLIERS_MAX


def test_a_layer_left_mid_compose_is_still_composed_and_kept_and_its_line_never_stays_busy(
    disk: Daemon,
) -> None:
    """UI night: the window was closed on a layer after its first line; the server left the stream where it
    stood, so the layer was never kept and its line answered "being composed already" until a restart."""
    need = _need(disk)
    key = _key("Order the cake")
    lines = detail.stream(disk, Layered(), need, key)
    assert json.loads(next(lines))["type"] == "start"
    # nobody reads on, and nobody closes the stream: as a server leaves the stream of a window that went
    deadline = time.monotonic() + 5
    while detail.get(disk, need, key) is None and time.monotonic() < deadline:
        time.sleep(0.02)
    assert detail.get(disk, need, key) is not None
    assert (need, key) not in detail._COMPOSING
    again = list(detail.stream(disk, Layered(), need, key))
    assert "space_busy" not in b"".join(again).decode()
