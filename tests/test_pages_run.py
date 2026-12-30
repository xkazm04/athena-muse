"""The way from the signature to a page in use: each step ends whole or not at all, nothing is paid for twice,
and what the person did meanwhile stands. The window's part is played by `checked` and `use`."""

from __future__ import annotations

import json
import threading
from collections.abc import Callable, Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from athena import clock
from athena.app import Daemon
from athena.contracts import PageRow, PageView
from athena.engine import EngineError, TextDelta, ToolCall, Usage
from athena.errors import ApiError
from athena.own import kinds
from athena.pages import run, runs, store, versions, wish, write
from athena.usage.params import Params
from fill_kit import TALK, made
from own_kit import DAY, on
from pages_kit import FIRST, LABEL, PROMISE, Fake, no, opens, surfaces, tried, yes

SCENE = "(p) => { p.line(0, 0, 1, 1); }"


def page(html: str = FIRST) -> str:
    return f"```html\n{html}\n```\n```json\n{json.dumps({})}\n```\n"


def change(old: str, new: str) -> str:
    return f"<<<<<<< html\n{old}\n=======\n{new}\n>>>>>>>\n"


class Script(Fake):
    """An engine that answers by what the call is for; `before` is asked first and may wait or raise."""

    def __init__(self) -> None:
        super().__init__()
        self.pages, self.mends, self.asked = [page()], [change("'One'", "'Two'")], list[str]()
        self.looks: list[Any] = [LABEL] * 3
        self.before: Callable[[str], None] = lambda _part: None

    def complete(
        self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]
    ) -> Iterator[TextDelta | ToolCall | Usage]:
        said = "\n".join(str(m["content"]) for m in messages)
        part = (
            "theme"
            if "Choose its look." in said
            else "mend"
            if "<<<<<<<" in said
            else "scene"
            if "p.line" in said and "THE SET" not in said
            else "page"
        )
        self.asked.append(part)
        self.sent.append((self.model, said, None))  # type: ignore[arg-type]
        self.before(part)
        yield TextDelta(
            f"```js\n{SCENE}\n```"
            if part == "scene"
            else json.dumps(self.looks.pop(0))
            if part == "theme"
            else self.mends.pop(0)
            if part == "mend"
            else self.pages.pop(0)
        )
        yield Usage(100, 20, 0.02)


@pytest.fixture
def engine(monkeypatch: pytest.MonkeyPatch) -> Script:
    on(monkeypatch, DAY)
    out = Script()
    monkeypatch.setattr(run, "engine_for", lambda _d, _s: out)
    monkeypatch.setattr(run, "RUNNER", lambda work: work())
    monkeypatch.setattr("athena.fill.state.talk", lambda _store, _space: TALK)
    return out


def signed(daemon: Daemon) -> str:
    space = made(daemon)
    run.sign(daemon, space, PROMISE)
    return space


def person(key: str) -> PageRow:
    return {"kind": "person", "key": key, "fields": {"name": key.title()}}


def step(view: PageView) -> str:
    return view["run"]["step"]


# --- from the signature to a page ------------------------------------------------------------------------


def test_the_signature_alone_brings_a_page_that_is_shown_only_when_it_was_tried(
    daemon: Daemon, engine: Script
) -> None:
    space = signed(daemon)
    view = store.view(daemon, space)
    assert (view["state"], step(view), view["run"]["n"]) == ("checking", "trying", 1)
    assert "version" not in view and "ready" not in view["run"] and "new" not in view
    assert view["run"]["first"] is True and sorted(engine.asked) == ["page", "scene", "theme"]
    view = opens(daemon, space, 1)
    assert view["run"]["ready"] == 1 and "version" not in view  # the window puts it in, when nobody types
    view = run.use(daemon, space, 1)
    assert view["version"]["n"] == 1 and view["version"]["drawn"] is True
    assert "ready" not in view["run"] and step(view) == "trying"
    assert versions.drawings(daemon, space, 1) == {"scene": SCENE}
    view = tried(daemon, space, 1)
    assert step(view) == "done" and view["cost_usd"] == pytest.approx(0.06)
    assert surfaces(daemon) == ["page"] * 3 and len(versions.changes(daemon, space)) == 1  # the set alone


def test_a_mended_page_takes_the_place_under_a_line_that_goes_back(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    view = tried(daemon, space, 1, no("figures", "left says 3"))
    assert engine.asked.count("mend") == 1 and "left says 3" in engine.sent[-1][1]
    assert step(view) == "trying" and view["run"]["n"] == 2 and view["version"]["n"] == 1
    assert "ready" not in opens(daemon, space, 2)["run"]  # only known to open
    view = tried(daemon, space, 2, *yes("figures"))
    assert view["run"]["ready"] == 2 and step(view) == "done"
    view = run.use(daemon, space, 2)
    line = view["run"]["line"]
    assert "'Two'" in versions.html(daemon, space, 2)
    assert store.undo(daemon, space, line)["anew"] is True
    view = store.view(daemon, space)
    assert view["version"]["by"] == "back" and "ready" not in view["run"]
    assert versions.html(daemon, space, view["version"]["n"]) == FIRST


def test_a_mend_of_a_wished_page_says_what_they_wished_for(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1)
    n = wish.begin(daemon, space, wish.Changed(FIRST, PROMISE, 1), "Say it larger", 0)
    run.wished(daemon, space)
    opens(daemon, space, n)
    run.use(daemon, space, n)
    tried(daemon, space, n, no("pale", "one"))
    assert engine.asked.count("mend") == 1
    assert versions.version(daemon, space, n + 1)["asked"] == "Say it larger"


def test_an_act_on_the_draft_stands_after_the_mend(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    store.act(daemon, space, {"n": 1, "says": "Cara comes", "put": [person("cara")]})
    tried(daemon, space, 1, no("figures"))
    opens(daemon, space, 2)
    tried(daemon, space, 2, *yes("figures"))
    store.act(daemon, space, {"n": 1, "says": "Dan comes", "put": [person("dan")]})
    view = run.use(daemon, space, 2)
    assert {r["key"] for r in kinds.records(daemon, space)} >= {"cara", "dan"}
    store.undo(daemon, space, view["run"]["line"])
    assert {r["key"] for r in kinds.records(daemon, space)} >= {"cara", "dan"}


def test_a_press_that_was_on_its_way_when_the_page_changed_is_kept(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    store.act(daemon, space, {"n": 0, "says": "Cara comes", "put": [person("cara")]})  # from the plain view
    tried(daemon, space, 1, no("figures"))
    opens(daemon, space, 2)
    tried(daemon, space, 2, *yes("figures"))
    run.use(daemon, space, 2)
    store.act(daemon, space, {"n": 1, "says": "Dan comes", "put": [person("dan")]})  # from the draft
    assert {r["key"] for r in kinds.records(daemon, space)} >= {"cara", "dan"}
    step_ = {"kind": "step", "key": "late", "fields": {"what": "Late"}}
    with pytest.raises(ApiError):  # the page promised no steps, and an older version has no more rights
        store.act(daemon, space, {"n": 1, "says": "A step", "put": [step_]})
    other = versions.add(daemon, space, "<p>Theirs</p>", PROMISE, by="person", asked="Smaller")["n"]
    run.use(daemon, space, other)
    with pytest.raises(ApiError):
        store.act(daemon, space, {"n": 2, "says": "Eve comes", "put": [person("eve")]})


@pytest.mark.parametrize("shown", [False, True])
def test_who_must_not_know_gets_no_open_question_from_the_windows_own_view(
    daemon: Daemon, engine: Script, shown: bool
) -> None:
    space = made(daemon)
    run.sign(daemon, space, {**PROMISE, "kept_from": [{"who": "Cara", "what": "the show"}]})
    if shown:
        opens(daemon, space, 1)
        run.use(daemon, space, 1)
    asked: list[Any] = []
    with pytest.MonkeyPatch.context() as m:
        put = kinds.put_own
        m.setattr(kinds, "put_own", lambda *a, **k: (asked.append(k["bare"]), put(*a, **k))[1])
        store.act(daemon, space, {"n": 0, "says": "Cara", "put": [person("cara")]})
    assert asked == [{"person:cara"}]


# --- the mend ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "after", [(no("figures"), no("throws")), (no("figures", "a | b"),), (no("other"), no("figures"))]
)
def test_a_mend_that_makes_it_worse_is_thrown_away(daemon: Daemon, engine: Script, after: Any) -> None:
    engine.mends = [change("'One'", "'Two'"), change("'One'", "'Three'")]
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1, no("figures"))
    opens(daemon, space, 2)
    view = tried(daemon, space, 2, *after)
    assert [v["n"] for v in versions.every(daemon, space)] == [3, 1]
    assert view["run"]["n"] == 3 and "'Three'" in versions.html(daemon, space, 3)  # from the better one
    opens(daemon, space, 3)
    view = tried(daemon, space, 3, *after)
    assert step(view) == "done" and "ready" not in view["run"] and view["version"]["n"] == 1
    assert engine.asked.count("mend") == 2


def test_a_mend_that_breaks_the_page_is_never_shown(daemon: Daemon, engine: Script) -> None:
    engine.mends = [change("'One'", "'Two'")] * 2
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1, no("figures"))
    view = run.checked(daemon, space, 2, {"first": [no("opens")], "seconds": 1.0})
    assert view["version"]["n"] == 1 and "ready" not in view["run"] and view["run"]["n"] == 3


def test_what_failed_and_was_not_tried_again_has_not_become_right() -> None:
    old = [no("figures"), no("cut")]
    assert run.better([*yes("figures"), no("cut")], old)
    assert run.better([{"check": "figures", "ok": "not_tried"}, *yes("cut")], old)
    assert not run.better([{"check": "figures", "ok": "not_tried"}, no("cut")], old)
    assert run.better([no("cut")], [no("cut"), no("figures")])
    assert run.better([no("cut"), no("walk", "a | b | c")], [no("cut", "a | b"), no("walk")])
    assert run.better([no("cut"), no("focus")], [*old, {"check": "focus", "ok": "not_tried"}])
    assert run.better([no("cut", "a | b | and 3 more")], [no("cut", "a | b | and 4 more")])


def test_changes_that_do_not_fit_end_the_mending_and_the_page_stays(daemon: Daemon, engine: Script) -> None:
    engine.mends = [change("never there", "x")] * 2
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    view = tried(daemon, space, 1, no("figures"))
    assert (step(view), view["version"]["n"], view["state"]) == ("done", 1, "in_use")
    assert [f["ok"] for f in view["version"]["found"] if f["check"] == "figures"] == ["no"]


# --- a first draft that does not open ----------------------------------------------------------------------


def test_a_first_draft_that_does_not_open_is_mended_before_anybody_sees_it(
    daemon: Daemon, engine: Script
) -> None:
    space = signed(daemon)
    view = run.checked(daemon, space, 1, {"first": [no("throws", "x is not defined")], "seconds": 1.0})
    assert view["run"]["n"] == 2 and "ready" not in view["run"]
    assert opens(daemon, space, 2)["run"].get("ready") is None  # still to be weighed against the first
    view = tried(daemon, space, 2)
    assert view["run"]["ready"] == 2


def test_a_page_that_never_opens_is_not_shown_and_trying_again_writes_it_anew(
    daemon: Daemon, engine: Script
) -> None:
    engine.mends = [change("'One'", "'Two'"), change("'One'", "'Three'")]
    engine.pages = [page(), page(FIRST.replace("One", "Anew"))]
    space = signed(daemon)
    for n in (1, 2, 3):
        view = run.checked(daemon, space, n, {"first": [no("throws")], "seconds": 1.0})
    assert (step(view), view["reason_code"]["code"]) == ("failed", "pages.run.broken")
    assert "version" not in view and versions.every(daemon, space) == []
    view = run.write(daemon, space)
    assert (step(view), view["run"]["n"]) == ("trying", 4)
    assert "Anew" in versions.html(daemon, space, 4)
    assert engine.asked.count("scene") == 1  # what was drawn is drawn


def test_a_window_that_cannot_try_it_says_so_and_never_calls_it_checked(
    daemon: Daemon, engine: Script
) -> None:
    space = signed(daemon)
    for _ in range(run.TRIES):
        view = run.checked(
            daemon, space, 1, {"first": [{"check": "opens", "ok": "not_tried"}], "seconds": 1.0}
        )
    assert view["reason_code"]["code"] == "pages.run.untried" and "ready" not in view["run"]
    assert step(run.write(daemon, space)) == "trying" and engine.asked.count("page") == 1


# --- an answer that is no page, an engine that fails ------------------------------------------------------


def test_an_answer_without_a_page_ends_in_plain_words_and_goes_on_when_asked(
    daemon: Daemon, engine: Script
) -> None:
    engine.pages = ["I would rather talk.", "Still no page.", page()]
    space = signed(daemon)
    view = store.view(daemon, space)
    assert (view["state"], step(view), view["reason_code"]["code"]) == ("plain", "failed", "pages.run.engine")
    assert versions.every(daemon, space) == [] and view["cost_usd"] == pytest.approx(0.08)
    assert run.write(daemon, space)["run"]["n"] == 1


def test_a_scene_that_fails_keeps_nobody_waiting(daemon: Daemon, engine: Script) -> None:
    def fails(part: str) -> None:
        if part == "scene":
            raise EngineError("The limit is reached.")

    engine.before = fails
    space = signed(daemon)
    view = opens(daemon, space, 1)
    assert view["run"]["ready"] == 1 and "reason_code" not in view
    assert "drawn" not in run.use(daemon, space, 1)["version"]


def test_a_fault_of_ours_is_said_and_the_page_that_is_shown_stays(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)

    def fails(_part: str) -> None:
        raise RuntimeError("ours")

    engine.before = fails
    view = tried(daemon, space, 1, no("figures"))
    assert (view["reason_code"]["code"], view["version"]["n"]) == ("pages.run.failed", 1)


# --- away in the middle: Stop, a restart, a window that goes away -----------------------------------------


@pytest.fixture
def threads(engine: Script, monkeypatch: pytest.MonkeyPatch) -> Script:
    monkeypatch.setattr(run, "RUNNER", run._thread)
    return engine


def ended(daemon: Daemon) -> None:
    for live in [x for (at, _, _), x in list(run._live.items()) if at == id(daemon.store)]:
        assert live.thread is not None
        live.thread.join(10)
        assert not live.thread.is_alive()


def held(engine: Script, part: str) -> tuple[threading.Event, threading.Event]:
    asked, go = threading.Event(), threading.Event()

    def wait(now: str) -> None:
        if now == part and not go.is_set():
            asked.set()
            assert go.wait(10)

    engine.before = wait
    return asked, go


def until(daemon: Daemon, engine: Script, part: str) -> tuple[str, threading.Event]:
    """A project whose run stands in the middle of `part`."""
    asked, go = held(engine, part)
    space = signed(daemon)
    if part == "mend":
        ended(daemon)
        opens(daemon, space, 1)
        run.use(daemon, space, 1)
        tried(daemon, space, 1, no("figures"))
    assert asked.wait(10)
    return space, go


@pytest.mark.parametrize("part", ["page", "scene", "theme", "mend"])
def test_stop_in_the_middle_of_a_step_writes_nothing_and_it_goes_on_from_there(
    daemon: Daemon, threads: Script, part: str
) -> None:
    threads.pages, threads.mends = [page()] * 2, [change("'One'", "'Two'")] * 2
    space, go = until(daemon, threads, part)
    if part in ("scene", "theme"):
        other = "theme" if part == "scene" else "scene"  # it is drawn beside this one, and has ended as well
        while (body := runs.get(daemon.store, space).body)["phase"] != "trying" or body[other] is None:  # type: ignore[union-attr]
            clock.awake_s()
    before = [v["n"] for v in versions.every(daemon, space)]
    view = run.stop(daemon, space)
    assert step(view) == "stopped" and view["state"] == ("in_use" if part == "mend" else "plain")
    go.set()
    ended(daemon)
    assert [v["n"] for v in versions.every(daemon, space)] == before
    asked = list(threads.asked)
    run.write(daemon, space)
    ended(daemon)
    again = threads.asked[len(asked) :]
    assert again == [part] or (part == "page" and set(again) <= {"page", "scene", "theme"})
    assert step(store.view(daemon, space)) == "trying"


@pytest.mark.parametrize("part", ["page", "scene", "theme", "mend"])
def test_after_a_restart_only_the_step_that_did_not_end_is_done_again(
    daemon: Daemon, threads: Script, part: str
) -> None:
    threads.pages, threads.mends = [page()] * 2, [change("'One'", "'Two'")] * 2
    space, go = until(daemon, threads, part)
    threading.Timer(0.05, go.set).start()
    run.shutdown(daemon)
    assert runs.get(daemon.store, space).state == "running"  # type: ignore[union-attr]
    asked = threads.asked.count(part)
    [one] = run.at_work(daemon)["runs"]
    ended(daemon)
    assert one["space_id"] == space and one["shown"] == (1 if part == "mend" else 0)
    assert threads.asked.count(part) == asked + 1
    assert step(store.view(daemon, space)) == "trying"


def test_a_window_that_went_away_is_told_the_same_again_and_nothing_is_asked_twice(
    daemon: Daemon, engine: Script, monkeypatch: pytest.MonkeyPatch
) -> None:
    space = signed(daemon)
    asked = list(engine.asked)
    [one] = run.at_work(daemon)["runs"]
    assert (one["run"]["step"], one["run"]["n"], one["run"]["first"]) == ("trying", 1, True)
    on(monkeypatch, "2027-01-12")
    view = store.view(daemon, space)
    assert view["run"]["waits"] is True and "minutes" not in view["run"]
    opens(daemon, space, 1)
    [one] = run.at_work(daemon)["runs"]
    assert one["run"]["ready"] == 1 and engine.asked == asked


def test_a_second_press_while_it_is_written_begins_nothing(daemon: Daemon, threads: Script) -> None:
    space, go = until(daemon, threads, "page")
    for _ in range(3):
        assert step(run.write(daemon, space)) == "writing"
        run.write(daemon, space, anew=True)
    go.set()
    ended(daemon)
    assert threads.asked.count("page") == 1 and threads.asked.count("scene") == 1


def test_a_project_erased_while_she_writes_gets_nothing(daemon: Daemon, threads: Script) -> None:
    space, go = until(daemon, threads, "page")
    daemon.spaces.erase(space)
    go.set()
    ended(daemon)
    for table in ("pages", "page_runs"):
        assert daemon.store.query(f"SELECT 1 FROM {table} WHERE space_id = ?", (space,)) == []


# --- what the person did meanwhile ------------------------------------------------------------------------


def test_nothing_takes_the_place_of_a_page_the_person_went_back_to(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    other = versions.add(daemon, space, "<p>Theirs</p>", PROMISE, by="person", asked="Smaller")["n"]
    view = run.use(daemon, space, other)
    assert step(view) == "done" and "ready" not in view["run"]
    assert tried(daemon, space, 1, no("figures"))["version"]["n"] == other
    assert engine.asked.count("mend") == 0


def test_taking_the_mended_page_back_ends_the_run_and_what_it_spends(daemon: Daemon, engine: Script) -> None:
    engine.mends = [change("'One'", "'Two'")]
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1, no("figures"), no("cut"))
    opens(daemon, space, 2)
    engine.before = lambda _part: (run.use(daemon, space, 2), undo())[-1]  # while she mends once more

    def undo() -> None:
        run.undo(daemon, space, store.view(daemon, space)["run"]["line"])

    view = tried(daemon, space, 2, *yes("figures"), no("cut"))
    assert step(view) == "done" and view["version"]["by"] == "back" and "ready" not in view["run"]
    assert [v["n"] for v in versions.every(daemon, space)] == [3, 2, 1]


def test_a_page_written_anew_is_gone_through_before_it_is_offered(daemon: Daemon, engine: Script) -> None:
    engine.pages = [page(), page(FIRST.replace("One", "Anew"))]
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1)
    assert "run" in run.write(daemon, space) and engine.asked.count("page") == 1  # there is one
    view = run.write(daemon, space, anew=True)
    assert (view["version"]["n"], view["run"]["n"]) == (1, 2)
    assert "ready" not in opens(daemon, space, 2)["run"]
    assert tried(daemon, space, 2)["run"]["ready"] == 2
    assert run.use(daemon, space, 2)["version"]["drawn"] is True and engine.asked.count("scene") == 1


def test_the_minutes_left_come_from_what_it_took_here(daemon: Daemon, engine: Script) -> None:
    space = signed(daemon)
    now = runs.get(daemon.store, space)
    assert now is not None and {"fill", "page"} <= set(now.body["took"])
    now.body.update(phase="writing", since=clock.now_iso(), took={"page": [600.0], "first": [30.0]})
    runs.put(daemon.store, space, now)
    assert store.view(daemon, space)["run"]["minutes"] == 11
    now.body["since"] = "2027-01-01T00:00:00+00:00"
    runs.put(daemon.store, space, now)
    assert "minutes" not in store.view(daemon, space)["run"]


def test_the_routes_begin_stop_and_list_it(client: TestClient, daemon: Daemon, engine: Script) -> None:
    space = made(daemon)
    assert client.post("/pages/runs", json={}).json() == {"runs": []}
    assert client.post(f"/spaces/{space}/page/write", json={}).json()["run"]["step"] == "trying"
    [one] = client.post("/pages/runs", json={}).json()["runs"]
    assert (one["space_id"], one["language"], one["shown"]) == (space, "en", 0)
    first = {"first": yes("opens"), "seconds": 1.0}
    assert client.post(f"/spaces/{space}/page/versions/1/checked", json=first).json()["run"]["ready"] == 1
    assert client.post(f"/spaces/{space}/page/stop", json={}).json()["run"]["step"] == "stopped"


# --- a look of its own ------------------------------------------------------------------------------------


def worn(daemon: Daemon, space: str, n: int) -> str:
    return versions.version(daemon, space, n).get("theme", {}).get("name", "")  # type: ignore[no-any-return, union-attr]


def test_the_look_is_chosen_beside_the_page_and_a_page_that_is_shown_takes_it(
    daemon: Daemon, threads: Script
) -> None:
    space, go = until(daemon, threads, "theme")
    while runs.get(daemon.store, space).body["phase"] != "trying":  # type: ignore[union-attr]
        clock.awake_s()
    opens(daemon, space, 1)
    assert "theme" not in run.use(daemon, space, 1)["version"]  # it waits for no look
    go.set()
    ended(daemon)
    view = store.view(daemon, space)
    assert (view["version"]["n"], view["version"]["theme"]["name"]) == (1, "Record label")
    threads.mends = [change("'One'", "'Two'")]
    tried(daemon, space, 1, no("figures"))
    ended(daemon)
    assert worn(daemon, space, 2) == "Record label" and threads.asked.count("theme") == 1


def test_a_look_that_cannot_be_worn_goes_back_once_and_costs_no_page(daemon: Daemon, engine: Script) -> None:
    pale = {**LABEL, "day": {**LABEL["day"], "ground": "#202020"}}
    alike = {**LABEL, "night": {**LABEL["night"], "waits": "#ff8a59"}}
    engine.looks = [pale, alike]
    space = signed(daemon)
    assert "day.ground: too dark for the day" in engine.sent[2][1]
    view = opens(daemon, space, 1)
    assert view["run"]["ready"] == 1 and "reason_code" not in view and worn(daemon, space, 1) == ""
    engine.looks, engine.pages, engine.asked = [alike, LABEL], [page()], []
    other = signed(daemon)
    assert worn(daemon, other, 1) == "Record label" and engine.asked.count("theme") == 2

    def fails(part: str) -> None:
        if part == "theme":
            raise EngineError("The limit is reached.")

    engine.before, engine.pages = fails, [page()]
    assert opens(daemon, signed(daemon), 1)["run"]["ready"] == 1


def test_a_page_written_anew_keeps_the_look_and_one_without_any_gets_one(
    daemon: Daemon, engine: Script
) -> None:
    for before, after, asked in ((None, "Record label", 1), (LABEL, "Record label", 0), ({}, "", 0)):
        engine.pages, engine.asked, space = [page()], [], made(daemon)
        kept: Any = {**before, "rules": 1} if before else before
        versions.add(daemon, space, FIRST, PROMISE, by="athena", asked="", theme=kept)
        versions.use(daemon, space, 1)
        run.write(daemon, space, anew=True)
        assert (worn(daemon, space, 2), engine.asked.count("theme")) == (after, asked), before


def test_she_is_told_what_the_other_projects_wear_and_never_whose_it_is(
    daemon: Daemon, engine: Script
) -> None:
    signed(daemon)
    assert "Their other projects wear" not in engine.sent[engine.asked.index("theme")][1]
    first = made(daemon)
    versions.add(daemon, first, FIRST, PROMISE, by="athena", asked="", theme=write.worn(LABEL))
    versions.use(daemon, first, 1)
    engine.pages, engine.asked, engine.sent = [page()], [], []
    signed(daemon)
    said = engine.sent[engine.asked.index("theme")][1]
    assert f"accent {LABEL['day']['accent']} by day" in said
    assert "faces Archivo, Archivo, IBM Plex Mono" in said
    assert "Record label" not in said


def test_switched_off_no_look_is_chosen_and_a_later_wish_brings_none(daemon: Daemon, engine: Script) -> None:
    Params(daemon.settings).set("page_own_look", False)
    space = signed(daemon)
    opens(daemon, space, 1)
    run.use(daemon, space, 1)
    tried(daemon, space, 1)
    Params(daemon.settings).set("page_own_look", True)
    wish.begin(daemon, space, wish.Changed(FIRST, PROMISE, 1), "The week above the list", 0)
    run.wished(daemon, space)
    assert "theme" not in engine.asked and worn(daemon, space, 2) == ""
