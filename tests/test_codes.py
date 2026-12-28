"""The daemon's words travel as codes (docs/features/arabic.md, Decisions): one registry holds every code
with its English, the window's test reads its export, and every code an answer carries words the English
beside it, with the values its slots name.

Each area's answers are held to their codes here: Develop (the outcome, the view and what closing does),
then the cards, the refusals and the rest."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any, cast

import pytest
from starlette.testclient import TestClient

from athena import codes, gate, rulebook
from athena.app import Daemon
from athena.codes import REGISTRY, english, phrase, refusals, said
from athena.connectors import part
from athena.connectors.oauth import OAuthFlow
from athena.contracts import LABEL_MAX, ROUTES
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.routines import store as routine_store
from athena.turn import dispatch, execute
from athena.twins import missions, web
from athena.twins import view as twin_view
from browser_kit import ORIGIN, FakeShell, trust
from codes_kit import worded
from develop_kit import OUTCOME, project, view

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    """A daemon on disk whose signed cards run, as her browser's tests have it."""
    d = Daemon.open(tmp_path / "data")
    d.gate.set_executor(lambda card: execute(d, card))
    yield d
    d.store.close()


# --- the registry ----------------------------------------------------------------------------------------


def test_the_window_reads_the_registry_as_it_stands() -> None:
    """`uv run python -m athena.codes` writes it; run it after adding or changing a code."""
    assert (ROOT / codes.EXPORT).read_text(encoding="utf-8") == codes.export_text()


def test_the_windows_english_for_the_codes_is_written_from_the_registry() -> None:
    """en.codes.ts is generated, never edited by hand: `uv run python -m athena.codes` rewrites it."""
    assert (ROOT / codes.CATALOG).read_text(encoding="utf-8") == codes.catalog_text()


def test_every_code_is_a_stable_dotted_name_with_english() -> None:
    for code, entry in REGISTRY.items():
        assert re.fullmatch(r"[a-z]+(\.[a-z_]+)+", code), code
        forms = (entry,) if isinstance(entry, str) else entry
        assert all(f.strip() for f in forms), code
        if not isinstance(entry, str):
            assert len(entry) == 2 and "n" in codes.slots(entry), f"{code}: a plural is chosen on n"


def test_a_phrase_names_exactly_the_slots_its_code_fills() -> None:
    with pytest.raises(ValueError, match="no code"):
        phrase("develop.nothing")
    with pytest.raises(ValueError, match="fills"):
        phrase("develop.outcome.headline.actions")
    with pytest.raises(ValueError, match="fills"):
        phrase("develop.sign.grow", n=1)


def test_values_read_as_the_window_formats_them() -> None:
    assert said("develop.outcome.headline.actions", n=1).text == "1 action done on your behalf"
    assert said("develop.outcome.headline.actions", n=1234).text == "1,234 actions done on your behalf"
    assert said("span.hours", n=1.5).text == "1.5 hours"
    assert said("develop.kit.limit.month", usd=1234.5).text == "$1,234.50 a month"
    assert said("develop.outcome.cost.billed", usd=0.0004).text == "<$0.01 billed"  # billed, so never $0.00
    assert said("develop.outcome.line.made", day="2026-03-01").text == "Made on 1 Mar 2026."
    two = [phrase("develop.outcome.done.ok", n=2), phrase("develop.outcome.done.failed", n=1)]
    assert said("common.list", items=list(two)).text == "2 done, 1 failed"
    lines = [phrase("develop.outcome.line.made", day="2026-03-01"), phrase("develop.outcome.line.nothing")]
    assert said("common.sentences", sentences=list(lines)).text.startswith("Made on 1 Mar 2026. Nothing")
    held = said("develop.why.grow.held", facts=phrase("count.fact", n=1), sources=phrase("count.source", n=3))
    assert "its history, 1 fact and 3 sources, and" in held.text
    assert english(held.code) == held.text


def test_the_export_carries_each_code_with_its_english_and_slots() -> None:
    out = json.loads(codes.export_text())
    assert set(out) == set(REGISTRY)
    assert out["develop.outcome.headline.actions"] == {
        "en": {"one": "{n} action done on your behalf", "other": "{n} actions done on your behalf"},
        "slots": ["n"],
    }
    assert out["develop.sign.grow"] == {"en": "Grow this project", "slots": []}


# --- Develop ---------------------------------------------------------------------------------------------


def test_the_outcome_carries_a_code_for_each_line_it_writes(client: TestClient, daemon: Daemon) -> None:
    space = project(daemon)
    out = client.get(OUTCOME.format(id=space)).json()
    seen = worded(out)
    assert out["headline_code"]["code"] == "develop.outcome.headline.answer"
    assert out["headline_code"]["values"]["label"] == "Creators followed"  # the part's title is data
    assert out["line_code"]["code"] == "common.sentences"
    made = out["line_code"]["values"]["sentences"][1]
    assert made == {"code": "develop.outcome.line.made", "values": {"day": "2026-03-01"}}  # an ISO day
    done = next(f for f in out["facts"] if f["label"] == "Done on your behalf")
    assert done["value_code"]["values"]["items"] == [{"code": "develop.outcome.done.ok", "values": {"n": 2}}]
    took = next(f for f in out["facts"] if f["label"] == "From start to last action")
    assert took["value_code"] == {"code": "span.days", "values": {"n": 10.3}}
    work = next(f for f in out["facts"] if f["label"] == "Athena's work")
    assert work["value_code"]["values"]["calls"]["code"] == "count.call"  # the report composed too
    assert {"develop.outcome.done.label", "develop.measured", "develop.outcome.work.value"} <= set(seen)


def test_a_bare_outcome_codes_what_it_lacks(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Bare"})["id"]
    daemon.spaces.set_phase(space, "delivered")
    out = client.get(OUTCOME.format(id=space)).json()
    worded(out)
    assert out["headline_code"] == {"code": "develop.outcome.headline.delivered", "values": {"name": "Bare"}}
    assert "develop.outcome.missing.receipts" in [m["code"] for m in out["missing_code"]]
    assert view(client, space)["missing_code"] == [{"code": "develop.missing.run", "values": {}}]


def test_the_develop_view_codes_its_suggestion_paths_previews_and_signatures(
    client: TestClient, daemon: Daemon
) -> None:
    space = project(daemon)
    v = view(client, space)
    seen = worded(v)
    assert v["because_code"] == {"code": "develop.suggest.close", "values": {}}
    assert set(v["why_code"]) == {"grow", "reuse", "close"}
    assert v["signatures"]["grow"]["title_code"] == {"code": "develop.sign.grow", "values": {}}
    project_field = v["signatures"]["close"]["fields"][0]
    assert project_field["value"] == "Window quotes" and "value_code" not in project_field  # a name is data
    steps = v["grow"]["timeline"]
    assert steps[0]["when_code"] == {"code": "common.day", "values": {"day": "2026-03-01"}}
    assert "detail_code" not in steps[1]  # a receipt's summary is data
    removes = [p["code"] for p in v["close"]["remove_code"]]
    assert "develop.remove.copied" in removes and "develop.remove.page_reads" in removes
    assert v["close"]["revoke_code"] == [{"code": "develop.revoke.site", "values": {"label": "Fitters"}}]
    retention = v["close"]["retention"]
    assert retention["erase_code"] == {"code": "retention.erase", "values": {}}
    assert retention["kept"][0]["what_code"]["code"].startswith("retention.what.")
    assert {"develop.check.close.erase", "develop.keep.outcome", "develop.left.people"} <= set(seen)


def test_something_waiting_says_how_many_in_its_code(client: TestClient, daemon: Daemon) -> None:
    from develop_kit import _card

    space = project(daemon)
    _card(daemon, space, "waiting")
    v = view(client, space)
    worded(v)
    assert v["because_code"] == {"code": "develop.suggest.waiting", "values": {"n": 1}}


def test_closing_states_what_it_stopped_in_codes(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Quiet"})["id"]
    url = ROUTES["space_phase"].format(id=space)
    client.post(url, json={"phase": "delivered"})
    said_ = client.post(url, json={"phase": "closed"}).json()["retention"]
    worded(said_)
    assert said_["stopped_code"] == [{"code": "retention.stopped.nothing_new", "values": {}}]
    standing = client.get(ROUTES["space_retention"].format(id=space)).json()
    worded(standing)
    assert [p["code"] for p in standing["stopped_code"]] == [
        "retention.stopped.nothing_new",
        "retention.standing.agents",
    ]


# --- the cards ---------------------------------------------------------------------------------------


def _card_codes(daemon: Daemon) -> list[str]:
    """Every card the gate holds, held to its codes; the codes they carry."""
    return worded(daemon.gate.list())


def test_her_own_cards_carry_their_titles_as_codes(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    dispatch(daemon, space, ToolCall("c1", "propose_brief", {"brief": "An AI-music channel."}))
    dispatch(daemon, space, ToolCall("c2", "add_app", {"kind": "website", "address": "https://example.com"}))
    dispatch(daemon, space, ToolCall("c3", "add_app", {"kind": "mcp_stdio", "argv": ["npx", "tool"]}))
    cards = {c["action"] + c["label"][:4]: c for c in daemon.gate.list()}
    assert set(_card_codes(daemon)) == {"cards.brief", "cards.app.site", "cards.app.command"}
    brief = next(c for c in cards.values() if c["action"] == "propose_brief")
    assert brief["label_code"] == phrase("cards.brief", brief="An AI-music channel.")
    assert brief["label"] == "Change this project's brief to: An AI-music channel."


def test_a_card_an_outside_agent_files_says_who_asks_around_its_own_code(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    token = gate.ASKER.set("Claude Desktop")
    try:
        card = daemon.gate.file(space, "propose_brief", {"brief": "x"}, said("cards.brief", brief="x"))
        plain = daemon.gate.file(space, "propose_brief", {"brief": "y"}, "Change the brief")
    finally:
        gate.ASKER.reset(token)
    assert card["label"] == "Claude Desktop asks: Change this project's brief to: x"
    assert card["label_code"] == phrase(
        "cards.asks", asker="Claude Desktop", label=phrase("cards.brief", brief="x")
    )
    assert plain["label"] == "Claude Desktop asks: Change the brief" and "label_code" not in plain
    assert _card_codes(daemon) == ["cards.asks"]


def test_a_new_title_on_a_card_takes_its_code_and_a_cut_title_keeps_its_whole_phrase(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    who = "Okna Novak, windows and doors for the whole of the south side of the city"
    card = daemon.gate.file(space, "twin_send", {}, web._label("mail_web", who))
    assert card["label"].endswith("…") and len(card["label"]) <= LABEL_MAX
    assert card["label_code"] == phrase("cards.twin.web.mail", who=who)
    daemon.gate.amend(card["id"], {"resend": True}, label=missions._resend_label({"with": "Okna"}))
    again = daemon.gate.get(card["id"])
    assert again["label"] == "Send again to Okna? Its first try may have gone"
    assert again["label_code"] == phrase("cards.twin.resend", who="Okna")
    daemon.gate.amend(card["id"], {"pending": {}})
    assert daemon.gate.get(card["id"])["label_code"] == again["label_code"]  # args alone keep the title
    assert _card_codes(daemon) == ["cards.twin.resend"]


def test_her_browser_names_the_element_and_the_site_in_its_card(disk: Daemon) -> None:
    space = disk.spaces.create({"name": "Channel"})["id"]
    trust(disk, space, ORIGIN)
    with FakeShell(disk.relay):
        dispatch(disk, space, ToolCall("c1", "page_open", {"url": f"{ORIGIN}/watch"}))
        dispatch(disk, space, ToolCall("c2", "page_click", {"tab": 1, "ref": "ref_a_1", "expect": "Comment"}))
        opened = dispatch(
            disk, space, ToolCall("c3", "page_open", {"url": "https://elsewhere.example/a"})
        ).card
        assert opened is not None
        disk.gate.resolve(opened["id"], "approve")
        dispatch(disk, space, ToolCall("c4", "page_read", {"tab": 2}))  # a read off the project's sites
    seen = worded(disk.gate.list())
    assert sorted(seen) == ["cards.page.click", "cards.page.off", "cards.page.open"]
    off = next(c for c in disk.gate.list() if c["action"] == "page_read")
    assert off["label_code"]["values"]["label"] == phrase("cards.page.read", site="elsewhere.example")
    click = next(c for c in disk.gate.list() if c["action"] == "page_click")
    assert click["label_code"]["values"]["element"] == phrase("cards.element.named", expect="Comment")


def test_each_action_a_card_signs_has_its_name_in_the_registry() -> None:
    for name, (covers, _reason) in rulebook.SIGNED.items():
        assert english(phrase(f"action.{name}")) == covers, name
    filed_outside = {"remember", "page_open", "page_tell", "record_put", "schedule_fetch", "usage_set"}
    filed_outside |= {"goal_done"}
    assert {c.removeprefix("action.") for c in REGISTRY if c.startswith("action.")} == set(
        rulebook.SIGNED
    ) | filed_outside


# --- the refusals ----------------------------------------------------------------------------------------


def test_a_refusal_in_one_of_the_registrys_sentences_carries_its_code_without_naming_it() -> None:
    busy = ApiError("space_busy", "Athena is working; try again when she is done")
    assert busy.body() == {
        "error": "space_busy",
        "reason": "Athena is working; try again when she is done",
        "reason_code": phrase("refusals.busy.working"),
    }
    assert "reason_code" not in ApiError("bad_request", "brief must be text").body()
    worded(busy.body())


def test_a_closed_project_names_what_it_refuses_in_its_code(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    client.post(ROUTES["space_phase"].format(id=space), json={"phase": "delivered"})
    client.post(ROUTES["space_phase"].format(id=space), json={"phase": "closed"})
    with pytest.raises(ApiError) as refused:
        daemon.spaces.ensure_open(space, "Athena takes no new turns in it")
    assert refused.value.code == phrase("refusals.closed", doing=phrase("refusals.doing.turns"))
    worded(refused.value.body())
    with pytest.raises(ApiError) as other:
        daemon.spaces.ensure_open(space, "something not in the registry")
    assert other.value.code is None and "so something not in the registry." in other.value.reason
    again = client.post(ROUTES["space_phase"].format(id=space), json={"phase": "active"}).json()
    assert again["reason_code"] == phrase("refusals.closed.stays")


def test_develop_before_delivery_is_refused_in_a_code(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    answer = client.get(ROUTES["space_develop"].format(id=space))
    assert answer.status_code == 400 and answer.json()["reason_code"] == phrase("refusals.develop.deliver")


def test_every_refusal_sentence_is_one_the_daemon_raises() -> None:
    athena = ROOT / "src" / "athena"
    paths = [p for p in athena.rglob("*.py") if p.relative_to(athena).parts[0] != "codes"]
    source = "\n".join(p.read_text(encoding="utf-8") for p in paths)
    flat = " ".join(source.split())
    for code, entry in refusals.CODES.items():
        if isinstance(entry, str) and not codes.slots(entry):
            assert f'"{entry}"' in flat or f'"{entry}' in flat, code


# --- the rest: engines, connected accounts, routines and twins -------------------------------------------


def test_an_engine_without_its_key_or_its_program_says_so_in_a_code(client: TestClient) -> None:
    answer = client.get(ROUTES["settings"]).json()
    seen = worded(answer)
    engines = {e["id"]: e for e in answer["engines"]}
    assert engines["claude_api"]["reason_code"] == phrase("engines.no_key.anthropic")
    assert "engines.no_key.openai" in seen


def test_every_sentence_said_as_it_is_written_is_one_code_only() -> None:
    plain = [
        entry
        for area in codes.SAID_AS_IS
        for entry in area.CODES.values()
        if isinstance(entry, str) and not codes.slots(entry)
    ]
    assert len(plain) == len(set(plain)) == len(codes.SENTENCES)


def test_a_line_of_several_sentences_is_coded_only_when_each_is_one() -> None:
    both = codes.sentences_of("You signed its draft; it is sent. It answers when they write next.")
    assert both == phrase(
        "common.sentences", sentences=[phrase("twins.note.signed"), phrase("twins.note.waits")]
    )
    assert codes.sentences_of("They asked about Friday. It answers when they write next.") is None


def test_a_sign_in_says_where_it_stands_and_why_it_failed_in_codes() -> None:
    done = part._done("me@example.com")
    assert done["detail_code"] == phrase("connectors.done.as", identity="me@example.com")
    flow = OAuthFlow.__new__(OAuthFlow)
    flow.error, flow.detail = None, "access_denied by the person"
    failed = part._failed(part._sign_in_failure(flow, "Google"))
    assert failed["detail_code"] == phrase("connectors.denied", who="Google")
    worded([done, failed, part._failed(codes.said("connectors.no_seal"))])


def test_a_routines_skipped_run_names_why_in_a_code() -> None:
    run = routine_store._run({"body": json.dumps({"id": "run_1", "note": "It is paused."})})
    assert run["note_code"] == phrase("routines.skip.paused")
    own = routine_store._run({"body": json.dumps({"id": "run_2", "note": "Found 3 new creators."})})
    assert "note_code" not in own


def test_a_twins_script_note_and_pause_are_coded(daemon: Daemon) -> None:
    script = missions.beats({"with": "Okna Novak", "state": "open"}, [], True)
    assert [b["label_code"]["code"] for b in script] == [
        "twins.beat.write",
        "twins.beat.hear",
        "twins.beat.goal",
        "twins.beat.file",
    ]

    class Rows:
        def rows(self, *_: object) -> list[object]:
            return []

    shown = twin_view.mission(
        cast("Any", Rows()), {"id": "m1", "note": "It is writing its reply.", "beats": script}
    )
    assert shown["note_code"] == phrase("twins.note.writing")
    worded(shown)
