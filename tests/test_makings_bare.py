"""A picture the person brings carries nothing away that they do not see in it (ADR 0192): no place, no
camera, no small copy, no text, and nothing behind its end, neither on the disk nor on its way to a drawing
program. The files here are written by hand, box by box, as phones and programs write them."""

from __future__ import annotations

import struct
from contextlib import nullcontext
from pathlib import Path
from typing import Any

import pytest

from athena import engine as engine_mod
from athena import pictures
from athena.app import Daemon
from athena.makings.bare import bare
from athenas_kit import box, cover, png, png_box, points, riff, webp
from makings_kit import Hand, Refused, drawer, hand, model

__all__ = ["drawer", "hand", "model"]

PLACE, CAMERA, SMALL, TEXT = (
    b"50.0875N-14.4213E",
    b"PhoneMaker-X200-serial-77",
    b"SMALL-COPY" * 9,
    b"for my eyes",
)
SECRETS = (PLACE, CAMERA, SMALL, TEXT)


def tiff(order: str = ">", turning: int | None = None) -> bytes:
    """What a camera writes: its name, how to turn the picture, and somewhere behind them the rest."""
    head = {">": b"MM\0*", "<": b"II*\0"}[order] + struct.pack(f"{order}L", 8)
    rows = [struct.pack(f"{order}HHLL", 0x010F, 2, len(CAMERA), 60)]
    if turning is not None:
        rows.append(struct.pack(f"{order}HHLHH", 0x0112, 3, 1, turning, 0))
    return head + struct.pack(f"{order}H", len(rows)) + b"".join(rows) + b"\0" * 8 + b"".join(SECRETS)


def part(mark: int, body: bytes) -> bytes:
    return bytes([0xFF, mark]) + (len(body) + 2).to_bytes(2, "big") + body


JFIF = b"JFIF\0\1\2\1\0\x48\0\x48"
PROFILE = part(0xE2, b"ICC_PROFILE\0\1\1" + b"how the colours are meant" * 4)
ADOBE = b"Adobe\0\x64\0\0\0\0\1"
TABLES = part(0xDB, b"\0" + bytes(range(1, 65)))
FRAME = part(0xC2, struct.pack(">BHHB", 8, 400, 300, 1) + b"\1\x11\0")
CODES = part(0xC4, b"\0" + b"\1" + b"\0" * 15 + b"\5")
#: Two scans, as a picture that comes in steps has them: stuffed bytes, marks of the scan's own, filling.
SCANS = (
    part(0xDA, b"\1\1\0\0\0\0") + b"\x12\xff\0\x34\xff\xd0\x56\xff\0\x78",
    part(0xDA, b"\1\1\0\1\x3f\0") + b"\x9a\xff\xd7\xbc\xff\0",
)
PIXELS = TABLES + FRAME + CODES + SCANS[0] + CODES + SCANS[1]


def jpeg(*parts: bytes, between: bytes = b"", behind: bytes = b"") -> bytes:
    pixels = TABLES + FRAME + CODES + SCANS[0] + between + CODES + SCANS[1]
    return b"\xff\xd8" + b"".join(parts) + pixels + b"\xff\xd9" + behind


def everything(order: str = ">", turning: int | None = None) -> bytes:
    """A photograph with all that phones and programs put into one."""
    return jpeg(
        part(0xE0, JFIF + b"\3\4" + SMALL[:36]),
        part(0xE0, b"JFXX\0\x10" + SMALL),
        part(0xE1, b"Exif\0\0" + tiff(order, turning)),
        part(0xE1, b"http://ns.adobe.com/xap/1.0/\0" + PLACE + CAMERA),
        PROFILE,
        part(0xE2, b"MPF\0" + CAMERA),
        part(0xED, b"Photoshop 3.0\0" + TEXT),
        part(0xEE, ADOBE + TEXT),
        part(0xFE, TEXT),
        between=part(0xFE, PLACE) + b"\xff\xff",
        behind=jpeg(part(0xFE, CAMERA)) + SMALL,
    )


def test_of_a_photograph_the_points_and_their_colours_stay_and_nothing_else() -> None:
    only = b"\xff\xd8" + part(0xE0, JFIF + b"\0\0") + PROFILE + part(0xEE, ADOBE) + PIXELS + b"\xff\xd9"
    assert bare(everything()) == only
    assert bare(only) == only  # done once, it is done
    assert bare(jpeg()) == jpeg()


@pytest.mark.parametrize("order", ["<", ">"])
@pytest.mark.parametrize("turning", range(1, 9))
def test_how_a_photograph_is_turned_stays_and_is_all_that_stays_of_it(order: str, turning: int) -> None:
    """Else a picture taken with the camera upright lies on its side."""
    got = bare(everything(order, turning))
    assert got is not None and not any(s in got for s in SECRETS) and PIXELS[:80] in got
    ours = b"Exif\0\0MM\0*\0\0\0\x08\0\1\1\x12\0\3\0\0\0\1" + bytes([0, turning]) + b"\0\0\0\0\0\0"
    assert got.count(b"Exif") == (turning != 1) and (part(0xE1, ours) in got) == (turning != 1)
    assert got.startswith(b"\xff\xd8" + part(0xE0, JFIF + b"\0\0"))  # that one is the first of all
    assert bare(got) == got


@pytest.mark.parametrize(
    "said",
    [b"", b"II*\0", b"MM\0*\0\0\0\x08\xff\xff", b"nothing of the kind", tiff(turning=0), tiff(turning=9)],
)
def test_a_turning_that_cannot_be_read_is_none(said: bytes) -> None:
    assert bare(jpeg(part(0xE1, b"Exif\0\0" + said))) == jpeg()


def test_of_a_png_too() -> None:
    clear = png(300, 400, png_box(b"iCCP", b"p\0\0" + b"x" * 40), png_box(b"pHYs", b"\0" * 9))
    full = png(
        300,
        400,
        png_box(b"iCCP", b"p\0\0" + b"x" * 40),
        png_box(b"eXIf", tiff(turning=6)),
        png_box(b"tEXt", b"Comment\0" + TEXT),
        png_box(b"zTXt", b"Raw profile\0\0" + PLACE),
        png_box(b"iTXt", b"XML:com.adobe.xmp\0\0\0\0\0" + CAMERA),
        png_box(b"tIME", b"\x07\xea\x0c\x1c\0\0\0"),
        png_box(b"vpAg", SMALL),  # one nobody named
        png_box(b"pHYs", b"\0" * 9),
    )
    assert bare(full + b"\0" * 7 + SMALL) == clear == bare(clear)


def test_of_a_webp_too() -> None:
    inside = (box(b"ICCP", b"how the colours are meant"), box(b"ALPH", b"\0" * 9), points(300, 400))
    extra = (box(b"EXIF", tiff(turning=6)), box(b"XMP ", PLACE + TEXT), box(b"ODD ", SMALL + CAMERA))
    noisy = cover(300, 400, 0x30 | 0x08 | 0x04)
    assert bare(riff(noisy, *inside, *extra) + SMALL) == riff(cover(300, 400, 0x30), *inside)
    assert bare(riff(points(300, 400), box(b"EXIF", tiff()))) == riff(points(300, 400))
    assert bare(webp()) == webp()


PNG, JPEG, WEBP = png(300, 400), everything(), webp()


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"GIF89a....",
        b"\x89PNG\r\n\x1a\n",
        PNG[:-12],  # its end is missing
        PNG[:40],
        png(300, 400, png_box(b"NEWS", b"")),  # a part without which it cannot be read
        PNG.replace(b"IDAT", b"iDAT"),
        PNG[:-12] + png_box(b"IEND", TEXT),
        JPEG[: JPEG.index(b"\xff\xd9")],
        JPEG[:30],
        b"\xff\xd8\xff\xd9",
        b"\xff\xd8" + TABLES + b"nothing" + PIXELS + b"\xff\xd9",
        b"\xff\xd8" + part(0xF7, b"\0" * 9) + PIXELS + b"\xff\xd9",
        b"\xff\xd8" + b"\xff\xe1\0\1" + PIXELS + b"\xff\xd9",
        b"\xff\xd8" + TABLES + CODES + SCANS[0] + b"\xff\xd9",  # no frame
        WEBP[:-9],
        riff(cover(300, 400, 0x02), box(b"ANIM", b"\0" * 6), points(300, 400)),
        riff(cover(300, 400), box(b"EXIF", tiff())),
        riff(cover(300, 400), points(301, 400)),
        riff(points(300, 400), b"EXIF\xff\xff\xff\x7f" + b"\0" * 12),
    ],
    ids=lambda data: f"{len(data)}",
)
def test_what_cannot_be_followed_is_no_picture(hand: Hand, data: bytes) -> None:
    assert bare(data) is None
    with pytest.raises(Refused) as no:
        hand.bring(data)
    assert no.value.code == "makings.picture.unread" and hand.see()["rounds"] == []


def test_cut_anywhere_it_is_refused_and_never_an_error() -> None:
    for whole in (JPEG[: JPEG.index(b"\xff\xd9" + b"\xff\xd8") + 2], png(300, 400), webp(size=200)):
        assert bare(whole) is not None
        assert all(bare(whole[:n]) is None for n in range(0, len(whole) - 1, 1 if len(whole) < 900 else 7))


class Sent:
    """A drawing program that writes down what it is handed."""

    engine = "codex"
    changes = True

    def __init__(self) -> None:
        self.given: list[bytes] = []

    def draw(self, _d: Daemon, _s: str, wish: Any, _surface: str, _reserved: str | None = None) -> Any:
        self.given.append(wish.like.data)
        return pictures.Drawn(pictures.scripted(wish.words, 1, "tall")[0])

    def reserve(self, _d: Daemon, _s: str, wishes: Any, _surface: str) -> Any:
        return nullcontext([None] * len(wishes))

    def price(self, *_: Any) -> None:
        return None

    def why_not(self, _d: Daemon) -> None:
        return None


@pytest.mark.parametrize(
    "data",
    [
        everything(turning=6),
        png(300, 400, png_box(b"eXIf", tiff()), png_box(b"tEXt", b"Comment\0" + TEXT)) + SMALL,
        riff(cover(300, 400, 0x2C), points(300, 400), box(b"EXIF", tiff()), box(b"XMP ", PLACE)) + SMALL,
    ],
    ids=["jpeg", "png", "webp"],
)
def test_it_is_neither_kept_nor_sent(
    hand: Hand, disk: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, data: bytes
) -> None:
    assert sum(s in data for s in SECRETS) == 4
    hand.bring(data)
    hand.kept()
    hand.bring(data.replace(TEXT, b"another one") + b"?", lids=False)
    assert len(hand.pictures()) == 1  # the same picture, whatever else was said in its file
    everywhere = [p.read_bytes() for p in (tmp_path / "data").rglob("*") if p.is_file()]
    assert len(everywhere) > 2 and not any(s in kept for s in SECRETS for kept in everywhere)

    sent = Sent()
    monkeypatch.setattr(pictures, "DRAW", None)
    monkeypatch.setitem(pictures.PROVIDERS, "codex", sent)
    monkeypatch.setattr(engine_mod, "why_not", lambda *_: None)
    disk.usage.params.set("pictures_generator", "codex")
    hand.drawn(like=hand.pictures()[0], wish="as a wolf")
    assert sent.given == [] and hand.lines[-1] == "makings.says.leaves"
    hand.drawn()
    assert len(sent.given) == 4 and len(hand.pictures()) == 5
    assert not any(s in given for s in SECRETS for given in sent.given)
    assert set(sent.given) == {bare(data)}
