"""Whose code may run (ADR 0192): only what a pinned key signed, whole and unchanged, and never on the word
of the package, the computer's variables or a setting."""

from __future__ import annotations

import ast
import json
import os
from collections.abc import Callable
from pathlib import Path

import pytest

from athena.app import Daemon
from athena.athenas import archive, listing, package, trust
from athena.athenas.manifest import code_of
from athena.athenas.refused import Refused
from athena.errors import ApiError
from athenas_kit import (
    CODE,
    KEY,
    OTHER_KEY,
    PUBLIC,
    about,
    install,
    left,
    packed,
    shelf,
    sign,
    signed,
    webp,
    with_code,
)


def _refused(files: dict[str, bytes], pinned: list[str] | None = None) -> str:
    with pytest.raises(Refused) as no:
        package.read(archive.write(files), pinned=[PUBLIC] if pinned is None else pinned)
    return no.value.kind


def test_what_the_pinned_key_signed_may_bring_a_program() -> None:
    one = package.read(signed(), pinned=[PUBLIC])
    assert one.trust == "signed" and one.manifest["code"] == list(CODE) and "matter" not in one.manifest
    assert set(one.files) == {"manifest.json", "look.webp", "signature.json", *CODE}
    assert package.write(package.read(package.write(one), pinned=[PUBLIC])) == package.write(one)


def test_a_picture_alone_may_be_signed_as_well() -> None:
    held = package.read(packed()).files
    one = package.read(archive.write(sign(held)), pinned=[PUBLIC])
    assert one.trust == "signed" and one.manifest["matter"] == "embers"


def test_the_app_trusts_nobody_yet() -> None:
    """The owner has not made a key. When there is one, this test holds that it is no key of a test."""
    assert trust.PINNED == () or PUBLIC not in trust.PINNED
    if not trust.PINNED:
        with pytest.raises(Refused) as no:
            package.read(signed())
        assert no.value.kind == "signer"


def test_no_variable_and_no_setting_adds_a_key(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ATHENA_PINNED", "ATHENA_SIGNING_KEY", "PINNED"):
        monkeypatch.setenv(name, PUBLIC)
        disk.settings.set(name.lower(), PUBLIC)
    with pytest.raises(Refused):
        disk.athenas.open(signed())


def test_the_pinned_keys_are_written_down_and_not_looked_up() -> None:
    folder = Path(trust.__file__).parent
    tree = ast.parse((folder / "trust.py").read_text(encoding="utf-8"))
    said = [n.value for n in tree.body if isinstance(n, ast.AnnAssign) and ast.unparse(n.target) == "PINNED"]
    assert len(said) == 1 and said[0] is not None and ast.literal_eval(said[0]) == trust.PINNED
    for path in folder.glob("*.py"):
        assert "environ" not in path.read_text(encoding="utf-8"), path.name


def _swapped(name: str) -> Callable[[], dict[str, bytes]]:
    def make() -> dict[str, bytes]:
        held = sign(with_code())
        data = bytearray(held[name])
        data[len(data) // 2] ^= 1
        return {**held, name: bytes(data)}

    return make


def _resigned(**said: object) -> Callable[[], dict[str, bytes]]:
    def make() -> dict[str, bytes]:
        held = sign(with_code())
        whole = {**json.loads(held[trust.SIGNATURE]), **said}
        return {**held, trust.SIGNATURE: json.dumps(whole).encode()}

    return make


def _of_another() -> dict[str, bytes]:
    """A signature that is good, for another Athena."""
    return {**with_code({"name": "Mallory"}), trust.SIGNATURE: sign(with_code())[trust.SIGNATURE]}


def _signed_for_something_else() -> dict[str, bytes]:
    """The pinned key signed these very files, but as another kind of thing."""
    held = with_code()
    whole = trust.seal(
        {"format": listing.FORMAT, "files": {n: trust.sha256(d) for n, d in held.items()}}, KEY
    )
    return {**held, trust.SIGNATURE: json.dumps(whole).encode()}


def _with_a_place_in_the_list() -> dict[str, bytes]:
    """Another file, and its hash written into the list the signature is over."""
    held = sign(with_code())
    whole = json.loads(held[trust.SIGNATURE])
    whole["files"]["being.js"] = trust.sha256(b"alert(1)")
    return {**held, "being.js": b"alert(1)", trust.SIGNATURE: json.dumps(whole).encode()}


def _not_as_written() -> dict[str, bytes]:
    held = with_code()
    return sign({**held, "manifest.json": json.dumps(json.loads(held["manifest.json"])).encode()})


def _without(name: str) -> Callable[[], dict[str, bytes]]:
    return lambda: {n: d for n, d in sign(with_code()).items() if n != name}


HOSTILE: dict[str, tuple[Callable[[], dict[str, bytes]], str]] = {
    "no signature": (with_code, "code"),
    "one bit of her body changed": (_swapped("being.js"), "signature"),
    "one bit of a part changed": (_swapped("data/one.js"), "signature"),
    "one bit of her picture changed": (_swapped("look.webp"), "signature"),
    "one bit of the manifest changed": (_swapped("manifest.json"), "signature"),
    "a file more": (lambda: {**sign(with_code()), "data/two.js": b"alert(1)"}, "signature"),
    "a file less": (_without("data/one.js"), "signature"),
    "another key": (lambda: sign(with_code(), OTHER_KEY), "signer"),
    "another key by the pinned one's name": (
        lambda: _named_as(sign(with_code(), OTHER_KEY)),
        "signature",
    ),
    "a signature of another Athena": (_of_another, "signature"),
    "a signature meant for something else": (_signed_for_something_else, "signature"),
    "a hash put into the list": (_with_a_place_in_the_list, "signature"),
    "a signature of another kind": (_resigned(format="athena-signature/2"), "signature"),
    "a signature with more to say": (_resigned(note="trust me"), "unknown"),
    "a key that is a list": (_resigned(key=[PUBLIC]), "signature"),
    "a signature that is empty": (_resigned(signature=""), "signature"),
    "a signature that is no JSON": (lambda: {**with_code(), trust.SIGNATURE: b"signed!"}, "unread"),
    "a manifest signed as somebody else wrote it": (_not_as_written, "signature"),
    "a file signed that the manifest leaves out": (
        lambda: sign({**with_code(), "data/two.js": b"1"}),
        "code_parts",
    ),
    "a file the manifest names that is not there": (
        lambda: sign({n: d for n, d in with_code().items() if n != "data/one.js"}),
        "code_parts",
    ),
    "a picture signed with something beside it": (
        lambda: sign({**package.read(packed()).files, "notes.js": b"1"}),
        "stranger",
    ),
}  # fmt: skip


def _named_as(held: dict[str, bytes]) -> dict[str, bytes]:
    whole = {**json.loads(held[trust.SIGNATURE]), "key": PUBLIC}
    return {**held, trust.SIGNATURE: json.dumps(whole).encode()}


@pytest.mark.parametrize("name", HOSTILE)
def test_a_signature_that_does_not_hold_is_refused(name: str) -> None:
    make, kind = HOSTILE[name]
    assert _refused(make()) == kind


@pytest.mark.parametrize(
    "names",
    [
        ["data/one.js"],  # no body
        ["data/one.js", "being.js"],  # not first
        ["being.js", "../out.js"],
        ["being.js", "/out.js"],
        ["being.js", "a/b/c/d.js"],
        ["being.js", "Data/One.js"],
        ["being.js", "one.html"],
        ["being.js", "one.js.exe"],
        ["being.js", "con.js"],
        ["being.js", "nul/one.js"],
        ["being.js", "a\\b.js"],
        ["being.js", ".hidden.js"],
        ["being.js", "x" * 50 + ".js"],
    ],
)
def test_even_a_signed_program_has_plain_names(names: list[str]) -> None:
    with pytest.raises(Refused) as no:
        code_of(names)
    assert no.value.kind == "code_name"


def test_the_same_part_twice_or_a_part_that_is_a_folder_is_refused() -> None:
    assert code_of(["being.js", "data/one.js"]) == ["being.js", "data/one.js"]
    for names in (["being.js", "being.js"], ["being.js", "a.js", "a.js/b.js"], [], "being.js", [7]):
        with pytest.raises(Refused):
            code_of(names)


# --- after she is here -------------------------------------------------------------------------------------


def test_a_changed_file_is_not_given_out_and_the_card_says_so(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    id = install(on, signed())
    assert on.file(id, "being.js") == (CODE["being.js"], "text/javascript")
    path = tmp_path / "data" / "athenas" / id / "being.js"
    held = path.stat()
    path.write_bytes(CODE["being.js"].replace(b"x", b"y"))  # as long as before
    os.utime(path, ns=(held.st_atime_ns, held.st_mtime_ns))  # and as old
    with pytest.raises(ApiError) as no:
        on.file(id, "being.js")
    assert no.value.code == {"code": "athenas.broken.changed", "values": {}}
    assert on.card(id)["broken_code"] == no.value.code and on.card(id)["trust"] == "pictures"
    with pytest.raises(ApiError):  # nor anything else of hers
        on.file(id, "look.webp")
    with pytest.raises(ApiError):
        on.package(id)


def test_a_signature_whose_key_is_no_longer_trusted_stops_her(disk: Daemon) -> None:
    id = install(shelf(disk), signed())
    card = shelf(disk, pinned=[]).card(id)
    assert card["broken_code"]["code"] == "athenas.broken.signer" and card["name"] == "Vesper"


@pytest.mark.parametrize("name", ["signature.json", "manifest.json", "look.webp", "data/one.js"])
@pytest.mark.parametrize("how", ["gone", "changed"])
def test_every_file_of_a_signed_one_is_held_to_the_signature(
    disk: Daemon, tmp_path: Path, name: str, how: str
) -> None:
    id = install(shelf(disk), signed())
    path = tmp_path / "data" / "athenas" / id / name
    raw = path.read_bytes()
    path.unlink()
    if how == "changed":
        word = {"signature.json": b"look.webp", "manifest.json": b"Vesper"}.get(name)
        path.write_bytes(raw.replace(word, word[::-1]) if word else raw + b" ")
    assert shelf(disk).card(id)["broken_code"]["code"] == "athenas.broken.changed"


def test_a_file_put_into_her_folder_is_not_hers(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    id = install(on, signed())
    (tmp_path / "data" / "athenas" / id / "data" / "two.js").write_bytes(b"alert(1)")
    assert on.card(id)["broken_code"]["code"] == "athenas.broken.changed"


def test_an_unsigned_one_cannot_be_given_a_program_on_the_disk(disk: Daemon, tmp_path: Path) -> None:
    """Whoever writes into her folder, the record of what she is included, still cannot sign."""
    on = shelf(disk)
    id = install(on)
    folder = tmp_path / "data" / "athenas" / id
    held = with_code()
    (folder / "data").mkdir()
    for name, data in held.items():
        (folder / name).write_bytes(data)
    kept = json.loads((folder / "kept.json").read_bytes())
    kept["digest"] = package.digest_of({n: trust.sha256(d) for n, d in held.items()})
    (folder / "kept.json").write_text(json.dumps(kept), encoding="utf-8")
    for one in (on, shelf(disk)):
        assert one.card(id)["broken_code"]["code"] == "athenas.broken.changed"


def test_a_signed_one_is_not_replaced_by_one_nobody_signed(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on, signed())
    before = left(tmp_path / "data")
    with pytest.raises(ApiError) as no:
        on.open(packed(about(name="Mallory"), webp(seed=9)))
    assert no.value.code == {"code": "athenas.signed_here", "values": {}}
    assert left(tmp_path / "data") == before
    assert on.open(signed({"name": "Vesper the second"})).get("replaces") is True


def test_a_program_goes_out_with_its_signature_and_comes_in_again(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    id = install(on, signed())
    raw, _ = on.package(id)
    assert package.read(raw, pinned=[PUBLIC]).trust == "signed" and raw == signed()
    assert KEY.verify_key != OTHER_KEY.verify_key
