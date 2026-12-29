"""Who may have work done here (ADR 0193): the grant `work`, the agreement in this computer's own window,
and how this project's own checks run the files an order names."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

import pytest

from athena.codes import said
from athena.contracts import Roadmap
from athena.peer.client import call, send_file
from athena.peer.pairing import PairingBook, PairingRefused
from athena.peer.registry import GRANTS, PeerRegistry
from athena.people import delivery
from athena.swarm.by_file import test_with as ways_for
from people_net_kit import Person, join_by_bundles, people, shared
from runs_kit import git
from work_kit import H, Pair, pair

__all__ = ["pair", "people"]

PC, PHONE = "dev_0123456789ab", "dev_ba9876543210"


# --- the grant -----------------------------------------------------------------------------------------


def test_work_is_the_last_grant_and_a_phone_neither_asks_for_it_nor_gets_it(tmp_path: Path) -> None:
    assert GRANTS[-1] == "work"
    book = PairingBook()
    for kind, asked in (("pc", ("chat", "work")), ("phone", ("chat",))):
        window = book.open_window(kind)
        record, _ = book.request(
            pairing_id=window.pairing_id, nonce=window.nonce, kind=kind, requested_grants=["chat", "work"]
        )
        assert tuple(record.requested_grants) == asked
    with pytest.raises(PairingRefused):
        book.approve(record.pairing_id, ["chat", "work"], None)
    registry = PeerRegistry(tmp_path)
    for ident, kind, held in ((PC, "pc", ("chat", "work")), (PHONE, "phone", ("chat",))):
        asks = ["chat", "work"]
        registry.admit(ident, name=kind, kind=kind, grants=asks, token=f"t-{kind}", expires_days=None)
        row = registry.get(ident)
        assert row is not None and row.grants == held
    # and one written into the file by hand is not believed either
    at = tmp_path / "peers.json"
    raw = json.loads(at.read_text(encoding="utf-8"))
    for one in raw:
        one["grants"] = ["chat", "work"]
    at.write_text(json.dumps(raw), encoding="utf-8")
    phone = PeerRegistry(tmp_path).get(PHONE)
    assert phone is not None and phone.grants == ("chat",)


def test_the_phones_page_never_asks_for_work() -> None:
    page = Path(__file__).parents[1] / "src" / "athena" / "peer" / "mobile" / "app.js"
    assert 'const GRANTS = ["chat", "approve"];' in page.read_text(encoding="utf-8")


# --- the agreement -------------------------------------------------------------------------------------


def test_only_this_computers_window_agrees(pair: Pair) -> None:
    path, body = f"/spaces/{pair.space}/helping", {"devices": [], "workers": 1}
    for headers in ({"Authorization": ""}, {"Authorization": "Bearer tok-desk"}):
        assert pair.client.post(path, json=body, headers=headers).status_code == 401
        assert pair.client.get(path, headers=headers).status_code == 401
    assert call(pair.url, "POST", path, body, token="tok-desk").status == 404  # no such route for a device
    [one] = pair.client.get(path).json()["helpers"]
    assert one == {"device": pair.desk_id, "name": "Desk", "agreed": True}


def test_an_agreement_names_paired_computers_and_a_number(pair: Pair) -> None:
    pair.laptop_host.registry.admit(
        PHONE, name="Phone", kind="phone", grants=["chat"], token="t-phone", expires_days=None
    )
    path = f"/spaces/{pair.space}/helping"
    before = pair.client.get(path).json()
    assert [h["name"] for h in before["helpers"]] == ["Desk"]  # a phone is not offered
    cases: list[tuple[dict[str, Any], int]] = [
        ({"devices": ["nobody"], "workers": 1}, 404),
        ({"devices": [PHONE], "workers": 1}, 404),
        ({"devices": "all", "workers": 1}, 400),
        ({"devices": [], "workers": 0}, 400),
        ({"devices": [], "workers": 9}, 400),
        ({"devices": [], "workers": True}, 400),
        ({"devices": []}, 400),
    ]
    for body, status in cases:
        assert (body, pair.client.post(path, json=body).status_code) == (body, status)
    assert pair.client.get(path).json() == before


def test_a_project_without_a_folder_has_nothing_to_agree_to(pair: Pair) -> None:
    space = pair.laptop.spaces.create({"name": "Notes"})["id"]
    got = pair.client.post(f"/spaces/{space}/helping", json={"devices": [pair.desk_id], "workers": 1})
    assert got.status_code == 400 and got.json()["reason_code"]["code"] == "helping.not_adopted"
    assert pair.client.get("/spaces/none/helping").status_code == 404


def test_the_window_says_why_nothing_would_run(pair: Pair) -> None:
    pair.hands.cannot = said("sandbox.no_program")
    view = pair.client.get(f"/spaces/{pair.space}/helping").json()
    assert view["reason_code"]["code"] == "sandbox.no_program"


def test_the_export_says_what_was_agreed(pair: Pair) -> None:
    [row] = pair.laptop.store.query("SELECT space_id, body FROM swarm_helping")
    assert row["space_id"] == pair.space
    assert json.loads(row["body"]) == {"devices": [pair.desk_id], "workers": 2}


# --- a person is not a device --------------------------------------------------------------------------


def test_a_friend_can_never_have_work_done_here(people: Callable[..., Person], tmp_path: Path) -> None:
    """Ada is in Olga's project, reaches Olga's Athena over the same network, and is a friend: no way leads
    from there to work."""
    olga, ada = people("olga"), people("ada")
    space, share = shared(olga, "Lumen")
    join_by_bundles(olga, ada, share)
    url = f"http://127.0.0.1:{olga.port}"
    order = {"job": "try_1", "repo": "0" * 40}
    assert ada.host is not None and olga.host is not None
    known = [None, ada.fp, share, ada.host.identity.identity.device_id, H["Authorization"][7:]]
    for token in known:
        assert call(url, "GET", "/peer/work", token=token).status == 401
        head = json.dumps(order).encode() + b"\n"
        assert send_file(url, "/peer/work", head, None, token=token or "", answer_s=10).status == 401
    # by hand in the window: a friend is none of the computers there are
    assert olga.get(f"/spaces/{space}/helping")["helpers"] == []
    for one in (ada.fp, ada.host.identity.identity.device_id):
        got = olga.client.post(f"/spaces/{space}/helping", json={"devices": [one], "workers": 1})
        assert got.status_code == 400 or got.status_code == 404
    assert olga.store.query("SELECT * FROM swarm_helping") == []
    # the door a friend does have takes sealed parcels, and an order is none
    assert call(url, "POST", delivery.INBOX_PATH, order).status != 200


# --- how files are tested ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("checks", "tests", "found"),
    [
        (["pytest -q"], ["tests/test_a.py"], ("pytest -q {files}",)),
        (["uv run pytest tests -x"], ["a/test_b.py"], ("uv run pytest -q {files}",)),
        (["python -m unittest"], ["test_a.py"], ("python -m unittest {files}",)),
        (["node --test"], ["a.test.js"], ("node --test {files}",)),
        (["npx vitest run"], ["a.test.tsx"], ("npx vitest run {files}",)),
        (["npm test"], ["a.test.ts"], ("npm test -- {files}",)),
        (["pnpm run test"], ["a.test.ts"], ("pnpm run test {files}",)),
        (["ruff check . && pytest"], ["test_a.py"], ("pytest -q {files}",)),
        (["pytest", "npx vitest run"], ["a.test.ts"], ("npx vitest run {files}",)),
        (["pytest", "npx vitest run"], ["a.test.ts", "test_a.py"], ()),  # no one command runs both
        (["pytest"], ["a.test.ts"], ()),
        (["cd web && npm test"], ["a.test.ts"], ()),
        (["pytest | tee out"], ["test_a.py"], ()),
        (["make test"], ["test_a.py"], ()),
        ([], ["test_a.py"], ()),
    ],
)
def test_the_projects_own_checks_say_how_a_file_is_tested(
    tmp_path: Path, checks: list[str], tests: list[str], found: tuple[str, ...]
) -> None:
    (tmp_path / "package.json").write_text('{"scripts": {"test": "vitest run"}}', encoding="utf-8")
    road = cast("Roadmap", {"checks": checks, "setup": []})
    assert ways_for(road, tmp_path, tests) == found


def test_a_test_script_that_is_more_than_one_command_is_not_guessed_at(tmp_path: Path) -> None:
    for script in ('"tsc && vitest run"', '"node scripts/run.mjs"', "3"):
        (tmp_path / "package.json").write_text(f'{{"scripts": {{"test": {script}}}}}', encoding="utf-8")
        assert ways_for(cast("Roadmap", {"checks": ["npm test"], "setup": []}), tmp_path, ["a.test.ts"]) == ()


def test_a_check_of_a_part_gives_a_way_to_run_that_parts_files(tmp_path: Path) -> None:
    scripts = {"check:part": "tsc -p part && vitest run --config part/vitest.config.ts", "lint": "eslint ."}
    scripts |= {"sly": 'vitest run --config "$(x)"', "test": "vitest run"}
    (tmp_path / "package.json").write_text(json.dumps({"scripts": scripts}), encoding="utf-8")
    checks = ["npm run lint", "npm run sly", "npm test", "npm run check:part", "npm run not-there"]
    road = cast("Roadmap", {"checks": checks, "setup": []})
    part = "npx vitest run --config part/vitest.config.ts {files}"
    assert ways_for(road, tmp_path, []) == ("npm test -- {files}", part)


def test_two_histories_with_one_beginning_are_one_repository(pair: Pair) -> None:
    """A repository is known by its first commit, whatever its folder or its remote is called."""
    git(pair.laptop_repo, "remote", "set-url", "origin", "https://elsewhere.example/x.git")
    git(pair.laptop_repo, "checkout", "-q", "-b", "side")
    git(pair.laptop_repo, "commit", "-q", "--allow-empty", "-m", "mine")
    assert pair.away().room(pair.desk_space).free == 2
