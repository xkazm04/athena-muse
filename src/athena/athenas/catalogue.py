"""The catalogue: which Athenas there are elsewhere, and how one gets here.

**Where it is.** `ADDRESS` is empty until the owner opens the catalogue. Until then the list is the one in
`shipped/`, which comes with the app and is believed as the app's own code is; it names files in that folder.
Once there is an address, the list there is read when the person opens the catalogue, and never otherwise:
the picture of an entry when its place comes into view, the package when they ask for her.

**What each fault leads to.** None of them takes away what is on this computer, and none leads anywhere but to
a list that was signed or shipped.

- *The address cannot be reached, is not https, or takes too long*: `offline`, with the last good list or the
  shipped one, and the reason.
- *The list is damaged, too large, not signed, or signed by a key nobody knows*: the same, with a reason of
  its own.
- *Its number is lower than the last good one's, or the same over other contents*: the same. A list from
  yesterday would bring back what was withdrawn today.
- *One entry cannot be read*: that entry is missing, the rest is there.
- *A package or a picture is not as large as the list says, or not those bytes*: refused, nothing is kept.
- *A package is the promised file, but holds another Athena than its card*: refused.
- *An id is withdrawn*: it is no entry any more, and no file with that id is installed, wherever it came from.
  One that is here already is marked and stays; one with a program of her own stops being drawn.
- *The last good list on this computer cannot be believed*: it is left out, and no mark is taken back until
  a fresh one came.

**What it cannot tell.** Whoever holds the address can go on showing the last list there was, and what was
withdrawn since stays unknown. `read` says when a list was read, not when it was made.

The last good list lies in `<data>/athenas/catalogue/list.json` and is checked like a fresh one when Athena
first looks at it after a start, by its signature too. Pictures lie beside it, named by their hash; the
longest unused goes first.
"""

from __future__ import annotations

import http.client
import logging
import os
import secrets
import threading
import time
import urllib.parse
from collections.abc import Callable, Collection
from contextlib import AbstractContextManager
from datetime import UTC, datetime
from pathlib import Path
from typing import IO

from athena import clock
from athena.athenas import listing, still
from athena.athenas.listing import Entry, Listing, Where
from athena.athenas.refused import Refused
from athena.athenas.trust import sha256
from athena.codes import Said, said
from athena.contracts import CatalogueState
from athena.errors import ApiError
from athena.voice.install import InstallFailure, fetch_https

log = logging.getLogger(__name__)

#: Where the list lies, `https://.../list.json`. Empty: the catalogue is not open yet.
ADDRESS = ""
SHIPPED = Path(__file__).with_name("shipped")
LIST = "list.json"
#: The longest one file may take to come. The connection itself gives up after half a minute of silence.
WAIT_S = 60.0
PICTURES_MAX = 64_000_000  # bytes of pictures kept; some hundreds of them
_CHUNK = 64 * 1024

Fetch = Callable[[str], AbstractContextManager[IO[bytes]]]
_NO_ANSWER = (OSError, InstallFailure, http.client.HTTPException, ValueError)


class Catalogue:
    """`folder` is where the last list and the pictures are kept; None keeps neither."""

    def __init__(
        self, folder: Path | None, pinned: Collection[str], address: str, fetch: Fetch, shipped: Path
    ) -> None:
        self._folder = folder
        self._pinned = pinned
        self._address = address
        self._fetch = fetch
        self._shipped = shipped
        self._lock = threading.Lock()
        self._ours: Listing | None = None
        self._last: tuple[Listing, str] | None = None  # the last good list, and when it was read
        self._opened = False
        #: False when a last list was there and could not be believed: then nobody knows what was withdrawn.
        self.sure = True

    # --- the list -------------------------------------------------------------------------------------

    def _in_the_app(self) -> Listing:
        if self._ours is None:
            try:
                self._ours = listing.read((self._shipped / LIST).read_bytes(), None)
            except (OSError, Refused):
                log.warning("the catalogue that came with the app cannot be read")
                self._ours = Listing()
        return self._ours

    def _open(self) -> None:
        """Once after a start: the last good list, held to its signature as a fresh one is."""
        if self._opened:
            return
        self._opened = True
        if self._folder is None or not self._address:
            return
        path = self._folder / LIST
        try:
            for left in self._folder.glob("part-*"):
                left.unlink()
            when = datetime.fromtimestamp(path.stat().st_mtime, UTC)
            self._last = listing.read(path.read_bytes(), self._pinned), clock.iso(when)
        except FileNotFoundError:
            return
        except (OSError, Refused):
            log.warning("the last list of the catalogue cannot be believed, so it is left out")
            self.sure = False

    def last(self) -> tuple[Listing, str | None]:
        """The best list there is without asking anybody, and when it was read; None: it came with the app."""
        with self._lock:
            self._open()
            ours, kept = self._in_the_app(), self._last
        return kept if kept is not None and kept[0].number >= ours.number else (ours, None)

    def read(self) -> tuple[CatalogueState, Listing, str | None, Said | None]:
        """The list as it is now, read from its address: the state, the list, when it was read, and why it is
        not a fresh one."""
        last, when = self.last()
        if not self._address:
            return "shipped", last, None, None
        try:
            raw = self._get(self._address, listing.BYTES_MAX)
            fresh = listing.read(raw, self._pinned)
        except (Refused, _TooMuch) as e:
            log.warning("the catalogue's list was not taken: %s", e)
            return "offline", last, when, said("athenas.catalogue.damaged")
        except _NO_ANSWER as e:
            log.info("the catalogue was not reached: %s", type(e).__name__)
            return "offline", last, when, said("athenas.catalogue.unreachable")
        last, when = self.last()  # another window may have read it meanwhile
        if fresh.number < last.number or (
            fresh.number == last.number and when is not None and fresh.digest != last.digest
        ):
            log.warning("the catalogue sent list %d, and %d is here", fresh.number, last.number)
            return "offline", last, when, said("athenas.catalogue.older")
        now = clock.now_iso()
        with self._lock:
            self._last, self.sure = (fresh, now), True
        self._keep(LIST, raw, now)
        return "fresh", fresh, now, None

    def entry(self, id: str) -> Entry:
        found = self.last()[0].entries.get(id)
        if found is None:
            raise ApiError("unknown_ref", said("athenas.catalogue.none"))
        return found

    # --- its files ------------------------------------------------------------------------------------

    def package(self, entry: Entry) -> bytes:
        return self._file(entry.package, entry)

    def picture(self, entry: Entry) -> tuple[bytes, str]:
        """An entry's picture and its media type, from this computer when it was here before."""
        name = f"{entry.picture['sha256']}.picture"
        kept = self._folder / "pictures" / name if self._folder is not None else None
        data = None
        if kept is not None:
            try:
                data = kept.read_bytes()
                os.utime(kept)
            except OSError:
                data = None
        if data is None or sha256(data) != entry.picture["sha256"]:
            data = self._file(entry.picture, entry)
            if not entry.shipped:
                self._keep(f"pictures/{name}", data)
                self._make_room()
        try:
            return data, still.read(data).type
        except Refused:
            raise ApiError("bad_request", said("athenas.catalogue.differs")) from None

    def _file(self, where: Where, entry: Entry) -> bytes:
        """The bytes the list promises, from beside the list: exactly as many, with exactly that hash."""
        try:
            if entry.shipped:
                data = (self._shipped / where["path"]).read_bytes()
            else:
                data = self._get(urllib.parse.urljoin(self._address, where["path"]), where["bytes"])
        except _TooMuch:
            data = b""
        except _NO_ANSWER as e:
            log.info("a file of the catalogue was not fetched: %s", type(e).__name__)
            raise ApiError("bad_request", said("athenas.catalogue.fetch")) from None
        if len(data) != where["bytes"] or sha256(data) != where["sha256"]:
            raise ApiError("bad_request", said("athenas.catalogue.differs"))
        return data

    def _get(self, url: str, most: int) -> bytes:
        ends, out = time.monotonic() + WAIT_S, bytearray()
        with self._fetch(url) as reply:
            some = getattr(reply, "read1", reply.read)  # what is there already, not a whole piece
            while chunk := some(_CHUNK):
                out += chunk
                if len(out) > most:
                    raise _TooMuch("more came than was promised")
                if time.monotonic() > ends:
                    raise OSError("it took too long")
        return bytes(out)

    def _keep(self, name: str, data: bytes, when: str = "") -> None:
        """Kept by one rename; without it the next look asks again. `when`: the time the file is to bear, so
        that after a start it is the one that was shown."""
        if self._folder is None:
            return
        path, part = self._folder / name, self._folder / f"part-{secrets.token_hex(4)}"
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            part.write_bytes(data)
            if (at := clock.parse_iso(when)) is not None:
                os.utime(part, (at.timestamp(), at.timestamp()))
            os.replace(part, path)
        except OSError as e:
            log.info("a file of the catalogue was not kept: %s", type(e).__name__)

    def _make_room(self) -> None:
        if self._folder is None:
            return
        try:
            looked = [(p, p.stat()) for p in (self._folder / "pictures").iterdir()]
            held = sorted((s.st_mtime_ns, s.st_size, p) for p, s in looked)
            total = sum(size for _, size, _ in held)
            for _, size, path in held[:-1]:
                if total <= PICTURES_MAX:
                    break
                path.unlink()
                total -= size
        except OSError:
            log.info("the catalogue's pictures were not made fewer")


class _TooMuch(ValueError):
    """More came than was promised: the file is not the one."""


__all__ = ["ADDRESS", "SHIPPED", "WAIT_S", "Catalogue", "Entry", "Fetch", "Listing", "fetch_https"]
