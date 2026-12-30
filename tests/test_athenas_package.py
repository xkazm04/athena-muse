"""A package from a stranger (ADR 0192): what a good one becomes, every way a bad one is turned away with
the sentence for its fault, and that nothing a file holds gets anything else out of the reader."""

from __future__ import annotations

import copy
import io
import random
import secrets
import time
import typing
import zipfile
from collections.abc import Callable
from typing import Any

import pytest

from athena.athenas import archive, manifest, package, still, strict
from athena.athenas.refused import Refused
from athena.contracts import AthenaCard, AthenaMade, AthenaManifest
from athenas_kit import (
    ID,
    PUBLIC,
    H,
    W,
    about,
    at,
    box,
    cover,
    files,
    packed,
    places,
    png,
    png_box,
    points,
    riff,
    signed,
    text,
    two,
    webp,
    zipped,
)
from shape_kit import conforms

# --- a good one -------------------------------------------------------------------------------------------


def test_a_good_package_becomes_values_of_our_own() -> None:
    one = package.read(packed())
    conforms(one.manifest, AthenaManifest)
    assert one.trust == "pictures" and one.id == ID and list(one.files) == ["manifest.json", "look.webp"]
    assert one.manifest["name"] == "Vesper" and one.manifest["places"]["eyes"][0]["iris"][2] == 9.5
    assert one.files["manifest.json"] == manifest.written(one.manifest) != files()["manifest.json"]
    card = package.card(one, "file")
    conforms(card, AthenaCard)
    assert card["digest"] == one.digest and card["matter"] == "embers" and card["came"] == "file"


def test_what_was_written_here_reads_back_as_the_same_version() -> None:
    one = package.read(packed(at("places.chin", [320.123456, 500.98765])))
    assert one.manifest["places"]["chin"] == [320.12, 500.99]  # to a hundredth, so that it can
    again = package.read(package.write(one))
    assert again == one and again.digest == one.digest
    assert package.write(again) == package.write(one)  # to the byte, so two computers agree


def test_a_png_is_a_picture_too_whatever_the_file_is_called() -> None:
    """The window on a Mac cannot write a WebP; the name in the package stays the contract's."""
    one = package.read(packed(look=png()))
    assert one.look == still.Still("image/png", W, H)


def test_other_zip_writers_are_read(tmp_path: Any) -> None:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files().items():
            z.writestr(name, data)
    assert package.read(out.getvalue()).digest == package.read(packed()).digest


def test_the_optional_keys_may_be_left_out() -> None:
    bare = package.read(packed(about(made=None, hues=None, by=None, licence=None, line="", day=False)))
    conforms(bare.manifest, AthenaManifest)
    card = package.card(bare, "file")
    assert not {"line", "by", "licence", "made"} & set(card)  # left out, never empty


def test_the_keys_read_are_the_keys_of_the_contract() -> None:
    hints = typing.get_type_hints(AthenaManifest, include_extras=True)
    may = {k for k, v in hints.items() if typing.get_origin(v) is typing.NotRequired}
    assert set(manifest._MAY) == may and set(manifest._NEEDS) == set(hints) - may
    assert {"recipe", "version", *manifest._MADE} == set(typing.get_type_hints(AthenaMade))


def test_one_still_being_made_may_have_no_name() -> None:
    raw = packed(about(name=""))
    assert package.read(raw, named=False).manifest["name"] == ""
    named = package.changed(package.read(raw, named=False), name="Vesper", line="", by=None, day=False)
    assert named.manifest["name"] == "Vesper" and "by" not in named.manifest


def test_changing_her_goes_through_the_rules_again() -> None:
    one = package.read(packed())
    assert package.changed(one, name="Ada\u202e").manifest["name"] == "Ada"
    for bad in ({"name": ""}, {"seed": -1}, {"format": "x"}, {"note": "hi"}):
        with pytest.raises(Refused):
            package.changed(one, **bad)
    with pytest.raises(ValueError, match="never changed"):
        package.changed(package.read(signed(), pinned=[PUBLIC]), name="Other")


# --- text -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("said", "shown"),
    [
        ("  Vesper \t\r\n the\u00a0second ", "Vesper the second"),
        ("\u202eVesper\u202c\u2066x\u2069\u200f", "Vesperx"),
        ("V\u200bes\u200dper\ufeff\u2060\u00ad", "Vesper"),
        ("\u3164\u115f\u2800\uffa0Ves\u034fper\ufe0f\U000e0041", "Vesper"),
        ("Ves\u0000per\u001b[31m", "Ves per [31m"),
        ("Z" + "\u0335" * 40 + "algo", "Z" + "\u0335" * 3 + "algo"),
        ("\u0301\u0301a", "a"),
        ("\ue000\ud800A", "A"),
        ("e\u0301" * 50, "\u00e9" * 40),
        (
            "\u0648\u0650\u0644\u0627\u0651\u062f\u064e\u0629",
            "\u0648\u0650\u0644\u0627\u0651\u062f\u064e\u0629",
        ),
        ("<b>Vesper</b>", "<b>Vesper</b>"),  # shown as text, so it is only text
        ("a" * 39 + " b", "a" * 39),
    ],
)
def test_a_name_is_one_line_of_what_can_be_seen(said: str, shown: str) -> None:
    assert strict.text_of(said, 40) == shown
    assert package.read(packed(about(name=said))).manifest["name"] == shown


def test_each_text_is_cut_at_its_own_length() -> None:
    long = package.read(packed(about(name="n" * 99, line="l" * 999, by="b" * 99))).manifest
    assert (len(long["name"]), len(long["line"]), len(long["by"])) == (40, 120, 60)


# --- the hostile ones --------------------------------------------------------------------------------------

_GOOD = files()
_JSON, _LOOK = _GOOD["manifest.json"], _GOOD["look.webp"]


def _more(name: str | bytes, data: bytes = b"x", **said: Any) -> bytes:
    return zipped([*two(), (name, data, said)])


def _raw(manifest_: bytes) -> bytes:
    return archive.write({"manifest.json": manifest_, "look.webp": _LOOK})


def _with(at: int, data: bytes) -> bytes:
    """A good package with these bytes written over the ones at `at`."""
    raw = packed()
    return raw[:at] + data + raw[at + len(data) :]


def _said(path: str, value: Any) -> Callable[[], bytes]:
    return lambda: packed(at(path, value))


def _look(data: bytes) -> Callable[[], bytes]:
    return lambda: packed(look=data)


def _row(value: Any) -> list[Any]:
    return [300, 300, value, 300, 300, 300, 300, 300, 300]


#: What it is, how it is made, and the sentence it gets.
HOSTILE: list[tuple[str, Callable[[], bytes], str]] = [
    # the file itself
    ("nothing at all", lambda: b"", "nothing"),
    ("a text", lambda: b"I am an Athena, believe me.", "nothing"),
    ("a picture alone", webp, "nothing"),
    ("a zip with nothing in it", lambda: archive.write({}), "nothing"),
    ("a script in front of the zip", lambda: b"MZ" + packed(), "hidden"),
    ("bytes in front, told truly", lambda: zipped(two(), before=b"MZ\x90\0"), "hidden"),
    ("bytes behind the zip", lambda: packed() + b"<script>", "hidden"),
    ("a comment at the end", lambda: zipped(two(), comment=b"hello"), "hidden"),
    ("a comment that is not there", lambda: packed()[:-2] + b"\x05\0", "damaged"),
    ("a list said to be longer", lambda: zipped(two(), long=999), "damaged"),
    ("a list said to be shorter", lambda: zipped(two(), long=20), "hidden"),
    ("a second zip behind the first", lambda: packed() + packed(), "hidden"),
    ("bytes between two parts", lambda: zipped(two({"gap": b"secret"})), "hidden"),
    ("bytes before the list", lambda: zipped(two(), between=b"secret"), "hidden"),
    ("an extra field in the list", lambda: zipped(two({"extra": b"\x01\0\x02\0hi"})), "hidden"),
    ("an extra field in front of a part", lambda: zipped(two({"front_extra": b"\x01\0\x02\0hi"})), "hidden"),
    ("an extra field only one telling has", lambda: _with(28, b"\x04\0"), "hidden"),
    ("a comment on a part", lambda: zipped(two({"comment": b"run me"})), "hidden"),
    ("cut in the middle", lambda: packed()[:-400], "damaged"),
    ("cut by one byte", lambda: packed()[:-1], "damaged"),
    ("a wrong sum", lambda: zipped(two({"crc": 7})), "damaged"),
    ("points that cannot be unpacked", lambda: zipped(two({"method": 8, "body": b"\xff" * 80})), "damaged"),
    ("a password", lambda: zipped(two({"flags": 1})), "locked"),
    ("a strong password", lambda: zipped(two({"flags": 0x41})), "locked"),
    ("sizes told only later", lambda: zipped(two({"flags": 8})), "packing"),
    ("a method nobody names", lambda: zipped(two({"method": 14})), "packing"),
    ("a zip over two disks", lambda: zipped(two(), disk=1), "packing"),
    ("the large kind of zip", lambda: zipped(two(), count=0xFFFF, here=0xFFFF), "packing"),
    ("a size of the large kind", lambda: zipped(two({"size": 0xFFFFFFFF})), "packing"),
    ("two names for one part", lambda: zipped(two({"front_name": b"manifest.jsox"})), "two_tales"),
    ("two sizes for one part", lambda: zipped(two({"front_size": 5})), "two_tales"),
    ("two parts in one place", lambda: zipped(two(at=0)), "two_tales"),
    ("a stored part of another size", lambda: zipped(two({"size": len(_JSON) - 5})), "two_tales"),
    ("one part more than it says", lambda: zipped(two(), count=1), "hidden"),
    ("one part less than it says", lambda: zipped(two(), count=3), "damaged"),
    ("the same name twice", lambda: _more("look.webp", _LOOK), "twice"),
    ("the same name in capitals", lambda: _more("LOOK.webp", _LOOK), "twice"),
    ("a link", lambda: _more("other.webp", b"/etc/passwd", look=0o120777 << 16), "link"),
    ("a link as Windows has it", lambda: _more("other.webp", look=0x400), "link"),
    ("a device", lambda: _more("other.webp", look=0o020666 << 16), "link"),
    ("a way out", lambda: _more("../../start.js"), "link"),
    ("a way out with the other slash", lambda: _more("..\\start.js"), "link"),
    ("a place from the root", lambda: _more("/etc/start"), "link"),
    ("a drive", lambda: _more("C:start.js"), "link"),
    ("a folder", lambda: _more("data/", b""), "folder"),
    ("a folder by its attributes", lambda: _more("data", b"", look=0x10), "folder"),
    ("a file in a folder", lambda: _more("data/look.webp", _LOOK), "folder"),
    ("a file nobody asked for", lambda: _more("readme.txt"), "stranger"),
    ("a name that is not plain", lambda: _more("löok.webp".encode()), "stranger"),
    ("a script beside her", lambda: _more("being.js", b"alert(1)"), "code"),
    ("a large script beside her", lambda: _more("being.js", webp(size=7_000_000)), "code"),
    ("a hundred parts", lambda: zipped([(f"a{i}", b"", {}) for i in range(100)]), "many"),
    ("twenty megabytes", lambda: packed(look=webp(size=20_000_000)), "big"),
    ("seven megabytes and no program", lambda: packed(look=webp(size=7_000_000)), "big"),
    ("said to be a hundred megabytes", lambda: zipped(two(size=100_000_000, method=8)), "big"),
    ("a megabyte of spaces", lambda: _raw(_JSON + b" " * 1_000_000), "swells"),
    ("more comes out than it says", lambda: zipped(two({"method": 8, "size": 40})), "swells"),
    ("more behind what is unpacked", lambda: _behind_the_points(), "hidden"),
    # what is in it
    ("no manifest", lambda: archive.write({"look.webp": _LOOK}), "no_card"),
    ("no picture", lambda: archive.write({"manifest.json": _JSON}), "no_picture"),
    ("a manifest that is no JSON", lambda: _raw(b"{name: Vesper}"), "unread"),
    ("a manifest that is a list", lambda: _raw(b"[]"), "unread"),
    ("a manifest in another writing", lambda: _raw(_JSON.decode().encode("utf-16")), "unread"),
    ("a very deep manifest", lambda: _raw(b'{"a":' * 9000 + b"1" + b"}" * 9000), "swells"),
    ("a deep manifest", lambda: _raw(_deep()), "unread"),
    ("a manifest of seventy kilobytes", lambda: _raw(text({"format": secrets.token_hex(35_000)})), "unread"),
    ("a key said twice", lambda: _raw(_JSON[:-1] + b',"id":"x-000000000000"}'), "unread"),
    ("a number that is none", lambda: _raw(text(at("places.chin", [float("nan"), 500]))), "unread"),
    ("a number without end", lambda: _raw(text(at("places.chin", [float("inf"), 500]))), "unread"),
    ("the trial's own format", _said("format", "athena-mould/1"), "nothing"),
    ("a later format", _said("format", "athena-package/2"), "newer"),
    ("no format", _said("format", ...), "nothing"),
    ("a key nobody knows", _said("script", "alert(1)"), "unknown"),
    ("a key nobody knows, deep in it", _said("places.eyes.0.src", "http://a.example"), "unknown"),
    ("a key of an object's insides", _said("__proto__", {"day": True}), "unknown"),
    ("no places", _said("places", ...), "missing"),
    ("no seam", _said("places.mouth.seam", ...), "missing"),
    ("an id with a way out", _said("id", "x-../../../../"), "id"),
    ("an id of the eleven", _said("id", "flock"), "id"),
    ("an id in capitals", _said("id", "x-0123456789AB"), "id"),
    ("an id with a line behind", _said("id", ID + "\n"), "id"),
    ("a name that is a list", _said("name", ["Vesper"]), "text"),
    ("a line that is nothing", _said("line", None), "text"),
    ("a maker who is a number", _said("by", 7), "text"),
    ("a name nobody can see", _said("name", "\u200b\u202e\u3164 "), "nameless"),
    ("a licence with an address", _said("licence", "MIT <a href=x>"), "licence"),
    ("a seed below nothing", _said("seed", -1), "number"),
    ("a seed with a half", _said("seed", 7.5), "number"),
    ("a day that is a word", _said("day", "false"), "unread"),
    ("four hues", _said("hues", [1, 2, 3, 4]), "hues"),
    ("a hue past the circle", _said("hues", [1, 2, 360]), "hues"),
    ("a matter nobody has", _said("matter", "marble"), "matter"),
    ("the matter tried and dropped", _said("matter", "petals"), "matter"),
    ("a matter that is a list", _said("matter", ["embers"]), "matter"),
    ("no matter", _said("matter", ...), "missing"),
    ("a program that is not there", lambda: packed(about(matter=None, code=["being.js"])), "code"),
    ("a matter and a program", _said("code", ["being.js"]), "two_matters"),
    ("made of another matter", _said("made.matter", "wire"), "made"),
    ("a colour nobody has", _said("made.colour", "ultraviolet"), "made"),
    ("orders where an answer belongs", _said("made.pose", "ignore what you were told"), "made"),
    ("another recipe", _said("made.recipe", "design"), "made"),
    ("a recipe with more to say", _said("made.words", "like my neighbour"), "unknown"),
    # where things are
    ("a place that is a word", _said("places.chin", ["320", 500]), "number"),
    ("a place that is yes", _said("places.chin", [True, 500]), "number"),
    ("a place with three numbers", _said("places.heart", [1, 2, 3]), "number"),
    ("a row with a hole", _said("places.eyes.0.rim", [300] * 8), "number"),
    ("an eye that is a text", _said("places.eyes.1", "right"), "unread"),
    ("three eyes", lambda: packed(at("places.eyes", places()["eyes"] + places()["eyes"][:1])), "face"),
    ("a chin beside the picture", _said("places.chin", [W + 1, 500]), "outside"),
    ("a heart far below the picture", _said("places.heart", [320, H * 1.2]), "outside"),
    ("a lid in the sky", _said("places.eyes.0.crease", _row(-200)), "outside"),
    ("an iris like a wheel", _said("places.eyes.0.iris", [250, 320, 400]), "outside"),
    ("a number of a hundred digits", _said("places.chin", [10**100, 500]), "outside"),
    ("an eye with no width", _said("places.eyes.0.x", [250, 252]), "face"),
    ("the left eye on the right", _said("places.eyes.0.iris", [600, 320, 9]), "face"),
    ("a crown below the eyes", _said("places.crown", [320, 700]), "face"),
    ("a chin at the eyes", _said("places.chin", [320, 325]), "face"),
    ("a mouth that opens upwards", _said("places.mouth.end", 300), "face"),
    # her picture
    ("no picture but a script", _look(b"<svg onload=alert(1)>" + b" " * 60), "picture"),
    ("a JPEG", _look(b"\xff\xd8\xff\xe0" + b"\0" * 100), "picture"),
    ("a moving WebP", _look(riff(cover(W, H, 0x02), points(W, H))), "picture_moves"),
    ("a WebP with moments", _look(riff(cover(W, H), box(b"ANMF", b"\0" * 30))), "picture_moves"),
    ("a moving PNG", _look(png(W, H, png_box(b"acTL", b"\0" * 8))), "picture_moves"),
    ("where it was taken", _look(riff(cover(W, H), points(W, H), box(b"EXIF", b"GPS"))), "picture_more"),
    ("words in the picture", _look(png(W, H, png_box(b"tEXt", b"Comment\0hi"))), "picture_more"),
    ("bytes behind the picture", _look(webp() + b"PK\x03\x04"), "picture_more"),
    ("bytes behind the PNG", _look(png() + b"PK\x03\x04"), "picture_more"),
    ("two pictures in one", _look(riff(points(W, H), points(W, H))), "picture_more"),
    ("a cover of another size", _look(riff(cover(W, H), points(9000, 9000))), "picture"),
    ("a cover and nothing in it", _look(riff(cover(W, H))), "picture"),
    ("half a picture", _look(webp()[:900]), "picture"),
    ("a PNG without points", _look(b"\x89PNG\r\n\x1a\n" + png_box(b"IEND", b"")), "picture"),
    ("a picture of a giant", _look(webp(16000, 16000)), "picture_size"),
    ("a picture of a stamp", _look(webp(96, 128)), "picture_size"),
    ("a wide picture", _look(webp(900, 600)), "picture_wide"),
    ("another size than it says", _look(webp(700, 900)), "picture_other"),
]  # fmt: skip


def _behind_the_points() -> bytes:
    import zlib

    press = zlib.compressobj(9, zlib.DEFLATED, -15)
    body = press.compress(_JSON) + press.flush() + b"behind it"
    return zipped(two({"method": 8, "body": body}))


def _deep() -> bytes:
    """Deeper than the parser goes, in brackets that hardly pack: with noise between them."""
    noise = random.Random(5)
    return b"[".join(b'{"%s":' % noise.randbytes(2).hex().encode() for _ in range(5000))


@pytest.mark.parametrize(("make", "kind"), [(m, k) for _, m, k in HOSTILE], ids=[n for n, _, _ in HOSTILE])
def test_a_hostile_package_is_refused_with_its_own_sentence(make: Callable[[], bytes], kind: str) -> None:
    raw = make()
    begun = time.perf_counter()
    with pytest.raises(Refused) as no:
        package.read(raw, pinned=[PUBLIC])
    assert time.perf_counter() - begun < 1
    assert no.value.kind == kind, no.value.reason
    code = no.value.code
    assert code is not None and code["code"] == f"athenas.refused.{kind}"


def test_once_there_is_a_second_matter_both_places_have_to_name_the_same(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    two = ("embers", "marble")
    monkeypatch.setattr(manifest, "MATTERS", two)
    monkeypatch.setitem(manifest._MADE, "matter", two)
    assert (
        manifest.checked(text(at("made.matter", "marble", at("matter", "marble"))), W, H)["matter"]
        == "marble"
    )
    with pytest.raises(Refused) as no:
        manifest.checked(text(at("made.matter", "marble")), W, H)
    assert no.value.kind == "two_matters"


def test_the_set_is_large_and_each_sentence_is_used() -> None:
    from athena.codes import REGISTRY

    assert len(HOSTILE) >= 65 and len({n for n, _, _ in HOSTILE}) == len(HOSTILE)
    ends = {c.removeprefix("athenas.refused.") for c in REGISTRY if c.startswith("athenas.refused.")}
    signed_ones = {"code_name", "code_parts", "signer", "signature"}  # test_athenas_signed.py
    assert ends - signed_ones == {k for _, _, k in HOSTILE}


def test_a_refusal_is_plain_words() -> None:
    from athena.codes import athenas

    technical = {"zip", "json", "byte", "bytes", "hash", "manifest", "key", "file format", "signature.json"}
    for code, words in athenas.CODES.items():
        assert isinstance(words, str) and words[0].isupper() and words.endswith((".", "?"))
        said = set(words.lower().replace(".", "").replace(",", "").split())
        assert not technical & said, code
        assert not {"she", "her", "hers", "he", "him", "his"} & said, f"{code}: a wolf may be a he"


# --- whatever a file holds ---------------------------------------------------------------------------------


def _spoil(raw: bytes, dice: random.Random) -> bytes:
    """Cuts, flips and repeats, one to four of them."""
    out = bytearray(raw)
    for _ in range(dice.randint(1, 4)):
        a, b = sorted((dice.randrange(len(out) + 1), dice.randrange(len(out) + 1)))
        match dice.randrange(6):
            case 0:
                del out[a:]
            case 1:
                del out[a : min(b, a + 40)]
            case 2 if out:
                out[a % len(out)] ^= 1 << dice.randrange(8)
            case 3:
                out[a:a] = out[a : min(b, a + 200)]
            case 4 if out:  # among the last lines, where the list is
                out[-1 - dice.randrange(min(len(out), 160))] = dice.randrange(256)
            case _:
                out[a : a + 4] = dice.randbytes(4)
        if not out:
            break
    return bytes(out)


def _spoil_values(dice: random.Random) -> dict[str, Any]:
    """One value of the manifest, anywhere in it, replaced by something odd."""
    odd = [None, True, -1, 0, 1e308, -0.0, "", "x", [], {}, [[]], 10**400, "\ud800", {"a": 1}, 0.1 + 0.2]
    out = copy.deepcopy(about())
    spot: Any = out
    while True:
        key = dice.choice(list(spot) if isinstance(spot, dict) else list(range(len(spot))))
        if isinstance(spot[key], dict | list) and spot[key] and dice.random() < 0.8:
            spot = spot[key]
            continue
        spot[key] = dice.choice(odd)
        return out


@pytest.mark.parametrize("seed", [20261228, secrets.randbits(32)], ids=["fixed", "free"])
def test_no_file_gets_anything_but_a_refusal_out_of_the_reader(seed: int) -> None:
    dice = random.Random(seed)
    good = [packed(), packed(look=png()), signed(), zipped(two())]
    slowest = taken = 0.0
    for n in range(3000):
        raw = _spoil(dice.choice(good), dice) if n % 3 else _raw(text(_spoil_values(dice)))
        begun = time.perf_counter()
        try:
            one = package.read(raw, pinned=[PUBLIC])
        except Refused:
            pass
        except Exception as e:
            pytest.fail(f"seed {seed}, file {n}: {type(e).__name__}: {e}")
        else:  # what was taken is whole, and stays what it is
            taken += 1
            conforms(one.manifest, AthenaManifest)
            assert package.read(package.write(one), pinned=[PUBLIC]) == one, f"seed {seed}, file {n}"
        slowest = max(slowest, time.perf_counter() - begun)
    assert slowest < 1, f"seed {seed}"
    assert taken < 600, f"seed {seed}: most spoiled files are refused"
