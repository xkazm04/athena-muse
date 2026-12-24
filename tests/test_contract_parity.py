"""The desktop's contract is what `scripts/contract_ts.py` writes from the daemon's (ADR 0100): generating
again changes nothing. The script reads the Python source and never runs it, so the rest of this file
holds the two against each other the other way: every name, key, optional mark, enum value and number as
Python itself has them at run time."""

from __future__ import annotations

import importlib.util
import json
import re
import sys
import typing
from pathlib import Path
from types import ModuleType

import pytest

from athena import contracts

ROOT = Path(__file__).resolve().parents[1]
TS = (ROOT / "apps/desktop/src/lib/contract.ts").read_text(encoding="utf-8")


def _bare(text: str) -> str:
    """TypeScript without its comments: a comment may hold a word and a colon, or a quoted value."""
    return re.sub(r"^\s*//.*$", "", re.sub(r"/\*.*?\*/", "", text, flags=re.S), flags=re.M)


def _ts_object(name: str) -> dict[str, str]:
    m = re.search(rf"export const {name}[^=]*=\s*\{{(.*?)\n\}}", TS, re.S)
    assert m, name
    return dict(re.findall(r"(\w+):\s*\"?([\w/{}-]+)\"?", _bare(m.group(1))))


def _ts_union(name: str) -> set[str]:
    m = re.search(rf"^export type {name} =(.*?);$", _bare(TS), re.M | re.S)
    assert m, name
    return set(re.findall(r"\"(\w+)\"", m.group(1)))


def _ts_interface_keys(name: str) -> dict[str, bool]:
    """An interface's keys, its parent's included, each mapped to whether it is optional."""
    m = re.search(rf"export interface {name}(?: extends (\w+))? \{{(.*?)\n\}}", TS, re.S)
    assert m, name
    keys = _ts_interface_keys(m.group(1)) if m.group(1) else {}
    keys.update({k: bool(q) for k, q in re.findall(r"^\s+(\w+)(\??):", m.group(2), re.M)})
    return keys


def _py_keys(name: str) -> dict[str, bool]:
    hints = typing.get_type_hints(getattr(contracts, name), include_extras=True)
    return {k: typing.get_origin(v) is typing.NotRequired for k, v in hints.items()}


def _generator() -> ModuleType:
    name = "contract_ts"
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module  # its dataclasses look their own module up
    spec.loader.exec_module(module)
    return module


# --- the generator --------------------------------------------------------------------------------------


def test_generating_again_changes_nothing() -> None:
    m = _generator()
    assert m.main(["--check"]) == 0, f"run: {m.COMMAND}"
    made = m.build()
    assert made == m.build() == TS
    assert made.startswith("// GENERATED from src/athena/") and m.COMMAND in made.split("\n")[0]
    assert "\r" not in made


def test_a_field_changed_by_hand_fails_the_check_and_names_the_command(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    m = _generator()
    target = tmp_path / "contract.ts"
    monkeypatch.setattr(m, "ROOT", tmp_path)
    monkeypatch.setattr(m, "TARGET", target)
    monkeypatch.setattr(m, "build", lambda: TS)
    changed = TS.replace("  access: SiteAccess;", "  access?: SiteAccess;", 1)
    assert changed != TS
    target.write_bytes(changed.encode())
    assert m.main(["--check"]) == 1
    assert m.COMMAND in capsys.readouterr().err
    assert target.read_bytes() == changed.encode()  # a check never writes
    assert m.main([]) == 0 and m.main(["--check"]) == 0


HEAD = '"""A contract."""\n\nfrom typing import Any, Literal, NotRequired, TypedDict\n\n'


def _made(m: ModuleType, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, body: str) -> str:
    source = tmp_path / "small.py"
    source.write_text(HEAD + body, encoding="utf-8")
    for table in ("TYPES", "FIELDS", "OPTIONAL", "ADDED", "DAEMON_ONLY"):
        monkeypatch.setattr(m, table, type(getattr(m, table))())
    return "\n".join(m.Writer(source).contract().split("\n")[5:]).strip()


def test_what_the_generator_writes_for_each_form(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    body = """#: How it went.
Word = Literal["a", "b"]  # in a word
CAP = 1_000.0  # at most

class Row(TypedDict):
    \"\"\"One row.\"\"\"

    word: Word
    #: Why.
    why: NotRequired[str | None]  # omitted: unsaid
    cells: list[str | int | float]
    any: dict[str, Any]
    pair: tuple[int, str]


Link = TypedDict("Link", {"from": str, "to": NotRequired[Literal[True]]})
TABLE: dict[Word, int] = {"a": 1, "b": 2}
"""
    assert (
        _made(_generator(), tmp_path, monkeypatch, body)
        == """/**
 * How it went.
 * in a word
 */
export type Word = "a" | "b";
/** at most */
export const CAP = 1_000;

/** One row. */
export interface Row {
  word: Word;
  /**
   * Why.
   * omitted: unsaid
   */
  why?: string | null;
  cells: (string | number)[];
  any: Record<string, unknown>;
  pair: [number, string];
}

export interface Link {
  from: string;
  to?: true;
}
export const TABLE: Record<Word, number> = {
  a: 1,
  b: 2,
};"""
    )


@pytest.mark.parametrize(
    ("body", "why"),
    [
        ("class Row(TypedDict):\n    at: datetime\n", "never given to the desktop"),
        ("class Row(TypedDict):\n    at: set[str]\n", "no TypeScript type"),
        ("class Row(TypedDict, total=False):\n    at: str\n", "takes a keyword"),
        ("A = frozenset({1})\n", "no TypeScript value"),
        ("class Line(TypedDict):\n    type: Literal['x']\n", "no union names"),
        ("import os  # for the path\n", "no TypeScript for"),
        ("from os import path  # for the path\nA = 1\n", "a comment this script would drop"),
        ("A = 1\nA = 2\n", "declared twice"),
    ],
)
def test_the_generator_refuses_what_it_cannot_say(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, body: str, why: str
) -> None:
    m = _generator()
    with pytest.raises(m.Refused, match=why):
        _made(m, tmp_path, monkeypatch, body)


def test_no_file_of_the_contract_passes_1200_lines_or_imports_in_a_circle() -> None:
    files = {p.stem: p for p in (ROOT / "src/athena/contracts").glob("*.py")}
    long = {k: n for k, p in files.items() if (n := len(p.read_text(encoding="utf-8").splitlines())) > 1200}
    assert not long, "split it by context (context-map.json)"
    needs = {
        k: set(re.findall(r"^from athena\.contracts\.(\w+) import", p.read_text(encoding="utf-8"), re.M))
        for k, p in files.items()
    }
    while ready := {k for k, v in needs.items() if not v}:
        needs = {k: v - ready for k, v in needs.items() if k not in ready}
    assert not needs, "these import each other"
    assert set(files) - {"__init__"} == set(
        re.findall(
            r"^from athena\.contracts\.(\w+) import \*$", files["__init__"].read_text(encoding="utf-8"), re.M
        )
    )


def test_a_table_entry_that_matches_nothing_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    m = _generator()
    monkeypatch.setattr(m, "OPTIONAL", {*m.OPTIONAL, "Site.gone"})
    with pytest.raises(m.Refused, match=r"Site\.gone"):
        m.build()


# --- the two sides, as Python has them at run time ------------------------------------------------------

#: What the desktop reads otherwise, on purpose (the tables of scripts/contract_ts.py say why).
READ_OTHERWISE = {"TurnStamp": {"turn_id": True, "seq": True}}
AS_RECORDS = {"Coverage": "Slot", "PlaceCoverage": "Place"}
DAEMON_ONLY = {"MEMORY_LIMIT_DEFAULT", "MEMORY_LIMIT_MAX", "LEDGER_LIMIT_DEFAULT", "TOOL_ROUNDS_MAX"}


def _names() -> dict[str, typing.Any]:
    """What the daemon's contract gives out, its imports and its one function aside."""
    found = {k: v for k, v in vars(contracts).items() if not k.startswith("_")}
    aside = {k for k, v in found.items() if isinstance(v, ModuleType) or v is getattr(typing, k, None)}
    return {k: v for k, v in found.items() if k not in aside | {"annotations", "tool_event"}}


def _is_line(value: object) -> bool:
    """One line of a stream (`type` is one word): the desktop has it inside its union only."""
    if not typing.is_typeddict(value):
        return False
    kind = typing.get_type_hints(value).get("type")
    return typing.get_origin(kind) is typing.Literal and len(typing.get_args(kind)) == 1


def test_both_sides_give_out_the_same_names() -> None:
    exported = re.findall(r"^export (?:const|type|interface) (\w+)", TS, re.M)
    assert len(exported) == len(set(exported))
    python = {k for k, v in _names().items() if not _is_line(v)} - DAEMON_ONLY
    assert set(exported) == python


def test_every_shape_has_the_same_keys_and_optional_marks() -> None:
    # An absent value is an omitted key, never null: a key is optional on one side exactly when on the other.
    shapes = [k for k, v in _names().items() if typing.is_typeddict(v) and not _is_line(v)]
    assert len(shapes) > 400
    for name in shapes:
        if name in AS_RECORDS:
            places = typing.get_args(getattr(contracts, AS_RECORDS[name]))
            assert _py_keys(name) == dict.fromkeys(places, False), name
            assert f"export type {name} = Record<{AS_RECORDS[name]}, CoverageValue>;" in TS
            continue
        assert _ts_interface_keys(name) == _py_keys(name) | READ_OTHERWISE.get(name, {}), name


def test_every_enum_has_the_same_values_in_the_same_order() -> None:
    enums = [k for k, v in _names().items() if typing.get_origin(v) is typing.Literal]
    assert len(enums) > 150
    bare = _bare(TS)
    for name in enums:
        m = re.search(rf"^export type {name} =(.*?);$", bare, re.M | re.S)
        assert m, name
        values = [json.loads(v) for v in m.group(1).split("|") if v.strip()]
        assert values == list(typing.get_args(getattr(contracts, name))), name


def test_every_number_and_word_is_the_same() -> None:
    plain = {k: v for k, v in _names().items() if isinstance(v, int | float | str)}
    assert len(plain) > 140
    for name, value in plain.items():
        m = re.search(rf"^export const {name} = (.*);$", TS, re.M)
        assert bool(m) is (name not in DAEMON_ONLY), name
        if m:
            said = m.group(1)
            assert json.loads(said if said.startswith('"') else said.replace("_", "")) == value, name


def test_routes_match() -> None:
    assert _ts_object("ROUTES") == contracts.ROUTES


def test_catalog_matches() -> None:
    assert _ts_object("CATALOG") == dict(contracts.CATALOG)


def test_list_envelopes_match() -> None:
    envelopes = (("SpaceList", "spaces"), ("TurnList", "turns"), ("CardList", "cards"))
    twins = (("ConnectionList", "connections"), ("ThreadList", "threads"), ("GoalList", "goals"))
    envelopes += (("FileList", "files"), ("SiteList", "sites"))
    envelopes += (("AgentList", "agents"), ("AgentNoteList", "notes"))
    for name, key in (*envelopes, ("ChoreList", "chores"), ("ExpectedList", "expected"), *twins):
        assert list(getattr(contracts, name).__annotations__) == [key], name
        assert re.search(rf"export interface {name} \{{\s*{key}: \w+\[\];\s*\}}", TS), name


def _py_event_types(*classes: type) -> set[str]:
    return {typing.get_args(typing.get_type_hints(c)["type"])[0] for c in classes}


def _ts_event_types(name: str) -> set[str]:
    m = re.search(rf"export type {name} =(.*?);\n", TS, re.S)
    assert m, name
    return set(re.findall(r'type: "(\w+)"', m.group(1)))


def test_stream_event_types_match() -> None:
    c = contracts
    turn = (c.StartEvent, c.TextEvent, c.ToolEvent, c.CardEvent, c.DoneEvent, c.ErrorEvent)
    stage = (c.SketchEvent, c.AskEvent, c.CoverageEvent)
    # A chat turn may also show report parts (ADR 0022); the setup conversation's stream does not.
    # A chat turn also says what her instructions recalled before her reply (ADR 0048), and while speaking
    # is on, her spoken line (voicelines).
    # A once-need's turn also sends its shaping asks and its offer to keep it (LIFECYCLE.md), and with
    # threads on, the page's outline and each slot's state (ADR NEXT-e, needs.md).
    chat = (c.BlocksEvent, c.RecalledEvent, c.SpokenEvent, c.ShapeEvent, c.OfferEvent)
    chat += (c.OutlineEvent, c.SlotEvent)
    assert _ts_event_types("TurnEvent") == _py_event_types(*turn, *chat, *stage)
    author = (c.AuthorWriting, c.AuthorRepair, c.AuthorWritten, c.AuthorFailed, c.ErrorEvent)
    assert _ts_event_types("AuthorEvent") == _py_event_types(*author)
    rehearsal = (c.RehearsalPhase, c.RehearsalCard, c.RehearsalScored, c.ErrorEvent)
    assert _ts_event_types("RehearsalEvent") == _py_event_types(*rehearsal)
    setup = (c.TwinSketchEvent, c.TwinAskEvent, c.TwinCoverageEvent)
    assert _ts_event_types("TwinSetupEvent") == _py_event_types(*turn, *setup)
    twin_rehearsal = (c.TwinTurnEvent, c.TwinOutcomeEvent, c.ErrorEvent)
    assert _ts_event_types("TwinRehearsalEvent") == _py_event_types(*twin_rehearsal)


def test_twin_page_envelope_matches() -> None:
    assert list(contracts.TwinPage.__annotations__) == ["twins", "stats"]
    assert re.search(r"export interface TwinPage \{\s*twins: TwinSummary\[\];\s*stats: TwinStats;\s*\}", TS)


def test_twin_actions_are_gated() -> None:
    assert contracts.CATALOG["twin_send"] == contracts.CATALOG["twin_note"] == "gated"


def test_turn_parts_match() -> None:
    m = re.search(r"export type TurnPart = ([^;]+);", TS)
    assert m
    assert {s.strip() for s in m.group(1).split("|")} == {
        c.__name__ for c in typing.get_args(contracts.TurnPart)
    }


def test_a_closed_project_has_its_own_error_word() -> None:
    assert "space_closed" in _ts_union("ErrorWord")
