"""ADR NEXT-in: a file is read whole, each line knows its place, and what could not be read is named."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from pathlib import Path

import pytest
from starlette.testclient import TestClient

import files_kit as kit
from athena.app import Daemon
from athena.contracts import FileItem, RecordOrigin
from athena.errors import ApiError
from athena.intake import office, parts, reading
from athena.server import create_app
from files_kit import by_place, read, unread

TOKEN = "t" * 32


@pytest.fixture
def disk(tmp_path: Path) -> Iterator[Daemon]:
    daemon = Daemon.open(tmp_path / "data")
    yield daemon
    daemon.intake.shutdown()
    daemon.store.close()


@pytest.fixture(autouse=True)
def _scripted(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ATHENA_ENGINE", "scripted")


@pytest.fixture
def space(disk: Daemon) -> str:
    return disk.spaces.create({"name": "Exams"})["id"]


# --- each kind, whole and with its places ------------------------------------------------------------


def test_a_pdf_page_by_page(disk: Daemon, space: str) -> None:
    data = kit.pdf(
        [["Anatomy on 12 January", "Hall B"], ["Pharmacology", "علم الأدوية 25 يناير"]],
        notes={2: "bring a pen"},
    )
    item, found = read(disk, space, "exams.pdf", data)
    assert (item["reading"], "unread" in item) == ("read", False)
    text = by_place(found)
    assert (text["p1.1"], text["p1.2"], text["p2.1"]) == ("Anatomy on 12 January", "Hall B", "Pharmacology")
    assert text["p2.2"] == "علم الأدوية 25 يناير"
    assert text["p2#comment1"] == "bring a pen"
    assert found[0]["place"] == {"page": 1, "line": 1}


def test_a_word_file_with_its_tables_and_asides(disk: Daemon, space: str) -> None:
    inner = f"<w:txbxContent>{kit.para('In a box')}</w:txbxContent>"
    box = f"<w:p><w:r><w:t>Outer</w:t></w:r><w:r>{inner}</w:r></w:p>"
    gone = "<w:p><w:del><w:r><w:delText>struck out</w:delText></w:r></w:del></w:p>"
    data = kit.docx(
        "The plan", [["Day", "Subject"], ["12/01/2026", "Anatomy"]], box, gone, comments=["Ask Rana"]
    )
    item, found = read(disk, space, "plan.docx", data)
    assert item["reading"] == "read"
    text = by_place(found)
    assert text["1"] == "The plan" and text["t1.2"] == "12/01/2026 | Anatomy"
    assert {"In a box", "Outer", "Ask Rana"} <= set(text.values())
    assert not any("struck out" in t for t in text.values())
    [row] = [p for p in found if p["at"] == "t1.2"]
    assert row["cells"] == [["A", "12/01/2026"], ["B", "Anatomy"]]
    assert row["place"] == {"table": 1, "row": 2}


def test_a_table_gives_values_and_names_formulas_without_one(disk: Daemon, space: str) -> None:
    cells = {
        "A1": "Flour",
        "B1": 1.5,
        "C1": {"f": "B1*2", "v": 3},
        "D1": (46047, kit.DAY),
        "E1": (0.19, kit.SHARE),
        "F1": (46047.5, kit.MOMENT),
        "A3": {"f": "SUM(B1:B9)", "v": None},
    }
    data = kit.xlsx({"Prices": cells, "Late": {"B7": "last"}}, notes={"B1": "per kilo"})
    item, found = read(disk, space, "prices.xlsx", data)
    text = by_place(found)
    assert text["s1!1"] == "Flour | 1.5 | 3 | 2026-01-25 | 19% | 2026-01-25 12:00"
    assert text["s2!7"] == "last" and text["s1!B1#note"] == "per kilo"
    assert item["reading"] == "partly" and unread(item) == ["formulas"]
    assert item["unread_code"][0]["values"] == {"n": 1, "cells": ["Prices!A3"]}
    around = reading.parts(disk, space, item["id"], at="s2!B7", limit=1)  # a cell is found in its line
    assert around["parts"][0]["place"] == {"sheet": "Late", "row": 7} and around["found"] == around["start"]


def test_slides_with_their_notes(disk: Daemon, space: str) -> None:
    item, found = read(
        disk, space, "talk.pptx", kit.pptx([["Welcome"], ["Doses", "5 mg"]], notes={2: "slowly"})
    )
    assert item["reading"] == "read"
    assert by_place(found) == {"d1.1": "Welcome", "d2.1": "Doses", "d2.2": "5 mg", "d2#note1": "slowly"}


def test_a_mail_with_what_is_attached(disk: Daemon, space: str) -> None:
    inner = kit.eml("Room 4", {"rooms.csv": b"room;floor\n4;2\n"}, Subject="The room")
    held = {"letter.docx": kit.docx("Come at nine"), "inner.eml": inner, "locked.pdf": kit.locked_pdf()}
    item, found = read(disk, space, "visit.eml", kit.eml("Dear Mr Aziz,\n\nplease see below.", held))
    text = by_place(found)
    assert text["h.from"] == "From: Rana Haddad <rana@clinic.example>"
    assert (text["l1"], text["a1/1"], text["a2/l1"], text["a2/a1/s1!2"]) == (
        "Dear Mr Aziz,",
        "Come at nine",
        "Room 4",
        "4 | 2",
    )
    [room] = [p for p in found if p["at"] == "a2/a1/s1!2"]
    assert room["place"]["within"] == ["inner.eml", "rooms.csv"]
    assert item["reading"] == "partly" and unread(item) == ["password"]
    assert item["unread"].startswith("In locked.pdf: It is locked with a password.")


def test_a_mail_whose_plain_words_are_not_all_of_it(disk: Daemon, space: str) -> None:
    html = "<p>Open this in a browser.</p><p>Your exam is on 14 January</p><p>Room 4</p>"
    mail = kit.eml("Open this in a browser.\n14 January", html=html)
    item, found = read(disk, space, "news.eml", mail)
    assert item["reading"] == "read"
    words = [p["text"] for p in found if p["at"].startswith("l")]
    assert words == ["Open this in a browser.", "14 January", "Your exam is on 14 January", "Room 4"]


@pytest.mark.parametrize(
    ("name", "data", "wanted"),
    [
        ("a.txt", "Pharmacology: 25/01\nعلم".encode(), {"l1": "Pharmacology: 25/01", "l2": "علم"}),
        ("a.csv", b'a;b\r\n"x;\ny";2\r\n', {"s1!1": "a | b", "s1!2": "x;\ny | 2"}),
        (
            "a.html",
            b"<html><style>p{}</style><p>One<script>x()</script></p><p>T&amp;wo</p>",
            {"l1": "One", "l2": "T&wo"},
        ),
        ("utf16.txt", "Žluť".encode("utf-16"), {"l1": "Žluť"}),
    ],
)
def test_plain_words(disk: Daemon, space: str, name: str, data: bytes, wanted: dict[str, str]) -> None:
    item, found = read(disk, space, name, data)
    assert item["reading"] == "read" and by_place(found) == wanted


def test_a_file_that_does_not_name_its_alphabet_says_so(disk: Daemon, space: str) -> None:
    item, found = read(disk, space, "old.txt", "موعد الامتحان".encode("cp1256"))
    assert by_place(found) == {"l1": "موعد الامتحان"} and unread(item) == ["letters"]


# --- what cannot be read is named ------------------------------------------------------------------------

OLD = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + bytes(600)


@pytest.mark.parametrize(
    ("name", "data", "why"),
    [
        ("locked.pdf", kit.locked_pdf(), "password"),
        ("locked.docx", OLD + "EncryptedPackage".encode("utf-16-le"), "password"),
        ("old.doc", OLD, "save_as"),
        ("mail.msg", OLD + "__substg1.0_".encode("utf-16-le"), "outlook"),
        ("broken.pdf", b"%PDF-1.7\nnothing of a PDF", "damaged"),
        ("broken.docx", b"PK\x03\x04 and no more", "damaged"),
        ("cut.xlsx", kit.xlsx({"A": {"A1": "x"}})[:-40], "damaged"),
        ("bad.docx", kit.docx("<w:p><w:r>"), "damaged"),
        (
            "typed.docx",
            kit.zipped({"[Content_Types].xml": "", "word/document.xml": "<!DOCTYPE a><a/>"}),
            "damaged",
        ),
        ("many.zip", kit.zipped({"a.txt": "x"}), "archive"),
        ("sound.mp3", bytes(range(256)) * 9, "kind"),
        ("photo.bmp", b"BM" + bytes(60), "picture_kind"),
        ("empty.docx", kit.docx(""), "empty"),
    ],
)
def test_what_cannot_be_read_says_why(disk: Daemon, space: str, name: str, data: bytes, why: str) -> None:
    item, found = read(disk, space, name, data)
    assert (item["reading"], unread(item), found) == ("cannot", [why], [])
    assert item["unread"][0].isupper()  # a sentence for a person


def test_pages_that_are_pictures_past_the_limit_are_named_by_number(disk: Daemon, space: str) -> None:
    pages = {n: kit.SCAN for n in range(2, parts.PICTURES_MAX + 4)}
    data = kit.pdf([["Words of the first page"], *([[]] * len(pages)), ["and the last"]], scans=pages)
    item, found = read(disk, space, "half.pdf", data)
    assert item["reading"] == "partly" and set(by_place(found)) == {"p1.1", f"p{len(pages) + 2}.1"}
    assert unread(item) == ["asks", "scans"]
    assert item["unread_code"][1]["values"] == {"n": 2, "pages": ["22-23"]}


# --- one that would fill the computer ---------------------------------------------------------------------


def test_a_small_file_that_unpacks_to_far_more_is_stopped(disk: Daemon, space: str) -> None:
    """Under 1 MB that unpacks to 700 MB: counted as it unpacks, whatever the file says of itself."""
    import io
    import zipfile

    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", "")
        with z.open("word/document.xml", "w", force_zip64=True) as f:
            f.write(f"<w:document {kit.W}><w:body>{kit.para('The first line')}".encode())
            spaces = b" " * (1 << 20)
            for _ in range(700):
                f.write(spaces)
    assert len(out.getvalue()) < 1_000_000
    item, _ = read(disk, space, "bomb.docx", out.getvalue())
    assert unread(item) == ["unpacks"]
    assert sum(f.stat().st_size for f in (Path(str(disk.data_dir)) / "spaces").rglob("*")) < 3_000_000


def test_what_was_read_before_a_limit_stands(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    item, found = read(disk, space, "long.pdf", kit.pdf([["x"]] * (parts.PAGES_MAX + 3)))
    assert item["reading"] == "partly" and unread(item) == ["pages_after"]
    assert (
        reading.parts(disk, space, item["id"])["total"] == parts.PAGES_MAX and len(found) == reading.SHOWN_MAX
    )
    monkeypatch.setattr(reading, "SECONDS_MAX", 0.0)
    late = kit.settled(disk, reading.begin(disk, space, item))
    assert unread(late)[-1] == "time" and late["reading"] in ("partly", "cannot")


def test_a_reader_that_fills_the_memory_is_ended(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(reading, "MEMORY_MAX", 60_000_000)
    item, _ = read(disk, space, "wide.txt", b"a" * 70_000_000)
    assert unread(item) == ["memory"]
    monkeypatch.undo()
    assert read(disk, space, "next.txt", b"fine")[0]["reading"] == "read"  # and the next is read


def test_a_line_of_a_table_stays_small_in_memory() -> None:
    """The tree of a part never holds more than the line being read."""
    import io

    rows = "".join(f'<row r="{n}"><c r="A{n}"><v>{n}</v></c></row>' for n in range(1, 300))
    source = io.BytesIO(f"<worksheet {kit.S}><sheetData>{rows}</sheetData></worksheet>".encode())
    held = 0
    for event, tag, element in office.walk(source, {f"{office.S}row"}):
        if event == "end" and tag == f"{office.S}sheetData":
            held = len(element)
    assert held == 0


# --- the line of files ------------------------------------------------------------------------------------


def test_a_file_that_waited_is_read_at_the_next_start(tmp_path: Path) -> None:
    first = Daemon.open(tmp_path)
    space = first.spaces.create({"name": "Exams"})["id"]
    first.intake.shutdown()  # the app closes while it waits
    item = kit.put(first, space, "a.txt", b"Anatomy")
    first.store.close()
    again = Daemon.open(tmp_path)
    assert again.files.get(space, item["id"])["reading"] == "waiting"
    again.intake.start(again)
    assert kit.settled(again, item)["reading"] == "read"
    again.intake.shutdown()
    again.store.close()


def test_the_words_go_with_the_file(disk: Daemon, space: str) -> None:
    item, _ = read(disk, space, "a.txt", b"Anatomy")
    folder = Path(str(disk.data_dir)) / "spaces" / space / "files" / "read"
    assert [f.name for f in folder.iterdir()] == [f"{item['id']}.jsonl"]
    disk.files.remove(space, item["id"])
    assert list(folder.iterdir()) == []


def test_a_name_keeps_its_letters(disk: Daemon, space: str) -> None:
    for name in ("موقّع (2).txt", "z\u030cluty\u0301.txt"):
        assert kit.put(disk, space, name, name.encode())["name"] in (name, "žlutý.txt")
    assert kit.put(disk, space, "../a:b\n.txt", b"x")["name"] == ".._a_b_.txt"


def test_leaving_a_file_out_takes_what_was_made_from_it(
    disk: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    item, _ = read(disk, space, "plan.txt", b"Anatomy on 12 January")
    other, _ = read(disk, space, "other.txt", b"Physics on 14 January")
    made: list[tuple[FileItem, str]] = [(item, "a"), (item, "b"), (other, "c")]
    for file, key in made:
        origin: RecordOrigin = {"kind": "file", "ref": file["id"]}
        disk.records.put(space, "note", {"key": key, "title": key, "text": key}, "athena", origin)
    disk.records.put(space, "note", {"key": "b", "title": "by hand", "text": "b"}, "person")
    heard: list[str] = []
    monkeypatch.setattr(disk.events, "publish", lambda e: heard.append(e["type"]))
    with TestClient(create_app(disk, TOKEN), base_url="http://127.0.0.1") as client:
        client.headers["Authorization"] = f"Bearer {TOKEN}"
        left = client.delete(f"/spaces/{space}/files/{item['id']}")
    assert left.status_code == 200 and "space_changed" in heard
    kept = {r["key"]: r["body"]["title"] for r in disk.records.every(space, "note")}
    assert kept == {"b": "by hand", "c": "c"}  # what a person wrote over it stays theirs
    assert [f["id"] for f in disk.files.list(space)] == [other["id"]]
    assert not disk.files.path(item).exists() and not reading._kept(disk, space, item["id"]).exists()


def test_only_a_file_somebody_asked_her_to_read_is_read(disk: Daemon, space: str) -> None:
    part = disk.files.incoming(space) / "down"
    part.write_bytes(b"from a site")
    item = disk.files.ingest(space, part, "bill.txt", "https://shop.example")
    assert "reading" not in item
    other = disk.spaces.create({"name": "Another"})["id"]
    with pytest.raises(ApiError):
        reading.begin(disk, other, item)
    with pytest.raises(ApiError):
        reading.told(disk, other, item["id"])


def test_the_routes(disk: Daemon, space: str) -> None:
    window = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    sent = window.post(f"/spaces/{space}/files", params={"name": "a.txt"}, content=b"one\n\nthree").json()
    kit.settled(disk, sent)
    at = f"/spaces/{space}/files/{sent['id']}/read"
    body = window.get(at, params={"at": "l3"}).json()
    assert (body["found"], body["total"], body["parts"][1]) == (
        1,
        2,
        {"at": "l3", "place": {"line": 3}, "text": "three"},
    )
    assert window.get(at, params={"at": "l9"}).status_code == 404
    assert window.get(at, params={"start": "-1"}).status_code == 400
    assert window.get(f"/spaces/{space}/files/fil_none/read").status_code == 404
    assert window.post(at).json()["reading"] == "read"  # read already: it is not read again


def test_many_files_one_after_another(disk: Daemon, space: str) -> None:
    items: list[FileItem] = [kit.put(disk, space, f"{n}.txt", f"file {n}".encode()) for n in range(4)]
    assert [kit.settled(disk, i)["reading"] for i in items] == ["read"] * 4
    assert sum(t.name == "intake" for t in threading.enumerate()) <= 1
