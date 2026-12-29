"""What a page gives to take away: a file of the person's own, with the marks of what is still a draft, and
nothing in it that runs or calls for anything."""

from __future__ import annotations

from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.contracts import PageTakeBody
from athena.pages import take
from athena.server import create_app
from conftest import TOKEN
from fill_kit import made
from own_kit import DAY, on, put


@pytest.fixture
def space(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> str:
    on(monkeypatch, DAY)
    out = made(disk)
    put(disk, out, "person:anna", {"name": "Anna"})
    put(disk, out, "step:chairs", {"what": "Borrow chairs"}, origin="model")
    return out


def written(disk: Daemon, space: str, body: PageTakeBody) -> str:
    name = take.take(disk, space, body)["name"]
    return (Path(str(disk.data_dir)) / "spaces" / space / "taken" / name).read_bytes().decode()


def test_a_draft_is_marked_in_every_form_and_what_is_theirs_is_not(disk: Daemon, space: str) -> None:
    note = "Drafted by Athena, not confirmed yet"
    text = written(disk, space, {"name": "List", "kind": "text", "body": "Borrow chairs\nAsk Anna"})
    assert text == f"Borrow chairs\nAsk Anna\n\n{note}: Borrow chairs\n"
    assert written(disk, space, {"name": "Hers", "kind": "text", "body": "Ask Anna"}) == "Ask Anna"
    rows = "\ufeffWhat;Who\r\nBorrow chairs;Anna\r\nPay 1,5;Ben\r\n"
    table = written(disk, space, {"name": "Steps", "kind": "table", "body": rows})
    assert table == f"\ufeffWhat;Who;Draft\r\nBorrow chairs;Anna;{note}\r\nPay 1,5;Ben;\r\n"
    days = "BEGIN:VEVENT\r\nSUMMARY:Borrow chairs\\, ten\r\nEND:VEVENT\r\nSUMMARY:Anna\r\n"
    plan = written(disk, space, {"name": "Days", "kind": "calendar", "body": days})
    assert plan.count("DESCRIPTION:Drafted by Athena\\, not confirmed yet") == 1
    sheet = '<div class="sheet"><p>Borrow chairs</p></div>'
    assert f"{note}: Borrow chairs" in written(disk, space, {"name": "Wall", "kind": "print", "body": sheet})


def test_a_paper_holds_no_code_and_calls_for_nothing(disk: Daemon, space: str) -> None:
    sheet = (
        '<div class="sheet" onclick="x()" style="color:red"><script>steal()</script><h1>Our week</h1>'
        '<img src="https://example.org/x"><p style="background:url(https://example.org/y)">A &lt;b&gt;</p>'
        '<meta http-equiv="refresh" content="0;url=https://example.org"><a href="https://example.org">go</a>'
        "<style>p{color:red}</style><style>@import 'x';</style></div>"
    )
    paper = written(disk, space, {"name": "Wall", "kind": "print", "body": sheet})
    assert "example.org" not in paper and "steal" not in paper and "onclick" not in paper
    assert "@import" not in paper and 'http-equiv="refresh' not in paper
    assert "<h1>Our week</h1><p>A &lt;b&gt;</p>go</div>" in paper
    assert "p{color:red}" in paper and "default-src 'none'" in paper


@pytest.mark.parametrize(
    ("name", "kept"),
    [
        ("../../athena.db", ".._.._athena.db.txt"),
        ("CON", "_CON.txt"),
        ("What: a week?", "What_ a week_.txt"),
        ("notes.txt", "notes.txt"),
        ("خطة", "خطة.txt"),
    ],
)
def test_a_name_never_leaves_the_folder(disk: Daemon, space: str, name: str, kept: str) -> None:
    assert take.take(disk, space, {"name": name, "kind": "text", "body": "x"})["name"] == kept


def test_the_same_again_is_one_file_and_other_words_get_a_number(disk: Daemon, space: str) -> None:
    client = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    url = f"/spaces/{space}/page"
    for body in ("one", "one", "two"):
        sent = {"name": "Week", "kind": "text", "body": body}
        assert client.post(f"{url}/take", json=sent).status_code == 200
    files = client.get(f"{url}/taken").json()["files"]
    assert sorted(f["name"] for f in files) == ["Week (2).txt", "Week.txt"]
    second = next(f for f in files if f["name"] == "Week (2).txt")
    assert client.get(f"{url}/taken/{second['id']}").content == b"two"
    assert [f["name"] for f in client.delete(f"{url}/taken/{second['id']}").json()["files"]] == ["Week.txt"]
    assert client.get(f"{url}/taken/{second['id']}").status_code == 404
