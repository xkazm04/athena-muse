"""Reuse really repeats (ADR NEXT-af): a playbook lists every word it keeps and the person may change
each before signing; a build-up starts from it with the earlier plan and answers, and the new project
gets its kinds of record and limits and nothing else of the old one."""

from __future__ import annotations

import copy
import json
import re
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.buildup import scripted
from athena.buildup.reading import KEEP_KEY
from athena.contracts import ROUTES, BuildUp
from athena.develop.history import state
from athena.develop.view import rev_of
from test_buildup_grown import ready, sign
from test_buildup_routes import draft, written

__all__ = ["written"]  # fixtures

NAME = "Mara Lindqvist"
OPTION = f"A letter to {NAME} by 3 May"
DETAIL = f"What {NAME} said on 3 May"
BRIEF = f"{NAME} has held my deposit since 3 May."


def _named() -> dict[str, Any]:
    plan = draft(title=f"{NAME} deposit", request=BRIEF)
    plan["questions"][0]["options"][0]["label"] = OPTION
    next(p for p in plan["parts"] if p["id"] == "facts").update(detail=DETAIL, layout={"at": "2026-05-03"})
    return plan


def _delivered(client: TestClient, daemon: Daemon, written: Callable[[dict[str, Any]], None]) -> str:
    written(_named())
    space = sign(client, ready(client, BRIEF))
    daemon.records.set_kinds(space, {"kinds": ["creator"]})
    daemon.spend.set_caps(space, {"month_usd": 20})
    daemon.spaces.set_phase(space, "delivered")
    return space


def _view(client: TestClient, space: str) -> dict[str, Any]:
    out = client.get(ROUTES["space_develop"].format(id=space))
    assert out.status_code == 200, out.text
    return out.json()


def _save(client: TestClient, space: str, rev: int, **body: Any) -> Any:
    return client.post(ROUTES["space_develop"].format(id=space), json={"path": "reuse", "rev": rev, **body})


def test_every_kept_word_is_listed_and_a_changed_one_is_nowhere_in_the_saved_row(
    client: TestClient, daemon: Daemon, written: Callable[[dict[str, Any]], None]
) -> None:
    space = _delivered(client, daemon, written)
    v = _view(client, space)
    listed = {w["words"]: w for w in v["reuse"]["words"]}
    assert listed[OPTION]["role"] == "option" and listed[DETAIL]["role"] == "detail"
    assert listed[f"{NAME} deposit"]["role"] == "title"  # the old project's name
    assert listed[f"{NAME} deposit playbook"]["role"] == "title"
    assert listed["What do you want at the end?"]["role"] == "question"
    assert listed["Anything that goes to the landlord"]["role"] == "rule"
    assert "3 May" in OPTION and "2026-05-03" not in json.dumps(v["reuse"])
    other = copy.deepcopy(v)
    other["reuse"]["words"][0]["words"] += "."
    assert rev_of({**other, "phase": "delivered"}) != v["rev"]  # the signature covers the words

    saved = _save(client, space, v["rev"], words={listed[OPTION]["id"]: "A letter to the landlord"})
    assert saved.status_code == 200, saved.text
    row = daemon.store.query("SELECT body FROM reuse_playbooks")[0]["body"]
    assert OPTION not in row and "A letter to the landlord" in row
    assert BRIEF not in row and "2026-05-03" not in row and space not in row
    assert DETAIL in row  # an unchanged word stays as listed


@pytest.mark.parametrize(
    "words", [{"nothing": "x"}, {"title": "  "}, {"title": "x" * 61}, ["title"], {"title": 4}]
)
def test_a_wrong_word_change_applies_nothing(
    client: TestClient, daemon: Daemon, written: Callable[[dict[str, Any]], None], words: Any
) -> None:
    space = _delivered(client, daemon, written)
    refused = _save(client, space, _view(client, space)["rev"], words=words)
    assert refused.status_code == 400, refused.text
    assert daemon.store.query("SELECT id FROM reuse_playbooks") == []
    assert daemon.spaces.get(space)["phase"] == "delivered"


def test_a_build_up_repeats_a_playbook(
    client: TestClient,
    daemon: Daemon,
    written: Callable[[dict[str, Any]], None],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    old = _delivered(client, daemon, written)
    book = _save(client, old, _view(client, old)["rev"]).json()["playbook"]

    def again(system: str, sentence: str) -> dict[str, Any]:
        assert "This build-up repeats a project kept as a playbook" in system
        out = draft(title="Attic quotes", parts=book["parts"], questions=book["questions"])
        out[KEEP_KEY] = [q["id"] for q in book["questions"][1:]]  # what the sentence changes is asked
        return out

    monkeypatch.setattr(scripted, "plan", again)
    b: BuildUp = ready(client, "The attic this time.", reuses=book["id"])
    assert b["reuses"] == book["id"]
    by = {a["question"]: a["source"] for a in b["answers"]}
    assert by["q1"] != "memory" and by["q2"] == "memory"
    assert client.get(ROUTES["reuse_one"].format(id=book["id"])).json()["runs"] == 1
    assert client.delete(ROUTES["reuse_one"].format(id=book["id"])).status_code == 200

    new = sign(client, b)  # a playbook deleted meanwhile changes nothing
    assert new != old
    assert "creator" in daemon.records.kinds(new)
    assert daemon.spend.caps(new) == {"month_usd": 20}
    assert daemon.sites.list(new) == []
    assert daemon.records.count(new, "creator") == 0
    assert daemon.routines.of_space(new) == []
    assert state(daemon, new)["reuses"] == {"id": book["id"], "title": book["title"]}


def test_reuses_is_refused_beside_grows_and_for_no_playbook(client: TestClient, daemon: Daemon) -> None:
    both = client.post("/buildups", json={"sentence": "Again.", "grows": "spc_x", "reuses": "rpb_x"})
    assert both.status_code == 400, both.text
    unknown = client.post("/buildups", json={"sentence": "Again.", "reuses": "rpb_none"})
    assert unknown.status_code == 404 and unknown.json()["error"] == "unknown_ref"


#: What a playbook holds that is no word of the person's: ids of its own, and names from fixed lists.
TOKEN = re.compile(r"[a-z0-9_-]{1,24}")
STAMPS = {"made", "at"}
OURS = {"left_out", "left_out_code"}


def _strings(value: Any, key: str = "") -> Iterator[tuple[str, str]]:
    if isinstance(value, str):
        yield key, value
    elif isinstance(value, dict):
        for k, v in value.items():
            if k not in OURS:
                yield from _strings(v, k)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v, key)


def test_nothing_is_kept_that_was_not_listed(
    client: TestClient, daemon: Daemon, written: Callable[[dict[str, Any]], None]
) -> None:
    space = _delivered(client, daemon, written)
    v = _view(client, space)
    book = _save(client, space, v["rev"]).json()["playbook"]
    listed = {w["words"] for w in v["reuse"]["words"]}
    kept = list(_strings({k: x for k, x in book.items() if k != "id"}))
    assert [(k, x) for k, x in kept if x not in listed and k not in STAMPS and not TOKEN.fullmatch(x)] == []
    assert {x for k, x in kept if k in STAMPS} == {book["made"]}  # never when an answer was given
