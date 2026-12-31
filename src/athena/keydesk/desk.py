"""What Athena knows of the person's keys, and what is done with one: checked, sealed, removed (ADR 0223).

The keys themselves rest where they always did (`keys.py`, `usage/admin_keys.py`). Here are the order (a key
is checked first and sealed only when it works), the one that waits for "Keep it anyway", and what Athena is
told.

A key that nobody could check is held in this process for HELD_S and nowhere else, so that the window can
forget it the moment it is sent. It goes when it is kept, when the field is put away, when another is
tried."""

from __future__ import annotations

import json
import secrets
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Literal

import httpx

from athena import clock
from athena import engine as engine_mod
from athena.codes import said
from athena.contracts import (
    KeyCheck,
    KeyKind,
    KeyList,
    KeyOwner,
    KeyProvider,
    KeyRef,
    KeyRow,
    KeySource,
    KeyTried,
    KeyUnchecked,
)
from athena.engine import KEYED, PROVIDER_NAMES
from athena.errors import ApiError
from athena.keydesk import check, shapes
from athena.keys import DRAWERS, ENV_NAMES, KEY_MAX, OS_SEALS, PROVIDERS, KeyStore
from athena.spend import month_of
from athena.usage import admin_keys

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.usage.costs import Report

#: How long a key that could not be checked waits for a yes.
HELD_S = 300.0
#: How long the field Athena opened counts as open; after it nobody waits for an answer any more.
ASKED_FOR = timedelta(minutes=15)
#: How many answers to her asks are remembered for her next turns.
TOLD_MAX = 6
KINDS: tuple[KeyKind, ...] = ("model", "admin", "drawing")
How = Literal["works", "unchecked", "closed", "refused"]


def variable(ref: KeyRef) -> str:
    return _VARIABLES[(ref["kind"], ref["provider"])]


#: Every key Athena can have, and the environment's name for it.
_VARIABLES: dict[tuple[KeyKind, KeyOwner], str] = {
    **{("model", p): ENV_NAMES[p] for p in PROVIDERS},
    **{("admin", p): name for p, name in admin_keys.ENV_NAMES.items()},
    **{("drawing", p): ENV_NAMES[p] for p in DRAWERS},
}


def named(kind: object, provider: object) -> KeyRef:
    """The key a caller names, or ApiError."""
    for k, p in _VARIABLES:
        if (k, p) == (kind, provider):
            return {"provider": p, "kind": k}
    if kind == "admin" and provider == "meta":
        raise ApiError("bad_request", said("keys.no_report"))
    raise ApiError(
        "unknown_ref",
        f"a key is one of {', '.join(PROVIDERS)}, and a model or an admin key; or a drawing key of "
        f"{', '.join(DRAWERS)}",
    )


def _reader(ref: KeyRef) -> KeyProvider | None:
    """Whose costs an admin key reads; None for a key of another kind."""
    provider = ref["provider"]
    return provider if ref["kind"] == "admin" and provider != "leonardo" else None


def unfit(kind: KeyKind, provider: KeyOwner, key: str) -> ApiError | None:
    """Why `key` goes nowhere at all, in words that never quote it; None when its provider may be asked."""
    why = None
    if not key:
        why = said("keys.empty")
    elif any(c.isspace() for c in key):
        why = said("keys.spaces")
    elif len(key) > KEY_MAX:
        why = said("keys.long")
    elif not (key.isascii() and key.isprintable()):  # a client's own error about a header would quote it
        why = said("keys.odd")
    elif (looks := shapes.of(key)) is not None and looks["provider"] != provider:
        why = said("keys.other", provider=PROVIDER_NAMES[looks["provider"]])
    elif kind == "model" and key.startswith(("sk-ant-admin", "sk-admin-")):
        why = said("keys.is_admin")
    elif kind == "admin" and provider != "leonardo" and admin_keys.fault(provider, key) is not None:
        why = said("keys.is_model")
    return ApiError("bad_request", why) if why is not None else None


@dataclass
class _Held:
    token: str
    ref: KeyRef
    key: str = field(repr=False)


@dataclass
class _Asked:
    ref: KeyRef
    space_id: str
    at: datetime
    refused: bool = False


@dataclass(frozen=True)
class Told:
    """What came of a field she opened, for her next turns in that place."""

    ref: KeyRef
    space_id: str
    at: str
    how: How
    why: KeyUnchecked | None = None


class KeyDesk:
    def __init__(self) -> None:
        #: Answers in place of the providers, in a sample world and in tests; what it says is simulated.
        self.stand_in: httpx.BaseTransport | None = None
        self._lock = threading.Lock()
        self._held: _Held | None = None
        self._timer: threading.Timer | None = None
        self._asked: _Asked | None = None
        self._told: list[Told] = []
        #: Moves when the field is put away: a check that comes back after that saves nothing.
        self._sitting = 0

    # --- what there is ------------------------------------------------------------------------------------

    def view(self, daemon: Daemon, keys: KeyStore) -> KeyList:
        on = self._runs_on(daemon, keys)
        rows = [self._model(daemon, keys, p, on) for p in PROVIDERS]
        rows += [self._admin(daemon, p) for p in PROVIDERS if p in admin_keys.ENV_NAMES]
        rows += [self._drawing(daemon, keys, p) for p in DRAWERS]
        out: KeyList = {
            "keys": rows,
            "sealed": keys.seal_kind in OS_SEALS,
            "local_only": daemon.settings.local_only(),
        }
        if (asked := self.asked()) is not None:
            out["asked"] = asked
        if self.stand_in is not None:
            out["simulated"] = True
        return out

    def _runs_on(self, daemon: Daemon, keys: KeyStore) -> Any:
        try:
            return engine_mod.daemon_status(daemon, keys)["engine"]
        except engine_mod.EngineError:  # an engine this version does not know runs on no key
            return None

    def _model(self, daemon: Daemon, keys: KeyStore, provider: KeyProvider, on: Any) -> KeyRow:
        row = self._row(daemon, {"provider": provider, "kind": "model"}, keys.source(provider))
        if KEYED.get(on) == provider:
            row["engine"] = on
        rows = daemon.store.query("SELECT engine FROM spaces WHERE engine IS NOT NULL AND engine != ''")
        if projects := sum(KEYED.get(r["engine"]) == provider for r in rows):
            row["projects"] = projects
        if (spent := daemon.usage.money.key_for(daemon, provider)) is not None:
            row["spent_usd"] = spent["spent_usd"]
        return row

    def _admin(self, daemon: Daemon, provider: KeyProvider) -> KeyRow:
        money = daemon.usage.money
        source = money.admin_source(provider)
        row = self._row(daemon, {"provider": provider, "kind": "admin"}, source)
        if source != "absent" and (known := money.key_for(daemon, provider)) is not None:
            row["real"] = known["real"]
        return row

    def _drawing(self, daemon: Daemon, keys: KeyStore, provider: KeyOwner) -> KeyRow:
        row = self._row(daemon, {"provider": provider, "kind": "drawing"}, keys.source(provider))
        spent = daemon.spend.spent_everywhere(month_of(clock.now()), ("leonardo",))
        if spent or row["source"] != "absent":
            row["spent_usd"] = spent
        return row

    def _row(self, daemon: Daemon, ref: KeyRef, source: KeySource) -> KeyRow:
        provider, kind = ref["provider"], ref["kind"]
        row: KeyRow = {
            "provider": provider,
            "kind": kind,
            "source": source,
            "variable": variable(ref),
        }
        if source in ("sealed", "file", "memory"):
            note = _note(daemon, ref)
            if isinstance(note.get("saved"), str):
                row["saved"] = note["saved"]
            if note.get("checked") is True:
                row["checked"] = True
        return row

    # --- a key comes --------------------------------------------------------------------------------------

    def offer(self, daemon: Daemon, keys: KeyStore, ref: KeyRef, raw: object) -> KeyTried:
        """Asks the provider about the key and seals it when it works. Blocking."""
        if not isinstance(raw, str):
            raise ApiError("bad_request", "send the key as text")
        kind, provider, key = ref["kind"], ref["provider"], raw.strip()
        if (fault := unfit(kind, provider, key)) is not None:
            raise fault
        self._outside(daemon, keys, ref)
        with self._lock:
            self._drop()
            sitting = self._sitting
        what: KeyCheck = "unchecked"
        why: KeyUnchecked | None = "local_only"
        report: Report | None = None
        if not daemon.settings.local_only():
            what, why, report = check.ask(kind, provider, key, clock.now(), transport=self.stand_in)
        out: KeyTried = {"provider": provider, "kind": kind, "check": what, "kept": False}
        if why is not None:
            out["why"] = why
        if self.stand_in is not None:
            out["simulated"] = True
        with self._lock:
            if sitting != self._sitting:  # the field was put away meanwhile
                return out
            if what == "refused":
                if self._asked is not None and self._asked.ref == ref:
                    self._asked.refused = True
                return out
            if what == "unchecked":
                out["held"] = self._hold(ref, key)
                return out
        self._keep(daemon, keys, ref, key, report, checked=True)
        self._answered(ref, "works")
        out["kept"] = True
        return out

    def keep(self, daemon: Daemon, keys: KeyStore, token: object) -> KeyTried:
        """Seals the one that could not be checked, as the person says."""
        with self._lock:
            held = self._held
            if held is None or not isinstance(token, str) or not secrets.compare_digest(held.token, token):
                raise ApiError("bad_request", said("keys.gone"))
            self._drop()
        self._keep(daemon, keys, held.ref, held.key, None, checked=False)
        self._answered(held.ref, "unchecked")
        return {
            "provider": held.ref["provider"],
            "kind": held.ref["kind"],
            "check": "unchecked",
            "kept": True,
        }

    def close(self) -> None:
        """The field was put away: what it held goes, and she is told when it was hers."""
        with self._lock:
            self._sitting += 1
            self._drop()
            asked = self._asked
        if asked is not None:
            self._answered(asked.ref, "refused" if asked.refused else "closed")

    def remove(self, daemon: Daemon, keys: KeyStore, ref: KeyRef) -> None:
        self._outside(daemon, keys, ref)
        if (admin := _reader(ref)) is not None:
            daemon.usage.money.clear_admin_key(admin)
        else:
            keys.delete(ref["provider"])
        note_gone(daemon, ref)
        self._moved(daemon, keys, ref)

    def _outside(self, daemon: Daemon, keys: KeyStore, ref: KeyRef) -> None:
        """A key from the environment wins over a saved one and is not Athena's to change."""
        admin = _reader(ref)
        source = keys.source(ref["provider"]) if admin is None else daemon.usage.money.admin_source(admin)
        if source == "env":
            raise ApiError("bad_request", said("keys.outside", variable=variable(ref)))

    def _keep(
        self, daemon: Daemon, keys: KeyStore, ref: KeyRef, key: str, report: Report | None, *, checked: bool
    ) -> None:
        if (admin := _reader(ref)) is not None:
            daemon.usage.money.set_admin_key(admin, key, report)
        else:
            keys.save(key, ref["provider"])
        note_saved(daemon, ref, checked=checked)
        self._moved(daemon, keys, ref)

    def _moved(self, daemon: Daemon, keys: KeyStore, ref: KeyRef) -> None:
        if ref["kind"] == "model" and self._runs_on(daemon, keys) is not None:
            daemon.events.publish({"type": "engine", "status": engine_mod.daemon_status(daemon, keys)})
        daemon.usage.changed()
        daemon.events.publish({"type": "keys"})

    # --- the one that waits, under the lock ---------------------------------------------------------------

    def _hold(self, ref: KeyRef, key: str) -> str:
        held = self._held = _Held(secrets.token_urlsafe(16), ref, key)
        self._timer = threading.Timer(HELD_S, self._late, (held,))
        self._timer.daemon = True
        self._timer.start()
        return held.token

    def _late(self, held: _Held) -> None:
        with self._lock:
            if self._held is held:
                self._drop()

    def _drop(self) -> None:
        self._held = None
        if self._timer is not None:
            self._timer.cancel()
            self._timer = None

    # --- what she asked for, and what she is told ---------------------------------------------------------

    def show(self, daemon: Daemon, ref: KeyRef, space_id: str) -> None:
        """She asks for a key: the main window opens the field when it reads this."""
        with self._lock:
            self._asked = _Asked(ref, space_id, clock.now())
        daemon.events.publish({"type": "keys"})

    def asked(self) -> KeyRef | None:
        with self._lock:
            if self._asked is not None and clock.now() - self._asked.at > ASKED_FOR:
                self._asked = None
            return self._asked.ref if self._asked is not None else None

    def _answered(self, ref: KeyRef, how: How) -> None:
        with self._lock:
            asked, self._asked = self._asked, None
            if asked is None:
                return
            if asked.ref != ref:  # another key than the one she asked for: hers was put away
                ref, how = asked.ref, "closed"
            self._told = [*self._told, Told(ref, asked.space_id, clock.now_iso(), how)][-TOLD_MAX:]

    def told(self, space_id: str, since: str) -> list[Told]:
        with self._lock:
            return [t for t in self._told if t.space_id == space_id and t.at >= since]


# --- when a key was saved: a row of the settings, by its name, never a letter of it ------------------------


def _name(ref: KeyRef) -> str:
    return f"key_note.{ref['kind']}.{ref['provider']}"


def _note(daemon: Daemon, ref: KeyRef) -> dict[str, Any]:
    try:
        read = json.loads(daemon.settings.get(_name(ref)) or "{}")
    except ValueError:
        return {}
    return read if isinstance(read, dict) else {}


def note_saved(daemon: Daemon, ref: KeyRef, *, checked: bool) -> None:
    daemon.settings.set(_name(ref), json.dumps({"saved": clock.now_iso(), "checked": checked}))


def note_gone(daemon: Daemon, ref: KeyRef) -> None:
    daemon.settings.set(_name(ref), "{}")
