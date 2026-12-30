"""The owner's script (ADR 0192): a key outside every repository whose secret is never shown, packages and
lists the app reads, and nothing signed that the app would refuse."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType

import pytest

from athena.app import Daemon
from athena.athenas import listing, package, trust
from athenas_kit import CODE, ID, OTHER_ID, Net, about, install, packed, places, shelf, text, webp, with_code

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def sign() -> ModuleType:
    spec = importlib.util.spec_from_file_location("athenas_sign", ROOT / "scripts" / "athenas" / "sign.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _folder(root: Path, files: dict[str, bytes]) -> Path:
    for name, data in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return root


def _secret(path: Path) -> str:
    return path.read_text(encoding="ascii").split("\n")[1]


def test_from_a_key_to_an_athena_that_runs(
    sign: ModuleType, disk: Daemon, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    key, out = tmp_path / "safe" / "owner.key", tmp_path / "vesper.zip"
    assert sign.main(["key", str(key)]) == 0
    public = capsys.readouterr().out.strip().rsplit("\n", 1)[-1]
    folder = _folder(tmp_path / "vesper", {**with_code(), trust.SIGNATURE: b"an old one"})
    assert sign.main(["pack", str(folder), str(out), "--key", str(key)]) == 0
    assert sign.main(["check", str(out), "--key", str(key)]) == 0
    assert sign.main(["check", str(out), f"--public={public}"]) == 0
    said = capsys.readouterr()
    assert _secret(key) not in said.out + said.err and '"trust": "signed"' in said.out
    on = shelf(disk, pinned=[public])
    assert on.file(install(on, out.read_bytes()), "being.js")[0] == CODE["being.js"]
    assert sign.main(["check", str(out)]) == 1  # the app itself does not believe this key
    assert "Refused" in capsys.readouterr().err


def test_a_key_is_made_in_no_repository_and_over_no_file(
    sign: ModuleType, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    inside = tmp_path / "work"
    (inside / ".git").mkdir(parents=True)
    assert sign.main(["key", str(inside / "deep" / "owner.key")]) == 1
    assert not (inside / "deep").exists()
    (tmp_path / "tree").mkdir()
    (tmp_path / "tree" / ".git").write_text("gitdir: elsewhere", encoding="ascii")  # a worktree
    assert sign.main(["key", str(tmp_path / "tree" / "owner.key")]) == 1
    there = tmp_path / "there"
    there.write_bytes(b"mine")
    assert sign.main(["key", str(there)]) == 1 and there.read_bytes() == b"mine"
    assert capsys.readouterr().out == ""


def test_a_file_that_holds_no_key_is_not_shown(
    sign: ModuleType, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    key = tmp_path / "half.key"
    sign.make_key(key)
    head, secret = key.read_text(encoding="ascii").split("\n")[:2]
    folder = _folder(tmp_path / "one", with_code())
    for held in (secret, f"{head}\n{secret[:-6]}\n", f"something else\n{secret}\n", ""):
        key.write_text(held, encoding="ascii")
        assert sign.main(["pack", str(folder), str(tmp_path / "out.zip"), "--key", str(key)]) == 1
        said = capsys.readouterr()
        assert secret[:20] not in said.out + said.err
    assert not (tmp_path / "out.zip").exists()


@pytest.mark.parametrize(
    "change",
    [
        {"extra.html": b"<p>"},
        {"look.webp": b"GIF89a"},
        {"manifest.json": b"[]"},
        {"manifest.json": text(about(width=300, height=300)), "look.webp": webp(300, 300)},
        {"manifest.json": text(about(name=""))},
        {"manifest.json": text(about(places={**places(), "chin": [0, 0]}))},
    ],
)
def test_nothing_is_signed_that_the_app_would_refuse(
    sign: ModuleType, tmp_path: Path, change: dict[str, bytes]
) -> None:
    key = tmp_path / "owner.key"
    sign.make_key(key)
    folder = _folder(tmp_path / "one", {**with_code(), **change})
    assert sign.main(["pack", str(folder), str(tmp_path / "out.zip"), "--key", str(key)]) == 1
    assert not (tmp_path / "out.zip").exists()


def test_a_list_over_a_folder_of_packages(sign: ModuleType, disk: Daemon, tmp_path: Path) -> None:
    key = tmp_path / "owner.key"
    public = sign.make_key(key)
    folder = tmp_path / "site"
    _folder(
        folder,
        {
            "packages/a.zip": packed(),
            "packages/b.zip": packed(about(id=OTHER_ID, name="Second"), webp(seed=2)),
            "packages/c.zip": sign.pack(
                _folder(tmp_path / "c", with_code({"id": "x-00000000000c"})), sign.read_key(key)
            ),
        },
    )
    asked = ["list", str(folder), "--number", "3", "--key", str(key), "--withdraw", OTHER_ID]
    assert sign.main(asked) == 0
    found = listing.read((folder / "list.json").read_bytes(), [public])
    assert found.number == 3 and list(found.entries) == [ID, "x-00000000000c"]
    assert OTHER_ID in found.withdrawn
    base, net = "https://a.example/", Net()
    net.bodies |= {
        base + p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob("*") if p.is_file()
    }
    on = shelf(disk, pinned=[public], address=base + "list.json", fetch=net.fetch)
    assert on.catalogue()["state"] == "fresh"
    assert on.take(on.catalogue_offer("x-00000000000c")["offer"])["trust"] == "signed"
    assert on.catalogue_picture(ID)[0] == webp()


def test_a_list_for_the_folder_in_the_app(sign: ModuleType, tmp_path: Path) -> None:
    folder = _folder(tmp_path / "shipped", {"packages/a.zip": packed()})
    assert sign.main(["list", str(folder), "--number", "0"]) == 0
    assert len(listing.read((folder / "list.json").read_bytes(), None).entries) == 1
    _folder(folder, {"packages/again.zip": packed()})
    assert sign.main(["list", str(folder), "--number", "1"]) == 1  # one id twice
    assert sign.main(["list", str(folder), "--number", "1", "--withdraw", "flock"]) == 1
    assert json.loads((folder / "list.json").read_bytes())["number"] == 0


def test_signing_twice_gives_the_same_bytes(sign: ModuleType, tmp_path: Path) -> None:
    key = tmp_path / "owner.key"
    public = sign.make_key(key)
    folder = _folder(tmp_path / "one", with_code())
    one = sign.pack(folder, sign.read_key(key))
    assert one == sign.pack(folder, sign.read_key(key))
    assert package.read(one, pinned=[public]).trust == "signed"
