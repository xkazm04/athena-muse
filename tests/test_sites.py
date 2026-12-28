"""A project's sites (ADR 0014): the store and its erase, trust from sites alone, the look's decision
table, and the routes the overview uses."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from starlette.testclient import TestClient

from athena.app import Daemon
from athena.browser import sites
from athena.browser.sites import Seen, decide
from athena.contracts import AppEvent
from athena.engine import ToolCall
from athena.errors import ApiError
from athena.turn import dispatch, execute
from browser_kit import ORIGIN, FakeShell, trust

H = {"Authorization": "Bearer t"}


OTHER = "https://billing.sunbeam-club.example"


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[Daemon]:
    d = Daemon.open(tmp_path / "data")
    d.gate.set_executor(lambda card: execute(d, card))
    yield d
    d.store.close()


def heard(daemon: Daemon) -> list[AppEvent]:
    """Every app event published from here on."""
    got: list[AppEvent] = []
    original = daemon.events.publish

    def keep(event: AppEvent) -> None:
        got.append(event)
        original(event)

    daemon.events.publish = keep  # type: ignore[method-assign]
    return got


# --- the store -------------------------------------------------------------------------------------


def test_a_site_is_kept_once_per_project_with_what_needs_it_and_erased_with_it(
    daemon: Daemon,
) -> None:
    space = daemon.spaces.create({"name": "Club"})["id"]
    other = daemon.spaces.create({"name": "Elsewhere"})["id"]
    daemon.sites.add(space, ORIGIN, "The club", f"{ORIGIN}/account", "Club invoice check")
    daemon.sites.add(space, ORIGIN, "The club", f"{ORIGIN}/account", "Monthly report")
    daemon.sites.add(other, ORIGIN, "The club", f"{ORIGIN}/account", "Another")
    [site] = daemon.sites.list(space)
    assert site["access"] == "unknown" and "checked_at" not in site
    assert site["blocks"] == ["Club invoice check", "Monthly report"]
    looked, changed = daemon.sites.looked(space, ORIGIN, "signed_in", "fine")
    assert changed and looked["access"] == "signed_in" and looked["checked_at"]
    assert daemon.sites.looked(space, ORIGIN, "signed_in", "fine")[1] is False
    daemon.sites.add(space, ORIGIN, "The club", f"{ORIGIN}/account", "Monthly report")
    assert daemon.sites.get(space, ORIGIN)["access"] == "signed_in"  # added again, it keeps the look
    daemon.spaces.erase(space)
    assert daemon.sites.list(space) == [] and not daemon.sites.trusted(space, ORIGIN)
    assert daemon.sites.trusted(other, ORIGIN)


# --- trust -----------------------------------------------------------------------------------------


def test_trust_reads_sites_only_a_former_app_grants_nothing(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel", "apps": [ORIGIN]})["id"]
    with FakeShell(daemon.relay) as shell:
        opened = dispatch(daemon, space, ToolCall("c1", "page_open", {"url": f"{ORIGIN}/channel"}))
        assert opened.card is not None and "not one of this project's sites" in opened.card["label"]
        asked = dispatch(daemon, space, ToolCall("c2", "add_app", {"origin": "https://studio.example"}))
        assert asked.card is not None
        daemon.gate.resolve(asked.card["id"], "approve")
        assert "https://studio.example" in daemon.spaces.get(space)["apps"]
        again = dispatch(daemon, space, ToolCall("c3", "page_open", {"url": "https://studio.example/x"}))
        assert again.card is not None  # an app the person added describes the project; it opens nothing
        assert not any(c["hand"] == "open" for c in shell.calls)
        trust(daemon, space)
        assert dispatch(daemon, space, ToolCall("c4", "page_open", {"url": f"{ORIGIN}/channel"})).card is None


def test_a_hand_on_a_trusted_site_looks_first_and_a_signed_out_site_is_refused(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    daemon.sites.add(space, ORIGIN, "Fixture", f"{ORIGIN}/account", "A schedule")
    with FakeShell(daemon.relay) as shell:
        shell.pages[f"{ORIGIN}/account"] = {"final": f"{ORIGIN}/signin?next=/account", "password": True}
        refused = dispatch(daemon, space, ToolCall("c1", "page_open", {"url": f"{ORIGIN}/channel"}))
        assert (
            refused.card is None and "not signed in" in refused.result and "Sign in again" in refused.result
        )
        looked = [c for c in shell.calls if c["hand"] == "open"]
        assert [c["args"] for c in looked] == [{"url": f"{ORIGIN}/account", "hidden": True}]
        assert shell.tabs[1]["closed"] is True  # the look closes its hidden tab
        assert daemon.sites.get(space, ORIGIN)["access"] == "signed_out"


# --- the look --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("seen", "access", "words"),
    [
        (Seen(True, url=f"{ORIGIN}/account"), "signed_in", "opened without asking"),
        (
            Seen(True, url="https://accounts.example.com/login"),
            "signed_out",
            "sent her to accounts.example.com",
        ),
        (Seen(True, url=f"{ORIGIN}/signin?next=/account"), "signed_out", "sign-in page"),
        (Seen(True, url=f"{ORIGIN}/u/1/Auth/start"), "signed_out", "sign-in page"),
        (Seen(True, url=f"{ORIGIN}/home", password=True), "signed_out", "asked for a password"),
        (Seen(False, why="the page did not finish loading"), "unknown", "could not reach"),
        (Seen(True, url=f"{ORIGIN}/authors/mira"), "signed_in", "opened without asking"),
        (Seen(True, url="https://studio.sunbeam-club.example/home"), "signed_out", "a different site"),
    ],
)
def test_the_looks_decision_table(seen: Seen, access: str, words: str) -> None:
    got, reason = decide(ORIGIN, seen)
    assert got == access and words in reason


def test_a_look_with_no_browser_changes_nothing_and_a_fresh_look_is_not_repeated(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Channel"})["id"]
    daemon.sites.add(space, ORIGIN, "Fixture", f"{ORIGIN}/account", "A schedule")
    assert sites.check(daemon, space, ORIGIN, force=True)["access"] == "unknown"
    assert "checked_at" not in daemon.sites.get(space, ORIGIN)
    events = heard(daemon)
    with FakeShell(daemon.relay) as shell:
        assert sites.check(daemon, space, ORIGIN)["access"] == "signed_in"
        assert sites.check(daemon, space, ORIGIN)["access"] == "signed_in"
        assert len([c for c in shell.calls if c["hand"] == "open"]) == 1  # the second stood on the first
        shell.refuse["open"] = {"ok": False, "reason": "timeout", "output": "the page did not finish loading"}
        unreachable = sites.check(daemon, space, ORIGIN, force=True)
        assert unreachable["access"] == "unknown" and "could not reach" in unreachable.get("reason", "")
    assert [(e["type"], e["site"]["access"]) for e in events] == [("site", "signed_in"), ("site", "unknown")]


# --- the overview's routes -------------------------------------------------------------------------


def test_the_overview_lists_sites_looks_again_and_signs_in_again(client: TestClient, daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Club"})["id"]
    daemon.sites.add(space, ORIGIN, "Fixture", f"{ORIGIN}/account", "Club invoice check")
    listed = client.get(f"/spaces/{space}/sites", headers=H).json()["sites"]
    assert [s["access"] for s in listed] == ["unknown"]
    assert client.post(f"/spaces/{space}/sites/check", json={"origin": OTHER}, headers=H).status_code == 404
    with FakeShell(daemon.relay) as shell:
        shell.pages[f"{ORIGIN}/account"] = {"final": f"{ORIGIN}/signin", "password": True}
        lapsed = client.post(f"/spaces/{space}/sites/check", json={"origin": ORIGIN}, headers=H).json()
        assert lapsed["access"] == "signed_out"
        started = client.post(f"/spaces/{space}/sites/sign_in", json={"origin": ORIGIN}, headers=H).json()
        assert started["origin"] == ORIGIN and any(c["hand"] == "wheel" for c in shell.calls)
        shell.pages[f"{ORIGIN}/account"] = {"final": f"{ORIGIN}/account"}
        back = client.post(f"/spaces/{space}/sites/check", json={"origin": ORIGIN}, headers=H).json()
        assert back["access"] == "signed_in"
    assert client.get("/spaces/spc_000000000000/sites", headers=H).status_code == 404


def test_opening_the_overview_looks_again_only_at_stale_sites(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Club"})["id"]
    trust(daemon, space)
    daemon.sites.add(space, OTHER, "Club", f"{OTHER}/account", "Club invoice check")
    with FakeShell(daemon.relay) as shell:
        assert sites.refresh(daemon, space) == 1
        for _ in range(200):
            if daemon.sites.get(space, OTHER).get("checked_at"):
                break
            threading_wait()
        assert [c["args"]["url"] for c in shell.calls if c["hand"] == "open"] == [f"{OTHER}/account"]
    assert sites.refresh(daemon, space) == 0  # no browser, no look


def threading_wait() -> None:
    import threading

    threading.Event().wait(0.01)


def test_sign_in_needs_her_browser(daemon: Daemon) -> None:
    space = daemon.spaces.create({"name": "Club"})["id"]
    trust(daemon, space)
    with pytest.raises(ApiError, match="not open"):
        sites.sign_in(daemon, space, ORIGIN)
