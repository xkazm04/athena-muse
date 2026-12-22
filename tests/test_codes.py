"""The daemon's words travel as codes (docs/features/arabic.md, Decisions): one registry holds every code
with its English, the window's test reads its export, and every code an answer carries words the English
beside it, with the values its slots name.

Each area's answers are held to their codes here: Develop (the outcome, the view and what closing does),
then the cards, the refusals and the rest."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena import codes
from athena.app import Daemon
from athena.codes import REGISTRY, english, phrase, said
from athena.contracts import ROUTES
from codes_kit import worded
from test_develop import OUTCOME, project, view

ROOT = Path(__file__).resolve().parents[1]


# --- the registry ----------------------------------------------------------------------------------------


def test_the_window_reads_the_registry_as_it_stands() -> None:
    """`uv run python -m athena.codes` writes it; run it after adding or changing a code."""
    assert (ROOT / codes.EXPORT).read_text(encoding="utf-8") == codes.export_text()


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
    from test_develop import _card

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
