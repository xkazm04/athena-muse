"""The connected apps: made, signed, used, revoked (spark llm-tooling-wiring).

A link is a name, the tools the person ticked for it and the projects it reaches. It does nothing until
its `link_grant` card is signed; then it stands until the person revokes it. The row (`links`) holds the
SHA-256 of its token; the token rests in the operating system's seal (`links.sealed`), read only by the
bridge. Tools and projects never change after the card is filed: what was signed is what holds.

- **Declining** the card, in the window or on a paired device, removes the link: the listener hears every
  decision, and a start removes one the app closed on.
- **Revoking** marks the row, blanks the hash, destroys the sealed token and sets the stop of whatever it
  is asking. Every call reads the row again, so the next one is refused.
- **Limits** are counted from `link_uses` over rolling windows, in the transaction that adds the use, so
  a restart forgets none. The same rows say which cards a link caused.

No connected app ever holds unattended calls: those are an agent's, on its four-hour lease
(`agents.ceiling`).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import sqlite3
import threading
import unicodedata
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal

from athena import clock
from athena.clock import mint
from athena.contracts import LINK_LABEL_MAX, LINKS_MAX, Card, Link, LinkConfig, LinkState, LinkTool
from athena.errors import ApiError
from athena.gate import SetAside
from athena.links import config, offer, sealed
from athena.links.asked import Asked
from athena.store import Store

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.connectors.seal import SealPort

#: How long a revoked link stays in the list (its row stays, so a card or receipt naming it resolves).
REVOKED_KEPT = timedelta(days=1)
#: The app's own name for itself, as long as it is kept.
CLIENT_MAX = 60
#: What one link may do, over rolling windows (ADR 0068).
ASKS_HOUR, ASKS_DAY = 20, 100
RUNS_HOUR = 10
CARDS_WAITING, CARDS_DAY = 5, 30
HOUR, DAY = timedelta(hours=1), timedelta(days=1)

NO_LINK = "there is no such connected app"
GONE = "That app is no longer connected, so nothing was allowed."
ERASED_NAME = "a project since erased"

Use = Literal["ask", "run", "card"]


def _and(parts: list[str]) -> str:
    return parts[0] if len(parts) == 1 else ", ".join(parts[:-1]) + " and " + parts[-1]


def grant_label(label: str, tools: list[LinkTool], names: list[str] | None) -> str:
    """The card's words: what the app may do, where, until when, and where what it reads goes. `names`:
    the projects it reaches, None for every one."""
    where = "every project you have now or start later" if names is None else _and(names)
    may = "; ".join(offer.WORDS[t] for t in offer.NAMES if t in tools)
    return (
        f"Let {label} reach Athena until you revoke it. In {where}, it may: {may}. "
        "What it reads goes to the company that makes the app."
    )


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


#: Compared against when no row is found, so an unknown id takes the same path as a wrong secret.
_NOBODY = _hash(secrets.token_urlsafe(32))


@dataclass(frozen=True)
class Held:
    """A link as one read of its row found it."""

    id: str
    label: str
    tools: tuple[LinkTool, ...]
    space_ids: tuple[str, ...] | None  # None = every project; () = every project it named was erased
    signed: bool
    last_used: str | None
    client: str | None

    def reaches(self, space_id: str) -> bool:
        """Whether the link names this project. Core is no project, so no link reaches it."""
        return space_id != "" and (self.space_ids is None or space_id in self.space_ids)


def _held(r: sqlite3.Row) -> Held:
    return Held(
        id=r["id"],
        label=r["label"],
        tools=tuple(json.loads(r["tools"])),
        space_ids=None if r["space_ids"] is None else tuple(json.loads(r["space_ids"])),
        signed=r["signed"] is not None,
        last_used=r["last_used"],
        client=r["client"],
    )


def _state(r: sqlite3.Row) -> LinkState:
    if r["revoked"] is not None:
        return "revoked"
    return "active" if r["signed"] is not None else "waiting"


def unname(db: sqlite3.Connection, space_id: str) -> None:
    """The project is being erased (in the erase's transaction): no link names it any more, and the cards
    about it in core lose its name. A link that named only it reaches nothing from now on; it never
    becomes one that reaches every project."""
    for r in db.execute("SELECT * FROM links WHERE space_ids IS NOT NULL").fetchall():
        ids = json.loads(r["space_ids"])
        if space_id not in ids:
            continue
        left = [i for i in ids if i != space_id]
        db.execute("UPDATE links SET space_ids = ? WHERE id = ?", (json.dumps(left), r["id"]))
        names = [
            n["name"]
            for i in left
            for n in db.execute("SELECT name FROM spaces WHERE id = ?", (i,)).fetchall()
        ]
        said = grant_label(r["label"], json.loads(r["tools"]), [*names, ERASED_NAME])
        _reword(db, r["card_id"], said)
    made = db.execute("SELECT card_id FROM link_uses WHERE made = ?", (space_id,)).fetchall()
    for r in made:
        _reword(db, r["card_id"], f"Start {ERASED_NAME}")
        db.execute(
            "UPDATE cards SET args = '{}', outcome = ? WHERE id = ?",
            (f"Started {ERASED_NAME}.", r["card_id"]),
        )
    db.execute("UPDATE link_uses SET made = '' WHERE made = ?", (space_id,))


def _reword(db: sqlite3.Connection, card_id: str | None, label: str) -> None:
    db.execute("UPDATE cards SET label = ? WHERE id = ?", (label, card_id))
    db.execute("UPDATE receipts SET summary = ?, reason = NULL WHERE card_id = ?", (label, card_id))


class Links:
    def __init__(self, store: Store, data_dir: Path | None) -> None:
        self._store = store
        self._data_dir = data_dir
        self._lock = threading.Lock()
        self._making = threading.Lock()  # one POST at a time: the count, the name and the row agree
        self._seal: SealPort | None = None
        self._live: dict[str, Asked] = {}  # what each link is asking for now, by link id

    def start(self, daemon: Daemon) -> None:
        """Hears every decided card from now on, and removes a link whose card was declined as the app
        closed."""

        def hear(event: Any) -> None:
            card = event.get("card")
            if event.get("type") != "card_resolved" or card["action"] != "link_grant":
                return
            if card["state"] in ("declined", "superseded"):
                self._remove(daemon, str(card["args"].get("link_id", "")))

        daemon.events.listen(hear)
        for r in self._store.query(
            "SELECT l.id FROM links l LEFT JOIN cards c ON c.id = l.card_id"
            " WHERE l.signed IS NULL AND l.revoked IS NULL"
            " AND (c.id IS NULL OR c.state IN ('declined', 'superseded'))"
        ):
            self._remove(daemon, r["id"])

    # --- the seal ----------------------------------------------------------------------------------

    def seal(self) -> SealPort:
        """Opened on first use, so a computer with no connected app keeps nothing for them."""
        from athena.connectors.seal import SealUnavailable

        with self._lock:
            if self._seal is None:
                try:
                    self._seal = sealed.seal_for(self._data_dir)
                except SealUnavailable as e:
                    raise ApiError(
                        "bad_request",
                        "This computer's own key store cannot be opened, so no app can be connected",
                    ) from e
            return self._seal

    def _unseal(self, link_id: str) -> None:
        """Destroys the sealed token. One that cannot be destroyed opens nothing: its hash is gone."""
        from athena.connectors.seal import SealUnavailable

        try:
            sealed.drop(self.seal(), link_id)
        except (ApiError, SealUnavailable, OSError):
            return

    # --- making one --------------------------------------------------------------------------------

    def add(self, daemon: Daemon, body: Any) -> Link:
        """POST /links: checks the body, seals a new token and files the card. Raises ApiError."""
        from athena.connectors.seal import SealUnavailable

        if not isinstance(body, dict):
            raise ApiError("bad_request", "send a JSON object")
        label = _label(body.get("label"))
        tools = _tools(body.get("tools"))
        spaces = self._spaces(daemon, body)
        with self._making:
            live = self._store.query("SELECT label FROM links WHERE revoked IS NULL")
            if len(live) >= LINKS_MAX:
                raise ApiError(
                    "bad_request",
                    f"{LINKS_MAX} apps are connected already. Revoke one before connecting another",
                )
            if any(r["label"].casefold() == label.casefold() for r in live):
                raise ApiError(
                    "bad_request", f"An app named {label} is connected already. Give this one another name"
                )
            link_id = mint("lnk_")
            token = f"{link_id}.{secrets.token_urlsafe(32)}"
            try:
                sealed.put(self.seal(), link_id, sealed.Sealed(token, tuple(tools)))
            except (SealUnavailable, OSError) as e:
                raise ApiError(
                    "bad_request", "This computer's own key store took no new key, so no app was connected"
                ) from e
            names = None if spaces is None else [daemon.spaces.get(i)["name"] for i in spaces]
            try:
                with self._store.tx() as db:  # the row and its card are there together, or neither is
                    db.execute(
                        "INSERT INTO links(id, label, tools, space_ids, token_sha256, created)"
                        " VALUES (?,?,?,?,?,?)",
                        (
                            link_id,
                            label,
                            json.dumps(tools),
                            None if spaces is None else json.dumps(spaces),
                            _hash(token),
                            clock.now_iso(),
                        ),
                    )
                    args = {"link_id": link_id, "tools": tools}
                    card = daemon.gate.file("", "link_grant", args, grant_label(label, tools, names))
                    db.execute("UPDATE links SET card_id = ? WHERE id = ?", (card["id"], link_id))
            except BaseException:
                self._unseal(link_id)
                raise
        _changed(daemon)
        return self.view(link_id)

    def _spaces(self, daemon: Daemon, body: dict[str, Any]) -> list[str] | None:
        if "space_ids" not in body:
            return None
        raw = body["space_ids"]
        if not isinstance(raw, list) or not raw or not all(isinstance(i, str) for i in raw):
            raise ApiError(
                "bad_request", "name at least one project, or leave the projects out for every one"
            )
        ids = list(dict.fromkeys(raw))
        for i in ids:
            if i == "" or not daemon.spaces.exists(i):
                raise ApiError("unknown_ref", "no such project")
            daemon.spaces.ensure_open(i, "no app can be connected to it")
        return ids

    # --- reading -----------------------------------------------------------------------------------

    def _row(self, link_id: str) -> sqlite3.Row:
        rows = self._store.query("SELECT * FROM links WHERE id = ?", (link_id,))
        if not rows:
            raise ApiError("unknown_ref", NO_LINK)
        return rows[0]

    def view(self, link_id: str) -> Link:
        return self._view(self._row(link_id))

    def _view(self, r: sqlite3.Row) -> Link:
        state = _state(r)
        out: Link = {
            "id": r["id"],
            "label": r["label"],
            "state": state,
            "tools": json.loads(r["tools"]),
            "created": r["created"],
        }
        if r["space_ids"] is not None:
            out["space_ids"] = json.loads(r["space_ids"])
        if state == "waiting" and r["card_id"] is not None:
            out["card_id"] = r["card_id"]
        if r["last_used"] is not None:
            out["last_used"] = r["last_used"]
        if r["client"] is not None:
            out["client"] = r["client"]
        if r["revoked"] is not None:
            out["revoked"] = r["revoked"]
        return out

    def list(self) -> list[Link]:
        """Newest first; a revoked one is listed for a day after, then left out."""
        since = clock.iso(clock.now() - REVOKED_KEPT)
        rows = self._store.query(
            "SELECT * FROM links WHERE revoked IS NULL OR revoked > ? ORDER BY rowid DESC", (since,)
        )
        return [self._view(r) for r in rows]

    def config(self, link_id: str) -> LinkConfig:
        """What the person pastes into the app; it can be asked for again while the link stands."""
        if self._row(link_id)["revoked"] is not None:
            raise ApiError("unknown_ref", NO_LINK)
        if self._data_dir is None:
            raise ApiError("bad_request", "Athena keeps nothing on disk here, so no app can reach her")
        return config.build(link_id, self._data_dir)

    def check(self, token: str) -> Held | None:
        """The link this token opens, read now; None for any other token, a revoked link's included. A
        waiting link is answered too: the door says it is not signed yet."""
        rows = self._store.query("SELECT * FROM links WHERE id = ?", (token.partition(".")[0],))
        row = rows[0] if rows else None
        kept = row["token_sha256"] if row is not None and row["revoked"] is None else _NOBODY
        same = hmac.compare_digest(_hash(token), kept)
        return _held(row) if same and row is not None else None

    def used(self, daemon: Daemon, link: Held, client: str | None = None) -> None:
        """Keeps when the app last called and what it calls itself, at most once a minute."""
        now = clock.now_iso()
        named = client or link.client
        if named == link.client and link.last_used is not None and link.last_used[:16] == now[:16]:
            return
        self._store.run(
            "UPDATE links SET last_used = ?, client = ? WHERE id = ? AND revoked IS NULL",
            (now, named, link.id),
        )
        if link.last_used is None:
            _changed(daemon)

    # --- its end -----------------------------------------------------------------------------------

    def revoke(self, daemon: Daemon, link_id: str) -> Link:
        """DELETE /links/{id}: refuses its next call and stops what it is asking. One still waiting has
        its card declined, which removes it. Answers it as it ended."""
        row = self._row(link_id)
        if row["revoked"] is None and row["signed"] is None and row["card_id"] is not None:
            with suppress(ApiError):  # signed or declined just now: what it is now decides below
                daemon.gate.resolve(row["card_id"], "decline")
            rows = self._store.query("SELECT * FROM links WHERE id = ?", (link_id,))
            if not rows:
                return {**_without_card(self._view(row)), "state": "revoked", "revoked": clock.now_iso()}
        ended = self._store.run(
            "UPDATE links SET revoked = ?, token_sha256 = '' WHERE id = ? AND revoked IS NULL",
            (clock.now_iso(), link_id),
        )
        # After the row: an ask that starts now reads it revoked; one that started before is stopped here.
        self._stop(link_id)
        if ended:
            self._unseal(link_id)
            _changed(daemon)
        return self.view(link_id)

    def _stop(self, link_id: str) -> None:
        with self._lock:
            live = self._live.get(link_id)
        if live is not None:
            live.ended.set()

    def _remove(self, daemon: Daemon, link_id: str) -> None:
        """A link whose card was declined: gone, and its token with it. A signed one is never removed."""
        if self._store.run(
            "DELETE FROM links WHERE id = ? AND signed IS NULL AND revoked IS NULL", (link_id,)
        ):
            self._unseal(link_id)
            _changed(daemon)

    # --- signed cards ------------------------------------------------------------------------------

    def sign(self, daemon: Daemon, card: Card) -> str:
        """A signed `link_grant`: the link stands from now on. A link revoked or gone allows nothing."""
        done = self._store.run(
            "UPDATE links SET signed = ? WHERE id = ? AND card_id = ? AND revoked IS NULL",
            (clock.now_iso(), str(card["args"].get("link_id", "")), card["id"]),
        )
        if not done:
            raise SetAside(GONE)
        _changed(daemon)
        return self.signed(card) or GONE

    def signed(self, card: Card) -> str | None:
        """What signing this card did, or None when it did nothing yet (ADR 0056's check)."""
        rows = self._store.query(
            "SELECT label FROM links WHERE card_id = ? AND signed IS NOT NULL", (card["id"],)
        )
        return f"{rows[0]['label']} is connected until you revoke it." if rows else None

    def start_project(self, daemon: Daemon, card: Card) -> str:
        """A signed `project_start`: the project exists, with its purpose as the brief and nothing
        connected to it. The link that asked reaches it only if it reaches every project."""
        args = card["args"]
        with self._store.tx() as db:
            if self.started(card) is None:
                space = daemon.spaces.create({"name": args["name"], "brief": args["purpose"]})
                db.execute("UPDATE link_uses SET made = ? WHERE card_id = ?", (space["id"], card["id"]))
                made = space["id"]
            else:
                made = None
        if made is not None:
            daemon.events.publish({"type": "space_changed", "space_id": made})
        return self.started(card) or GONE

    def started(self, card: Card) -> str | None:
        """What signing this card made, or None when it made nothing yet (ADR 0056's check)."""
        rows = self._store.query(
            "SELECT 1 FROM link_uses WHERE card_id = ? AND made IS NOT NULL", (card["id"],)
        )
        return f"Started the project {card['args'].get('name', '')}.".replace(" .", ".") if rows else None

    # --- what it does, and how much ----------------------------------------------------------------

    @contextmanager
    def asking(self, daemon: Daemon, link: Held, space_id: str) -> Iterator[Asked]:
        """Held while the link has something running that takes a while: one at a time for each link, so a
        runaway app cannot fill the daemon. Revoking the link meanwhile sets `ended`."""
        asked = Asked(self, daemon.receipts, link.id, link.label, space_id)
        with self._lock:
            if link.id in self._live:
                raise ApiError(
                    "space_busy", "Athena is still working on the last thing you asked; wait for it"
                )
            self._live[link.id] = asked
        try:
            if self._row(link.id)["revoked"] is not None:  # revoked before the stop could reach it
                asked.ended.set()
            yield asked
        finally:
            with self._lock:
                self._live.pop(link.id, None)

    def _count(self, link_id: str, what: Use, window: timedelta) -> int:
        rows = self._store.query(
            "SELECT COUNT(*) AS n FROM link_uses WHERE link_id = ? AND what = ? AND at > ?",
            (link_id, what, clock.iso(clock.now() - window)),
        )
        return int(rows[0]["n"])

    def spend(self, link: Held, what: Literal["ask", "run"], space_id: str) -> None:
        """Counts one ask or one run, or refuses it past the link's limits. Raises ApiError."""
        with self._store.tx() as db:
            if what == "ask":
                if self._count(link.id, "ask", HOUR) >= ASKS_HOUR:
                    raise ApiError(
                        "bad_request", f"That is {ASKS_HOUR} questions in an hour; ask again later"
                    )
                if self._count(link.id, "ask", DAY) >= ASKS_DAY:
                    raise ApiError(
                        "bad_request", f"That is {ASKS_DAY} questions in a day; ask again tomorrow"
                    )
            elif self._count(link.id, "run", HOUR) >= RUNS_HOUR:
                raise ApiError("bad_request", f"That is {RUNS_HOUR} runs in an hour; try again later")
            db.execute(
                "DELETE FROM link_uses WHERE what != 'card' AND at < ?", (clock.iso(clock.now() - 2 * DAY),)
            )
            db.execute(
                "INSERT INTO link_uses(link_id, space_id, what, at) VALUES (?,?,?,?)",
                (link.id, space_id, what, clock.now_iso()),
            )

    def admit_card(self, link_id: str) -> None:
        """Refuses one more card past the link's limits (`gate.FILING`)."""
        waiting = self._store.query(
            "SELECT COUNT(*) AS n FROM link_uses u JOIN cards c ON c.id = u.card_id"
            " WHERE u.link_id = ? AND c.state = 'waiting'",
            (link_id,),
        )
        if waiting[0]["n"] >= CARDS_WAITING:
            raise ApiError(
                "bad_request",
                f"{CARDS_WAITING} things this app asked for already wait for the person's signature; "
                "nothing more is filed until they decide",
            )
        if self._count(link_id, "card", DAY) >= CARDS_DAY:
            raise ApiError(
                "bad_request", f"This app asked for {CARDS_DAY} signatures in a day; try again tomorrow"
            )

    def keep_card(self, link_id: str, card_id: str, space_id: str) -> None:
        """Keeps the card as one this link caused, in the card's own transaction."""
        self._store.run(
            "INSERT INTO link_uses(link_id, space_id, what, card_id, at) VALUES (?,?,'card',?,?)",
            (link_id, space_id, card_id, clock.now_iso()),
        )

    def caused(self, link_id: str, card_id: str) -> bool:
        """Whether this link caused the card."""
        return bool(
            self._store.query("SELECT 1 FROM link_uses WHERE link_id = ? AND card_id = ?", (link_id, card_id))
        )


def _changed(daemon: Daemon) -> None:
    daemon.events.publish({"type": "links"})


def _without_card(view: Link) -> Link:
    view.pop("card_id", None)
    return view


def plain(text: str) -> str:
    """One line without control or invisible formatting characters: what the person reads is what is there."""
    kept = "".join(
        " " if c in "\t\r\n" else c for c in text if c in "\t\r\n" or unicodedata.category(c)[0] != "C"
    )
    return " ".join(kept.split())


def _label(raw: Any) -> str:
    label = plain(raw) if isinstance(raw, str) else ""
    if not 1 <= len(label) <= LINK_LABEL_MAX:
        raise ApiError("bad_request", f"Name the app in 1 to {LINK_LABEL_MAX} characters")
    return label


def _tools(raw: Any) -> list[LinkTool]:
    if not isinstance(raw, list) or not raw or not all(isinstance(n, str) for n in raw):
        raise ApiError("bad_request", "Choose at least one thing the app may do")
    unknown = [n for n in raw if n not in offer.NAMES]
    if unknown:
        raise ApiError("bad_request", "That is not something an app can be allowed to do")
    return [n for n in offer.NAMES if n in raw]
