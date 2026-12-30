"""The closed frame around a page of hers, from the daemon's side: what the page is handed and what it is
shut in with. What a browser makes of it: tests/pages/bridge.test.mjs and scripts/frame_ways.mjs."""

from __future__ import annotations

import base64
import json
import re
from hashlib import sha256
from importlib import resources
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import OwnSet, PageRecord
from athena.errors import ApiError
from athena.pages import compose, kept, show, versions
from pages_kit import project

REPO = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def _kept_page(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every project here has the kept project's page."""
    kept.stand_in(monkeypatch.setattr)


def composed(html: str = "<p>One</p>", **more: Any) -> tuple[str, dict[str, str]]:
    case = kept.case()
    given = {"day": case["day"], "look": "dark", "began": case["began"], **more}
    page, headers = compose.page(html, case["own"], case["records"], **given)
    return page.decode(), headers


def boot(page: str) -> dict[str, Any]:
    [data] = re.findall(r'<script type="application/json" id="athena-boot">(.*?)</script>', page, re.DOTALL)
    return dict(json.loads(data))


def hashed(script: str) -> str:
    return f"'sha256-{base64.b64encode(sha256(script.encode()).digest()).decode()}'"


def test_a_page_is_shut_in_whatever_it_holds() -> None:
    _, headers = composed()
    policy = dict(d.split(" ", 1) for d in headers["Content-Security-Policy"].split("; "))
    for name in ("default-src", "frame-src", "worker-src", "object-src", "base-uri", "form-action"):
        assert policy[name] == "'none'", name
    assert policy["sandbox"] == "allow-scripts"
    assert "unsafe" not in policy["script-src"] and "blob" not in policy["script-src"]
    assert headers["Connection-Allowlist"] == "()"
    assert headers["Cache-Control"] == "no-store"
    for power in ("camera", "microphone", "clipboard-write", "display-capture"):
        assert f"{power}=()" in headers["Permissions-Policy"]


def test_only_the_scripts_that_were_checked_run_and_none_of_another_kind() -> None:
    html = (
        "<script>one()</script>\r\n<script type='module'>two()</script>\n<SCRIPT>three(\r\n)</SCRIPT >"
        '<script type="speculationrules">{"prefetch":[]}</script><script src="x.js">four()</script>'
    )
    page, headers = composed(html)
    policy = headers["Content-Security-Policy"]
    for runs in ("one()", "two()", "three(\n)"):
        assert hashed(runs) in policy, runs
    for not_ in ('{"prefetch":[]}', "four()", "one( )"):
        assert hashed(not_) not in policy, not_
    assert "\r" not in page


def test_words_of_a_record_cannot_end_the_block_they_stand_in() -> None:
    case = kept.case()
    evil = "</script><script>athena.out()</script><!--"
    case["records"][1]["fields"]["name"] = evil
    page, _ = compose.page("", case["own"], case["records"], day=case["day"], look="dark", began="")
    assert evil not in page.decode()
    assert boot(page.decode())["records"][1]["fields"]["name"] == evil


def test_the_windows_colours_are_worn_and_nothing_else_comes_in_with_them() -> None:
    dress = {
        "accent": "oklch(0.7 0.1 200)",
        "ground": "#fff;}body{display:none",
        "x}": "red",
        "ink": "url(//a)",
        "calm": "1",
    }
    page, _ = composed(dress=dress)
    assert ":root:root{--accent:oklch(0.7 0.1 200)}" in page
    assert "data-calm" in page.split("<head>")[0]


def test_a_page_is_given_what_it_reads_and_what_its_figures_need() -> None:
    own: OwnSet = {
        "rev": 1,
        "language": "en",
        "kinds": [
            {
                "key": "member",
                "name": "member",
                "plural": "members",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "name", "type": "words"},
                    {"key": "rate", "label": "rate", "type": "link", "kind": "rate"},
                    {"key": "phone", "label": "phone", "type": "words"},
                ],
            },
            {
                "key": "rate",
                "name": "rate",
                "plural": "rates",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "name", "type": "words"},
                    {"key": "costs", "label": "costs", "type": "money", "unit": "EUR"},
                    {"key": "note", "label": "note", "type": "words"},
                ],
            },
            {"key": "diary", "name": "entry", "plural": "entries", "title": "text", "fields": []},
        ],
        "values": [],
        "figures": [
            {"key": "in", "label": "in", "says": "", "rule": {"sum": "member", "of": ["rate.costs"]}}
        ],
        "lists": [],
    }
    source: Any = {"origin": "person", "day": "2027-01-11"}
    rest: Any = {"source": source, "changed": "2027-01-11", "turn": 1}
    was: Any = [{"day": "2027-01-01", "turn": 0, "fields": {"name": "E", "phone": "777"}}]
    records: list[PageRecord] = [
        {
            "kind": "member",
            "key": "eva",
            "fields": {"name": "Eva", "phone": "777", "rate": "full"},
            "guessed": ["phone"],
            "sources": {"phone": source},
            "was": was,
            **rest,
        },
        {"kind": "rate", "key": "full", "fields": {"name": "Full", "costs": 90, "note": "secret"}, **rest},
        {"kind": "diary", "key": "a", "fields": {"text": "mine"}, **rest},
    ]
    promise = {**kept.case()["promise"], "reads": {"member": ["name"]}, "changes": {}, "figures": ["in"]}
    promise |= {"lists": [], "answer": "in"}
    handed = compose.given(own, promise, records)  # type: ignore[arg-type]
    assert [r["fields"] for r in handed] == [{"name": "Eva", "rate": "full"}, {"name": "Full", "costs": 90}]
    assert "777" not in json.dumps(handed) and "phone" not in json.dumps(handed)
    assert records[0]["fields"]["phone"] == "777"


@pytest.mark.parametrize(
    ("trial", "holds"),
    [
        ("empty", lambda r: r == []),
        ("one", lambda r: sorted(x["kind"] for x in r if x["kind"] != "value") == ["block", "exam", "fixed"]),
        ("many", lambda r: len(r) >= 300 and len({(x["kind"], x["key"]) for x in r}) == len(r)),
        ("drafts", lambda r: all(x["guessed"] for x in r)),
        ("odd", lambda r: "onerror" in json.dumps(r)),
    ],
)
def test_a_trial_gets_a_changed_copy(daemon: Daemon, trial: Any, holds: Any) -> None:
    space = project(daemon)
    found = show.shown(daemon, show.ticket(daemon, space, {"look": "light", "trial": trial}))
    assert found is not None
    told = boot(found[0].decode())
    assert told["trial"] == trial
    assert holds(told["records"])


def test_the_trial_of_many_holds_a_kind_nobody_wrote_down_yet() -> None:
    case = kept.case()
    records = [r for r in case["records"] if r["kind"] != "exam"]
    many = show._many(case["own"], records, "2027-01-11")
    exams = [r for r in many if r["kind"] == "exam"]
    assert len(exams) >= show.MADE and exams[0]["fields"]["name"] == "exam 1"
    assert len({r["fields"]["name"] for r in exams}) == len(exams)
    assert {r["fields"]["move"] for r in exams} == {"not looked into", "can be moved", "cannot be moved"}


def test_a_set_with_a_kind_that_has_no_key_is_refused_in_words(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space, case = project(daemon), kept.case()
    del case["own"]["kinds"][1]["key"]  # type: ignore[misc]
    monkeypatch.setattr(kept, "case", lambda: case)
    with pytest.raises(ApiError) as e:
        show.ticket(daemon, space, {"look": "dark"})
    assert e.value.reason == "what this project keeps.kinds[1] needs 'key'"


def test_a_page_in_use_is_told_of_no_trial_and_a_later_day_is_one(daemon: Daemon) -> None:
    space = project(daemon)
    used = show.shown(daemon, show.ticket(daemon, space, {"look": "dark"}))
    later = show.shown(daemon, show.ticket(daemon, space, {"look": "dark", "later": 30}))
    assert used and later
    assert "trial" not in boot(used[0].decode())
    assert (boot(later[0].decode())["trial"], boot(later[0].decode())["today"]) == ("later", "2027-02-10")


def test_the_days_a_page_is_lived_with_show_what_was_entered_by_then(daemon: Daemon) -> None:
    space, records = project(daemon), kept.case()["records"][:2]

    def week() -> tuple[str, int]:
        found = show.shown(daemon, show.ticket(daemon, space, {"look": "dark", "trial": "week"}))
        assert found is not None
        told = boot(found[0].decode())
        return told["today"], len(told["records"])

    assert week() == ("2027-01-18", len(kept.case()["records"]))
    show.live(daemon, space, {"week": show.Lived("2027-01-19", records)})
    assert week() == ("2027-01-19", 2)


def test_a_ticket_is_too_old_after_thirty_seconds(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    space, at = project(daemon), clock.monotonic_ms()
    monkeypatch.setattr(clock, "monotonic_ms", lambda: at)
    one, two = (show.ticket(daemon, space, {"look": "dark"}) for _ in range(2))
    monkeypatch.setattr(clock, "monotonic_ms", lambda: at + 29_000)
    assert show.shown(daemon, one) is not None
    monkeypatch.setattr(clock, "monotonic_ms", lambda: at + 31_000)
    assert show.shown(daemon, two) is None


def test_no_more_tickets_lie_than_may(daemon: Daemon) -> None:
    space = project(daemon)
    given = [show.ticket(daemon, space, {"look": "dark"}) for _ in range(show.TICKETS_MAX + 1)]
    assert show.shown(daemon, given[0]) is None
    assert show.shown(daemon, given[-1]) is not None


def test_code_that_is_not_the_code_that_was_checked_is_not_shown(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = project(daemon)
    monkeypatch.setattr(versions, "html", lambda *_: kept.html() + "<script>more()</script>")
    with pytest.raises(ApiError, match="not the one that was checked"):
        show.ticket(daemon, space, {"look": "dark"})


def test_only_who_has_the_key_is_given_a_page(client: TestClient, daemon: Daemon) -> None:
    ticket = show.ticket(daemon, project(daemon), {"look": "dark"})
    stranger = client.get(f"/pages/show/{ticket}", headers={"Authorization": "Bearer other"})
    assert stranger.status_code == 401
    assert client.get(f"/pages/show/{ticket}").status_code == 200


def test_the_page_that_tries_the_walls_is_shut_in_like_any_other(client: TestClient) -> None:
    walls = client.get("/pages/show/walls-4321-1234")
    _, headers = composed()
    assert "http://127.0.0.1:${web}" in walls.text and "[4321, 1234]" in walls.text
    for name in compose.SHUT:
        assert walls.headers[name] == headers[name]
    without = re.compile(r"script-src [^;]*")
    assert without.sub("", walls.headers["Content-Security-Policy"]) == without.sub(
        "", headers["Content-Security-Policy"]
    )


def test_the_faces_are_the_windows_own_files() -> None:
    ours = resources.files("athena").joinpath("pages", "frame", "fonts")
    theirs = REPO / "apps" / "desktop" / "src" / "lumen" / "fonts"
    # the rest are the faces a project's own look may have (tests/test_pages_theme.py)
    names = [f.name for f in ours.iterdir() if (theirs / f.name).is_file()]
    assert len(names) == 11
    for name in names:
        assert ours.joinpath(name).read_bytes() == (theirs / name).read_bytes(), name
    assert "Noto Kufi" not in composed()[0].split("</style>")[0]
    arabic: OwnSet = {**kept.case()["own"], "language": "ar"}
    page, _ = compose.page("", arabic, [], day="2027-01-11", look="dark", began="")
    assert 'lang="ar" dir="rtl"' in page.decode()
    assert "Noto Kufi" in page.decode().split("</style>")[0]


@pytest.mark.parametrize("name", ["bridge.js", "checks.js", "walls.js", "rules.js", "spoken.js"])
def test_what_stands_before_her_code_can_stand_inside_a_script(name: str) -> None:
    text = resources.files("athena").joinpath("pages", "frame", name).read_text(encoding="utf-8").lower()
    assert "</script" not in text and "<!--" not in text and "<script" not in text
