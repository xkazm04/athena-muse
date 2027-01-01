"""What a page is given of its project's files (ADR 0240): which commit, which kinds, and by what ways nothing
comes out of the folder."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import pytest

from athena.errors import ApiError
from athena.frontpage import declared, reading
from athena.openwork.reader import redact_long
from front_kit import Bakery, bakery
from runs_kit import git

__all__ = ["bakery"]


def refused(files: Any) -> str:
    with pytest.raises(ApiError) as e:
        declared.read(files)
    assert e.value.code is not None, e.value.reason
    return e.value.code["code"].removeprefix("front.files.")


# --- what may be named --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "path",
    [
        "../secrets.json", "a/../../b.json", "/etc/passwd.txt", "C:/a.json", "C:a.json", "\\\\host\\a.json",
        "a\\b.json", "./a.json", "a//b.json", "a/", "", "~/a.json", "a.json:stream.json", "a.json ",
        "a.json.",
        "a./b.json", "con.json", "a/NUL.txt", "com1.json", "LPT\u00b9.csv", "a\n.json", "a\u202ejson.json",
        "a?.json", 'a".json',
    ],
)  # fmt: skip
def test_a_path_stays_in_the_folder_and_names_a_file(path: str) -> None:
    assert refused({"files": [{"path": path}]}) in ("path", "shape", "kind")


def test_what_else_is_not_read() -> None:
    def one(path: str) -> str:
        return refused({"files": [{"path": path}]})

    assert [one(p) for p in (".env.json", ".git/x.json", "a/.hidden/*.json")] == ["hidden"] * 3
    assert [one(p) for p in ("credentials.json", "my-secrets/a.json", "passwords.csv")] == ["secret"] * 3
    assert [one(p) for p in ("a.js", "a", "a.*", "a.json.exe", "*")] == ["kind"] * 5
    assert one("**/a.json") == "star"
    for shape in (None, [], {}, {"files": "a.json"}, {"files": ["a.json"]}, {"files": [{}]},
                  {"files": [], "x": 1}, {"files": [{"path": "a.json", "from": "git"}]},
                  {"files": [{"path": "a.json", "to": "x"}]},
                  {"files": [{"path": 3}]}):  # fmt: skip
        assert refused(shape) == "shape"
    assert refused({"files": [{"path": f"{n}.json"} for n in range(61)]}) == "many"


def test_a_star_is_any_part_of_one_name() -> None:
    assert all(declared.fits(*x) for x in (("*.json", "a.json"), ("a*b*c", "abxbc"), ("a*", "a"), ("*", "")))
    assert not any(
        declared.fits(*x)
        for x in (("*.json", "a.JSON"), ("ab*ba", "aba"), ("a*b*c", "acb"), ("a.json", "A.json"))
    )
    began = time.perf_counter()
    assert not declared.fits("*a" * 140 + "b", "a" * 255)
    assert time.perf_counter() - began < 0.5, "no name makes it try every way"


# --- which commit ------------------------------------------------------------------------------------------


def test_it_reads_the_branch_and_not_what_lies_open_in_the_folder(bakery: Bakery) -> None:
    bakery.write("known/measured.json", {"loaves": "not committed"})
    found = bakery.look("known/measured.json", "cases/*.json", "README.md")
    assert {k: json.loads(v) for k, v in found.files.items()} == {
        "known/measured.json": {"loaves": 41},
        "cases/a.json": {"name": "Rye"},
        "cases/b.json": {"name": "Spelt"},
        "README.md": "# Bakery\n",
    }
    assert (found.commit, found.waiting, found.left) == (git(bakery.repo, "rev-parse", "HEAD"), False, [])
    of_folder = bakery.look(folder=("known/measured.json",))
    assert json.loads(of_folder.files["known/measured.json"]) == {"loaves": "not committed"}


def test_it_reads_the_newest_finished_piece_that_the_checks_passed(bakery: Bakery) -> None:
    def stands() -> tuple[Any, bool]:
        found = bakery.look("known/measured.json")
        return json.loads(found.files["known/measured.json"])["loaves"], found.waiting

    measured = "known/measured.json"
    failing = [{"command": "npm test", "ok": False, "tests": True}]
    bakery.waits("one", {measured: '{"loaves": 1}'}, started="2027-01-01T08:00:00Z")
    assert stands() == (1, True)
    bakery.waits("two", {measured: '{"loaves": 2}'}, started="2027-01-01T09:00:00Z", checks=failing)
    bakery.waits("three", {measured: '{"loaves": 3}'}, started="2027-01-01T10:00:00Z", checks=[])
    bakery.waits("four", {measured: '{"loaves": 4}'}, started="2027-01-01T11:00:00Z", status="failed")
    bakery.waits(
        "five", {measured: '{"loaves": 5}'}, started="2027-01-01T12:00:00Z", place={"unchecked": "x"}
    )
    bakery.waits(
        "six", {measured: '{"loaves": 6}'}, started="2027-01-01T13:00:00Z", place={"base_branch": "old"}
    )
    bakery.waits(
        "gone", {measured: '{"loaves": 7}'}, started="2027-01-01T14:00:00Z", place={"head": "0" * 40}
    )
    assert stands() == (1, True), "only finished work that stands, for this branch, whose checks passed"
    bakery.waits("eight", {measured: '{"loaves": 8}'}, started="2027-01-01T15:00:00Z")
    assert stands() == (8, True)


def test_work_that_went_in_waits_no_more(bakery: Bakery) -> None:
    bakery.waits("one", {"known/measured.json": '{"loaves": 1}'})
    git(bakery.repo, "merge", "-q", "--ff-only", "athena/one")
    found = bakery.look("known/measured.json")
    assert (json.loads(found.files["known/measured.json"]), found.waiting) == ({"loaves": 1}, False)


def test_a_project_in_a_folder_of_its_repository_names_paths_from_there(bakery: Bakery) -> None:
    from athena.openwork import store as roadmaps

    bakery.write("shop/data/a.json", [1])
    bakery.write("shop/[id]/a.json", [2])
    bakery.commit()
    roadmaps.point_at(bakery.daemon, bakery.space, bakery.repo / "shop")
    found = bakery.look("data/*.json", "[id]/a.json", "known/measured.json")
    assert sorted(found.files) == ["[id]/a.json", "data/a.json"]
    assert [one.path for one in found.left] == ["known/measured.json"]


def test_a_folder_that_is_gone_is_the_one_thing_said(bakery: Bakery) -> None:
    os.rename(bakery.repo, bakery.repo.parent / "elsewhere")
    found = bakery.look("known/measured.json", folder=("cases/a.json",))
    assert found.files == {} and found.problem is not None and found.commit == ""


# --- what leads out -----------------------------------------------------------------------------------------


@pytest.fixture
def outside(tmp_path: Path) -> Path:
    at = tmp_path / "outside"
    at.mkdir()
    (at / "x.json").write_text('{"private": true}', encoding="utf-8")
    return at


def _junction(at: Path, to: Path) -> None:
    if sys.platform == "win32":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(at), str(to)], check=True, capture_output=True)
    else:
        at.symlink_to(to, target_is_directory=True)


def test_a_link_leads_nowhere(bakery: Bakery, outside: Path) -> None:
    bakery.write("out/mine.json", {})
    _junction(bakery.repo / "out" / "door", outside)
    os.link(outside / "x.json", bakery.repo / "out" / "twin.json")
    left = bakery.left(folder=("out/door/x.json", "out/*/x.json", "out/*.json"))
    assert left == {"out/door": "link", "out/twin.json": "link"}
    assert list(bakery.look(folder=("out/*.json", "out/*/x.json")).files) == ["out/mine.json"]
    try:
        (bakery.repo / "out" / "sign.json").symlink_to(outside / "x.json")
    except OSError:
        return  # this Windows lets nobody make one
    assert bakery.left(folder=("out/sign.json",)) == {"out/sign.json": "link"}


def test_a_link_in_git_is_no_file(bakery: Bakery) -> None:
    sha = subprocess.run(
        ["git", "hash-object", "-w", "--stdin"], cwd=bakery.repo, input=b"../outside/x.json",
        capture_output=True, check=True,
    ).stdout.decode().strip()  # fmt: skip
    git(bakery.repo, "update-index", "--add", "--cacheinfo", f"120000,{sha},cases/link.json")
    git(bakery.repo, "commit", "-q", "-m", "link")
    assert bakery.left("cases/*.json", "cases/link.json") == {"cases/link.json": "link"}


def test_another_spelling_of_a_name_reaches_nothing(bakery: Bakery) -> None:
    bakery.write("secret-folder/a.json", {"x": 1})
    bakery.write("long-folder-name/a.json", {"x": 1})
    bakery.write("Open.json", {"x": 1})
    bakery.commit()
    assert bakery.left("open.json", folder=("open.json", "LONG-F~1/a.json")) == {
        "open.json": "missing",
        "LONG-F~1/a.json": "missing",
    }
    assert bakery.left("*/a.json")["secret-folder/a.json"] == "secret"
    assert bakery.left(folder=("*/a.json",))["secret-folder"] == "secret"


def test_what_hides_is_passed_over(bakery: Bakery) -> None:
    for path in (".quiet/a.json", "node_modules/a.json", "deep/.a.json"):
        bakery.write(path, {"x": 1})
    bakery.commit()
    for where in ({"paths": ("*/a.json", "deep/*.json")}, {"folder": ("*/a.json", "deep/*.json")}):
        found = bakery.look(*where.get("paths", ()), folder=where.get("folder", ()))
        assert list(found.files) == ["cases/a.json"]


def test_a_folder_named_like_a_file_and_a_name_that_is_not_there(bakery: Bakery) -> None:
    (bakery.repo / "odd.json").mkdir()
    assert bakery.left("none/*.json", "gone.md", folder=("odd.json", "none/a.csv")) == {
        "none/*.json": "nothing", "gone.md": "missing", "odd.json": "missing", "none/a.csv": "missing",
    }  # fmt: skip


# --- what a file holds --------------------------------------------------------------------------------------


def one(bakery: Bakery, name: str, what: Any) -> Any:
    """A file's content as the page is given it, or the code of why not."""
    bakery.write(name, what)
    found = bakery.look(folder=(name,))
    return json.loads(found.files[name]) if name in found.files else found.left[0].why.code["code"][11:]


def test_each_kind_as_it_is_promised(bakery: Bakery) -> None:
    assert one(bakery, "a.json", b'\xef\xbb\xbf{"a": [1, 2.5, null, "\xc3\xa9"]}') == {
        "a": [1, 2.5, None, "é"]
    }
    assert one(bakery, "a.jsonl", '{"n": 1}\n\n{"n": 2}\n{"n": ') == [{"n": 1}, {"n": 2}], (
        "the last is unfinished"
    )
    assert one(bakery, "a.csv", 'day,loaves\r\n1 Jan,"4,1"\r\n2 Jan\r\n') == [
        {"day": "1 Jan", "loaves": "4,1"},
        {"day": "2 Jan", "loaves": None},
    ]
    assert one(bakery, "a.md", "# Bread\r\n<b>x</b>") == "# Bread\n<b>x</b>"
    assert one(bakery, "a.txt", "") == ""


def test_what_cannot_be_read_is_named_and_the_rest_is_there(bakery: Bakery) -> None:
    assert one(bakery, "b.json", "{") == "json"
    assert one(bakery, "b.json", '{"a": NaN}') == "json"
    assert one(bakery, "b.json", '{"a": 1e999}') == "json"
    assert one(bakery, "b.json", "[" * 200_000) == "json"
    assert one(bakery, "b.json", "1" * 5000) == "json"
    assert one(bakery, "b.jsonl", '{"a": 1}\n{\n{"a": 2}') == "jsonl"
    assert one(bakery, "b.txt", b"a\x00b") == "text"
    assert one(bakery, "b.txt", b"\xff\xfe\xfa") == "text"
    assert one(bakery, "b.csv", "a\n" + "x" * 200_000) == "csv"
    found = bakery.look("cases/a.json", folder=("b.json", "b.txt"))
    assert list(found.files) == ["cases/a.json"] and len(found.left) == 2


def test_a_half_of_a_letter_does_not_break_the_page(bakery: Bakery) -> None:
    assert one(bakery, "a.json", '["\\ud800", "\\u2028"]') == ["\ud800", "\u2028"]


def test_what_looks_like_a_key_is_held_back(bakery: Bakery) -> None:
    key = "sk-" + "a1b2c3d4e5"
    got = one(
        bakery, "k.json", {"api_key": "q8Zt11plain", "note": f"use {key} now", "tokens": 12, key: [key]}
    )
    assert got == {
        "api_key": "[held back]",
        "note": "use [held back] now",
        "tokens": 12,
        "[held back]": ["[held back]"],
    }
    assert one(bakery, "k.csv", "name,password\nIda,hunter2222\n") == [
        {"name": "Ida", "password": "[held back]"}
    ]
    assert "hunter2222" not in one(bakery, "k.md", "password: hunter2222\n")
    assert bakery.look(folder=("k.json", "k.md", "k.csv")).held_back == ["k.json", "k.md", "k.csv"]


def test_a_text_made_to_be_slow_is_left_out_in_time(bakery: Bakery, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reading, "SEARCH_MS", 300)
    bakery.write("slow.txt", ("token." * 17 + " ") * 20_000)
    bakery.write("long.txt", "token." * 100_000)
    began = time.perf_counter()
    assert bakery.left(folder=("slow.txt",)) == {"slow.txt": "slow"}
    assert time.perf_counter() - began < 5
    assert redact_long("token." * 1000 + " password: hunter2222").endswith("password: [held back]")
    assert redact_long("x " * 3000 + "password: hunter2222 " + "y " * 3000).count("[held back]") == 1


# --- how much -----------------------------------------------------------------------------------------------


def test_four_hundred_files_and_four_megabytes(bakery: Bakery) -> None:
    for n in range(405):
        bakery.write(f"many/{n:03}.json", n)
    bakery.commit()
    for found in (bakery.look("many/*.json"), bakery.look(folder=("many/*.json",))):
        assert len(found.files) == 400
        assert {one.path: one.why.code["code"] for one in found.left} == {
            f"many/{n}.json": "front.left.many" for n in range(400, 405)
        }
    bakery.write("huge.txt", "x" * (4 * 1024 * 1024 + 1))
    bakery.write("large.txt", "x" * (4 * 1024 * 1024 - 20))
    bakery.write("small.txt", "twenty-one signs here")
    left = bakery.left(folder=("huge.txt", "large.txt", "small.txt"))
    assert left == {"huge.txt": "large", "small.txt": "large"}


def test_a_folder_without_end_is_not_walked_to_its_end(
    bakery: Bakery, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reading, "NAMES_MAX", 50)
    for n in range(80):
        bakery.write(f"many/{n:03}.json", n)
    assert len(bakery.look(folder=("many/*.json",)).files) <= 50


def test_a_second_look_asks_for_no_file_again(bakery: Bakery, monkeypatch: pytest.MonkeyPatch) -> None:
    bakery.look("cases/*.json", folder=("cases/a.json",))
    asked: list[Any] = []
    monkeypatch.setattr(reading, "worked", lambda *a: asked.append(a) or "1")
    assert len(bakery.look("cases/*.json", folder=("cases/a.json",)).files) == 2 and asked == []
    bakery.write("cases/a.json", {"name": "Oat!"})
    bakery.look(folder=("cases/a.json",))
    assert len(asked) == 1, "one that was changed is read anew"


def test_nothing_is_written_into_the_folder(bakery: Bakery) -> None:
    before = git(bakery.repo, "status", "--porcelain", "--ignored")
    bakery.put()
    bakery.shown()
    assert git(bakery.repo, "status", "--porcelain", "--ignored") == before
