"""scripts/reach.py: a change picks every test file that used what changed, and says why."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import reach  # noqa: E402

FILE = "src/athena/shop.py"
CODE = '''
from athena.money import czk

LIMIT = 3
DOUBLE = LIMIT * 2


class Shop:
    open_from = 8

    def sell(self) -> int:
        """Sells one."""
        return czk(1)

    def close(self) -> int:
        return DOUBLE


def alone() -> str:
    return "alone"
'''


def standing(code: str = CODE, **files: str) -> dict[str, Any]:
    tests = {f"tests/test_{n}.py": "1" for n in ("sell", "close", "alone")}
    parts = {f: {k: p["hash"] for k, p in reach.anatomy(f, reach_text(f)).items()} for f in tests}
    return {"parts": reach.anatomy(FILE, code), "tests": parts, "files": {FILE: code, **tests, **files}}


def reach_text(file: str) -> str:
    path = reach.ROOT / file
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def record(**changes: Any) -> dict[str, Any]:
    ran = {
        "tests/test_sell.py": [f"{FILE}::Shop.sell"],
        "tests/test_close.py": [f"{FILE}::Shop.close"],
        "tests/test_alone.py": [f"{FILE}::alone"],
    }
    rest: dict[str, Any] = {"each": {}, "read": {}, "blind": [], "failed": {}, "at_import": [], "gates": []}
    return {**standing(), "ran": ran, **rest, **changes}


@pytest.fixture(autouse=True)
def tests_of_the_shop(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """The shop's test files, where the selector reads what each of them names and imports."""
    folder = tmp_path / "tests"
    folder.mkdir()
    for name in ("sell", "close", "alone", "new"):
        (folder / f"test_{name}.py").write_text(
            "import shop_kit\n" if name == "close" else "", encoding="utf-8"
        )
    (folder / "shop_kit.py").write_text("", encoding="utf-8")
    monkeypatch.setattr(reach, "ROOT", tmp_path)
    return folder


def picked(now: dict[str, Any], was: dict[str, Any] | None = None) -> set[str]:
    return {
        t.removeprefix("tests/test_").removesuffix(".py") for t in reach.reached(was or record(), now).tests
    }


@pytest.mark.parametrize(
    ("old", "new", "tests"),
    [
        ("return czk(1)", "return czk(2)", {"sell"}),
        ("return czk(1)", "return czk(1)  # a comment", set()),
        ("Sells one.", "Sells one thing.", set()),
        ("LIMIT = 3", "LIMIT = 4", {"close"}),  # through DOUBLE, which is made of it
        ("athena.money import czk", "athena.cash import czk", {"sell"}),
        ("def alone() -> str:", "def alone(a: int = 1) -> str:", {"alone"}),
        ("def alone() -> str:", "def beside() -> int:\n    return 1\n\n\ndef alone() -> str:", set()),
        ("def close(", "def shut(", {"close"}),
        ("LIMIT = 3", "LIMIT = 3\nprint(LIMIT)", {"sell", "close", "alone"}),
    ],
)
def test_a_change_picks_the_tests_that_ran_it(old: str, new: str, tests: set[str]) -> None:
    assert CODE.count(old) == 1
    assert picked(standing(CODE.replace(old, new))) == tests


def test_a_method_that_steps_before_another_picks_what_ran_the_other() -> None:
    code = CODE + "\n\nclass Corner(Shop):\n    def sell(self) -> int:\n        return 0\n"
    assert picked(standing(code)) == {"sell"}


def test_what_a_module_makes_while_it_is_read_passes_a_change_on() -> None:
    code = CODE.replace("DOUBLE = LIMIT * 2", "DOUBLE = made()\n\n\ndef made() -> int:\n    return 1")
    was = record(**standing(code), at_import=[f"{FILE}::made"])
    assert picked(standing(code.replace("return 1\n", "return 5\n", 1)), was) == {"close"}


def test_a_file_a_test_read_and_a_folder_it_listed_pick_it() -> None:
    files = {"samples/a/spec.json": "1"}
    read = {"tests/test_sell.py": ["samples/a/spec.json"], "tests/test_alone.py": ["samples/"]}
    was = record(**standing(**files), read=read)
    assert picked(standing(**{"samples/a/spec.json": "2"}), was) == {"sell"}
    assert picked(standing(**files, **{"samples/b/spec.json": "1"}), was) == {"alone"}


def test_what_cannot_be_traced_and_what_was_never_recorded_run() -> None:
    assert picked(standing(**{"tests/conftest.py": "2"})) == {"sell", "close", "alone"}
    assert picked(standing(**{"tests/test_new.py": "1"})) == {"new"}
    assert picked(standing(), record(failed={"tests/test_alone.py": ["test_x"]})) == {"alone"}
    dearer = standing(CODE.replace("czk(1)", "czk(2)"))
    assert picked(dearer, record(blind=["tests/test_alone.py"])) == {"sell", "alone"}


def test_a_changed_helper_picks_the_tests_that_import_it() -> None:
    was = record(**standing(**{"tests/shop_kit.py": "1"}))
    assert picked(standing(**{"tests/shop_kit.py": "2"}), was) == {"close"}


def test_a_type_picks_the_tests_that_name_it_or_look_through_its_module(tests_of_the_shop: Path) -> None:
    """No function runs when a type changes, so what the tests themselves say decides."""
    (tests_of_the_shop / "test_alone.py").write_text(
        "from athena.shop import Row\nRow(id='1')\n", encoding="utf-8"
    )
    (tests_of_the_shop / "test_sell.py").write_text("from athena import shop\nvars(shop)\n", encoding="utf-8")
    row = "\n\nclass Row(TypedDict):\n    id: str\n"
    assert picked(standing(CODE + row + "    more: int\n"), record(**standing(CODE + row))) == {
        "alone",
        "sell",
    }


def test_nothing_changed_picks_nothing() -> None:
    assert picked(standing()) == set()


HEAVY = """
from athena.shop import LIMIT, Shop, alone

NAME = "corner"


def helped() -> str:
    return NAME


def test_sells() -> None:
    Shop().sell()


def test_closes(shop) -> None:
    Shop().close()


def test_names() -> None:
    assert helped() and LIMIT
"""


@pytest.fixture
def heavy(tests_of_the_shop: Path) -> Path:
    """A file recorded test by test: what each ran, and what all of them share."""
    file = tests_of_the_shop / "test_sell.py"
    file.write_text(HEAVY, encoding="utf-8")
    return file


def by_test(**changes: Any) -> dict[str, Any]:
    each = {"test_sells": [f"{FILE}::Shop.sell"], "test_closes": [f"{FILE}::Shop.close"], "test_names": []}
    was = record(each={"tests/test_sell.py": each}, **changes)
    was["ran"]["tests/test_sell.py"] = [f"{FILE}::alone"]
    return was


def taken(now: dict[str, Any], was: dict[str, Any]) -> list[str] | str | None:
    """The tests picked of the heavy file: some by name, or why all are, or None."""
    got = reach.reached(was, now)
    file = "tests/test_sell.py"
    return got.only.get(file, got.tests.get(file))


@pytest.mark.parametrize(
    ("old", "new", "some"),
    [
        ("return czk(1)", "return czk(2)", ["test_sells"]),
        ("return DOUBLE", "return LIMIT", ["test_closes"]),
        ('return "alone"', 'return "beside"', f"{FILE}::alone"),  # each of them ran it
        ("LIMIT = 3", "LIMIT = 4", ["test_closes", "test_names"]),  # one ran what is made of it, one names it
        ("Sells one.", "Sells.", None),
    ],
)
def test_of_a_long_file_only_the_tests_a_change_reaches_are_picked(
    heavy: Path, old: str, new: str, some: Any
) -> None:
    assert taken(standing(CODE.replace(old, new)), by_test()) == some


@pytest.mark.parametrize(
    ("old", "new", "some"),
    [
        ("Shop().sell()", "Shop().sell() or 1", ["test_sells"]),
        ('NAME = "corner"', 'NAME = "market"', ["test_names"]),  # through the helper that uses it
        ("Shop().sell()", "Shop().sell()  # a word on it", None),
        (
            "def test_sells",
            "def test_new() -> None: ...\n\n\ndef test_sells",
            [],
        ),  # only what no record knows
        ("def test_names", "print(NAME)\n\n\ndef test_names", "it changed for all of its tests"),
        ('NAME = "corner"', 'NAME = "corner"\npytestmark = 1', "it changed for all of its tests"),
    ],
)
def test_a_change_of_a_long_test_file_picks_the_tests_it_is_about(
    heavy: Path, old: str, new: str, some: Any
) -> None:
    was = by_test()
    heavy.write_text(HEAVY.replace(old, new), encoding="utf-8")
    assert taken(standing(**{"tests/test_sell.py": "2"}), was) == some


def test_a_test_that_failed_runs_again_and_one_that_is_gone_does_not(heavy: Path) -> None:
    assert taken(standing(), by_test(failed={"tests/test_sell.py": ["test_names"]})) == ["test_names"]
    assert taken(standing(), by_test(failed={"tests/test_sell.py": ["test_gone"]})) is None
    assert taken(standing(), by_test(failed={"tests/test_sell.py": [""]})) == "it failed the last time"


def test_a_run_of_what_changed_moves_the_record_on(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """What ran is known anew, what did not keeps what was known, and what failed is picked again."""
    dearer = standing(CODE.replace("czk(1)", "czk(2)"))
    monkeypatch.setattr(reach, "NOTED", tmp_path / "standing.json")
    monkeypatch.setattr(reach, "TIMES", tmp_path / "times.json")
    reach.NOTED.write_text(json.dumps(dearer), encoding="utf-8")
    part = tmp_path / "part.json"
    ran = {"tests/test_sell.py": {"": [], "test_sells": [0]}}
    said = {"names": [f"{FILE}::alone"], "ran": ran, "read": {}, "blind": [], "at_import": []}
    part.write_text(json.dumps(said), encoding="utf-8")
    now = reach.keep([str(part)], ["tests/test_sell.py::test_sells", "mypy"], record())
    assert now["ran"]["tests/test_sell.py"] == [f"{FILE}::alone"]
    assert now["ran"]["tests/test_close.py"] == [f"{FILE}::Shop.close"]
    assert (picked(dearer, now), now["gates"]) == ({"sell"}, ["mypy"])
    assert picked(dearer, reach.keep([str(part)], [], record())) == set()


def test_a_gate_of_the_desktop_that_failed_runs_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reach, "NOTED", tmp_path / "standing.json")
    window = "apps/desktop/src/a.ts"
    now = standing()
    now["files"] = {**now["files"], window: "new"}
    reach.NOTED.write_text(json.dumps(now), encoding="utf-8")
    # its own file changed: it goes on counting as changed
    before = record()
    before["files"] = {**before["files"], window: "old"}
    kept = reach.keep([], ["vitest"], before)
    assert (kept["gates"], kept["files"][window]) == ([], "old")
    # only a file of the daemon did, which one of its tests reads
    before["files"][window] = "new"
    assert reach.keep([], ["vitest"], before)["gates"] == ["vitest"]


def test_a_record_comes_back_as_it_was_stored_and_another_form_is_none(tmp_path: Path) -> None:
    was, file = by_test(), tmp_path / "reach.json"
    reach.replace(file, reach.packed(was))
    back = reach.unpacked(file)
    assert back is not None and (back["ran"], back["each"]) == (was["ran"], was["each"])
    file.write_text(json.dumps({**was, "form": reach.FORM - 1}), encoding="utf-8")
    assert reach.unpacked(file) is None


def test_the_nearest_record_is_gone_by(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A new worktree has none of its own, and one long left behind is further off than the shared one."""
    monkeypatch.setattr(reach, "KEPT", tmp_path / "own" / "reach.json")
    monkeypatch.setattr(reach, "shared", lambda: tmp_path / "shared")
    assert reach.nearest(standing()["files"]) is None
    reach.replace(tmp_path / "shared" / "reach.json", reach.packed(record()))
    found = reach.nearest(standing()["files"])
    assert found is not None and found[0].parent.name == "shared"
    dearer = standing(CODE.replace("czk(1)", "czk(2)"))
    reach.replace(reach.KEPT, reach.packed(record(**dearer)))
    for now, name in ((dearer, "own"), (standing(), "shared")):
        found = reach.nearest(now["files"])
        assert found is not None and found[0].parent.name == name


def test_the_repositorys_own_code_can_be_taken_apart(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every function has one place in it, so a function that ran is found by its name."""
    monkeypatch.setattr(reach, "ROOT", ROOT)
    whole = reach.standing()
    parts = whole["parts"]
    was = {
        **whole,
        "files": {**whole["files"], "src/athena/server.py": "older", "tests/test_apps_client.py": "older"},
    }
    assert (
        reach.standing(known=was) == whole
    )  # what is the same is taken from the record, and nothing is lost
    assert "src/athena/server.py::create_app" in parts
    assert "src/athena/server.py::create_app.<locals>.lifespan" in parts
    assert json.dumps(parts)
