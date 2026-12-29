"""The catalogue (ADR 0192): read when the person opens it and never otherwise, believed only as far as it
is signed, and each fault of it leading where the head of `athenas/catalogue.py` says."""

from __future__ import annotations

import contextlib
import io
import json
import logging
import os
import urllib.error
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from athena.app import Daemon
from athena.athenas import catalogue as catalogue_mod
from athena.athenas import listing, package, trust
from athena.athenas.shelf import Shelf
from athena.contracts import AthenaOffer
from athena.contracts import Catalogue as CatalogueView
from athena.errors import ApiError
from athenas_kit import (
    ID,
    KEY,
    OTHER_ID,
    OTHER_KEY,
    PUBLIC,
    Net,
    about,
    client_of,
    install,
    left,
    packed,
    shelf,
    signed,
    webp,
)
from settings_kit import heard
from shape_kit import conforms

ADDRESS = "https://a.example/athenas/list.json"
BESIDE = "https://a.example/athenas/"


class Shop:
    """A catalogue at an address, with what a test puts on it."""

    def __init__(self) -> None:
        self.net = Net()
        self.entries: list[dict[str, Any]] = []

    def put(self, raw: bytes, *, promise: bytes | None = None) -> str:
        """Lays a package out; `promise` is another one the list describes in its place."""
        one = package.read(promise or raw, pinned=[PUBLIC])
        path, picture = f"packages/{one.id}.zip", f"pictures/{one.id}.webp"
        self.entries.append(listing.entry(one, promise or raw, path, picture))
        self.net.bodies |= {BESIDE + path: raw, BESIDE + picture: one.files["look.webp"]}
        return one.id

    def publish(self, number: int, *withdrawn: str, key: Any = KEY) -> bytes:
        raw = listing.written(number, self.entries, withdrawn, key)
        self.net.bodies[ADDRESS] = raw
        return raw

    def shelf(self, daemon: Daemon, **own: Any) -> Shelf:
        return shelf(daemon, **{"address": ADDRESS, "fetch": self.net.fetch, **own})


@pytest.fixture
def shop() -> Shop:
    return Shop()


def _names(shown: CatalogueView) -> list[str]:
    return [e["card"]["name"] for e in shown["entries"]]


def _why(work: Callable[[], Any]) -> str:
    with pytest.raises(ApiError) as no:
        work()
    assert no.value.code is not None
    return no.value.code["code"].removeprefix("athenas.")


# --- before it is open ----------------------------------------------------------------------------------


def test_the_list_in_the_app_is_there_and_nobody_is_asked(daemon: Daemon) -> None:
    assert catalogue_mod.ADDRESS == "" or catalogue_mod.ADDRESS.startswith("https://")
    net = Net()
    shown = shelf(daemon, fetch=net.fetch).catalogue()
    assert shown == {"state": "shipped", "entries": []} and not net.asked
    listing.read((catalogue_mod.SHIPPED / "list.json").read_bytes(), None)


def test_what_comes_with_the_app_is_taken_from_its_folder(disk: Daemon, tmp_path: Path) -> None:
    raw, folder, net = packed(), tmp_path / "shipped", Net()
    one = package.read(raw)
    entry = listing.entry(one, raw, "packages/vesper.zip", "vesper.webp")
    (folder / "packages").mkdir(parents=True)
    (folder / "packages" / "vesper.zip").write_bytes(raw)
    (folder / "vesper.webp").write_bytes(webp())
    (folder / "list.json").write_bytes(listing.written(0, [entry]))
    on = shelf(disk, shipped=folder, fetch=net.fetch)
    shown = on.catalogue()
    conforms(shown, CatalogueView)
    assert shown["state"] == "shipped" and _names(shown) == ["Vesper"] and "here" not in shown["entries"][0]
    assert on.catalogue_picture(ID) == (webp(), "image/webp")
    offer = on.catalogue_offer(ID)
    conforms(offer, AthenaOffer)
    assert on.take(offer["offer"])["came"] == "catalogue"
    assert on.catalogue()["entries"][0].get("here") is True and not net.asked
    (folder / "packages" / "vesper.zip").write_bytes(raw + b" ")
    assert _why(lambda: on.catalogue_offer(ID)) == "catalogue.differs"


# --- read from its address ------------------------------------------------------------------------------


def test_only_opening_it_asks_and_only_for_the_list(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(disk)
    on.all()
    install(on, packed(about(id=OTHER_ID)))
    assert not shop.net.asked
    shown = on.catalogue()
    conforms(shown, CatalogueView)
    assert shown["state"] == "fresh" and _names(shown) == ["Vesper"] and shown["read"].endswith("Z")
    assert shop.net.asked == [ADDRESS]
    on.catalogue_picture(ID)
    assert shop.net.asked == [ADDRESS, BESIDE + f"pictures/{ID}.webp"]
    offer = on.catalogue_offer(ID)
    assert shop.net.asked[2:] == [BESIDE + f"packages/{ID}.zip"] and offer["card"]["came"] == "catalogue"
    on.take(offer["offer"])
    assert len(shop.net.asked) == 3


def test_an_entry_says_whether_she_is_here_and_whether_there_is_a_newer_one(disk: Daemon, shop: Shop) -> None:
    on = shop.shelf(disk)
    install(on)
    shop.put(packed())
    shop.publish(1)
    assert on.catalogue()["entries"][0] == {"card": _card_of(packed()), "here": True}
    shop.entries.clear()
    shop.put(packed(about(line="A better line.")))
    shop.publish(2)
    entry = on.catalogue()["entries"][0]
    assert entry.get("newer") is True and "here" not in entry
    on.remove(ID)
    on.keep(package.read(packed()), "spc_1")  # one's own is not an older version of anybody's
    assert "newer" not in on.catalogue()["entries"][0]


def _card_of(raw: bytes) -> Any:
    return package.card(package.read(raw), "catalogue")


def _bad_lists(shop: Shop) -> dict[str, tuple[bytes | Exception, str]]:
    good = shop.publish(5)
    said = json.loads(good)
    unsigned = listing.written(9, shop.entries, (), None)
    return {
        "nobody there": (OSError("no route"), "unreachable"),
        "an answer that is no": (urllib.error.HTTPError(ADDRESS, 404, "no", {}, None), "unreachable"),  # type: ignore[arg-type]
        "a login page": (b"<!doctype html><title>Sign in</title>", "damaged"),
        "nothing": (b"", "damaged"),
        "half of it": (good[:-90], "damaged"),
        "not signed": (unsigned, "damaged"),
        "signed by another key": (shop.publish(9, key=OTHER_KEY), "damaged"),
        "a number put up": (json.dumps({**said, "number": 9}).encode(), "damaged"),
        "a card changed": (good.replace(b"Vesper", b"Mallory"), "damaged"),
        "a list of a later kind": (json.dumps({**said, "format": "athena-catalogue/2"}).encode(), "damaged"),
        "a list without end": (b" " * (listing.BYTES_MAX + 1), "damaged"),
        "an older one": (listing.written(4, shop.entries, (), KEY), "older"),
        "the same number and other contents": (listing.written(5, [], (), KEY), "older"),
    }


@pytest.mark.parametrize("fault", range(13))
def test_a_list_that_does_not_hold_leaves_the_last_good_one(disk: Daemon, shop: Shop, fault: int) -> None:
    shop.put(packed())
    faults = _bad_lists(shop)
    assert len(faults) == 13
    name, (body, why) = list(faults.items())[fault]
    shop.publish(5)
    on = shop.shelf(disk)
    read = on.catalogue()["read"]
    shop.net.bodies[ADDRESS] = body
    for one in (on, shop.shelf(disk)):  # and after a start, from the disk
        shown = one.catalogue()
        conforms(shown, CatalogueView)
        assert shown["state"] == "offline" and _names(shown) == ["Vesper"], name
        assert shown["read"] == read and shown["why_code"]["code"] == f"athenas.catalogue.{why}", name
    shop.publish(6)
    assert on.catalogue()["state"] == "fresh"


def test_after_a_start_the_list_was_read_when_it_was(
    disk: Daemon, shop: Shop, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The file is written a moment later than the time that was shown, and a second may tick over between."""
    shop.publish(5)
    monkeypatch.setattr("athena.clock.now_iso", lambda: "2026-12-01T10:00:00Z")
    assert shop.shelf(disk).catalogue()["read"] == "2026-12-01T10:00:00Z"
    del shop.net.bodies[ADDRESS]
    shown = shop.shelf(disk).catalogue()
    assert shown["state"] == "offline" and shown["read"] == "2026-12-01T10:00:00Z"


def test_the_same_list_again_is_fresh(disk: Daemon, shop: Shop) -> None:
    shop.publish(5)
    on = shop.shelf(disk)
    assert [on.catalogue()["state"] for _ in range(2)] == ["fresh", "fresh"]


def test_offline_from_the_start_it_is_the_shipped_list_with_the_reason(disk: Daemon, shop: Shop) -> None:
    shown = shop.shelf(disk).catalogue()
    assert shown["state"] == "offline" and shown["entries"] == [] and "read" not in shown
    assert shown["why"] == "The catalogue cannot be reached just now."


def test_a_list_older_than_the_one_in_the_app_is_not_taken(disk: Daemon, shop: Shop, tmp_path: Path) -> None:
    (tmp_path / "shipped").mkdir()
    (tmp_path / "shipped" / "list.json").write_bytes(listing.written(7, [], [ID]))
    shop.put(packed())
    shop.publish(6)
    on = shop.shelf(disk, shipped=tmp_path / "shipped")
    assert on.catalogue()["why_code"]["code"] == "athenas.catalogue.older"
    assert _why(lambda: on.open(packed())) == "withdrawn"


def test_the_kept_list_is_believed_no_more_than_a_fresh_one(disk: Daemon, shop: Shop, tmp_path: Path) -> None:
    shop.put(packed())
    shop.publish(5)
    shop.shelf(disk).catalogue()
    kept = tmp_path / "data" / "athenas" / "catalogue" / "list.json"
    kept.write_bytes(kept.read_bytes().replace(b"Vesper", b"Mallory"))
    shop.net.bodies.clear()
    assert shop.shelf(disk).catalogue()["entries"] == []


def test_without_a_data_folder_the_list_is_there_until_the_end(daemon: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(daemon)
    assert _names(on.catalogue()) == ["Vesper"] and on.catalogue_picture(ID)[1] == "image/webp"
    assert _why(lambda: on.catalogue_offer(ID)) == "nowhere"


def test_only_https_is_asked(disk: Daemon) -> None:
    """The real way out, which refuses before it opens anything."""
    on = shelf(disk, address="http://a.example/list.json", fetch=catalogue_mod.fetch_https)
    assert on.catalogue()["why_code"]["code"] == "athenas.catalogue.unreachable"


def test_a_list_that_drips_is_given_up(disk: Daemon, shop: Shop, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(catalogue_mod, "WAIT_S", -1.0)
    shop.publish(1)
    assert shop.shelf(disk).catalogue()["why_code"]["code"] == "athenas.catalogue.unreachable"


def test_no_more_of_an_answer_is_read_than_was_promised(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()

    class Endless(io.RawIOBase):
        came = 0

        def read(self, size: int = -1) -> bytes:
            self.came += size
            assert self.came < 10_000_000, "it is read on and on"
            return b" " * size

    for ask, most in (
        (on.catalogue, listing.BYTES_MAX),
        (lambda: _why(lambda: on.catalogue_offer(ID)), 4096),
    ):
        endless = Endless()
        on._catalogue._fetch = lambda _url, reply=endless: contextlib.nullcontext(reply)  # type: ignore[assignment,misc]
        ask()
        assert endless.came <= most + 2 * 64 * 1024


# --- its entries ----------------------------------------------------------------------------------------


def test_an_entry_nobody_can_read_is_left_out_and_the_rest_stays(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    good = shop.entries[0]
    card, where = good["card"], good["package"]
    bad = [
        {**good, "card": {**card, "id": OTHER_ID, "matter": "marble"}},  # of a later app
        {**good, "card": {**card, "id": "x-../../../.."}},
        {**good, "card": {**card, "id": OTHER_ID, "script": "alert(1)"}},
        {**good, "card": {**card, "id": OTHER_ID, "name": "\u200b"}},
        {**good, "card": {**card, "id": OTHER_ID, "trust": "built_in"}},
        {**good, "card": {**card, "id": OTHER_ID, "digest": "0"}},
        {**good, "card": {**card, "id": OTHER_ID}, "package": {**where, "path": "../../secret.zip"}},
        {**good, "card": {**card, "id": OTHER_ID}, "package": {**where, "path": "https://b.example/a.zip"}},
        {**good, "card": {**card, "id": OTHER_ID}, "package": {**where, "path": "//b.example/a.zip"}},
        {**good, "card": {**card, "id": OTHER_ID}, "package": {**where, "bytes": 10**9}},
        {**good, "card": {**card, "id": OTHER_ID}, "picture": {**where, "sha256": 7}},
        {},
    ]
    shop.entries = [*bad, good, {**good, "card": {**card, "name": "The same id again"}}]
    shop.publish(1)
    assert _names(shop.shelf(disk).catalogue()) == ["Vesper"]


def test_a_name_in_the_list_is_cleaned_like_one_in_a_package(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.entries[0]["card"]["name"] = "Ves\u202eper" + "x" * 99
    shop.publish(1)
    assert _names(shop.shelf(disk).catalogue()) == ["Vesper" + "x" * 34]


@pytest.mark.parametrize(
    ("raw", "why"),
    [
        (packed(about(line="Another one.")), "catalogue.differs"),
        (packed()[:-1], "catalogue.differs"),
        (packed() + b" ", "catalogue.differs"),
        (b"", "catalogue.differs"),
        (OSError("gone"), "catalogue.fetch"),
    ],
    ids=["another", "short", "long", "nothing", "nobody there"],
)
def test_a_package_that_is_not_the_promised_one_is_refused(
    disk: Daemon, shop: Shop, tmp_path: Path, raw: bytes | Exception, why: str
) -> None:
    shop.put(packed())
    shop.publish(1)
    shop.net.bodies[f"{BESIDE}packages/{ID}.zip"] = raw
    on = shop.shelf(disk)
    on.catalogue()
    before = left(tmp_path / "data")
    assert _why(lambda: on.catalogue_offer(ID)) == why
    assert left(tmp_path / "data") == before


def test_a_card_that_describes_another_than_the_package_is_refused(disk: Daemon, shop: Shop) -> None:
    """The list keeps its word about the bytes, but what it shows is not what is in them."""
    shop.put(packed())
    other = package.read(packed(about(name="Mallory")))
    shop.entries[0]["card"] = {k: v for k, v in package.card(other, "catalogue").items() if k != "came"}
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    assert _why(lambda: on.catalogue_offer(ID)) == "catalogue.differs"


def test_the_list_lets_nothing_in_that_a_file_may_not_bring(disk: Daemon, shop: Shop) -> None:
    """A signed list does not sign a program: only the package's own signature does."""
    from athena.athenas import archive
    from athenas_kit import with_code

    raw = archive.write(with_code())
    good = packed()
    shop.put(good)
    path = f"packages/{ID}.zip"
    shop.entries[0]["package"] = {"path": path, "bytes": len(raw), "sha256": trust.sha256(raw)}
    shop.net.bodies[BESIDE + path] = raw
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    assert _why(lambda: on.catalogue_offer(ID)) == "refused.code"


def test_an_id_the_list_does_not_have_is_not_asked_for(disk: Daemon, shop: Shop) -> None:
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    for id in (ID, "../list", "flock"):
        assert _why(lambda i=id: on.catalogue_offer(i)) == "catalogue.none"  # type: ignore[misc]
        assert _why(lambda i=id: on.catalogue_picture(i)) == "catalogue.none"  # type: ignore[misc]
    assert shop.net.asked == [ADDRESS]


# --- pictures -------------------------------------------------------------------------------------------


def test_a_picture_is_fetched_once_and_then_here(disk: Daemon, shop: Shop, tmp_path: Path) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    for _ in range(2):
        assert on.catalogue_picture(ID) == (webp(), "image/webp")
    assert len(shop.net.asked) == 2
    kept = next((tmp_path / "data" / "athenas" / "catalogue" / "pictures").iterdir())
    kept.write_bytes(b"<script>")
    assert on.catalogue_picture(ID)[0] == webp() and len(shop.net.asked) == 3  # and mended
    shop.net.bodies.clear()
    assert shop.shelf(disk).catalogue()["state"] == "offline"
    assert shop.shelf(disk).catalogue_picture(ID)[0] == webp()


def test_a_picture_that_is_not_the_promised_one_is_not_shown(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    shop.net.bodies[f"{BESIDE}pictures/{ID}.webp"] = webp(seed=2)
    assert _why(lambda: on.catalogue_picture(ID)) == "catalogue.differs"


def test_what_is_promised_as_a_picture_has_to_be_one(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    page = b"<html>hello</html>"
    shop.entries[0]["picture"] |= {"bytes": len(page), "sha256": trust.sha256(page)}
    shop.net.bodies[f"{BESIDE}pictures/{ID}.webp"] = page
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    assert _why(lambda: on.catalogue_picture(ID)) == "catalogue.differs"


def test_the_pictures_kept_have_a_limit_and_the_longest_unused_goes(
    disk: Daemon, shop: Shop, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(catalogue_mod, "PICTURES_MAX", 8_000)  # two of them
    ids = [f"x-00000000000{i}" for i in range(3)]
    for i, id in enumerate(ids):
        shop.put(packed(about(id=id), webp(seed=i)))
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    folder = tmp_path / "data" / "athenas" / "catalogue" / "pictures"
    for n, id in enumerate(ids):
        on.catalogue_picture(id)
        for path in folder.iterdir():  # a clock that moves on between two looks
            if path.stat().st_mtime > 1e9:
                os.utime(path, (1000 + n, 1000 + n))
    names = {p.name for p in folder.iterdir()}
    assert names == {f"{trust.sha256(webp(seed=i))}.picture" for i in (1, 2)}


# --- withdrawn --------------------------------------------------------------------------------------------


def test_one_that_was_withdrawn_comes_in_no_more_by_any_way(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    on = shop.shelf(disk)
    on.catalogue()
    offer = on.catalogue_offer(ID)["offer"]
    shop.publish(2, ID)
    assert on.catalogue()["entries"] == []
    assert _why(lambda: on.take(offer)) == "withdrawn"  # offered before
    assert _why(lambda: on.open(packed())) == "withdrawn"
    assert _why(lambda: on.catalogue_offer(ID)) == "catalogue.none"
    assert _why(lambda: shop.shelf(disk).open(packed())) == "withdrawn"  # known after a start as well


def test_one_that_is_here_is_marked_and_stays(disk: Daemon, shop: Shop) -> None:
    on = shop.shelf(disk)
    install(on)
    shop.publish(1, ID)
    seen = heard(disk)
    on.catalogue()
    card = on.card(ID)
    assert card["withdrawn"] is True and "broken" not in card and seen == [{"type": "athenas_changed"}]
    on.catalogue()
    assert len(seen) == 1  # nothing new
    assert on.file(ID, "look.webp") and disk.settings.set_look({"form": ID})["form"] == ID
    assert _why(lambda: on.open(packed(about(line="Another.")))) == "withdrawn"
    shop.publish(2)  # taken back
    on.catalogue()
    assert "withdrawn" not in on.card(ID)


def test_one_with_a_program_stops_being_drawn(disk: Daemon, shop: Shop) -> None:
    on = shop.shelf(disk)
    install(on, signed())
    disk.settings.set_look({"form": ID})
    shop.publish(1, ID)
    on.catalogue()
    for one in (on, shop.shelf(disk)):
        card = one.card(ID)
        assert card["withdrawn"] is True and card["broken_code"]["code"] == "athenas.broken.withdrawn"
        assert _why(lambda o=one: o.file(ID, "being.js")) == "broken.withdrawn"  # type: ignore[misc]
        assert one.file(ID, "look.webp")  # her picture stays to be seen
        assert _why(lambda: disk.settings.set_look({"form": ID})) == "broken.withdrawn"
        assert disk.settings.look()["form"] == ID  # the choice is kept


def test_one_taken_away_and_had_back_is_marked_too(disk: Daemon, shop: Shop) -> None:
    on = shop.shelf(disk)
    install(on)
    on.remove(ID)
    shop.publish(1, ID)
    on.catalogue()
    on.restore(ID)
    assert on.card(ID)["withdrawn"] is True


def test_a_lost_list_takes_no_mark_back(disk: Daemon, shop: Shop, tmp_path: Path) -> None:
    """Making the list unreadable must not bring a withdrawn program back to life."""
    on = shop.shelf(disk)
    install(on, signed())
    shop.publish(1, ID)
    on.catalogue()
    (tmp_path / "data" / "athenas" / "catalogue" / "list.json").write_bytes(b"{")
    shop.net.bodies.clear()
    again = shop.shelf(disk)
    again.catalogue()
    assert again.card(ID)["broken_code"]["code"] == "athenas.broken.withdrawn"
    assert _why(lambda: again.open(signed({"line": "Again."}))) == "withdrawn"


# --- the routes -------------------------------------------------------------------------------------------


def test_the_routes_answer_the_contracts_shapes(disk: Daemon, shop: Shop) -> None:
    shop.put(packed())
    shop.publish(1)
    shop.shelf(disk)
    client = client_of(disk)
    shown = client.get("/catalogue")
    conforms(shown.json(), CatalogueView)
    picture = client.get(f"/catalogue/{ID}/picture")
    assert picture.content == webp() and picture.headers["content-type"] == "image/webp"
    assert picture.headers["x-content-type-options"] == "nosniff"
    offer = client.post(f"/catalogue/{ID}/offer")
    conforms(offer.json(), AthenaOffer)
    assert client.get(f"/catalogue/{OTHER_ID}/picture").status_code == 404


def test_the_address_is_in_no_log_line_with_what_was_sent(
    disk: Daemon, shop: Shop, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    shop.net.bodies[ADDRESS] = b'{"format": "SECRET-WORDS"}'
    shop.shelf(disk).catalogue()
    assert "SECRET-WORDS" not in caplog.text
