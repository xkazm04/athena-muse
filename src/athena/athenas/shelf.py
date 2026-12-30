"""The Athenas on this computer and the way to more of them: the one part of the daemon others talk to.

One lock lies over everything that reads or changes her folder; what waits for the network waits outside it.
Nothing is read, made or cleared up before the first question, so a daemon starts as it did, and one without
a data folder has the fourteen and says so when it is asked to keep another.
"""

from __future__ import annotations

import threading
import typing
from collections.abc import Callable, Collection
from pathlib import Path
from typing import cast

from athena.athenas import catalogue as catalogue_mod
from athena.athenas import films, sending, trust
from athena.athenas.catalogue import Catalogue
from athena.athenas.listing import Listing
from athena.athenas.manifest import ID
from athena.athenas.offers import Offers
from athena.athenas.package import LOOK, MANIFEST, Package, card, describe, of_files, read, write
from athena.athenas.store import Kept, Shelved, Store
from athena.clock import now
from athena.codes import said
from athena.contracts import (
    AthenaCame,
    AthenaCard,
    AthenaOffer,
    AthenaSend,
    AthenaShelf,
    BuiltInForm,
    CatalogueEntry,
)
from athena.contracts import Catalogue as CatalogueView
from athena.errors import ApiError
from athena.events import Events
from athena.settings import Settings
from athena.store import Store as Database

BUILT_IN: tuple[str, ...] = typing.get_args(BuiltInForm)
FOLDER = "athenas"
_CLOSE_S = 1.0


def _none() -> ApiError:
    return ApiError("unknown_ref", said("athenas.none"))


class Shelf:
    """The arguments after the folder are for a test: its own key, its own catalogue, its own network."""

    def __init__(
        self,
        settings: Settings,
        events: Events,
        database: Database,
        data_dir: Path | None,
        *,
        pinned: Collection[str] = trust.PINNED,
        address: str = catalogue_mod.ADDRESS,
        fetch: catalogue_mod.Fetch = catalogue_mod.fetch_https,
        shipped: Path = catalogue_mod.SHIPPED,
        downloads: Callable[[], Path | None] = sending.downloads,
    ) -> None:
        self._events = events
        self._database = database
        self._data_dir = data_dir
        self._pinned = pinned
        self._downloads = downloads
        root = data_dir / FOLDER if data_dir is not None else None
        self._store = Store(root, pinned) if root is not None else None
        folder = root / "catalogue" if root is not None else None
        self._catalogue = Catalogue(folder, pinned, address, fetch, shipped)
        self._offers = Offers()
        self._lock = threading.RLock()
        self._opened = False
        settings.on_form(self.wearable)

    def _changed(self) -> None:
        self._events.publish({"type": "athenas_changed"})

    def _open(self) -> Store | None:
        """The store, cleared up once after a start; under the lock."""
        if not self._opened:
            self._opened = True
            if self._store is not None and self._store.root.is_dir():
                self._store.sweep()
                self._mark()
        return self._store

    def _keeping(self) -> Store:
        store = self._open()
        if store is None:
            raise ApiError("bad_request", said("athenas.nowhere"))
        return store

    def _mark(self) -> bool:
        """What the catalogue took back is written beside those here."""
        listing, _ = self._catalogue.last()
        return self._store is not None and self._store.mark(listing.withdrawn, clear=self._catalogue.sure)

    # --- what is here ---------------------------------------------------------------------------------

    def all(self) -> AthenaShelf:
        with self._lock:
            store = self._open()
            here = [s for i in store.ids() if (s := store.get(i)) is not None] if store is not None else []
            gone = store.gone() if store is not None else []
            built = [cast("AthenaCard", {"id": i, "trust": "built_in", "came": "built_in"}) for i in BUILT_IN]
            return {
                "athenas": built + [self._card(s) for s in here],
                "removed": [self._card(s) for s in gone],
            }

    def card(self, id: str) -> AthenaCard:
        with self._lock:
            return self._card(self._here(id))

    def _here(self, id: str) -> Shelved:
        store = self._open()
        one = store.get(id) if store is not None else None
        if one is None:
            raise _none()
        return one

    def _card(self, one: Shelved) -> AthenaCard:
        out: AthenaCard = {"id": one.id, "trust": one.trust, "came": one.kept["came"]}
        if one.manifest is not None:
            describe(out, one.manifest)
            out["bytes"], out["digest"] = one.bytes, one.kept["digest"]
        elif one.kept["name"]:
            out["name"] = one.kept["name"]
        if self._store is not None and one.broken is None and (made := self._store.filmed(one.id)):
            out["films"] = made
        space = one.kept.get("space_id")
        if space and self._database.query("SELECT 1 FROM spaces WHERE id = ?", (space,)):
            out["space_id"] = space
        if one.kept.get("withdrawn"):
            out["withdrawn"] = True
        if (why := _broken(one)) is not None:
            words = said(f"athenas.broken.{why}")
            out["broken"], out["broken_code"] = words.text, words.code
        return out

    def wearable(self, id: str) -> None:
        """Raises why she cannot be worn (`settings.set_look` asks before it writes)."""
        with self._lock:
            self._whole(id)

    def _whole(self, id: str) -> Shelved:
        """The one here by this id, fit to be shown."""
        one = self._here(id)
        if (why := _broken(one)) is not None:
            raise ApiError("bad_request", said(f"athenas.broken.{why}"))
        return one

    def file(self, id: str, name: str) -> tuple[bytes, str]:
        """One file of hers and its media type: only a name she is known to have is ever looked for."""
        with self._lock:
            one = self._here(id)
            store = self._keeping()
            if one.broken is not None:
                raise ApiError("bad_request", said(f"athenas.broken.{one.broken}"))
            if any(name == films.FILES[light] for light in store.filmed(id)):
                raw = (store.root / id / name).read_bytes()
                films.check(raw)
                return raw, "image/webp"
            if name not in one.hashes:
                raise ApiError("unknown_ref", said("athenas.no_file"))
            if name not in (MANIFEST, LOOK):  # her program
                self._whole(id)
            data = store.read(one, name)
        if data is None:
            self._changed()
            raise ApiError("bad_request", said("athenas.broken.changed"))
        types = {MANIFEST: "application/json", LOOK: one.type}
        return data, types.get(name, "text/javascript")

    # --- coming in ------------------------------------------------------------------------------------

    def open(self, raw: bytes) -> AthenaOffer:
        """A file from outside, read and checked. Nothing is installed."""
        return self._offer(read(raw, pinned=self._pinned), "file")

    def _offer(self, package: Package, came: AthenaCame) -> AthenaOffer:
        with self._lock:
            store = self._keeping()
            self._admit(package, came)
            one = store.get(package.id)
            out: AthenaOffer = {"offer": self._offers.add(package, came), "card": card(package, came)}
            if one is not None and _same(one, package):
                out["here"] = True
            elif one is not None:
                out["replaces"] = True
            return out

    def _admit(self, package: Package, came: AthenaCame) -> None:
        """What stands against taking her although her package is good. Asked again when she is taken."""
        if came == "made_here":
            return
        if package.id in self._catalogue.last()[0].withdrawn:
            raise ApiError("bad_request", said("athenas.withdrawn"))
        one = self._keeping().get(package.id)
        if one is None or one.broken is not None or _same(one, package):
            return
        if one.kept.get("withdrawn"):
            raise ApiError("bad_request", said("athenas.withdrawn"))
        if one.kept["came"] == "made_here":  # the only copy of the person's own work
            raise ApiError("bad_request", said("athenas.yours"))
        if one.trust == "signed" and package.trust != "signed":
            raise ApiError("bad_request", said("athenas.signed_here"))

    def take(self, offer: str) -> AthenaCard:
        """Installs what was offered: the bytes that were checked, not a file read again."""
        with self._lock:
            waiting = self._offers.get(offer)
            if waiting is None:
                raise ApiError("unknown_ref", said("athenas.offer_gone"))
            out = self._keep(waiting.package, waiting.came)
            self._offers.drop(offer)
            return out

    def keep(self, package: Package, space_id: str) -> AthenaCard:
        """One made here, in this project, new or in its next version."""
        with self._lock:
            return self._keep(package, "made_here", space_id)

    def _keep(self, package: Package, came: AthenaCame, space_id: str = "") -> AthenaCard:
        store = self._keeping()
        self._admit(package, came)
        one = store.get(package.id)
        if one is None or not _same(one, package):
            kept: Kept = {
                "format": "athena-kept/1",
                "came": came,
                "at": (one.kept["at"] if one is not None else "") or now().isoformat(timespec="microseconds"),
                "digest": package.digest,
                "name": package.manifest["name"],
            }
            if space_id:
                kept["space_id"] = space_id
            store.put(package, kept)
            self._changed()
        return self._card(self._here(package.id))

    # --- going, and what the window made of her ---------------------------------------------------------

    def remove(self, id: str) -> AthenaShelf:
        if id in BUILT_IN:
            raise ApiError("bad_request", said("athenas.built_in"))
        with self._lock:
            self._here(id)
            self._keeping().take_away(id)
            self._changed()
            return self.all()

    def restore(self, id: str) -> AthenaShelf:
        with self._lock:
            store = self._open()
            if store is None or not ID.fullmatch(id) or not store.bring_back(id):
                if store is None or store.get(id) is None:
                    raise ApiError("unknown_ref", said("athenas.not_restored"))
                return self.all()  # she is back already
            self._mark()
            self._changed()
            return self.all()

    def film(self, id: str, light: str, raw: bytes) -> AthenaCard:
        which = films.light_of(light)
        films.check(raw)
        with self._lock:
            self._whole(id)
            self._keeping().film(id, which, raw)
            self._changed()
            return self._card(self._here(id))

    # --- going out --------------------------------------------------------------------------------------

    def package(self, id: str) -> tuple[bytes, AthenaCard]:
        """Her package as a file, made of what is here, and what it says of her."""
        with self._lock:
            one = self._whole(id)
            files = self._keeping().files(one)
        if files is None:
            self._changed()
            raise ApiError("bad_request", said("athenas.broken.changed"))
        package = of_files(files, pinned=self._pinned)
        return write(package), card(package, one.kept["came"])

    def send(self, id: str) -> AthenaSend:
        raw, about = self.package(id)
        folder = self._downloads() or self._data_dir
        assert folder is not None  # she is here, so there is a data folder
        try:
            path = sending.write(raw, id, folder)
        except OSError:
            raise ApiError("bad_request", said("athenas.not_kept")) from None
        return {"path": str(path), "form_url": sending.form_url(about), "card": about}

    # --- the catalogue ----------------------------------------------------------------------------------

    def catalogue(self) -> CatalogueView:
        """The one question that goes out for the list."""
        state, listing, when, why = self._catalogue.read()
        with self._lock:
            self._open()
            if self._mark():
                self._changed()
            out: CatalogueView = {"state": state, "entries": self._entries(listing)}
        if when is not None:
            out["read"] = when
        if why is not None:
            out["why"], out["why_code"] = why.text, why.code
        return out

    def _entries(self, listing: Listing) -> list[CatalogueEntry]:
        out: list[CatalogueEntry] = []
        for id, entry in listing.entries.items():
            shown: CatalogueEntry = {"card": entry.card}
            one = self._store.get(id) if self._store is not None else None
            if one is not None and one.broken is None and one.kept["digest"] == entry.card["digest"]:
                shown["here"] = True
            elif one is not None and one.kept["came"] != "made_here":
                shown["newer"] = True
            out.append(shown)
        return out

    def catalogue_offer(self, id: str) -> AthenaOffer:
        """Fetches her package and holds it to the list and to every rule of a file from outside."""
        with self._lock:
            self._keeping()
        entry = self._catalogue.entry(id)
        package = read(self._catalogue.package(entry), pinned=self._pinned)
        if package.id != id or package.digest != entry.card["digest"]:
            raise ApiError("bad_request", said("athenas.catalogue.differs"))
        return self._offer(package, "catalogue")

    def catalogue_picture(self, id: str) -> tuple[bytes, str]:
        return self._catalogue.picture(self._catalogue.entry(id))

    def close(self) -> None:
        """Those taken away go for good. Gives up at once when somebody is busy here: the next start clears
        up as well."""
        if self._store is None or not self._lock.acquire(timeout=_CLOSE_S):
            return
        try:
            self._store.close()
        finally:
            self._lock.release()


def _same(one: Shelved, package: Package) -> bool:
    return one.broken is None and one.kept["digest"] == package.digest


def _broken(one: Shelved) -> str | None:
    """Why she cannot be shown: something is wrong with her files, or her own program lost its leave."""
    if one.broken is None and one.kept.get("withdrawn") and one.manifest is not None:
        return "withdrawn" if "code" in one.manifest else None
    return one.broken
