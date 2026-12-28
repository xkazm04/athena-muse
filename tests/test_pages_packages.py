"""For each part of a page still to be built, the sentence it is built for, as code. Each fails today, for the
reason its mark gives, and must: the day a part is built its test passes, `strict` turns that into a failure,
and its builder takes the mark off. The names in the marks are the packages of `git grep -n "W1\\.[0-9]"`."""

from __future__ import annotations

import contextlib
import json
import shutil
import subprocess
import time
from importlib import resources
from pathlib import Path
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import calls
from athena.app import Daemon
from athena.buildup import reading
from athena.contracts import OwnSet, PageRecord
from athena.engine import EngineError
from athena.fill import run as fill
from athena.fill import witness
from athena.own import figures, kinds
from athena.pages import can, change, compose, edits, kept, promise, show, store, take, versions, write
from athena.server import create_app
from conftest import TOKEN
from pages_kit import Fake, call, project, surfaces

NODE = shutil.which("node")


def waits(package: str, why: str) -> pytest.MarkDecorator:
    return pytest.mark.xfail(strict=True, reason=f"{package}: {why}", raises=AssertionError)


def kilns() -> OwnSet:
    """What a potter's project keeps: nothing any shared kind has a place for."""
    return {
        "rev": 0,
        "language": "en",
        "kinds": [
            {
                "key": "kiln",
                "name": "firing",
                "plural": "firings",
                "title": "name",
                "fields": [
                    {"key": "name", "label": "what", "type": "words"},
                    {"key": "pieces", "label": "pieces", "type": "number"},
                ],
            }
        ],
        "values": [],
        "figures": [
            {
                "key": "pieces",
                "label": "pieces in all",
                "says": "The pieces of every firing.",
                "rule": {"sum": "kiln", "of": ["pieces"]},
            }
        ],
        "lists": [],
    }


def kiln(key: str, pieces: int) -> PageRecord:
    return {
        "kind": "kiln",
        "key": key,
        "fields": {"name": key, "pieces": pieces},
        "source": {"origin": "person", "day": "2027-01-11"},
        "changed": "2027-01-11",
        "turn": 1,
    }


@waits("W1.2", "every project keeps the kept project's kinds")
def test_a_project_keeps_exactly_what_it_needs(daemon: Daemon) -> None:
    space = project(daemon, "Pottery")
    kinds.put_set(daemon, space, kilns(), by="athena", words="What a firing is")
    line = store.open_change(daemon, space, by="person", words="The first firing")
    kinds.put_own(
        daemon,
        space,
        [{"kind": "kiln", "key": "first", "fields": {"name": "The first", "pieces": 12}}],
        by="person",
        origin="person",
        change=line,
    )
    assert [k["key"] for k in kinds.of(daemon, space)["kinds"]] == ["kiln"]
    assert [(r["kind"], r["key"], r["fields"]) for r in kinds.records(daemon, space)] == [
        ("kiln", "first", {"name": "The first", "pieces": 12})
    ]
    assert kinds.records(daemon, project(daemon, "Another")) == []


@waits("W1.2", "a figure is the kept project's, whatever the rule says")
def test_a_figure_is_what_its_rule_says() -> None:
    found = figures.figures(kilns(), [kiln("a", 12), kiln("b", 30)], "2027-01-11")
    assert [(f["key"], f.get("value")) for f in found] == [("pieces", 42)]


@pytest.mark.skipif(NODE is None, reason="node is not installed")
@waits(
    "W1.2", "in `was` the day of a change stands beside the fields, and a field called `day` takes its place"
)
def test_a_total_that_was_told_counts_the_same_whatever_a_field_is_called(tmp_path: Path) -> None:
    assert NODE is not None
    rules = resources.files("athena").joinpath("pages", "frame", "rules.js").read_text(encoding="utf-8")
    script = tmp_path / "told.mjs"
    script.write_text(
        rules
        + """
const { figures } = globalThis.athenaRules;
const told = (field) => {
  const kind = { key: "turn", title: "who", fields: [
    { key: "who", type: "words" }, { key: field, type: "day" },
    { key: "said", type: "choice", choices: ["open", "yes"] }] };
  const rule = { told: "yes", since: { count: "turn", where: [{ field: "said", is: "yes" }] } };
  const set = { kinds: [kind], values: [{ key: "yes", type: "number" }], figures: [{ key: "n", rule }] };
  const was = (day, said) => ({ day, turn: 0, who: "a", said, [field]: "2027-01-22" });
  const records = [
    { kind: "value", key: "yes", value: 5, source: { day: "2027-01-11", turn: 1 } },
    { kind: "turn", key: "a", who: "a", [field]: "2027-01-22", said: "yes",
      source: { day: "2027-01-12", turn: 3 }, was: [was("2027-01-10", "open"), was("2027-01-11", "yes")] },
  ];
  return figures(set, records, "2027-01-13").get("n").value;
};
console.log(JSON.stringify([told("on"), told("day")]));
""",
        encoding="utf-8",
    )
    done = subprocess.run(
        [NODE, str(script)], capture_output=True, text=True, encoding="utf-8", timeout=60, check=False
    )
    if done.returncode:  # not the reason this test waits for
        raise RuntimeError(done.stderr)
    on, day = json.loads(done.stdout)
    assert on == day


@waits("W1.3", "every project has the kept project's page")
def test_a_project_has_the_page_that_was_written_for_it(daemon: Daemon) -> None:
    space = project(daemon)
    assert store.view(daemon, space)["state"] == "none"
    first = versions.add(daemon, space, "<p>One</p>", kept.case()["promise"], by="athena", asked="")
    versions.use(daemon, space, first["n"])
    second = versions.add(daemon, space, "<p>Two</p>", kept.case()["promise"], by="athena", asked="Two")
    assert store.view(daemon, space)["version"]["n"] == first["n"]
    versions.use(daemon, space, second["n"])
    assert versions.html(daemon, space, second["n"]) == "<p>Two</p>"
    assert store.view(daemon, space)["version"]["n"] == second["n"]


@waits("W1.3", "no change of hers is put into the code")
def test_a_mend_goes_in_whole_or_not_at_all() -> None:
    answer = "<<<<<<< FIND\n<p>Late</p>\n=======\n<p>Due since Friday</p>\n>>>>>>> END\n"
    changed = edits.parsed(answer)
    assert edits.applied("<h1>Exams</h1><p>Late</p>", changed).html.endswith("<p>Due since Friday</p>")
    twice = edits.applied("<p>Late</p><p>Late</p>", changed)
    assert (twice.html, len(twice.bad)) == ("<p>Late</p><p>Late</p>", 1)


@waits("W1.3", "nothing is found in any code")
def test_a_page_that_shows_what_it_did_not_promise_is_found() -> None:
    case = kept.case()
    html = '<b data-figure="made_up"></b><script src="https://example.com/a.js"></script>'
    assert [f for f in promise.check(html, case["own"], case["promise"]) if f["ok"] == "no"]


@waits("W1.4", "the page stands there without its frame, and no ticket opens it")
def test_a_page_runs_in_its_frame_and_a_ticket_opens_it_once(client: TestClient, daemon: Daemon) -> None:
    case = kept.case()
    page, headers = compose.page(
        kept.html(), case["own"], case["records"], day=case["day"], look="dark", began=case["began"]
    )
    assert "athenaRules" in page.decode()
    assert "default-src 'none'" in headers["Content-Security-Policy"]
    ticket = show.ticket(daemon, project(daemon), {"look": "dark"})
    assert [client.get(f"/pages/show/{ticket}").status_code for _ in range(2)] == [200, 404]


@waits("W1.6", "the page has no place while they talk")
def test_a_talk_has_a_place_for_its_page_from_the_first_sentence(client: TestClient, daemon: Daemon) -> None:
    made = client.post("/buildups", json={"sentence": "Five exams in four weeks"}).json()
    assert "page_space" in made
    assert daemon.spaces.exists(made["page_space"])
    assert made["page_space"] not in {s["id"] for s in client.get("/spaces").json()["spaces"]}


@waits("W1.7", "nobody is asked what the person said, nor whether they said it")
def test_what_stands_as_said_was_said(daemon: Daemon) -> None:
    space, fake, case = project(daemon), Fake(), kept.case()
    step, talk = call(daemon, space, fake), "Pharmacology is on the 25th and I have not started law."
    with contextlib.suppress(EngineError):  # this engine's answer is no page's
        fill.rows(step, talk, case["own"], case["day"], [])
    with contextlib.suppress(EngineError):
        witness.read(step, talk, case["own"], case["records"], case["day"])
    assert {"fill", "fill_read"} <= set(surfaces(daemon))
    assert all(talk in words for _, words, _ in fake.sent)


@waits("W1.8", "a file is kept and nobody reads it")
def test_a_file_they_brought_is_read(disk: Daemon) -> None:
    window = TestClient(create_app(disk, token=TOKEN), headers={"Authorization": f"Bearer {TOKEN}"})
    files = f"/spaces/{project(disk)}/files"
    window.post(files, params={"name": "exams.txt"}, content=b"Pharmacology: 25 January\n")
    until, item = time.monotonic() + 3, {"reading": "waiting"}
    while time.monotonic() < until and item.get("reading", "waiting") == "waiting":
        [item] = window.get(files).json()["files"]
        time.sleep(0.05)
    assert item.get("reading") == "read"


@waits("W1.9", "nothing is written into the project")
def test_what_is_taken_away_is_a_file_of_theirs(disk: Daemon) -> None:
    space = project(disk)
    item = take.take(disk, space, {"name": "My exams", "kind": "text", "body": "Pharmacology, 25 January"})
    folder = Path(str(disk.data_dir)) / "spaces" / space / "taken"
    assert folder.is_dir()
    assert [f.stat().st_size for f in folder.iterdir()] == [item["size"]]


# --- one text says what a page can do, and three places are told it ---------------------------------


@waits("W1.6", "the interview is not told yet")
def test_the_interview_is_told_what_a_page_can_do() -> None:
    told = reading.plan_messages("A list for four people on four phones", connected=[])
    assert can.text() in told[0]["content"]


@waits("W1.3", "the writer is not told yet")
def test_the_writer_is_told_what_a_page_can_do(daemon: Daemon) -> None:
    fake, case = Fake(), kept.case()
    step = call(daemon, project(daemon), fake)
    given = write.told("Five exams", case["own"], case["promise"], case["records"], case["day"], [])
    with contextlib.suppress(EngineError):
        write.draw(step, given)
    assert [words for _, words, _ in fake.sent if can.text() in words]


@waits("W1.9", "the box is not told yet")
def test_the_box_is_told_what_a_page_can_do(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[str] = []

    def asked(_d: Any, _e: Any, _s: str, messages: list[dict[str, Any]], *_: Any, **__: Any) -> Any:
        sent.append("\n".join(str(m["content"]) for m in messages))
        raise EngineError("nobody is asked in a test")

    monkeypatch.setattr(calls, "call_measured", asked)
    with contextlib.suppress(EngineError):
        change.say(daemon, project(daemon), "Remind me at seven on my phone", [])
    assert [words for words in sent if can.text() in words]


def test_the_text_names_what_a_page_cannot_do() -> None:
    for word in ("this one computer", "no phone", "nobody else", "Nothing is sent", "window is closed"):
        assert word in can.text(), word
