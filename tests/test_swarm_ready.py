"""Packages installed once and copied for the rest (`athena.swarm.ready`)."""

from __future__ import annotations

import threading
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest

from athena.runs import box
from athena.swarm import ready
from runs_kit import until


class Shop:
    """Copies set up from one keeper, and how often something was really installed."""

    def __init__(self, data: Path) -> None:
        self.data, self.installs, self.stop = data, 0, threading.Event()
        (data / box.FOLDER).mkdir(parents=True)
        self.keeper = ready.Ready(data)

    def stand(self, copy: str, name: str = "one", before: Callable[[], None] = lambda: None) -> Path:
        root = self.data / box.FOLDER / copy
        root.mkdir(exist_ok=True)

        def install() -> None:
            before()
            self.installs += 1
            (root / "node_modules" / "a" / "b").mkdir(parents=True, exist_ok=True)
            (root / "node_modules" / "a" / "b" / "c.js").write_text("one", encoding="utf-8")
            (root / ".stamp").write_text("s", encoding="utf-8")

        self.keeper.stand(name, root, install, lambda: ["node_modules/", ".stamp"], self.stop)
        return root


@pytest.fixture
def shop(tmp_path: Path) -> Iterator[Shop]:
    made = Shop(tmp_path)
    yield made
    made.keeper.close()


def _whole(root: Path) -> bool:
    return (root / "node_modules/a/b/c.js").read_text(encoding="utf-8") == "one" and (
        root / ".stamp"
    ).is_file()


def test_the_second_gets_a_copy_and_another_commit_its_own(shop: Shop) -> None:
    assert _whole(shop.stand("01")) and _whole(shop.stand("02")) and shop.installs == 1
    assert _whole(shop.stand("03", "two")) and shop.installs == 2


def test_what_one_changes_the_next_does_not_see(shop: Shop) -> None:
    for copy in ("01", "02"):
        (shop.stand(copy) / "node_modules/a/b/c.js").write_text("bad", encoding="utf-8")
    assert _whole(shop.stand("03"))


def test_several_at_once_install_once(shop: Shop) -> None:
    busy = threading.Event()
    threads = [
        threading.Thread(target=shop.stand, args=(f"{n:02}", "one", lambda: busy.wait(0.5)))
        for n in range(1, 5)
    ]
    for one in threads:
        one.start()
    for one in threads:
        one.join(30)
    assert shop.installs == 1 and all(_whole(shop.data / box.FOLDER / f"{n:02}") for n in range(1, 5))


def test_an_install_that_fails_leaves_the_turn_to_the_next(shop: Shop) -> None:
    def breaks() -> None:
        raise RuntimeError

    with pytest.raises(RuntimeError):
        shop.stand("01", before=breaks)
    assert _whole(shop.stand("02")) and _whole(shop.stand("03")) and shop.installs == 1


def test_a_copy_that_does_not_come_is_installed(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    shop.stand("01")
    monkeypatch.setattr(ready, "_copy", lambda *_: False)
    assert _whole(shop.stand("02")) and shop.installs == 2


def test_what_was_only_half_kept_is_not_used(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    with monkeypatch.context() as broken:
        broken.setattr(ready, "_copy", lambda *_: False)
        shop.stand("01")
    assert not (shop.data / box.FOLDER / box.READY / "one").exists()
    assert _whole(shop.stand("02")) and shop.installs == 2


def test_a_stop_ends_the_wait(shop: Shop) -> None:
    began, go = threading.Event(), threading.Event()

    def holds() -> None:
        began.set()
        go.wait(20)

    first = threading.Thread(target=shop.stand, args=("01", "one", holds))
    first.start()
    began.wait(10)
    second = threading.Thread(target=shop.stand, args=("02",))
    second.start()
    shop.stop.set()
    second.join(10)
    assert not second.is_alive()
    go.set()
    first.join(10)
    assert shop.installs == 1


def test_it_goes_when_nobody_asked_for_a_while(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ready, "KEEP_S", 0.0)
    shop.stand("01")
    until(lambda: not (shop.data / box.FOLDER / box.READY / "one").exists())
    assert _whole(shop.stand("02")) and shop.installs == 2


def _ahead(shop: Shop, name: str = "one") -> int:
    return len(shop.keeper._kept[name].spares) if name in shop.keeper._kept else 0


def test_copies_stand_ready_and_each_is_used_once(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    shop.stand("01")
    until(lambda: _ahead(shop) == ready.SPARES)
    with monkeypatch.context() as now:
        now.setattr(ready, "_copy", lambda *_: pytest.fail("nobody has to wait for a copy"))
        now.setattr(shop.keeper, "_fill", lambda *_: None)
        for n in range(2, 2 + ready.SPARES):
            (shop.stand(f"{n:02}") / "node_modules/a/b/c.js").write_text("bad", encoding="utf-8")
    assert _ahead(shop) == 0 and shop.installs == 1
    assert _whole(shop.stand("09"))
    until(lambda: _ahead(shop) == ready.SPARES)
    held = shop.data / box.FOLDER / box.READY
    assert all(_whole(one) for one in held.iterdir()) and len(list(held.iterdir())) == 1 + ready.SPARES


def test_a_copy_ahead_that_cannot_be_moved_is_no_loss(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    shop.stand("01")
    until(lambda: _ahead(shop) == ready.SPARES)

    def held(*_: object) -> None:
        raise PermissionError

    monkeypatch.setattr(ready.os, "replace", held)
    assert _whole(shop.stand("02")) and shop.installs == 1


def test_none_is_made_ahead_on_a_full_disk(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ready, "ROOM", 1 << 60)
    shop.stand("01")
    until(lambda: not shop.keeper._kept["one"].filling)
    assert _whole(shop.stand("02")) and _ahead(shop) == 0


def test_what_was_made_ahead_goes_with_the_rest(shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    shop.stand("01")
    until(lambda: _ahead(shop) == ready.SPARES)
    monkeypatch.setattr(ready, "KEEP_S", 0.0)
    shop.keeper._tidy()
    until(lambda: not list((shop.data / box.FOLDER / box.READY).iterdir()))
