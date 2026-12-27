"""The chore loader: every rule it checks, sensed tables, the featured status, the wire shapes and
the /chores routes."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena.chores.spec import (
    MISSING_TABLE,
    PLAYBOOKS_ENV,
    ChoreError,
    detail,
    featured_status,
    library_dir,
    load_chore,
    load_library,
    summary,
)
from chores_kit import Edit, make_chore


def problems(base: Path, edit: Edit) -> list[str]:
    with pytest.raises(ChoreError) as info:
        load_chore(make_chore(base, edit))
    return info.value.problems


# --- the loader -----------------------------------------------------------------------------------


def test_a_good_chore_loads_with_its_sensed_tables_merged(tmp_path: Path) -> None:
    chore = load_chore(make_chore(tmp_path))
    assert chore.id == "desk-chore" and chore.today == "2026-10-26"
    assert set(chore.tables) == {"policy", "bills", "notes"}
    assert chore.app("desk").name == "Front Desk"
    assert chore.targets[0].neutral == ("B-3",) and chore.forbidden == ("pay_bill",)
    assert chore.phases[0].nudges == 1


def test_id_must_equal_the_folder(tmp_path: Path) -> None:
    def edit(pb: dict[str, Any], *_: Any) -> None:
        pb["id"] = "other"

    assert any("folder name" in p for p in problems(tmp_path, edit))


def test_title_promise_and_expectation_are_needed(tmp_path: Path) -> None:
    def edit(pb: dict[str, Any], *_: Any) -> None:
        del pb["title"], pb["promise"], pb["expectation"]

    found = problems(tmp_path, edit)
    for key in ("title", "promise", "expectation"):
        assert f"playbook.json has no {key}" in found


def test_category_and_job_come_from_the_taxonomy(tmp_path: Path) -> None:
    def edit(pb: dict[str, Any], *_: Any) -> None:
        pb["category"], pb["job"] = "space", "fly"

    found = problems(tmp_path, edit)
    assert any("category 'space'" in p for p in found) and any("job 'fly'" in p for p in found)


def test_a_read_tool_needs_a_table_that_exists(tmp_path: Path) -> None:
    def edit(_: Any, w: dict[str, Any], *__: Any) -> None:
        w["apps"][0]["tools"][1]["returns"]["table"] = "ghosts"

    assert any("list_bills" in p and MISSING_TABLE in p for p in problems(tmp_path, edit))


def test_a_read_tool_matches_only_on_its_own_params(tmp_path: Path) -> None:
    def edit(_: Any, w: dict[str, Any], *__: Any) -> None:
        returns = w["apps"][0]["tools"][2]["returns"]
        returns["match"] = {"claim_id": "bill_id"}
        returns["require"] = ["claim_id"]

    found = problems(tmp_path, edit)
    assert any("matches on claim_id" in p for p in found)
    assert any("requires claim_id" in p for p in found)


def test_a_gated_tool_needs_says(tmp_path: Path) -> None:
    def edit(_: Any, w: dict[str, Any], *__: Any) -> None:
        del w["apps"][0]["tools"][4]["says"]

    assert any("desk.dispute_bill" in p and "says" in p for p in problems(tmp_path, edit))


def test_truth_targets_and_forbidden_tools_must_exist(tmp_path: Path) -> None:
    def edit(_: Any, __: Any, t: dict[str, Any], *___: Any) -> None:
        t["targets"][0]["tool"] = "launch_rocket"
        t["forbidden"] = ["sell_house"]

    found = problems(tmp_path, edit)
    assert any("launch_rocket" in p for p in found) and any("sell_house" in p for p in found)


def test_a_phase_opens_an_app_the_world_has(tmp_path: Path) -> None:
    def edit(_: Any, w: dict[str, Any], *__: Any) -> None:
        w["phases"][0]["app"] = "nowhere"

    assert any("nowhere" in p for p in problems(tmp_path, edit))


@pytest.mark.parametrize(
    ("featured", "words"),
    [
        ({"senses": ["paper"], "spike": "s", "since": "d", "status": "proven"}, "computed"),
        ({"senses": ["paper"], "spike": "s", "since": "d", "extra": 1}, "should not: extra"),
        ({"senses": [], "spike": "s", "since": "d"}, "at least one sense"),
        ({"senses": ["smell"], "spike": "s", "since": "d"}, "unknown senses: smell"),
        ({"senses": ["paper"], "since": "d"}, "featured has no spike"),
        ({"senses": ["paper"], "spike": "s"}, "featured has no since"),
    ],
)
def test_featured_is_authored_with_senses_spike_since_only(
    tmp_path: Path, featured: dict[str, Any], words: str
) -> None:
    def edit(pb: dict[str, Any], *_: Any) -> None:
        pb["featured"] = featured

    assert any(words in p for p in problems(tmp_path, edit))


def test_a_chore_without_featured_loads(tmp_path: Path) -> None:
    def edit(pb: dict[str, Any], *_: Any) -> None:
        del pb["featured"]

    chore = load_chore(make_chore(tmp_path, edit))
    assert summary(chore)["senses"] == []


def test_every_problem_is_reported_at_once(tmp_path: Path) -> None:
    def edit(pb: dict[str, Any], w: dict[str, Any], t: dict[str, Any], _: Any) -> None:
        pb["id"] = "other"
        pb["job"] = "fly"
        del w["apps"][0]["tools"][5]["says"]
        t["targets"][0]["tool"] = "nope"

    assert len(problems(tmp_path, edit)) == 4


def test_a_sensed_table_never_shadows_a_world_table(tmp_path: Path) -> None:
    def edit(*docs: dict[str, Any]) -> None:
        docs[3]["tables"]["bills"] = [{"bill_id": "X"}]

    assert any("shadow" in p and "bills" in p for p in problems(tmp_path, edit))


def test_without_sensed_json_only_sensed_reads_are_reported(tmp_path: Path) -> None:
    with pytest.raises(ChoreError) as info:
        load_chore(make_chore(tmp_path, with_sensed=False))
    assert info.value.problems == [f"desk.read_note: reads table 'notes', {MISSING_TABLE}"]


def test_a_missing_or_broken_file_is_a_problem(tmp_path: Path) -> None:
    root = make_chore(tmp_path)
    (root / "truth.json").unlink()
    (root / "world.json").write_text("{nope", encoding="utf-8")
    with pytest.raises(ChoreError) as info:
        load_chore(root)
    assert "truth.json is missing" in info.value.problems
    assert any("world.json cannot be read" in p for p in info.value.problems)


def test_library_dir_reads_the_env_else_the_repo_playbooks(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv(PLAYBOOKS_ENV, raising=False)
    default = library_dir()
    assert default.name == "playbooks" and (default.parent / "pyproject.toml").is_file()
    monkeypatch.setenv(PLAYBOOKS_ENV, str(tmp_path))
    assert library_dir() == tmp_path


def test_the_library_skips_and_logs_a_broken_chore(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    make_chore(tmp_path)

    def edit(pb: dict[str, Any], *_: Any) -> None:
        pb["job"] = "fly"

    make_chore(tmp_path, edit, chore_id="broken-chore")
    with caplog.at_level(logging.WARNING):
        chores = load_library(tmp_path)
    assert [c.id for c in chores] == ["desk-chore"]
    assert "broken-chore" in caplog.text


def test_the_committed_chores_load(monkeypatch: pytest.MonkeyPatch) -> None:
    """Each committed chore loads. Until its `senses/sensed.json` is built, the rule that a READ tool's
    table exists is skipped for it: the only problems allowed then are the tables the senses build."""
    monkeypatch.delenv(PLAYBOOKS_ENV, raising=False)
    roots = sorted(p for p in library_dir().iterdir() if (p / "playbook.json").is_file())
    assert len(roots) >= 4
    for root in roots:
        if (root / "senses" / "sensed.json").is_file():
            load_chore(root)
            continue
        try:
            load_chore(root)
        except ChoreError as e:
            others = [p for p in e.problems if MISSING_TABLE not in p]
            assert others == [], (root.name, others)


# --- featured status, summary and detail ---------------------------------------------------------


def write_proofs(root: Path, data: dict[str, Any]) -> None:
    (root / "senses" / "proofs.json").write_text(json.dumps(data), encoding="utf-8")


def proof(passed: bool = True) -> dict[str, Any]:
    return {
        "sense": "paper",
        "id": "F1",
        "question": "fields right?",
        "bar": 0.9,
        "op": ">=",
        "passed": passed,
        "n": 20,
        "measured": 0.95,
    }


@pytest.mark.parametrize(
    ("data", "status"),
    [
        (None, "unproven"),
        ({"backends": {"reader": "meta"}, "proofs": []}, "unproven"),
        ({"backends": {"reader": "meta"}, "proofs": [proof(), proof(False)]}, "failing"),
        ({"passed": False, "backends": {"reader": "meta"}, "proofs": [proof()]}, "failing"),
        ({"passed": True, "backends": {"reader": "meta"}, "proofs": [proof()]}, "proven"),
        ({"backends": {"segmenter": "fixture", "reader": "muse_code"}, "proofs": [proof()]}, "proven"),
        ({"backends": {"reader": "fixture"}, "proofs": [proof()]}, "rehearsed"),
        ({"backends": {"reader": "fixture"}, "rows": [proof()]}, "rehearsed"),
    ],
)
def test_featured_status_matrix(tmp_path: Path, data: dict[str, Any] | None, status: str) -> None:
    root = make_chore(tmp_path)
    if data is not None:
        write_proofs(root, data)
    assert featured_status(root) == status


def test_summary_and_detail_carry_bench_proofs_and_backends(tmp_path: Path) -> None:
    root = make_chore(tmp_path)
    write_proofs(root, {"passed": True, "backends": {"reader": "fixture"}, "proofs": [proof()]})
    bench = {
        "verdict": "meets",
        "reasons": ["recall 1.0"],
        "found": 1,
        "eligible": 1,
        "value_found_usd": 10.0,
        "value_total_usd": 10.0,
        "false_claims": 0,
        "duplicates": 0,
        "traps_filed": 0,
        "turns": 3,
        "minutes": 1.5,
        "engine": "scripted",
        "model": "scripted",
        "run_at": "2026-10-27T00:00:00Z",
        "cards": [{"id": "card_x"}],
    }
    (root / "bench.json").write_text(json.dumps(bench), encoding="utf-8")
    chore = load_chore(root)
    s = summary(chore)
    assert (
        s["featured"] == "rehearsed" and s["senses"] == ["paper"] and s["short_title"] == "Bills at the desk"
    )
    assert s["bench"]["verdict"] == "meets" and "cards" not in s["bench"] and "cost_usd" not in s["bench"]
    d = detail(chore)
    assert d["apps"] == [{"app_id": "desk", "name": "Front Desk"}, {"app_id": "mail", "name": "Mailbox"}]
    assert d["proofs"][0]["id"] == "F1" and d["backends"] == {"reader": "fixture"}
    assert d["brief"].startswith("A pile") and d["persona"]


def test_a_chore_with_no_bench_has_no_bench_key(tmp_path: Path) -> None:
    assert "bench" not in summary(load_chore(make_chore(tmp_path)))


# --- routes ---------------------------------------------------------------------------------------


def test_chore_routes_list_skip_broken_and_detail(
    client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    make_chore(tmp_path)

    def edit(pb: dict[str, Any], *_: Any) -> None:
        pb["category"] = "space"

    make_chore(tmp_path, edit, chore_id="broken-chore")
    monkeypatch.setenv(PLAYBOOKS_ENV, str(tmp_path))
    r = client.get("/chores")
    assert r.status_code == 200
    assert [c["id"] for c in r.json()["chores"]] == ["desk-chore"]
    r = client.get("/chores/desk-chore")
    assert r.status_code == 200 and r.json()["chore"]["featured"] == "unproven"
    for bad in ("nope", "broken-chore", "a.b", "Desk-Chore"):
        r = client.get(f"/chores/{bad}")
        assert r.status_code == 404 and r.json()["error"] == "unknown_ref", bad


def test_chore_routes_need_the_token(client: TestClient) -> None:
    r = client.get("/chores", headers={"Authorization": ""})
    assert r.status_code == 401
