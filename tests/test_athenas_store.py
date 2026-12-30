"""Her place on this computer (ADR 0192): she appears by one rename, goes aside until Athena closes, and
whenever everything stops, one whole version of her is there or none."""

from __future__ import annotations

import contextlib
import json
import os
import time
import typing
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.athenas import store as store_mod
from athena.athenas.shelf import BUILT_IN
from athena.athenas.store import Store
from athena.contracts import AthenaShelf, BuiltInForm
from athena.errors import ApiError
from athenas_kit import (
    ID,
    OTHER_ID,
    Net,
    about,
    film,
    install,
    left,
    packed,
    shelf,
    signed,
    webp,
)
from settings_kit import heard
from shape_kit import conforms


def _own(shown: AthenaShelf) -> list[str]:
    return [c["name"] for c in shown["athenas"] if c["trust"] != "built_in"]


def _why(work: Callable[[], Any]) -> str:
    with pytest.raises(ApiError) as no:
        work()
    assert no.value.code is not None
    return no.value.code["code"].removeprefix("athenas.")


# --- coming ----------------------------------------------------------------------------------------------


def test_the_built_in_stand_first_and_the_newest_last(disk: Daemon) -> None:
    on = shelf(disk)
    assert [c["id"] for c in on.all()["athenas"]] == list(typing.get_args(BuiltInForm)) == list(BUILT_IN)
    install(on, packed(about(id=OTHER_ID, name="First")))
    install(on, packed(about(name="Second")))
    install(on, packed(about(id=OTHER_ID, name="First again")))  # a new version keeps her place
    shown = on.all()
    assert _own(shown) == ["First again", "Second"]
    conforms(shown, AthenaShelf)


def test_what_lies_there_is_what_we_wrote(disk: Daemon, tmp_path: Path) -> None:
    install(shelf(disk), packed(about(name="Ves\u202eper")))
    held = left(tmp_path / "data")
    assert set(held) == {f"{ID}/manifest.json", f"{ID}/look.webp", f"{ID}/kept.json"}
    assert json.loads(held[f"{ID}/manifest.json"])["name"] == "Vesper"
    kept = json.loads(held[f"{ID}/kept.json"])
    assert kept["came"] == "file" and "space_id" not in kept


def test_nothing_is_installed_before_the_yes(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    seen = heard(disk)
    offer = on.open(packed())
    assert not left(tmp_path / "data") and not _own(on.all()) and not seen
    assert "here" not in offer and "replaces" not in offer
    card = on.take(offer["offer"])
    assert card == on.card(ID) and seen == [{"type": "athenas_changed"}]
    assert _why(lambda: on.take(offer["offer"])) == "offer_gone"


def test_the_bytes_that_were_checked_are_installed(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    raw = bytearray(packed())
    offer = on.open(bytes(raw))
    raw[:] = b"something else"
    on.take(offer["offer"])
    assert left(tmp_path / "data")[f"{ID}/look.webp"] == webp()


def test_an_offer_says_whether_she_is_here(disk: Daemon) -> None:
    on = shelf(disk)
    install(on)
    seen = heard(disk)
    same, other = on.open(packed()), on.open(packed(about(line="Another line.")))
    assert same.get("here") is True and "replaces" not in same
    assert other.get("replaces") is True and "here" not in other
    assert on.take(same["offer"])["digest"] == same["card"].get("digest") and not seen  # nothing changed
    assert on.take(other["offer"]).get("line") == "Another line."


def test_only_a_few_offers_wait_and_the_oldest_makes_room(disk: Daemon) -> None:
    on = shelf(disk)
    offers = [on.open(packed(about(name=f"N{i}")))["offer"] for i in range(9)]
    assert _why(lambda: on.take(offers[0])) == "offer_gone"
    assert on.take(offers[1])["name"] == "N1"


def test_large_offers_make_room_by_their_size(disk: Daemon, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("athena.athenas.offers.BYTES_MAX", 12_000)
    on = shelf(disk)
    first, second, third = (on.open(packed(about(name=n)))["offer"] for n in ("a", "b", "c"))
    assert _why(lambda: on.take(first)) == "offer_gone"
    assert on.take(second) and on.take(third)


def test_one_made_here_is_not_overwritten_by_a_file(disk: Daemon) -> None:
    from athena.athenas import package

    on = shelf(disk)
    space = disk.spaces.create({"name": "Vesper"})["id"]
    mine = package.read(packed())
    card = on.keep(mine, space)
    assert card["came"] == "made_here" and card["space_id"] == space
    other = packed(about(line="Not hers."))
    assert _why(lambda: on.open(other)) == "yours"
    assert on.open(package.write(mine)).get("here") is True  # her own file, come back
    assert on.keep(package.changed(mine, line="Mine."), space)["line"] == "Mine."
    on.remove(ID)
    offer = on.open(other)["offer"]
    on.restore(ID)
    assert _why(lambda: on.take(offer)) == "yours"  # asked again when it is taken


def test_the_project_she_was_made_in_is_named_only_while_there_is_one(disk: Daemon, tmp_path: Path) -> None:
    from athena.athenas import package

    on = shelf(disk)
    on.keep(package.read(packed()), "spc_gone")
    assert "space_id" not in on.card(ID)
    raw, _ = on.package(ID)
    assert b"spc_gone" not in raw and b"kept" not in raw


# --- nothing half ----------------------------------------------------------------------------------------


class Ended(BaseException):
    """The computer went off here."""


#: Everything that touches the disk while one comes or goes.
STEPS = ("_write", "_move", "_drop", "mkdir")


def _end_at(patch: pytest.MonkeyPatch, step: int, *, after: bool, kind: type[BaseException]) -> list[str]:
    """The `step`th of them never happens, or happens and nothing after it does."""
    did: list[str] = []

    def once(name: str, real: Callable[..., Any]) -> Callable[..., Any]:
        def doing(*args: Any, **kwargs: Any) -> Any:
            if len(did) > step and kind is Ended:
                raise kind("nothing happens any more")
            did.append(name)
            if len(did) - 1 == step:
                if after:
                    real(*args, **kwargs)
                elif name == "_write":  # half of the file is there
                    Path(args[0]).write_bytes(args[1][: len(args[1]) // 2])
                raise kind(name)
            return real(*args, **kwargs)

        return doing

    patch.setattr(store_mod, "_write", once("_write", store_mod._write))
    patch.setattr(store_mod, "_move", once("_move", store_mod._move))
    patch.setattr(Store, "_drop", once("_drop", Store._drop))
    patch.setattr(Path, "mkdir", once("mkdir", Path.mkdir))
    return did


def _taking(on: Any, raw: bytes) -> Callable[[], Any]:
    offer = on.open(raw)["offer"]
    return lambda: on.take(offer)


NEW = signed({"name": "New"})
OLD = signed({"name": "Old"})
#: What is done, what was there before, and what may be there after an end in the middle.
ENDS: dict[str, tuple[list[bytes], Callable[[Any], Callable[[], Any]], list[list[str]]]] = {
    "coming": ([], lambda on: _taking(on, NEW), [[], ["New"]]),
    "in place of another version": ([OLD], lambda on: _taking(on, NEW), [["Old"], ["New"]]),
    "going": ([OLD], lambda on: lambda: on.remove(ID), [["Old"], []]),
    "a film": ([OLD], lambda on: lambda: on.film(ID, "night", film()), [["Old"]]),
}


@pytest.mark.parametrize("after", [False, True], ids=["before", "after"])
@pytest.mark.parametrize("what", ENDS)
def test_an_end_at_any_step_leaves_one_whole_version_or_none(tmp_path: Path, what: str, after: bool) -> None:
    """Every step in turn: the end comes there, Athena starts again, and all is as before or as after."""
    here, begin, may = ENDS[what]
    step, reached, outcomes = 0, True, set()
    while reached:
        data = tmp_path / f"{step}"
        daemon = Daemon.open(data)
        try:
            on = shelf(daemon)
            for raw in here:
                install(on, raw)
            work = begin(on)
            with pytest.MonkeyPatch.context() as patch:
                did = _end_at(patch, step, after=after, kind=Ended)
                with contextlib.suppress(Ended):
                    work()
                reached = len(did) > step
            again = shelf(daemon)  # as after a start
            shown = again.all()
            assert _own(shown) in may, (what, step)
            outcomes.add(tuple(_own(shown)))
            assert not any("broken" in c for c in shown["athenas"]) and not shown["removed"]
            whole = {f"{ID}/{n}" for n in ("manifest.json", "look.webp", "kept.json", "signature.json")}
            whole |= {f"{ID}/being.js", f"{ID}/data/one.js"}
            files = {f for f in left(data) if "film" not in f}
            assert files == (whole if _own(shown) else set()), (what, step)
            for name in ("film-night.webp",):
                assert left(data).get(f"{ID}/{name}", film()) == film(), (what, step)
        finally:
            daemon.store.close()
        step += 1
    assert step > 2 and outcomes == {tuple(m) for m in may}, (what, step)  # the steps were really walked


@pytest.mark.parametrize("what", ["coming", "in place of another version"])
def test_a_disk_that_fails_leaves_what_was_there_and_says_so(tmp_path: Path, what: str) -> None:
    (here, begin, may), dropping, failed = ENDS[what], Store._drop, 0
    for step in range(18):
        data = tmp_path / f"{step}"
        daemon = Daemon.open(data)
        try:
            on = shelf(daemon)
            for raw in here:
                install(on, raw)
            work = begin(on)
            with pytest.MonkeyPatch.context() as patch:
                _end_at(patch, step, after=False, kind=OSError)
                patch.setattr(Store, "_drop", dropping)  # it swallows what fails in it
                try:
                    work()
                except ApiError as e:
                    assert e.code == {"code": "athenas.not_kept", "values": {}}
                    assert _own(on.all()) == may[0]
                    failed += 1
                else:
                    assert _own(on.all()) == may[1]
            assert not any("broken" in c for c in on.all()["athenas"])
        finally:
            daemon.store.close()
    assert 10 <= failed < 18


def test_an_old_version_left_alone_goes_back_to_its_place(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on)
    root = tmp_path / "data" / "athenas"
    (root / "aside").mkdir(exist_ok=True)
    os.replace(root / ID, root / "aside" / f"was-{ID}-00000000")
    (root / "aside" / "new-x-0123456789ab-11111111").mkdir()
    (root / "aside" / "something").write_bytes(b"else")
    assert _own(shelf(disk).all()) == ["Vesper"]
    assert set(left(tmp_path / "data")) == {f"{ID}/manifest.json", f"{ID}/look.webp", f"{ID}/kept.json"}


# --- making a daemon stays cheap -------------------------------------------------------------------------


def test_a_shelf_touches_nothing_before_it_is_asked(
    disk: Daemon, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def never(*_: Any, **__: Any) -> Any:
        raise AssertionError("the disk was touched")

    for name in ("mkdir", "read_bytes", "is_dir", "exists", "iterdir", "stat"):
        monkeypatch.setattr(Path, name, never)
    monkeypatch.setattr(os, "scandir", never)
    on = shelf(disk)
    on.close()  # as when the start failed half way
    monkeypatch.undo()
    assert not (tmp_path / "data" / "athenas").exists()


@pytest.mark.parametrize("found", ["missing", "a file"])
def test_a_folder_nobody_can_use_leaves_the_built_in(disk: Daemon, tmp_path: Path, found: str) -> None:
    root = tmp_path / "data" / "athenas"
    if found == "a file":
        root.write_bytes(b"in the way")
    on = shelf(disk)
    assert len(on.all()["athenas"]) == len(BUILT_IN) and on.catalogue()["state"] == "shipped"
    if found == "a file":
        offer = on.open(packed())["offer"]
        assert _why(lambda: on.take(offer)) == "not_kept"
        assert on.open(packed())  # nothing broke by it
    on.close()


def test_without_a_data_folder_she_says_there_is_no_place(daemon: Daemon) -> None:
    on = shelf(daemon)
    assert len(on.all()["athenas"]) == len(BUILT_IN)
    assert _why(lambda: on.open(packed())) == "nowhere"
    assert _why(lambda: on.remove(ID)) == "none" and _why(lambda: on.restore(ID)) == "not_restored"
    on.close()


def test_closing_gives_up_at_once_when_somebody_is_busy(
    disk: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    import threading
    import time

    monkeypatch.setattr("athena.athenas.shelf._CLOSE_S", 0.05)
    on = shelf(disk)
    install(on)
    on.remove(ID)
    busy, done = threading.Event(), threading.Event()

    def hold() -> None:
        with on._lock:
            busy.set()
            done.wait(5)

    other = threading.Thread(target=hold)
    other.start()
    busy.wait(5)
    begun = time.monotonic()
    on.close()
    assert time.monotonic() - begun < 1
    done.set()
    other.join()


# --- going, and coming back ------------------------------------------------------------------------------


def test_one_taken_away_can_be_had_back_until_athena_closes(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on)
    on.film(ID, "night", film())
    before, card = left(tmp_path / "data"), on.card(ID)
    seen = heard(disk)
    shown = on.remove(ID)
    assert not _own(shown) and [c["id"] for c in shown["removed"]] == [ID]
    conforms(shown, AthenaShelf)
    assert _why(lambda: on.file(ID, "look.webp")) == "none"
    back = on.restore(ID)
    assert _own(back) == ["Vesper"] and not back["removed"] and seen == [{"type": "athenas_changed"}] * 2
    assert left(tmp_path / "data") == before and on.card(ID) == card  # her film too
    on.restore(ID)  # pressed twice
    on.remove(ID)
    on.close()
    assert not left(tmp_path / "data")
    assert _why(lambda: on.restore(ID)) == "not_restored"


def test_the_one_here_and_the_one_taken_away_change_places(disk: Daemon) -> None:
    on = shelf(disk)
    install(on, packed(about(name="Mine")))
    on.remove(ID)
    install(on, packed(about(name="Other")))
    assert _own(on.restore(ID)) == ["Mine"]
    assert [c["name"] for c in on.all()["removed"]] == ["Other"]
    assert _own(on.restore(ID)) == ["Other"]


@pytest.mark.parametrize("fails", [0, 1])
def test_when_she_cannot_come_back_all_stays_as_it_is(
    disk: Daemon, monkeypatch: pytest.MonkeyPatch, fails: int
) -> None:
    on = shelf(disk)
    install(on, packed(about(name="Mine")))
    on.remove(ID)
    install(on, packed(about(name="Other")))
    real, tried = store_mod._move, [0]

    def held(source: Path, target: Path) -> None:
        tried[0] += 1
        if tried[0] - 1 == fails:
            raise PermissionError("another program has it open")
        real(source, target)

    monkeypatch.setattr(store_mod, "_move", held)
    assert _why(lambda: on.restore(ID)) == "not_back"
    shown = on.all()
    assert _own(shown) == ["Other"] and [c["name"] for c in shown["removed"]] == ["Mine"]
    monkeypatch.undo()
    assert _own(on.restore(ID)) == ["Mine"]


@pytest.mark.parametrize("fails", ["taking away", "a film"])
def test_what_the_disk_refuses_is_said(disk: Daemon, monkeypatch: pytest.MonkeyPatch, fails: str) -> None:
    on = shelf(disk)
    install(on)

    def held(*_: Path) -> None:
        raise PermissionError("another program has it open")

    monkeypatch.setattr(store_mod, "_move", held)
    if fails == "a film":
        assert _why(lambda: on.film(ID, "night", film())) == "not_kept"
    else:
        assert _why(lambda: on.remove(ID)) == "not_removed"
    assert _own(on.all()) == ["Vesper"] and "films" not in on.card(ID) and not on.all()["removed"]


def test_one_taken_away_before_an_end_is_gone_at_the_next_start(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on)
    on.remove(ID)
    assert left(tmp_path / "data")
    assert not shelf(disk).all()["removed"] and not left(tmp_path / "data")


def test_one_of_the_built_in_stays(disk: Daemon) -> None:
    on = shelf(disk)
    assert _why(lambda: on.remove("flock")) == "built_in"
    for other in ("..", "x-0123456789ab/..", "aside", "catalogue", "x-ffffffffffff", ""):
        assert _why(lambda id=other: on.remove(id)) == "none"  # type: ignore[misc]


# --- her films -------------------------------------------------------------------------------------------


def test_a_film_is_kept_shown_and_never_travels(disk: Daemon) -> None:
    on = shelf(disk)
    install(on)
    digest = on.card(ID)["digest"]
    raw, _ = on.package(ID)
    assert "films" not in on.card(ID)
    on.film(ID, "day", film(2))
    card = on.film(ID, "night", film(1))
    assert card["films"] == ["night", "day"] and card["digest"] == digest
    assert on.film(ID, "night", film(3)) and on.file(ID, "film-night.webp") == (film(3), "image/webp")
    assert on.package(ID)[0] == raw
    assert _why(lambda: on.file(ID, "film-dusk.webp")) == "no_file"
    install(on, packed(about(line="In a new version.")))
    assert "films" not in on.card(ID)  # they showed the old one


def test_a_film_is_what_the_row_can_show(disk: Daemon) -> None:
    from athenas_kit import cover, png, points, riff

    on = shelf(disk)
    install(on)
    bad = {
        "a png": png(1728, 2112),
        "another size": webp(1728, 2111),
        "a moving one": riff(cover(1728, 2112, 2), points(1728, 2112)),
        "words": b"film",
        "nothing": b"",
    }
    for name, raw in bad.items():
        assert _why(lambda r=raw: on.film(ID, "night", r)) == "film.picture", name  # type: ignore[misc]
    assert _why(lambda: on.film(ID, "night", webp(1728, 2112, size=4_000_001))) == "film.big"
    assert _why(lambda: on.film(ID, "noon", film())) == "film.light"
    assert _why(lambda: on.film("flock", "night", film())) == "none"
    assert "films" not in on.card(ID)


def test_the_films_are_as_the_windows_row_has_them() -> None:
    from athena.athenas import films

    root = Path(__file__).resolve().parents[1]
    row = json.loads((root / "apps/desktop/src/lumen/meeting/films.json").read_text(encoding="utf-8"))
    assert (row["width"], row["height"], row["columns"], row["moments"]) == (
        films.WIDTH, films.HEIGHT, films.COLUMNS, films.MOMENTS,
    )  # fmt: skip


# --- what is on the disk is believed no more -------------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("manifest.json", b"{}"),
        ("manifest.json", None),
        ("look.webp", None),
        ("look.webp", webp(seed=5)),
        ("kept.json", b"{}"),
        ("kept.json", b"\xff\xfe"),
        ("kept.json", None),
        ("other.txt", b"hello"),
    ],
)
def test_a_folder_somebody_changed_is_broken_and_can_be_mended(
    disk: Daemon, tmp_path: Path, name: str, data: bytes | None
) -> None:
    on = shelf(disk)
    install(on)
    path = tmp_path / "data" / "athenas" / ID / name
    path.unlink(missing_ok=True)
    if data is not None:
        path.write_bytes(data)
        later = time.time() + 5  # nobody changes a file in the same tick of the clock it was written in
        os.utime(path, (later, later))
    for one in (on, shelf(disk)):
        card = one.card(ID)
        assert card["broken_code"]["code"] == "athenas.broken.changed" and "digest" not in card
        conforms(one.all(), AthenaShelf)
        assert _why(lambda o=one: o.film(ID, "night", film())) == "broken.changed"  # type: ignore[misc]
    offer = on.open(packed())
    assert offer.get("replaces") is True and "here" not in offer
    assert "broken" not in on.take(offer["offer"])
    assert _own(on.all()) == ["Vesper"]


def test_a_link_in_her_folder_is_no_file_of_hers(disk: Daemon, tmp_path: Path) -> None:
    on = shelf(disk)
    install(on)
    secret = tmp_path / "secret"
    secret.write_bytes(webp())
    path = tmp_path / "data" / "athenas" / ID / "look.webp"
    path.unlink()
    try:
        path.symlink_to(secret)
    except OSError:
        pytest.skip("this computer lets nobody make a link")
    assert on.card(ID)["broken_code"]["code"] == "athenas.broken.changed"


def test_a_folder_that_leads_elsewhere_is_none_of_hers(disk: Daemon, tmp_path: Path) -> None:
    """A junction on Windows, which nobody needs a right for; a link elsewhere."""
    on = shelf(disk)
    id = install(on, signed())
    here, there = tmp_path / "data" / "athenas" / id / "data", tmp_path / "there"
    here.rename(there)  # the same files, outside of her
    if os.name == "nt":
        import _winapi

        _winapi.CreateJunction(str(there), str(here))
    else:
        here.symlink_to(there)
    assert on.card(id)["broken_code"]["code"] == "athenas.broken.changed"
    on.remove(id)
    on.close()
    assert (there / "one.js").read_bytes()  # what it leads to is not deleted with her


def test_everything_here_works_without_a_network(disk: Daemon) -> None:
    net = Net()  # nobody answers
    on = shelf(disk, fetch=net.fetch, address="https://a.example/list.json")
    id = install(on)
    on.film(id, "night", film())
    assert on.file(id, "look.webp") and on.package(id) and on.all() and on.remove(id) and on.restore(id)
    disk.settings.set_look({"form": id})
    assert not net.asked  # and nothing of it asked
