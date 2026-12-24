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
    return {"parts": reach.anatomy(FILE, code), "files": {FILE: code, **tests, **files}}


def record(**changes: Any) -> dict[str, Any]:
    ran = {
        "tests/test_sell.py": [f"{FILE}::Shop.sell"],
        "tests/test_close.py": [f"{FILE}::Shop.close"],
        "tests/test_alone.py": [f"{FILE}::alone"],
    }
    return {**standing(), "ran": ran, "read": {}, "blind": [], "failed": [], "at_import": [], **changes}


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
    return {t.removeprefix("tests/test_").removesuffix(".py") for t in reach.reached(was or record(), now)[0]}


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
    files = {"playbooks/a/spec.json": "1"}
    read = {"tests/test_sell.py": ["playbooks/a/spec.json"], "tests/test_alone.py": ["playbooks/"]}
    was = record(**standing(**files), read=read)
    assert picked(standing(**{"playbooks/a/spec.json": "2"}), was) == {"sell"}
    assert picked(standing(**files, **{"playbooks/b/spec.json": "1"}), was) == {"alone"}


def test_what_cannot_be_traced_and_what_was_never_recorded_run() -> None:
    assert picked(standing(**{"tests/conftest.py": "2"})) == {"sell", "close", "alone"}
    assert picked(standing(**{"tests/test_new.py": "1"})) == {"new"}
    assert picked(standing(), record(failed=["tests/test_alone.py"])) == {"alone"}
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


def test_the_repositorys_own_code_can_be_taken_apart(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every function has one place in it, so a function that ran is found by its name."""
    monkeypatch.setattr(reach, "ROOT", ROOT)
    parts = reach.standing()["parts"]
    assert "src/athena/server.py::create_app" in parts
    assert "src/athena/server.py::create_app.<locals>.lifespan" in parts
    assert json.dumps(parts)
