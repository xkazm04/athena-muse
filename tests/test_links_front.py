"""A connected app gives a project a page of its own, reads which one stands and takes an earlier one back
(ADR 0240), on the signature its card got."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from athena.contracts import LinkTool
from athena.frontpage import store
from athena.link_bridge import Bridge
from athena.links import cli, door, offer
from front_kit import FILES, PAGE, Bakery, bakery, project
from links_kit import data, linked, made, refusal, text, tool

__all__ = ["bakery"]

TOOLS: list[LinkTool] = ["projects_list", "project_page", "project_page_put", "project_page_back"]


@pytest.fixture
def token(bakery: Bakery) -> str:
    return linked(bakery.client, bakery.daemon, "Claude Code", tools=TOOLS)[1]


def put(bakery: Bakery, token: str, html: str = PAGE, files: Any = None) -> dict[str, Any]:
    return tool(
        bakery.client, token, "project_page_put",
        space_id=bakery.space, html=html, files=FILES["files"] if files is None else files,
    )  # fmt: skip


def test_an_app_puts_a_page_and_the_person_sees_from_whom(bakery: Bakery, token: str) -> None:
    said = text(tool(bakery.client, token, "project_page", space_id=bakery.space))
    assert "no page of its own" in said
    answer = put(bakery, token, files=[*FILES["files"], {"path": "out/*.json", "from": "folder"}])
    stands = data(answer)["page"]["stands"]
    assert (stands["n"], stands["from"], stands["commit"]["waiting"]) == (1, "Claude Code", False)
    assert stands["given"] == ["known/measured.json", "cases/a.json", "cases/b.json"]
    assert stands["left_out"] == [{"path": "out/*.json", "why": "No file fits it."}]
    assert "html" not in stands and "Rye" not in json.dumps(answer), "what is in the files is not told"
    now = bakery.client.get(f"/spaces/{bakery.space}/front").json()
    assert now["version"]["by"] == "Claude Code"
    receipt = bakery.daemon.receipts.page(bakery.space, 10)["receipts"][0]
    assert (receipt["actor"], receipt["action"]) == ("agent:Claude Code", "project_page_put")
    assert bakery.daemon.gate.list("waiting") == [], "nothing is asked of the person again"


def test_the_same_page_leaves_no_second_receipt(bakery: Bakery, token: str) -> None:
    put(bakery, token)
    assert "stood already" in text(put(bakery, token))
    tool(bakery.client, token, "project_page_back", space_id=bakery.space, n=1)
    assert len(bakery.daemon.receipts.page(bakery.space, 10)["receipts"]) == 1


def test_an_app_takes_an_earlier_one_back(bakery: Bakery, token: str) -> None:
    def back(**n: Any) -> dict[str, Any]:
        return tool(bakery.client, token, "project_page_back", space_id=bakery.space, **n)

    for words in ("one", "two", "three"):
        put(bakery, token, PAGE.replace("Loaves", words))
    assert data(back())["page"]["stands"]["n"] == 2
    assert data(back(n=3))["page"]["stands"]["n"] == 3
    off = data(back(n=0))["page"]
    assert off["stands"] is None and [v["n"] for v in off["kept"]] == [3, 2, 1]
    for wrong in ({"n": 9}, {"n": 1.5}, {"n": -1}, {"n": "1"}):
        refusal(back(**wrong))
    whole = tool(bakery.client, token, "project_page", space_id=bakery.space, with_page=True)
    assert data(whole)["page"]["stands"] is None
    back(n=2)
    whole = tool(bakery.client, token, "project_page", space_id=bakery.space, with_page=True)
    assert "<title>two" in data(whole)["page"]["stands"]["html"]
    done = [r["summary"] for r in bakery.daemon.receipts.page(bakery.space, 10)["receipts"]][:4]
    assert done == [
        "Took page 2 of Bakery back", "Took the page of Bakery off", "Took page 3 of Bakery back",
        "Took page 2 of Bakery back",
    ]  # fmt: skip


def test_what_is_refused_is_said_and_changes_nothing(bakery: Bakery, token: str) -> None:
    for html, files, word in (
        (PAGE, [{"path": "../x.json"}], "no path inside"),
        (PAGE, [{"path": ".env.json"}], "hidden"),
        (PAGE, [{"path": "a.json", "from": "git"}], "from is one of"),
        (PAGE, "a.json", "as a list"),
        (PAGE, [{"path": "a.json", "why": "x"}], "takes only"),
        ("words", [], "no HTML"),
        ("<p>" + "x" * 500_000, [], "over 500000"),
        ("<p>" + "é" * 300_000, [], "larger than 500 KB"),
    ):
        assert word in refusal(put(bakery, token, html, files)), word
    assert store.standing(bakery.daemon, bakery.space) is None
    assert bakery.daemon.receipts.page(bakery.space, 10)["receipts"] == []


def test_it_is_told_what_will_not_run(bakery: Bakery, token: str) -> None:
    assert "notes" not in data(put(bakery, token))["page"]
    html = (
        '<body onload="go()"><script src="https://x.example/a.js"></script><link href="a.css">'
        '<img src="https://x.example/a.png"><script>eval("1"); localStorage.a = 1; fetch("/")</script>'
    )
    notes = " ".join(data(put(bakery, token, html))["page"]["notes"])
    for word in (
        "onclick",
        "src is not loaded",
        "link, iframe",
        "from an address",
        "eval",
        "storage",
        "network",
        '"data"',
    ):
        assert word in notes, word


def test_an_app_reaches_only_its_projects_and_only_with_the_tick(bakery: Bakery) -> None:
    other = project(bakery.daemon, bakery.repo / "cases", "Other")
    _, mine = linked(bakery.client, bakery.daemon, "One", tools=TOOLS, space_ids=[other])
    for name in TOOLS[1:]:
        more = {"html": PAGE, "files": []} if name == "project_page_put" else {}
        assert "no such project" in refusal(tool(bakery.client, mine, name, space_id=bakery.space, **more))
    _, without = linked(bakery.client, bakery.daemon, "Old", tools=["projects_list", "project_configure"])
    assert door.NO_TOOL in refusal(put(bakery, without)), "one that was connected before gains nothing"
    assert made(bakery.client, "New", tools=TOOLS)["state"] == "waiting"
    assert "closed frame" in offer.WORDS["project_page_put"]


def test_only_such_an_app_may_send_a_long_message(bakery: Bakery, token: str) -> None:
    long = b" " * 300_000 + b"[]"
    _, short = linked(bakery.client, bakery.daemon, "Short", tools=["projects_list"])
    for one, status in ((short, 413), (token, 200)):
        headers = {"Authorization": f"Bearer {one}"}
        assert bakery.client.post("/links/mcp", content=long, headers=headers).status_code == status
    headers = {"Authorization": f"Bearer {token}"}
    assert bakery.client.post("/links/mcp", content=long * 12, headers=headers).status_code == 413


def test_the_command_line_brings_a_page_out_of_a_folder(
    bakery: Bakery, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    linked(bakery.client, bakery.daemon, "Claude Code", tools=TOOLS)

    def through(self: Bridge, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        message = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
        }
        kept = self._sealed()
        assert kept is not None
        got = bakery.client.post(
            "/links/mcp", json=message, headers={"Authorization": f"Bearer {kept.token}"}
        )
        result: dict[str, Any] = got.json()["result"]
        return result

    monkeypatch.setattr(Bridge, "call", through)

    def run(folder: Path) -> tuple[int, str]:
        at = [
            "--data",
            str(bakery.daemon.data_dir),
            "page",
            "--name",
            "Claude Code",
            bakery.space,
            str(folder),
        ]
        code = cli.main(at, client=bakery.client)
        told = capsys.readouterr()
        return code, told.out + told.err

    folder = tmp_path / "page"
    folder.mkdir()
    assert run(folder)[0] == cli.REFUSED
    (folder / "page.html").write_text(PAGE, encoding="utf-8")
    (folder / "files.json").write_text(json.dumps(FILES), encoding="utf-8")
    code, words = run(folder)
    assert code == cli.DONE and "Page 1 stands" in words
    (folder / "files.json").write_text('{"files": [{"path": "/x.json"}]}', encoding="utf-8")
    assert run(folder)[0] == cli.REFUSED
    assert set(TOOLS) <= set(cli.TOOLS)
