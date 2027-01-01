"""Projects (wire: spaces)."""

from __future__ import annotations

import builtins
import json
import re
import sqlite3
import typing
from pathlib import Path
from typing import Any, NamedTuple, cast
from urllib.parse import urlsplit

from athena import copies, leftovers, memory_told
from athena import engine as engine_mod
from athena.busy import Busy
from athena.clock import mint, now_iso
from athena.codes import Said, closed, said
from athena.contracts import (
    APPS_MAX,
    BRIEF_MAX,
    CHARACTER_PRESETS,
    CHARACTER_WHY_MAX,
    HUE_MAX,
    NAME_MAX,
    SPACE_PREFIX,
    Character,
    CharacterAxes,
    CharacterBy,
    Palette,
    Phrase,
    PhraseValue,
    SightClosed,
    SpaceCounts,
    SpaceErased,
    SpaceGoals,
    SpaceLooked,
    SpacePhase,
    SpaceSummary,
)
from athena.errors import ApiError
from athena.keys import KeyStore
from athena.many import stand
from athena.memory import forget_about, keep_gone, unheld
from athena.peer.replicate import conflicts_dir, drop_conflicts
from athena.settings import ACTIVE_SPACE_KEY, Settings
from athena.store import (
    AGENT_TABLES,
    APP_TABLES,
    AUDIT_TABLES,
    BOTH_TABLES,
    BUILDUP_TABLES,
    CONSULT_TABLES,
    COUNTED,
    DEVELOP_TABLES,
    ERASED_SPACE,
    FRONT_TABLES,
    LAB_TABLES,
    LINK_TABLES,
    MAKING_TABLES,
    MANY_TABLES,
    OPEN_TABLES,
    PAGE_TABLES,
    PEOPLE_TABLES,
    READ_TABLES,
    READING_TABLES,
    RECORD_TABLES,
    REPLAY_TABLES,
    RUN_TABLES,
    SPEND_TABLES,
    TIDY_TABLES,
    TWIN_TABLES,
    Store,
)
from athena.usage.params import Params

_DEFAULT_PORTS = {"http": 80, "https": 443}
MODEL_MAX = 100  # a project's own model name (ADR 0032 as amended)


class Marks(NamedTuple):
    built: set[str]  # a signed build-up made a workspace for it
    labs: set[str]  # a design in Think lab (ADR 0101)
    holds: set[str]  # a file, a site, an app or a twin is in it
    folders: set[str]  # it was pointed at a folder
    goals: dict[str, SpaceGoals]  # an open-ended project's
    looked: dict[str, SpaceLooked]  # one she looks after and works nothing in (ADR 0189)


#: Every project's memory counts, newest open draft and marks, and which are closed to the talk outside
#: them, read once for the list (ADR 0061).
Grouped = tuple[dict[str, SpaceCounts], Marks, dict[str, SightClosed]]

#: A project's life: where each phase may go next. Closed goes nowhere (erase still removes it).
PHASE_NEXT: dict[SpacePhase, tuple[SpacePhase, ...]] = {
    "active": ("delivered",),
    "delivered": ("active", "closed"),
    "closed": (),
}


#: A project, as against a need not kept yet (LIFECYCLE.md), which the cap and the list leave out.
PROJECT = "COALESCE(life, '') != 'once'"
NEED = "life = 'once'"
#: One of them whose build-up is still talked about: it is neither a need nor a project yet (ADR 0138).
TALK = f"{NEED} AND expires IS NULL"

#: Which projects a grouped read is about: a condition over `space_id`, and its parameters.
Scope = tuple[str, tuple[Any, ...]]
EVERY: Scope = ("1", ())


def _bad(reason: str) -> ApiError:
    return ApiError("bad_request", reason)


_BARE_HOST = re.compile(r"[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*(:\d+)?/?")


def normalise_origin(raw: str) -> str:
    """`scheme://host[:port]`, http(s) only, lower-cased, default port dropped; a path, query or user
    part is refused with ApiError("bad_request"). A bare host (`example.com`) is read as https: the
    person types an address the way a browser accepts it."""
    if not isinstance(raw, str):
        raise _bad("an app must be a web address")
    text = raw.strip()
    if "://" not in text and _BARE_HOST.fullmatch(text):
        text = "https://" + text
    try:
        parts = urlsplit(text)
        port = parts.port
    except ValueError:
        raise _bad(f"not a web address: {text[:80]}") from None
    scheme = parts.scheme.lower()
    host = parts.hostname
    if scheme not in _DEFAULT_PORTS or not host:
        raise _bad("an app address must start with http:// or https://")
    if parts.username is not None or parts.password is not None or "@" in parts.netloc:
        raise _bad("an app address cannot carry a user name")
    if parts.path not in ("", "/") or parts.query or parts.fragment or text.endswith(("?", "#")):
        raise _bad("an app address is the site only, with no path, query or fragment")
    if ":" in host:
        host = f"[{host}]"
    suffix = "" if port is None or port == _DEFAULT_PORTS[scheme] else f":{port}"
    return f"{scheme}://{host}{suffix}"


def _name(v: Any) -> str:
    if not isinstance(v, str):
        raise _bad("name must be text")
    name = " ".join(v.split())
    if not 1 <= len(name) <= NAME_MAX:
        raise _bad(f"name must be 1 to {NAME_MAX} characters")
    return name


def _brief(v: Any) -> str:
    if not isinstance(v, str):
        raise _bad("brief must be text")
    if len(v) > BRIEF_MAX:
        raise _bad(f"brief is over {BRIEF_MAX} characters")
    return v


def _apps(v: Any) -> list[str]:
    if not isinstance(v, list):
        raise _bad("apps must be a list")
    out: list[str] = []
    for item in v:
        origin = normalise_origin(item)
        if origin not in out:
            out.append(origin)
    if len(out) > APPS_MAX:
        raise _bad(f"more than {APPS_MAX} apps")
    return out


def model_word(v: Any) -> str:
    """A model's name as the person sends it, checked; "" is the engine's default."""
    if not isinstance(v, str):
        raise _bad("send the model as text")
    name = v.strip()
    if len(name) > MODEL_MAX or any(c.isspace() for c in name):
        raise _bad(f"a model is a name without spaces, at most {MODEL_MAX} characters")
    return name


def _hue(v: Any) -> int:
    if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= HUE_MAX:
        raise _bad(f"hue must be a whole number from 0 to {HUE_MAX}")
    return v


#: The values each of a character's six axes takes, as the contract names them (ADR NEXT-a, lumen.md).
AXES: dict[str, tuple[str, ...]] = {
    axis: typing.get_args(hint) for axis, hint in typing.get_type_hints(CharacterAxes).items()
}
_CHARACTER_KEYS = frozenset({*AXES, "preset", "hue", "by", "why", "palette"})
#: The palettes a character may wear (COMPOSITION.md 7); omitted, the person's own.
PALETTES: tuple[str, ...] = typing.get_args(Palette)


def _refused(code: str, **values: PhraseValue) -> ApiError:
    return ApiError("bad_request", said(code, **values))


def _shown(value: Any) -> str:
    """What was sent, as a refusal names it: on one line, at most 40 characters."""
    return " ".join(str(value).split())[:40]


def character_of(raw: Any, by: CharacterBy) -> Character:
    """A page's character checked strictly, as `by` sets it: a known preset, each axis one of its values,
    a hue from 0 to HUE_MAX, a palette when one is named, and on Athena's a `why` of one sentence at most
    CHARACTER_WHY_MAX long. The `by` sent is never read, and the person's keeps no `why`.
    ApiError("bad_request") in plain words."""
    if not isinstance(raw, dict):
        raise _refused("character.not_one")
    extra = sorted(str(k) for k in set(raw) - _CHARACTER_KEYS)
    if extra:
        raise _refused("character.extra", key=_shown(extra[0]))
    preset = raw.get("preset")
    if not isinstance(preset, str) or preset not in CHARACTER_PRESETS:
        presets: list[str | Phrase] = list(CHARACTER_PRESETS)
        raise _refused("character.preset", preset=_shown(preset), presets=presets)
    out: dict[str, Any] = {}
    for axis, values in AXES.items():
        value = raw.get(axis)
        if not isinstance(value, str) or value not in values:
            named: list[str | Phrase] = list(values)
            raise _refused("character.axis", axis=axis, values=named, value=_shown(value))
        out[axis] = value
    hue = raw.get("hue")
    if isinstance(hue, bool) or not isinstance(hue, int) or not 0 <= hue <= HUE_MAX:
        raise _refused("character.hue", most=HUE_MAX)
    out |= {"preset": preset, "hue": hue, "by": by}
    palette = raw.get("palette")
    if palette is not None:  # COMPOSITION.md 7: the look carries its palette; omitted, the person's
        if not isinstance(palette, str) or palette not in PALETTES:
            named_palettes: list[str | Phrase] = list(PALETTES)
            raise _refused("character.palette", palettes=named_palettes, palette=_shown(palette))
        out["palette"] = palette
    why = raw.get("why")
    if by == "athena" and why is not None:
        line = " ".join(why.split()) if isinstance(why, str) else ""
        if not line or len(line) > CHARACTER_WHY_MAX:
            raise _refused("character.why", most=CHARACTER_WHY_MAX)
        out["why"] = line
    return cast("Character", out)


#: Core's turns that were about a project, or in which she spoke of it first (ADR 0119): an opening, a
#: nudge, how a handed task ended. Such a turn is one part, which holds the id of each project it names.
#: Known by the part and not by answering nothing: a reply stored before `answers` was kept says that too.
_TURNS_ABOUT_IT = (
    "space_id = '' AND (focus_space = :id OR (role = 'athena' "
    "AND json_extract(parts, '$[0].kind') IN ('opening', 'nudge', 'handed') AND instr(parts, :id) > 0))"
)


def _its_words(db: sqlite3.Connection, space_id: str, its_turns: str) -> set[str]:
    """Before its rows go: the ids of every memory that goes with the project, and of `its_turns`."""
    held = "SELECT id FROM {} WHERE space_id = :id OR (space_id = '' AND about = :id AND personal IS NULL)"
    tables = ("memory", "memory_trash", "memory_was")
    found = " UNION ".join([*map(held.format, tables), f"SELECT id FROM turns WHERE {its_turns}"])
    return {r[0] for r in db.execute(found, {"id": space_id})}


def _forget_cards(db: sqlite3.Connection, space_id: str) -> None:
    """In the erase's transaction: core's cards that would do something in the project, waiting or settled,
    with what came of them, and the lines that show them in a talk that was not about it (ADR 0119)."""
    cards = db.execute(
        "SELECT id, label FROM cards WHERE space_id = '' AND action IN ('remember', 'hand_over') "
        "AND json_extract(args, '$.space_id') = ?",
        (space_id,),
    ).fetchall()
    for card_id, label in cards:
        shown = db.execute(
            "SELECT id, parts FROM turns WHERE space_id = '' AND instr(parts, ?) > 0", (card_id,)
        ).fetchall()
        for turn_id, parts in shown:
            left = [p for p in json.loads(parts) if card_id != p.get("card_id") and label != p.get("label")]
            db.execute("UPDATE turns SET parts = ? WHERE id = ?", (json.dumps(left), turn_id))
        db.execute("UPDATE turns SET card_id = NULL WHERE card_id = ?", (card_id,))
        for table in ("receipts", "operations"):
            db.execute(f"DELETE FROM {table} WHERE card_id = ?", (card_id,))
        db.execute("DELETE FROM cards WHERE id = ?", (card_id,))


def _stored_character(text: str | None) -> Character | None:
    """The character a row keeps, while it still checks; one kept under axes or presets that have since
    changed reads as none chosen, never as a guess."""
    if not text:
        return None
    try:
        raw = json.loads(text)
        return character_of(raw, "athena" if raw.get("by") == "athena" else "person")
    except (ValueError, AttributeError, ApiError):
        return None


def _stays(engine: str, model: str) -> bool:
    """Whether a turn's words stay on this computer on this engine and model: local-only's own rule (ADR
    0034), and no model that its maker's servers answer for."""
    engine_id = engine_mod.known(engine)
    if engine_id is None or engine_mod.leaves_device(engine_id):
        return False
    return engine_id != "local" or not engine_mod.runs_elsewhere(model or engine_mod.engine_model(engine_id))


#: A project's id, as `mint` makes one.
SPACE_ID = re.compile(re.escape(SPACE_PREFIX) + r"[0-9a-f]{12}")


class Spaces:
    def __init__(self, store: Store, busy: Busy, data_dir: Path | None = None) -> None:
        self._store = store
        self._busy = busy
        self._data_dir = data_dir  # where an old draft's folder lives (ADR 0007); None = nothing on disk

    def _counts(self, scope: Scope) -> dict[str, SpaceCounts]:
        """Memory and record counts per project of `scope`, in one read each (ADR 0061)."""
        where, params = f"WHERE {scope[0]} ", scope[1]
        out: dict[str, SpaceCounts] = {}
        for c in self._store.query(
            f"SELECT space_id, kind, COUNT(*) AS n FROM memory {where}GROUP BY space_id, kind", params
        ):
            counts = out.setdefault(c["space_id"], {"episodes": 0, "facts": 0})
            counts["episodes" if c["kind"] == "episode" else "facts"] = c["n"]
        for c in self._store.query(
            "SELECT space_id, COUNT(*) AS n FROM (SELECT DISTINCT space_id, kind, key FROM records"
            f" {where}AND {COUNTED}) GROUP BY space_id",
            params,
        ):
            out.setdefault(c["space_id"], {"episodes": 0, "facts": 0})["records"] = c["n"]
        return out

    def _marked(self, scope: Scope) -> Marks:
        """What the projects of `scope` are marked with; one read for every mark, since the list has a
        bound on its reads."""
        where, params = f" WHERE {scope[0]}", scope[1]
        held = " UNION ".join(f"SELECT space_id FROM {t}{where}" for t in ("files", "sites", "apps", "twins"))
        rows = self._store.query(
            "SELECT space_id, 'built' AS mark, 0 AS done, 0 AS n, NULL AS folder, NULL AS body"
            f" FROM workspaces{where}"
            f" UNION ALL SELECT space_id, 'lab', 0, 0, NULL, NULL FROM labs{where}"
            f" UNION ALL SELECT space_id, 'holds', 0, 0, NULL, NULL FROM ({held})"
            " UNION ALL SELECT space_id, 'folder', 0, 0, NULL, NULL FROM"
            f" (SELECT space_id, folder FROM open_projects{where}) WHERE folder != ''"
            f" UNION ALL SELECT space_id, 'looked', 0, 0, folder, body FROM many_projects{where}"
            " UNION ALL SELECT space_id, 'goals', SUM(status = 'done'), COUNT(*), NULL, NULL FROM"
            " (SELECT space_id, json_extract(value, '$.status') AS status"
            f" FROM open_projects, json_each(body, '$.goals'){where})"
            " WHERE status != 'dropped' GROUP BY space_id",
            params * 9,
        )
        marks = Marks(set(), set(), set(), set(), {}, {})
        of = {"built": marks.built, "lab": marks.labs, "holds": marks.holds, "folder": marks.folders}
        for r in rows:
            if r["mark"] == "goals":
                marks.goals[r["space_id"]] = {"done": r["done"], "of": r["n"]}
            elif r["mark"] == "looked":
                marks.looked[r["space_id"]] = stand.shown(r["folder"], r["body"])
            else:
                of[r["mark"]].add(r["space_id"])
        return marks

    def _grouped(self, scope: Scope, rows: builtins.list[sqlite3.Row]) -> Grouped:
        return self._counts(scope), self._marked(scope), self.closed_to_talk(rows)

    def closed_to_talk(self, rows: builtins.list[sqlite3.Row]) -> dict[str, SightClosed]:
        """Which of these rows of `spaces` the conversation outside any project may not read, and why (ADR
        0119). The person's own word stands. Without one, a project on an engine of its own whose words
        stay on this computer, or one this version does not know, is closed while that conversation's leave
        it. A project without an engine of its own runs on the same one, so nothing more is read for it."""
        out: dict[str, SightClosed] = {r["id"]: "off" for r in rows if r["partner_sight"] == 0}
        kept_here = [
            r["id"]
            for r in rows
            if r["partner_sight"] is None
            and (own := (r["engine"] or "").strip())
            and (engine_mod.known(own) is None or _stays(own, r["model"] or ""))
        ]
        if kept_here and not self._talk_stays():
            out |= dict.fromkeys(kept_here, "local")
        return out

    def _talk_stays(self) -> bool:
        """Whether the words of the conversation outside any project stay on this computer."""
        settings = Settings(self._store)
        try:
            engine_id = engine_mod.choose(KeyStore(self._data_dir), settings.engine_choice())
        except engine_mod.EngineError:  # none this version can name: no project's words are risked on it
            return False
        return _stays(engine_id, settings.engine_model())

    def _summary(self, r: sqlite3.Row, grouped: Grouped | None = None) -> SpaceSummary:
        """One project's summary. `grouped`: every project's memory counts and marks, read once
        for the list (ADR 0061); without it, this project's are read."""
        counted, marks, closed_to_talk = grouped or self._grouped(("space_id = ?", (r["id"],)), [r])
        counts: SpaceCounts = counted.get(r["id"]) or {"episodes": 0, "facts": 0}
        summary: SpaceSummary = {
            "id": r["id"],
            "name": r["name"],
            "brief": r["brief"],
            "apps": json.loads(r["apps"]),
            "hue": r["hue"],
            "created": r["created"],
            "updated": r["updated"],
            "counts": counts,
        }
        kinds = json.loads(r["kinds"] or "[]")
        if kinds:  # business Phase 1: omitted when the project keeps no records
            summary["kinds"] = kinds
        if r["core_recall"] == 0:  # ADR 0038: omitted while core's facts come in (the default)
            summary["core_recall"] = False
        if r["id"] in closed_to_talk:  # ADR 0119: omitted while the talk outside it may read it
            summary["partner_sight"] = closed_to_talk[r["id"]]
        if r["phase"] in ("delivered", "closed"):  # omitted while active
            summary["phase"] = r["phase"]
        if r["life"] in ("once", "open"):  # omitted for a static project, the default
            summary["life"] = r["life"]
            if r["expires"]:
                summary["expires"] = r["expires"]
        if r["kept_turn"] is not None:  # kept from a need: the answer it was kept with, "" for none
            summary["kept_turn"] = r["kept_turn"]
        if r["id"] in marks.built:  # omitted for a project no build-up made: its workspace is not asked for
            summary["built_up"] = True
        if r["id"] in marks.labs:  # omitted for every other project
            summary["lab"] = True
        if r["making"]:  # ADR 0192: the same
            summary["making"] = True
        if r["life"] == "open":
            if r["id"] in marks.goals:
                summary["goals"] = marks.goals[r["id"]]
        elif r["id"] in marks.folders:  # nothing works in its folder before the signature
            summary["onboarding"] = True
        elif r["id"] in marks.looked:  # what it is about lies in its folder: it is not empty
            pass
        elif r["life"] is None and r["kept_turn"] is None and r["id"] not in marks.labs and not r["making"]:
            holds = counts.get("records") or summary["apps"] or r["id"] in marks.holds
            words = counts["facts"] or counts["episodes"]  # what a build-up promised is more than words
            if not holds and (r["id"] in marks.built or not words):
                summary["empty"] = True
        if r["id"] in marks.looked:
            summary["looked"] = marks.looked[r["id"]]
        character = _stored_character(r["character"])
        if character is not None:  # ADR NEXT-a (lumen.md): omitted when none was chosen
            summary["character"] = character
        if r["engine"]:  # ADR 0032 as amended: omitted when the project follows Settings
            summary["engine"] = r["engine"]
            if r["model"]:
                summary["model"] = r["model"]
        return summary

    def list(self) -> list[SpaceSummary]:
        """Ordered by `updated` desc. Four reads, however many projects (ADR 0061). A need not kept
        yet is no project and is not listed (`needs` lists those)."""
        return self._listed(PROJECT, EVERY)  # what the needs hold is little, and cheaper read than left out

    def needs(self) -> builtins.list[SpaceSummary]:
        """The needs not kept yet (LIFECYCLE.md), the one last talked to first."""
        need = f"{NEED} AND expires IS NOT NULL"
        return self._listed(need, (f"space_id IN (SELECT id FROM spaces WHERE {need})", ()))

    def _listed(self, which: str, scope: Scope) -> builtins.list[SpaceSummary]:
        rows = self._store.query(f"SELECT * FROM spaces WHERE {which} ORDER BY updated DESC, rowid DESC")
        grouped = self._grouped(scope, rows)
        return [self._summary(r, grouped) for r in rows]

    def is_talk(self, space_id: str) -> bool:
        """Whether it is the place of a page a build-up is still talked about."""
        return bool(self._store.query(f"SELECT 1 FROM spaces WHERE id = ? AND {TALK}", (space_id,)))

    def keep_talk(self, space_id: str, patch: dict[str, Any]) -> SpaceSummary:
        """The signature: the place of the talk is a project from now on, named and briefed by it."""
        with self._store.tx() as db:
            self.ensure_room()
            db.execute(f"UPDATE spaces SET life = NULL, expires = NULL WHERE id = ? AND {TALK}", (space_id,))
            return self._update(space_id, patch)

    def is_need(self, space_id: str) -> bool:
        """True for a need not kept yet: a space, but no project."""
        if not space_id:
            return False
        return bool(self._store.query("SELECT 1 FROM spaces WHERE id = ? AND life = 'once'", (space_id,)))

    def get(self, space_id: str) -> SpaceSummary:
        """ApiError("unknown_ref") when absent."""
        rows = self._store.query("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if not rows:
            raise ApiError("unknown_ref", "no such project")
        return self._summary(rows[0])

    def exists(self, space_id: str) -> bool:
        """True for CORE and for any space on record."""
        if space_id == "":
            return True
        return bool(self._store.query("SELECT 1 FROM spaces WHERE id = ?", (space_id,)))

    def full(self) -> Said | None:
        """Why no project can be added: as many are open as the setting `projects_max` allows. Closed
        ones do not count (ADR NEXT-ag)."""
        most = int(Params(Settings(self._store)).number("projects_max"))
        where = f"{PROJECT} AND COALESCE(phase, '') != 'closed'"
        open_now = self._store.query(f"SELECT COUNT(*) AS n FROM spaces WHERE {where}")[0]["n"]
        return said("refusals.projects_full", n=most) if open_now >= most else None

    def ensure_room(self) -> None:
        if (why := self.full()) is not None:
            raise ApiError("bad_request", why)

    def stamp_used(self, summaries: builtins.list[SpaceSummary], space_id: str | None = None) -> None:
        """Sets `used` on each summary, its last turn, the person's last step in its lab (ADR 0101) or in
        making an Athena there (ADR 0192), or `updated`, the latest of them, in one read: of one project,
        or of every one (ADR NEXT-ag)."""
        which, params = ("id = ?", (space_id,)) if space_id is not None else (PROJECT, ())
        last = {  # each looked up at the end of its index, so a long talk costs what a short one does
            r["id"]: r["last"]
            for r in self._store.query(
                "SELECT s.id, MAX(COALESCE((SELECT MAX(created) FROM turns WHERE space_id = s.id), ''),"
                " COALESCE((SELECT MAX(created) FROM lab_rounds WHERE space_id = s.id"
                " AND source NOT IN ('draft', 'page')), ''),"
                " COALESCE((SELECT MAX(created) FROM making_steps WHERE space_id = s.id"
                f" AND who = 'you'), '')) AS last FROM spaces s WHERE {which}",
                params,
            )
        }
        for summary in summaries:
            begun = summary["updated"]
            if "looked" in summary and begun == summary["created"]:
                begun = summary["looked"]["last"]  # it came in with dozens of others: its own days say more
            summary["used"] = max(begun, last.get(summary["id"], ""))

    def create(self, body: dict[str, Any]) -> SpaceSummary:
        """`{name, brief?, apps?, hue?}`; caps refused, never cut."""
        if "name" not in body:
            raise _bad("name is required")
        name = _name(body["name"])
        brief = _brief(body.get("brief", ""))
        apps = _apps(body.get("apps", []))
        hue = _hue(body["hue"]) if "hue" in body else None
        space_id = mint(SPACE_PREFIX)
        now = now_iso()
        with self._store.tx() as db:
            self.ensure_room()
            db.execute(
                "INSERT INTO spaces(id, name, brief, apps, hue, created, updated) VALUES (?,?,?,?,?,?,?)",
                (
                    space_id,
                    name,
                    brief,
                    json.dumps(apps),
                    hue if hue is not None else int(space_id[len(SPACE_PREFIX) :], 16) % (HUE_MAX + 1),
                    now,
                    now,
                ),
            )
        return self.get(space_id)

    def receive(self, space_id: str, name: str, brief: str, *, open_ended: bool) -> SpaceSummary:
        """A project another computer of the person has, under the id it has there (ADR 0206). In the
        caller's transaction."""
        if not SPACE_ID.fullmatch(space_id):
            raise _bad("that is no project's id")
        now = now_iso()
        with self._store.tx() as db:
            self.ensure_room()
            db.execute(
                "INSERT INTO spaces(id, name, brief, apps, hue, created, updated, life)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (
                    space_id,
                    _name(name),
                    _brief(brief),
                    "[]",
                    int(space_id[len(SPACE_PREFIX) :], 16) % (HUE_MAX + 1),
                    now,
                    now,
                    "open" if open_ended else None,
                ),
            )
        return self.get(space_id)

    def update(self, space_id: str, patch: dict[str, Any]) -> SpaceSummary:
        with self._store.tx():  # what the patch leaves out is written back, so nothing comes between
            return self._update(space_id, patch)

    def _update(self, space_id: str, patch: dict[str, Any]) -> SpaceSummary:
        current = self.get(space_id)  # unknown_ref first
        name = _name(patch["name"]) if "name" in patch else current["name"]
        brief = _brief(patch["brief"]) if "brief" in patch else current["brief"]
        apps = _apps(patch["apps"]) if "apps" in patch else current["apps"]
        if "apps" in patch and len(apps) > len(current["apps"]):  # ADR 0025: process apps share the cap
            wired = self._store.query("SELECT COUNT(*) AS n FROM apps WHERE space_id = ?", (space_id,))
            if len(apps) + wired[0]["n"] > APPS_MAX:
                raise _bad(f"a project holds at most {APPS_MAX} apps")
        hue = _hue(patch["hue"]) if "hue" in patch else current["hue"]
        sets = "name = ?, brief = ?, apps = ?, hue = ?, updated = ?"
        values: list[Any] = [name, brief, json.dumps(apps), hue, now_iso()]
        if "character" in patch:  # the person's, whatever `by` was sent; null clears it (ADR NEXT-a)
            raw = patch["character"]
            sets += ", character = ?"
            values.append(None if raw is None else json.dumps(character_of(raw, "person")))
        self._store.run(f"UPDATE spaces SET {sets} WHERE id = ?", (*values, space_id))
        return self.get(space_id)

    def set_character(self, space_id: str, character: Any) -> SpaceSummary | None:
        """Athena's character for a page (`by: "athena"`), checked as the person's is. None, and nothing
        written, while the one it keeps is the person's: Athena never overwrites it. A need kept as a
        project is the same space, so it keeps it. ApiError("unknown_ref") for a space not on record,
        ApiError("bad_request") for one that does not check. The caller publishes `space_changed`."""
        checked = character_of(character, "athena")
        with self._store.tx() as db:
            rows = db.execute("SELECT character FROM spaces WHERE id = ?", (space_id,)).fetchall()
            if not rows:
                raise ApiError("unknown_ref", "no such project")
            kept = _stored_character(rows[0]["character"])
            if kept is not None and kept["by"] == "person":
                return None
            db.execute(
                "UPDATE spaces SET character = ?, updated = ? WHERE id = ?",
                (json.dumps(checked), now_iso(), space_id),
            )
        return self.get(space_id)

    def phase(self, space_id: str) -> SpacePhase:
        """The project's phase; core, a project not on record and a row that does not read are
        `active` (a phase never fails a read)."""
        if space_id == "":
            return "active"
        rows = self._store.query("SELECT phase FROM spaces WHERE id = ?", (space_id,))
        value = rows[0]["phase"] if rows else None
        return cast("SpacePhase", value) if value in ("delivered", "closed") else "active"

    def ensure_open(self, space_id: str, doing: str) -> None:
        """ApiError("space_closed") naming what was refused when the project is closed."""
        if self.phase(space_id) == "closed":
            raise ApiError("space_closed", closed(doing))

    def set_phase(self, space_id: str, wanted: Any) -> tuple[SpaceSummary, bool]:
        """Moves the project along its life: active -> delivered, delivered -> active (grow) or
        closed. The same phase again changes nothing. Closing is refused while Athena works there
        (`busy.closing`). Answers the summary and whether it was closed just now, so the caller ends
        the access the project had given (agent leases)."""
        allowed = ("active", "delivered", "closed")
        if wanted not in allowed:
            raise _bad(f"phase must be one of {', '.join(allowed)}")
        target = cast("SpacePhase", wanted)
        current = self.get(space_id)  # unknown_ref first, core included
        now = current.get("phase", "active")
        if target == now:
            return current, False
        if target not in PHASE_NEXT[now]:
            if now == "closed":
                raise ApiError("space_closed", "A closed project stays closed; it can only be erased.")
            raise _bad("Deliver the project first: a project is closed after its delivery.")
        stored = None if target == "active" else target
        if target == "closed":
            with self._busy.closing(space_id):
                self._store.run(
                    "UPDATE spaces SET phase = ?, updated = ? WHERE id = ?", (stored, now_iso(), space_id)
                )
        else:
            self._store.run(
                "UPDATE spaces SET phase = ?, updated = ? WHERE id = ?", (stored, now_iso(), space_id)
            )
        return self.get(space_id), target == "closed"

    def set_core_recall(self, space_id: str, on: Any) -> SpaceSummary:
        """Whether core's facts reach this project's recall (ADR 0038). Core's exchanges never do,
        whatever this says. Core itself has no switch: ApiError("unknown_ref")."""
        if not isinstance(on, bool):
            raise _bad("on must be true or false")
        self.get(space_id)  # unknown_ref first, core included
        self._store.run(
            "UPDATE spaces SET core_recall = ?, updated = ? WHERE id = ?",
            (1 if on else 0, now_iso(), space_id),
        )
        return self.get(space_id)

    def set_partner_sight(self, space_id: str, on: Any) -> SpaceSummary:
        """Whether the conversation outside any project may read this one (ADR 0119): the person's word,
        over what its engine would say. It is no work in the project, so `updated` stays. Core has no
        switch: ApiError("unknown_ref")."""
        if not isinstance(on, bool):
            raise _bad("on must be true or false")
        self.get(space_id)  # unknown_ref first, core included
        self._store.run("UPDATE spaces SET partner_sight = ? WHERE id = ?", (1 if on else 0, space_id))
        return self.get(space_id)

    def engine_of(self, space_id: str) -> tuple[str, str] | None:
        """The project's own engine and model ("" for the engine's default), or None when it follows
        the Settings choice (and for the core, which has no engine of its own)."""
        if not space_id:
            return None
        rows = self._store.query("SELECT engine, model FROM spaces WHERE id = ?", (space_id,))
        if not rows or not rows[0]["engine"]:
            return None
        return str(rows[0]["engine"]), str(rows[0]["model"] or "")

    def set_engine(self, space_id: str, engine: str, model: str = "") -> SpaceSummary:
        """Stores the project's own engine and model. The engine is checked by the caller (it needs
        the keys); the model is any name without spaces, up to MODEL_MAX characters."""
        self.get(space_id)  # unknown_ref first
        self._store.run(
            "UPDATE spaces SET engine = ?, model = ?, updated = ? WHERE id = ?",
            (engine, model_word(model), now_iso(), space_id),
        )
        return self.get(space_id)

    def clear_engine(self, space_id: str) -> SpaceSummary:
        """Puts the project back on the Settings choice."""
        self.get(space_id)
        self._store.run(
            "UPDATE spaces SET engine = NULL, model = NULL, updated = ? WHERE id = ?", (now_iso(), space_id)
        )
        return self.get(space_id)

    def erase(self, space_id: str) -> SpaceErased:
        """Under `busy.closing`: deletes stamped memory (its trash and its past too, ADR 0039), the
        conversation, cards, drafts (rows, then their folders once the rows are gone), files, sites (ADR
        0014), records and the report (business Phase 1), every twin and its parts, its apps and their
        sealed tokens (ADR 0025), the agents it connected and their notes, what connected apps did in
        it, the receipts of what was done in it (ADR 0041), the drafts the person judged (ADR 0053), the
        composer's draft (ADR 0050), the people it is shared with, its invitations, envelopes and outbox
        (ADR 0066), then the space.
        Its facts' ids are kept, no words, and its model calls stay on the ledger under no project
        (ADR 0058); once the rows are gone the log is emptied and the replication conflicts kept for its
        memories go, with the copy made before an upgrade, so its words are in no file. What was said about
        it outside any project goes too: core's memories and turns about it, what she said first of it, and
        the cards that would have done something in it (ADR 0119); they are counted with its own. A file
        another program holds does not stop it: `left` is answered and the folders stay owed (ADR NEXT-ag).
        A project's runs end after this, so their folder waits for `settle`."""
        if space_id == "" or not self.exists(space_id):
            raise ApiError("unknown_ref", "no such project")
        from athena.links.store import unname  # imported here: the links store admits through this module

        with self._busy.closing(space_id), self._store.tx() as db:
            counts = {
                r["kind"]: r["n"]
                for r in db.execute(
                    "SELECT kind, COUNT(*) AS n FROM memory WHERE space_id = ? GROUP BY kind", (space_id,)
                )
            }
            its_turns = f"space_id = :id OR ({_TURNS_ABOUT_IT})"
            found = db.execute(f"SELECT COUNT(*) FROM turns WHERE {its_turns}", {"id": space_id})
            (turns,) = found.fetchone()
            drafts = [r[0] for r in db.execute("SELECT id FROM drafts WHERE space_id = ?", (space_id,))]
            sealed = [
                r[0]
                for r in db.execute(
                    "SELECT app_id FROM apps WHERE space_id = ? AND token_sealed IS NOT NULL", (space_id,)
                )
            ]
            leftovers.owe(self._data_dir, space_id, drafts)  # ADR NEXT-ag: before the rows go
            copies.owe(self._data_dir)  # ADR 0174: a copy made before an upgrade holds its words too
            its_words = _its_words(db, space_id, its_turns)
            keep_gone(db, space_id, now_iso())  # ADR 0058: its facts' ids, no words, no project
            also = forget_about(db, space_id, now_iso())  # ADR 0119: before the turns that name it go
            db.execute(f"DELETE FROM turns WHERE {its_turns}", {"id": space_id})
            _forget_cards(db, space_id)
            # ADR 0066: a shared project's people go with it: every membership, open invitation, the
            # offer that brought it here, its envelopes and its outbox. Nobody is told; nothing is sent.
            for (share_id,) in db.execute(
                "SELECT share_id FROM people_projects WHERE space_id = ?", (space_id,)
            ).fetchall():
                for table in PEOPLE_TABLES:
                    db.execute(f"DELETE FROM {table} WHERE share_id = ?", (share_id,))
            kept = ("memory", "memory_trash", "memory_was", "turns", "cards", "page_reads", "drafts")
            erased = (
                "files",
                "sites",
                *RECORD_TABLES,
                *TWIN_TABLES,
                *APP_TABLES,
                *AGENT_TABLES,
                *LINK_TABLES,
                *AUDIT_TABLES,
                *REPLAY_TABLES,
                *SPEND_TABLES,  # ADR 0062: its calls' holds; a call still running files its row as erased
                *BUILDUP_TABLES,  # ADR 0091: the build-ups that made or grow it, and its workspace spec
                *DEVELOP_TABLES,  # ADR 0094: the path it signed and its outcome as it stood then
                *RUN_TABLES,  # what agents did here (LIFECYCLE.md, 6); their folders go before this
                *BOTH_TABLES,  # ADR 0206: what it knows of its copies elsewhere, which stay
                *OPEN_TABLES,  # LIFECYCLE.md: its folder, roadmap and how it is worked
                *READING_TABLES,  # ADR 0197: how she read it
                *MANY_TABLES,  # ADR 0189: the folder it stands for, which is not touched
                *LAB_TABLES,  # ADR 0101: its design and every round of it
                *CONSULT_TABLES,  # ADR 0135: what others said to its questions
                *READ_TABLES,  # ADR 0139: what she may read in it
                *TIDY_TABLES,  # ADR 0180: what she tidied by herself in it
                *PAGE_TABLES,  # its own page: kinds, versions, changes and what was put in
                *FRONT_TABLES,  # ADR 0240: the page over its folder; nothing of it lies in the folder
                *MAKING_TABLES,  # ADR 0192: the Athena made in it and every step; she stays on the shelf
                "people_projects",  # ADR 0066: the link to its share, once the share's rows are gone
            )
            for table in (*kept, *erased):
                db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))
            db.execute("DELETE FROM composer_drafts WHERE space_id = ?", (space_id,))  # ADR 0050
            # ADR 0197: a page of her journal that speaks of it holds its words, so the page goes
            pages = db.execute(
                "DELETE FROM journal WHERE EXISTS (SELECT 1 FROM json_each(projects) WHERE value = ?)",
                (space_id,),
            ).rowcount
            if memory_told.drop(db, its_words, now_iso()) or pages:
                self._store.tell(("journal", ""))
            # ADR 0058: what its model calls cost stays true on the costs page, under no project and
            # without what a row said about the project (its layout tag, an engine's error).
            db.execute(
                "UPDATE ledger SET space_id = ?, tag = NULL, error = NULL WHERE space_id = ?",
                (ERASED_SPACE, space_id),
            )
            unname(db, space_id)  # no connected app names it any more; one it alone reached reaches none
            db.execute("DELETE FROM spaces WHERE id = ?", (space_id,))
            db.execute(
                "UPDATE settings SET value = '' WHERE key = ? AND value = ?", (ACTIVE_SPACE_KEY, space_id)
            )
        from athena.apps.store import forget_tokens  # imported here: the apps store reads this module

        forget_tokens(self._data_dir, sealed)
        left = leftovers.clear(self._data_dir, self._store, space_id, drafts, keep_work=True)
        left = not copies.drop(self._data_dir) or left
        self._store.checkpoint()  # ADR 0058: secure delete zeroed the rows; the log held them too
        if self._data_dir is not None:
            drop_conflicts(conflicts_dir(self._data_dir), lambda ids: unheld(self._store, ids))
        out: SpaceErased = {
            "id": space_id,
            "episodes": counts.get("episode", 0) + also["episodes"],
            "facts": counts.get("fact", 0) + also["facts"],
            "turns": turns,
        }
        if left:
            out["left"] = True
        return out

    def settle(self, space_id: str) -> bool:
        """Once an erased project's runs have ended: the rest of what it owes. True while something is
        left."""
        return leftovers.clear(self._data_dir, self._store, space_id)
