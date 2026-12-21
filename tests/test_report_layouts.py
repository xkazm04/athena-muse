"""Keeping what worked, and taking it along: a report part shown in a reply is pinned onto the project's
report with a version saved, and the layouts export carries layouts and preferences only, never a
record's value or a private field."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import BLOCKS_MAX, LAYOUTS_SCHEMA
from athena.report import compose
from athena.report.chat import shown
from athena.report.layouts import export_layouts
from athena.report.versions import listing
from athena.server import create_app
from report_kit import QUESTION, Fake, answer, block, project, put, track, use_sql_records

H = {"Authorization": "Bearer t"}
KEPT = {"kind": "stat", "title": "Tracks kept", "binding": {"kind": "track", "filter": {"verdict": "keep"}}}
FOLLOWED = {"kind": "stat", "title": "Followed", "binding": {"kind": "creator", "filter": {"followed": True}}}


@pytest.fixture
def daemon() -> Iterator[Daemon]:
    d = use_sql_records(Daemon.open(None))
    yield d
    d.store.close()


@pytest.fixture
def client(daemon: Daemon) -> TestClient:
    return TestClient(create_app(daemon, token="t"), headers=H)


def _reply(daemon: Daemon, sid: str, *parts: dict[str, Any]) -> str:
    """A reply of hers that showed these parts, as a settled turn keeps them."""
    out = shown(daemon, sid, list(parts))
    said = "Here is how it stands."
    turn = daemon.conversation.append(sid, "athena", said, parts=[{"kind": "blocks", "shown": out}])
    return turn["id"]


# --- pinning a reply's part -------------------------------------------------------------------------


def test_a_replys_part_joins_the_report_pinned_with_a_version(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    track(daemon, sid, 1, verdict="keep")
    turn = _reply(daemon, sid, KEPT)
    track(daemon, sid, 2, verdict="keep")  # after the reply: the report counts now
    r = client.post(f"/spaces/{sid}/report/pin-part", json={"turn_id": turn, "part_id": "part-1"})
    assert r.status_code == 200
    view = r.json()
    new = view["spec"]["blocks"][-1]
    assert new["id"] == f"reply-{turn}-part-1" and new["title"] == "Tracks kept" and new["span"] == 12
    assert view["pinned"] == [new["id"]] and view["values"][new["id"]] == {"count": 2}
    assert view["made"][new["id"]] == "reused" and view["version"] == 1 and not view["default"]
    [saved] = listing(daemon.store, sid)
    assert saved["saved"] == "pinned" and saved["pinned"] and saved["by"] == "person"
    # The reply keeps the figure it showed then.
    kept = daemon.conversation.get(sid, turn)
    assert kept is not None
    assert kept["parts"][0]["shown"]["values"]["part-1"] == {"count": 1}  # type: ignore[typeddict-item]


def test_a_part_the_report_already_shows_is_pinned_where_it_stands(daemon: Daemon) -> None:
    sid = project(daemon)
    turn = _reply(daemon, sid, FOLLOWED)
    before = [b["id"] for b in compose.view(daemon, sid)["spec"]["blocks"]]
    from athena.report.layouts import pin_part

    view = pin_part(daemon, sid, {"turn_id": turn, "part_id": "part-1"})
    assert [b["id"] for b in view["spec"]["blocks"]] == before and view["pinned"] == ["d-creators"]


def test_pinning_a_part_is_refused_in_plain_words(client: TestClient, daemon: Daemon) -> None:
    sid = project(daemon)
    other = project(daemon, name="Other")
    turn = _reply(daemon, sid, KEPT)

    def pin(space: str, body: Any) -> Any:
        return client.post(f"/spaces/{space}/report/pin-part", json=body)

    assert pin(sid, {"turn_id": turn}).status_code == 400
    assert pin(sid, {"turn_id": "trn_nope", "part_id": "part-1"}).json()["reason"] == (
        "there is no such reply in this project"
    )
    assert pin(other, {"turn_id": turn, "part_id": "part-1"}).status_code == 404  # another project's
    assert pin(sid, {"turn_id": turn, "part_id": "part-9"}).status_code == 404
    # A kind the project no longer keeps cannot join.
    daemon.store.run("UPDATE spaces SET kinds = '[\"creator\"]' WHERE id = ?", (sid,))
    r = pin(sid, {"turn_id": turn, "part_id": "part-1"})
    assert r.status_code == 400 and "keeps no track entries" in r.json()["reason"]
    # A full report takes no more.
    daemon.store.run("UPDATE spaces SET kinds = '[\"track\"]' WHERE id = ?", (sid,))
    full = [
        block(f"s{i}", "stat", "Tracks", 1, binding={"kind": "track", "filter": {"genre": f"g{i}"}})
        for i in range(BLOCKS_MAX)
    ]
    compose.compose(daemon, Fake([json.dumps(answer(*full[1:]))]), sid)
    r = pin(sid, {"turn_id": turn, "part_id": "part-1"})
    assert r.status_code == 400
    assert r.json()["reason"] == f"the report holds at most {BLOCKS_MAX} parts; take one off first"


# --- layouts to take along --------------------------------------------------------------------------

SECRETS = (
    "Secret Song Alpha",
    "moss-secret",
    "4242",
    "A private brief",
    "my sister's birthday",
    "Moss leads",
)


def test_the_layouts_export_carries_layouts_and_preferences_and_no_record_value(
    client: TestClient, daemon: Daemon
) -> None:
    sid = project(daemon, kinds=["track", "creator", "agreement"])
    daemon.store.run("UPDATE spaces SET brief = 'A private brief' WHERE id = ?", (sid,))
    daemon.memory.add(sid, "my sister's birthday is in May")
    track(daemon, sid, 1, title="Secret Song Alpha", creator_key="moss-secret")
    deal = {"creator_key": "moss-secret", "state": "agreed", "thread_key": "t"}
    put(daemon, sid, "agreement", "moss-secret", {**deal, "fee": {"amount": 4242, "currency": "USD"}})
    by_moss = {"kind": "track", "filter": {"creator_key": "moss-secret"}}
    mine = block("mine", "list", "One creator", 12, binding=by_moss, config={"fields": ["title"]})
    agreed = {"kind": "agreement", "filter": {"state": "agreed"}, "agg": "sum", "field": "fee"}
    fees = block("fees", "stat", "Fees agreed", 4, binding=agreed)
    queue = block("q", "queue", "Tracks waiting", 8, binding={"kind": "track"})
    compose.compose(
        daemon, Fake([json.dumps(answer(fees, queue, mine, callout="Moss leads the week."))]), sid
    )
    compose.set_pins(daemon, sid, {"pinned": ["q", "mine"]})
    project(daemon, kinds=[], name="Nothing kept")
    r = client.get("/export/layouts")
    assert r.status_code == 200
    out = r.json()
    text = json.dumps(out)
    for secret in SECRETS:
        assert secret.casefold() not in text.casefold(), secret
    assert out["manifest"]["format"] == "athena-layouts" and out["manifest"]["schema"] == LAYOUTS_SCHEMA
    assert len(out["manifest"]["left_out"]) == 3
    assert out["preferences"] == {"look": daemon.settings.look(), "manner": daemon.settings.manner()}
    [one] = out["projects"]  # a project that keeps no records has no report
    assert one["id"] == sid and one["kinds"] == ["track", "creator", "agreement"] and not one["default"]
    assert [b["id"] for b in one["spec"]["blocks"]] == ["h", "fees", "q"] and one["spec"]["title"] == ""
    assert one["spec"]["question"] == QUESTION and "callout" not in one["spec"]
    assert one["pinned"] == ["q"] and len(one["patterns"]) == 1
    assert export_layouts(daemon)["projects"][0]["spec"] == one["spec"]
