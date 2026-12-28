"""scripts/release: what a build must refuse, it refuses, each by name (ADR 0183). The installers
themselves are tried by scripts/release/accept.mjs."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "scripts" / "release"
WINDOWS = pytest.mark.skipif(sys.platform != "win32", reason="Windows' own signatures")

ARM64, X64 = 0xAA64, 0x8664


def call(tool: str, names: str, expression: str, **env: str) -> Any:
    """What `expression` gives, or the words it throws, with `names` of the script `tool` at hand."""
    source = (
        f"import {{ {names} }} from {json.dumps((TOOLS / tool).as_uri())};"
        f"let said; try {{ said = await ({expression}) }} catch (e) {{ said = {{ threw: e.message }} }}"
        "console.log(JSON.stringify(said ?? null))"
    )
    done = subprocess.run(
        ["node", "--input-type=module", "-e", source],
        cwd=ROOT,
        env={**os.environ, **env},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


def js(value: object) -> str:
    return json.dumps(str(value) if isinstance(value, Path) else value)


def put(root: Path, files: dict[str, str | bytes]) -> Path:
    for name, content in files.items():
        file = root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content if isinstance(content, bytes) else content.encode())
    return root


def program(machine: int) -> bytes:
    """The head of a Windows program for one processor."""
    return (
        b"MZ" + bytes(58) + (64).to_bytes(4, "little") + b"PE\0\0" + machine.to_bytes(2, "little") + bytes(16)
    )


# --- one version -------------------------------------------------------------------------------------


def test_every_file_declares_one_version_and_each_that_does_not_is_named(tmp_path: Path) -> None:
    places = [d["file"] for d in call("version.mjs", "declared", f"declared({js(ROOT)})")]
    assert len(places) == 9
    for place in places:
        (tmp_path / place).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / place, tmp_path / place)
    differing = f"differing({js(tmp_path)})"
    assert call("version.mjs", "differing", differing) == []
    ours = call("version.mjs", "declared", f"declared({js(ROOT)})")[0]["version"]
    for place in places[1:]:
        kept = (tmp_path / place).read_text(encoding="utf-8")
        (tmp_path / place).write_text(kept.replace(f'"{ours}"', '"9.9.9"'), encoding="utf-8")
        said = call("version.mjs", "differing", differing)
        assert len(said) == 1 and said[0].startswith(f"{place} says 9.9.9"), said
        (tmp_path / place).write_text(kept, encoding="utf-8")
    (tmp_path / places[-1]).unlink()
    assert call("version.mjs", "differing", differing)[0].startswith(f"{places[-1]} says no version")


# --- what is shipped ---------------------------------------------------------------------------------


def test_a_program_for_another_processor_or_none_is_named(tmp_path: Path) -> None:
    put(
        tmp_path,
        {
            "good.dll": program(ARM64),
            "DLLs/other.pyd": program(X64),
            "cut.exe": program(ARM64)[:68],
            "words.dll": "not a program at all, whatever its name says, and long enough to be read as one",
            "hidden.bin": program(X64),
            "page.txt": "text",
        },
    )
    said = call("pe.mjs", "machinesIn", f"machinesIn({js(tmp_path)}, 'arm64')")
    assert said["found"] == {"DLLs/other.pyd": "x64", "good.dll": "arm64", "hidden.bin": "x64"}
    assert sorted(said["wrong"]) == [
        "DLLs/other.pyd is for x64, not arm64",
        "cut.exe could not be read: it has no program header",
        "hidden.bin is for x64, not arm64",
        "words.dll could not be read: it does not begin as a program",
    ]


def test_a_wheel_for_another_processor_is_named(tmp_path: Path) -> None:
    put(
        tmp_path,
        {
            "a-1.dist-info/WHEEL": "Wheel-Version: 1.0\nTag: py3-none-any\n",
            "b-1.dist-info/WHEEL": "Tag: cp312-cp312-win_arm64\n",
            "c-1.dist-info/WHEEL": "Tag: cp312-cp312-win_amd64\n",
            "d-1.dist-info/WHEEL": "Wheel-Version: 1.0\n",
        },
    )
    said = call("runtime.mjs", "foreignWheels", f"foreignWheels({js(tmp_path)}, {{ wheels: 'win_arm64' }})")
    assert said == [
        "c-1.dist-info/WHEEL is for win_amd64",
        "d-1.dist-info/WHEEL is for nothing it names",
    ]


def test_an_import_of_what_was_left_out_is_named(tmp_path: Path) -> None:
    put(
        tmp_path,
        {
            "one.py": "import tkinter as tk\n",
            "two.py": "def f():\n    from ensurepip import version\n",
            "three.py": "import testing_things\nfrom .test import x\n# import idlelib\n",
        },
    )
    said = call("runtime.mjs", "missingModules", f"missingModules({js(tmp_path)})")
    assert said == [
        "one.py imports tkinter, which the runtime leaves out",
        "two.py imports ensurepip, which the runtime leaves out",
    ]


def test_a_program_that_asks_for_a_library_left_out_is_named(tmp_path: Path) -> None:
    put(tmp_path, {"DLLs/_x.pyd": program(ARM64) + b"VCRUNTIME140_1.dll\0", "y.dll": program(ARM64)})
    said = call("runtime.mjs", "asking", f"asking({js(tmp_path)}, ['vcruntime140_1.dll'])")
    assert said == ["DLLs/_x.pyd asks for vcruntime140_1.dll, which was left out"]


def test_a_path_of_the_building_computer_is_found_however_it_is_written(tmp_path: Path) -> None:
    folder = "D:\\Work\\athena"
    ways = {
        "plain": folder,
        "slashes": "d:/work/ATHENA/src",
        "escaped": "D:\\\\Work\\\\athena",
        "wide": folder.encode("utf-16-le"),
        "other": "D:\\Work\\another",
    }
    put(tmp_path, {name: b"\0\1" + (w if isinstance(w, bytes) else w.encode()) for name, w in ways.items()})
    files = [str(tmp_path / name) for name in ways]
    found = call("build.mjs", "holding", f"holding({js(files)}, [{js(folder)}])")
    assert [Path(f).name for f in found] == ["plain", "slashes", "escaped", "wide"]


def test_a_part_without_a_licence_text_fails_the_notices_by_name(tmp_path: Path) -> None:
    head = "Metadata-Version: 2.4\nName: {0}\nVersion: 1.2\nLicense-Expression: MIT\n\nwords\n"
    put(
        tmp_path,
        {
            "good-1.2.dist-info/METADATA": head.format("good"),
            "good-1.2.dist-info/licenses/LICENSE": "Do as you like.",
            "bare-1.2.dist-info/METADATA": head.format("bare"),
        },
    )
    made = f"compose([['Python packages', wheels({js(tmp_path)})]])"
    assert "no licence text for: bare 1.2." in call("notices.mjs", "compose, wheels", made)["threw"]
    put(tmp_path, {"bare-1.2.dist-info/LICENSE.txt": "Do as you like."})
    text = call("notices.mjs", "compose, wheels", made)
    assert "  bare 1.2, MIT, https://pypi.org/project/bare/" in text
    assert text.count("Do as you like.") == 1 and "\nbare 1.2, good 1.2\n" in text


# --- signing -----------------------------------------------------------------------------------------


@WINDOWS
def test_without_a_certificate_nothing_is_signed_and_it_says_so(tmp_path: Path) -> None:
    file = put(tmp_path, {"a.exe": program(X64)}) / "a.exe"
    said = call("sign.mjs", "sign", f"sign([{js(file)}])", ATHENA_SIGN_COMMAND="")
    assert said == {"signed": False, "by_us": 0, "already": 0}


@WINDOWS
def test_every_file_is_signed_and_windows_is_asked_whether_it_is(tmp_path: Path) -> None:
    # stands in for a certificate: a library of Windows' own is put in its place. Not the one beside Python, which not
    # every copy of Python brings signed.
    signed = Path(os.environ["SystemRoot"]) / "System32" / "version.dll"
    assert call("sign.mjs", "signatures", f"signatures([{js(signed)}])") == ["Valid"]
    put(tmp_path, {"a b.exe": program(X64), "c.dll": program(X64)})
    shutil.copy(signed, tmp_path / "already.dll")
    files = [str(tmp_path / n) for n in ("a b.exe", "c.dll", "already.dll")]
    copy = f'copy /y "{signed}" %1'
    said = call("sign.mjs", "sign", f"sign({js(files)})", ATHENA_SIGN_COMMAND=copy)
    assert said == {"signed": True, "by_us": 2, "already": 1}
    assert all(Path(f).read_bytes() == signed.read_bytes() for f in files)


@WINDOWS
@pytest.mark.parametrize(
    ("command", "words"),
    [
        ("rem %1", "Windows does not take these as signed"),  # ends well, and signed nothing
        ("exit 3 & rem %1", "ended with 3"),
        ("signtool sign", "names no %1"),
    ],
)
def test_a_signing_that_did_not_happen_fails_the_build(tmp_path: Path, command: str, words: str) -> None:
    file = put(tmp_path, {"a.exe": program(X64)}) / "a.exe"
    said = call("sign.mjs", "sign", f"sign([{js(file)}])", ATHENA_SIGN_COMMAND=command)
    assert words in said["threw"]
