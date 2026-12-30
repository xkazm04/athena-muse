"""A project's page kept for real: its versions with all that goes with them, a press on it, and its Undo."""

from __future__ import annotations

from typing import Any

import pytest

from athena.app import Daemon
from athena.contracts import PageActBody, PagePromise, PageRow
from athena.errors import ApiError
from athena.own import kinds
from athena.pages import compose, live, run, show, store, theme, versions, visits
from own_kit import on, pottery
from pages_kit import project

DAY = "2027-01-11"


def promise(**more: Any) -> PagePromise:
    out: Any = {
        "bridge": 1,
        "question": "What is left to fire?",
        "answer": "to_fire",
        "reads": {"kiln": ["name", "state"]},
        "figures": ["pieces"],
        "lists": ["to_fire"],
        "changes": {"kiln": ["+", "-", "state"], "value": ["limit"]},
        "leaves": [],
        "open": [],
        **more,
    }
    return out  # type: ignore[no-any-return]


@pytest.fixture
def space(daemon: Daemon, monkeypatch: pytest.MonkeyPatch) -> str:
    on(monkeypatch, DAY)
    made = project(daemon, "Pottery")
    kinds.put_set(daemon, made, pottery(), by="athena", words="What a firing is")
    first = versions.add(daemon, made, "<p>One</p>", promise(), by="athena", asked="")
    versions.use(daemon, made, first["n"])
    return made


def press(daemon: Daemon, space: str, **what: Any) -> Any:
    used = versions.used(daemon, space)
    body: PageActBody = {"n": used["n"] if used else 0, "says": "A press", **what}  # type: ignore[typeddict-item]
    return store.act(daemon, space, body)


def kiln(key: str, **fields: Any) -> PageRow:
    return {"kind": "kiln", "key": key, "fields": fields}


def fields(daemon: Daemon, space: str) -> dict[str, dict[str, Any]]:
    return {r["key"]: r["fields"] for r in kinds.records(daemon, space)}


# --- versions ---------------------------------------------------------------------------------------


def test_a_version_keeps_all_that_goes_with_it_and_the_next_one_takes_it_over(
    daemon: Daemon, space: str
) -> None:
    drawn = {"scene": "(p) => { p.line(0, 0, 1, 1); }"}
    lines: Any = [{"id": "fact:x", "name": "x", "line": "y", "rests_on": ["value:limit"], "held": {}}]
    two = versions.add(
        daemon,
        space,
        "<p>Two</p>",
        promise(),
        by="athena",
        asked="Two",
        look="scene",
        drawings=drawn,
        lines=lines,
    )
    assert (two["kind"], two["look"], two["used"]) == ("picture", "scene", False)
    assert store.view(daemon, space)["new"]["n"] == two["n"]
    versions.use(daemon, space, two["n"])
    three = versions.add(daemon, space, "<p>Three</p>", promise(), by="athena", asked="Three")
    assert three["look"] == "scene" and versions.drawings(daemon, space, three["n"]) == drawn
    assert versions.lines(daemon, space, three["n"]) == lines
    versions.use(daemon, space, three["n"])
    # an older one comes back as the next number, as it was: without a scene
    back = versions.use(daemon, space, 1)["version"]
    assert (back["n"], back["by"], "look" in back) == (4, "back", False)
    assert versions.html(daemon, space, 4) == "<p>One</p>" and versions.drawings(daemon, space, 4) == {}
    assert [v["n"] for v in versions.every(daemon, space) if v["used"]] == [4]
    # and taking that back brings the one before it
    line = versions.changes(daemon, space)[0]
    assert line["by"] == "back"
    done = store.undo(daemon, space, line["n"])
    now = store.view(daemon, space)["version"]
    assert done["anew"] is True and versions.html(daemon, space, now["n"]) == "<p>Three</p>"


def test_the_sheet_of_a_look_goes_before_the_pages_own_style_and_to_that_look_alone(
    daemon: Daemon, space: str
) -> None:
    def shown() -> str:
        found = show.shown(daemon, show.ticket(daemon, space, {"look": "dark"}))
        assert found is not None
        return found[0].decode()

    sheet = compose._sheet("scene")
    assert len(sheet) > 1000 and sheet not in shown()
    html = "<style>h1{color:red}</style><p>Two</p>"
    two = versions.add(daemon, space, html, promise(), by="athena", asked="", look="scene")
    versions.use(daemon, space, two["n"])
    page = shown()
    assert page.index("@layer look") < page.index(sheet) < page.index("h1{color:red}")
    assert compose._sheet("../frame") == compose._sheet("none") == ""


def test_her_words_are_held_against_what_stood_when_they_were_written(
    daemon: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    press(daemon, space, put=[kiln("big", name="Big", state="fired")])
    records = kinds.records(daemon, space)
    line: Any = {
        "id": "card:kiln:big", "name": "The big one", "line": "It is through.",
        "rests_on": ["kiln:big.state"], "held": live.held(["kiln:big.state"], records, []),
    }  # fmt: skip
    versions.put_lines(daemon, space, 1, [line])
    boots: list[Any] = []
    monkeypatch.setattr(compose, "page", lambda *_, **k: (boots.append(k["more"]["lines"]), (b"", {}))[1])

    def opened() -> list[int]:
        boots.clear()
        for body in ({"look": "dark"}, {"look": "dark", "trial": "today"}):
            show.ticket(daemon, space, body)  # type: ignore[arg-type]
        return [len(b) for b in boots]

    assert opened() == [1, 1]
    done = press(daemon, space, put=[kiln("big", state="not fired yet")])
    assert opened() == [0, 0]
    store.undo(daemon, space, done["change"])
    assert opened() == [1, 1]


# --- a press ----------------------------------------------------------------------------------------


def test_a_press_is_one_line_and_its_undo_takes_all_of_it_back(daemon: Daemon, space: str) -> None:
    press(daemon, space, put=[kiln("big", name="Big", pieces=12), kiln("small", name="Small", pieces=3)])
    before = fields(daemon, space)
    done = press(daemon, space, put=[kiln("big", state="fired")], remove=["kiln:small"])
    assert (done["removed"], [f["value"] for f in done["figures"] if f["id"] == "pieces"]) == (
        ["kiln:small"],
        [12],
    )
    # what goes into the page is what it promised to read, not the pieces its figure is worked out from alone
    assert set(done["rows"][0]["fields"]) >= {"name", "state"}
    line = versions.changes(daemon, space)[0]
    assert (line["n"], line["words"], set(line["touched"])) == (
        done["change"],
        "A press",
        {"kiln:big", "kiln:small"},
    )
    back = store.undo(daemon, space, done["change"])
    assert fields(daemon, space) == before and "anew" not in back
    assert [f["value"] for f in back["figures"] if f["id"] == "pieces"] == [15]
    assert versions.changes(daemon, space)[0]["undone"] is True
    with pytest.raises(ApiError):
        store.undo(daemon, space, done["change"])


def test_an_undo_is_refused_where_a_later_line_touched_the_same(daemon: Daemon, space: str) -> None:
    one = press(daemon, space, put=[kiln("big", name="Big")])
    two = press(daemon, space, put=[kiln("big", state="fired")], says="Fired")
    with pytest.raises(ApiError, match="“Fired” came after it"):
        store.undo(daemon, space, one["change"])
    store.undo(daemon, space, two["change"])
    assert store.undo(daemon, space, one["change"])["removed"] == ["kiln:big"]


def test_what_she_carried_on_goes_back_with_the_entry(daemon: Daemon, space: str) -> None:
    one = press(daemon, space, put=[kiln("big", name="Big")])
    hers = store.open_change(daemon, space, by="athena", words="", of=[one["change"]])
    kinds.put_own(daemon, space, [kiln("small", name="Small")], by="athena", origin="model", change=hers)
    assert set(store.undo(daemon, space, one["change"])["removed"]) == {"kiln:big", "kiln:small"}


@pytest.mark.parametrize(
    "what",
    [
        {"put": [kiln("big", pieces=3)]},  # it promised to change the state alone
        {"put": [{"kind": "kiln", "key": "big", "empty": ["pieces"]}]},
        {"put": [{**kiln("big", state="fired"), "was": {"state": "fired"}}]},
        {"keep": [kiln("big", state="fired")]},  # "that's right" changes nothing
        {"keep": [{"kind": "kiln", "key": "none"}]},
        {"remove": ["kiln:none"]},
        {"put": [{"kind": "value", "key": "fee", "fields": {"value": 3}}]},
        {"n": 7, "put": [kiln("big", state="fired")]},
    ],
)
def test_a_press_does_what_the_page_promised_and_no_more(daemon: Daemon, space: str, what: Any) -> None:
    press(daemon, space, put=[kiln("big", name="Big", state="not fired yet", pieces=1)])
    before, lines = fields(daemon, space), len(versions.changes(daemon, space))
    with pytest.raises(ApiError):
        press(daemon, space, **what)
    assert (fields(daemon, space), len(versions.changes(daemon, space))) == (before, lines)


def test_a_name_that_was_taken_out_is_not_given_again_and_a_press_that_changes_nothing_is_no_line(
    daemon: Daemon, space: str
) -> None:
    press(daemon, space, put=[kiln("big", name="Big", state="fired")])
    assert press(daemon, space, put=[kiln("big", state="fired")])["change"] == 0
    press(daemon, space, remove=["kiln:big"])
    with pytest.raises(ApiError, match="Undo brings it back"):
        press(daemon, space, put=[kiln("big", name="Big")])
    assert len(versions.changes(daemon, space)) == 3  # the set, the firing, and that it was taken out


def test_a_careful_field_waits_for_a_yes(daemon: Daemon, space: str) -> None:
    own = kinds.of(daemon, space)
    next(f for f in own["kinds"][1]["fields"] if f["key"] == "state")["careful"] = True
    kinds.put_set(daemon, space, own, by="person", words="")
    press(daemon, space, put=[kiln("big", name="Big", state="fired")])
    for what in ({"put": [kiln("big", state="not fired yet")]}, {"remove": ["kiln:big"]}):
        with pytest.raises(ApiError, match="keeps somebody safe"):
            press(daemon, space, **what)
        press(daemon, space, sure=True, **what)


def test_their_own_presses_are_no_news_to_them(
    daemon: Daemon, space: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    visits.begin(daemon, space)
    done = press(daemon, space, put=[kiln("big", name="Big")])
    on(monkeypatch, "2027-01-20")
    visits.begin(daemon, space)
    since = visits.since(daemon, space, kinds.of(daemon, space))
    assert since is not None and since["turn"] == done["change"]


def test_who_must_not_know_is_put_on_no_list_of_whom_to_ask(daemon: Daemon, space: str) -> None:
    two = versions.add(
        daemon,
        space,
        "<p>Two</p>",
        promise(kept_from=[{"who": "Big", "what": "the firing"}]),
        by="athena",
        asked="",
    )
    versions.use(daemon, space, two["n"])
    press(daemon, space, put=[kiln("one", name="Big"), kiln("two", name="Small")])
    now = fields(daemon, space)
    assert "state" not in now["one"] and now["two"]["state"] == "not fired yet"


def test_a_project_without_a_page_answers_a_press_on_the_plain_view(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    on(monkeypatch, DAY)
    bare = project(daemon, "Bare")
    assert store.view(daemon, bare)["state"] == "none"
    kinds.put_set(daemon, bare, pottery(), by="athena", words="")
    done = press(daemon, bare, put=[kiln("big", name="Big", pieces=12)])
    view = store.view(daemon, bare)
    assert view["state"] == "plain" and "version" not in view
    assert [r["key"] for r in view["records"]] == ["big"]
    assert store.undo(daemon, bare, done["change"])["removed"] == ["kiln:big"]


def found(**checks: str) -> list[Any]:
    return [{"check": name, "ok": ok} for name, ok in checks.items()]


def test_a_page_comes_into_use_when_it_was_looked_at_and_used_and_all_of_it_passed(
    daemon: Daemon, space: str
) -> None:
    n = versions.add(daemon, space, "<p>Two</p>", promise(), by="athena", asked="Bigger")["n"]
    view = run.checked(daemon, space, n, {"found": found(small="yes", cut="yes"), "seconds": 3.0})
    assert view["version"]["n"] == 1 and view["new"]["n"] == n  # only looked at yet
    view = run.checked(daemon, space, n, {"used": found(second="yes"), "seconds": 9.0})
    assert view["version"]["n"] == n and "new" not in view
    assert [f["check"] for f in view["version"]["found"]] == ["small", "cut", "second"]
    assert versions.changes(daemon, space)[0]["words"] == "Bigger"


@pytest.mark.parametrize("ok", ["no", "not_tried"])
@pytest.mark.parametrize("where", ["found", "used"])
def test_what_was_not_tried_did_not_pass(daemon: Daemon, space: str, ok: str, where: str) -> None:
    n = versions.add(daemon, space, "<p>Two</p>", promise(), by="athena", asked="")["n"]
    looked = ok if where == "found" else "yes"
    used = ok if where == "used" else "yes"
    run.checked(daemon, space, n, {"found": found(small="yes", cut=looked), "seconds": 3.0})
    view = run.checked(daemon, space, n, {"used": found(second=used), "seconds": 9.0})
    assert view["version"]["n"] == 1 and view["new"]["n"] == n
    assert ok in {f["ok"] for f in view["new"]["found"]}


def test_nothing_tried_is_nothing_passed_and_a_page_they_left_does_not_come_back(
    daemon: Daemon, space: str
) -> None:
    two, three = (
        versions.add(daemon, space, "<p>More</p>", promise(), by="athena", asked="")["n"] for _ in range(2)
    )
    run.checked(daemon, space, two, {"found": found(small="yes"), "seconds": 1.0})
    assert run.checked(daemon, space, two, {"used": [], "seconds": 1.0})["version"]["n"] == 1
    versions.use(daemon, space, three)
    view = run.checked(daemon, space, two, {"used": found(second="yes"), "seconds": 1.0})
    assert view["version"]["n"] == three


def test_every_window_hears_that_another_page_is_in_use(daemon: Daemon, space: str) -> None:
    heard: list[Any] = []
    with pytest.MonkeyPatch.context() as m:
        m.setattr(daemon.events, "publish", heard.append)
        n = versions.add(daemon, space, "<p>Two</p>", promise(), by="athena", asked="")["n"]
        versions.use(daemon, space, n)
        versions.use(daemon, space, n)
    assert heard == [{"type": "page_changed", "space_id": space, "page_state": "in_use", "page_n": n}]


def test_a_look_of_its_own_stays_with_its_version_and_comes_back_with_it(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Records"})["id"]
    look = theme.read(
        {
            "name": "Record shop",
            "faces": {"say": "Archivo", "read": "Archivo", "figure": "IBM Plex Mono"},
            "corners": "square",
            "weight": 700,
            "size": 1.0,
            "day": {"ground": "#f0f0ec", "ink": "#19191d", "accent": "#ad2c0f", "waits": "#5842bc"},
            "night": {"ground": "#19191d", "ink": "#f6f5f0", "accent": "#ff7959", "waits": "#b9abff"},
        }
    )
    one = versions.add(daemon, space, "<p>One</p>", promise(), by="athena", asked="", theme=look)
    assert one.get("theme") == look
    versions.shown(daemon, space, one["n"])
    stays = versions.add(daemon, space, "<p>Two</p>", promise(), by="athena", asked="Two")
    assert stays.get("theme") == look
    windows = versions.add(daemon, space, "<p>Two</p>", promise(), by="person", asked="Yours", theme={})
    assert "theme" not in windows
    versions.shown(daemon, space, windows["n"])
    # chosen to be without one: a look that comes late does not take its place
    versions.dress(daemon, space, windows["n"], look)
    now = versions.used(daemon, space)
    assert now is not None and "theme" not in now
    versions.shown(daemon, space, one["n"])
    back = versions.used(daemon, space)
    assert back is not None and back["by"] == "back" and back.get("theme") == look
