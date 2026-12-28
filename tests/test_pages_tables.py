"""What a page of her own keeps goes with its project, leaves with the person's data and forgets a source."""

from __future__ import annotations

import json
from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import OriginKind
from athena.export import bundle
from athena.report.forget import forget_source
from athena.store import PAGE_TABLES

KIND = {
    "key": "recipe",
    "name": "recipe",
    "plural": "recipes",
    "title": "name",
    "fields": [
        {"key": "name", "label": "name", "type": "words"},
        {"key": "cookie", "label": "which cookie", "type": "choice", "choices": ["not baked yet", "baked"]},
    ],
}


@pytest.fixture
def space(daemon: Daemon) -> str:
    made = daemon.spaces.create({"name": "Bakery"})["id"]
    daemon.store.run("INSERT INTO own_sets VALUES (?, 1, 'en', NULL, '[]')", (made,))
    daemon.store.run(
        "INSERT INTO own_kinds VALUES (?, 'recipe', ?, '2027-01-11', NULL)", (made, json.dumps(KIND))
    )
    return made


def _row(daemon: Daemon, space: str, key: str, fields: dict[str, Any], origin: OriginKind, ref: str) -> None:
    daemon.store.run(
        "INSERT INTO records(id, space_id, kind, key, rev, body, by, created, origin_kind, origin_ref) "
        "VALUES (?,?,'own',?,1,?,'athena','2027-01-11T08:00:00Z',?,?)",
        (f"rec_{key}", space, f"recipe:{key}", json.dumps({"of": "recipe", "fields": fields}), origin, ref),
    )


def _page(daemon: Daemon, space: str, n: int, html: str) -> None:
    daemon.store.run(
        "INSERT INTO pages(space_id, n, day, by, asked, code, html, promise, found, read, used)"
        " VALUES (?,?,'2027-01-11','athena','','sha',?,?,'[]','[]',0)",
        (space, n, html, json.dumps({"reads": {"cookie": ["name"]}})),
    )


def _change(daemon: Daemon, space: str, n: int, words: str, before: dict[str, Any]) -> None:
    daemon.store.run(
        "INSERT INTO page_changes VALUES (?,?,'person',?,?,NULL,'[]',NULL,'2027-01-11',NULL)",
        (space, n, words, json.dumps(before)),
    )


def test_an_export_takes_a_field_for_what_the_person_named_it(daemon: Daemon, space: str) -> None:
    _row(daemon, space, "oat", {"name": "Oat", "cookie": "baked"}, "person", "")
    _page(daemon, space, 1, "<main></main>")
    _change(daemon, space, 1, "Baked", {"recipe:oat": {"cookie": "not baked yet"}})
    daemon.records.put(space, "note", {"title": "Mill", "text": "Closed on Monday"}, "person")
    out = bundle(daemon.store.db)
    assert set(PAGE_TABLES) <= set(out["data"])
    [own] = [r for r in out["data"]["records"] if r["kind"] == "own"]
    assert own["body"]["fields"]["cookie"] == "baked"
    assert out["data"]["pages"][0]["promise"]["reads"] == {"cookie": ["name"]}
    assert out["data"]["page_changes"][0]["before"] == {"recipe:oat": {"cookie": "not baked yet"}}
    assert not any(line["what"].startswith("values named") for line in out["manifest"]["left_out"])


def test_forgetting_a_source_reaches_the_changes_and_the_code(daemon: Daemon, space: str) -> None:
    _row(daemon, space, "rye", {"name": "Grandmother's rye", "cookie": "not baked yet"}, "file", "fil_1")
    _row(daemon, space, "oat", {"name": "Oat bars", "cookie": "baked"}, "person", "")
    _page(daemon, space, 1, "<p>not baked yet</p>")
    _page(daemon, space, 2, "<p>Start with GRANDMOTHER'S RYE</p>")
    _page(daemon, space, 3, "<p>Oat bars</p>")
    _change(daemon, space, 1, "Baked", {"recipe:rye": {"name": "Grandmother's rye"}})
    _change(daemon, space, 2, "Baked", {"recipe:oat": {"name": "Oat bars", "cookie": "not baked yet"}})
    forget_source(daemon, space, {"origin": {"kind": "file", "ref": "fil_1"}})
    rows = daemon.store.query("SELECT n, words, before FROM page_changes WHERE space_id = ?", (space,))
    assert [(r["n"], r["words"], r["before"] is None) for r in rows] == [(1, "", True), (2, "Baked", False)]
    assert [r["n"] for r in daemon.store.query("SELECT n FROM pages WHERE space_id = ?", (space,))] == [1, 3]
    assert [r["key"] for r in daemon.store.query("SELECT key FROM records WHERE kind = 'own'")] == [
        "recipe:oat"
    ]


def test_erasing_the_project_takes_its_page_with_it(daemon: Daemon, space: str) -> None:
    _page(daemon, space, 1, "<main></main>")
    _change(daemon, space, 1, "Baked", {})
    daemon.spaces.erase(space)
    for table in PAGE_TABLES:
        assert not daemon.store.query(f"SELECT 1 FROM {table} WHERE space_id = ?", (space,)), table
