"""Herself: the package a window made of her two pictures, taken in as a stranger's would be, and everything
that is changed in it afterwards (ADR 0192). The one part of a making that knows the shelf.

What the package says of who she is and how she was made is not believed: the making knows. Her picture's
bytes and her manifest are kept with the project for every version there was, so a step taken back puts the
one before on the shelf again.

The shelf has a lock of its own and asks the database while it holds it, so it is only ever called here
outside a transaction, under the making's lock."""

from __future__ import annotations

import hashlib
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from pathlib import Path
from typing import TYPE_CHECKING, Any

from athena.athenas import manifest
from athena.athenas.package import LOOK, MANIFEST, Package, changed, of_files, read
from athena.athenas.strict import text_of
from athena.codes import said
from athena.contracts import ATHENA_LINE_MAX, ATHENA_NAME_MAX, AthenaCard
from athena.errors import ApiError
from athena.makings import desk as desks
from athena.makings import session, state
from athena.makings.calls import FOLDER
from athena.makings.store import Kept, Makings
from athena.recipes.format import FIELDS

if TYPE_CHECKING:
    from athena.app import Daemon


def card(daemon: Daemon, kept: Kept) -> AthenaCard | None:
    """She as she lies on the shelf; None while she is not alive, or when the person took her away there."""
    if "her" not in kept:
        return None
    try:
        return daemon.athenas.card(kept["her_id"])
    except ApiError:
        return None


def made_like(daemon: Daemon, id: Any) -> dict[str, Any]:
    """How an Athena here or in the catalogue was made: her answers out of our own lists and nothing else of
    her, not her name, not her line, not who she is."""
    made = _made(daemon, id) if manifest.is_id(id) else None
    if made is None:
        raise ApiError("bad_request", said("makings.like_gone"))
    return {field: made[field] for field in FIELDS}


def _made(daemon: Daemon, id: str) -> Any:
    try:
        return daemon.athenas.card(id).get("made")
    except ApiError:  # not here: the person saw her in the catalogue
        entries = daemon.athenas.catalogue()["entries"]
        return next((e["card"].get("made") for e in entries if e["card"]["id"] == id), None)


# --- a version of hers -----------------------------------------------------------------------------------


@contextmanager
def _held(daemon: Daemon, space_id: str) -> Iterator[Kept]:
    """The making as it stands, with nobody else writing to it until the shelf and the making are both
    done."""
    with desks.of(daemon).lock(space_id):
        _, kept = session.stand(daemon, space_id)
        session.admit(daemon, space_id)
        yield kept


def _folder(daemon: Daemon, space_id: str) -> Path:
    if daemon.data_dir is None:
        raise ApiError("bad_request", said("athenas.nowhere"))
    return daemon.data_dir / "spaces" / space_id / FOLDER


def _package(daemon: Daemon, space_id: str, her: dict[str, Any], **values: Any) -> Package:
    """One version of hers, by the rules every package keeps to, with `values` changed."""
    where = _folder(daemon, space_id) / f"{her['look']}.webp"
    if not where.is_file():
        raise ApiError("bad_request", said("makings.alive_first"))
    raw = manifest.written(her["manifest"])
    package = of_files({MANIFEST: raw, LOOK: where.read_bytes()}, pinned=())
    return changed(package, **{"name": package.manifest["name"], **values})


def _shelved(daemon: Daemon, space_id: str, package: Package) -> dict[str, Any]:
    """On the shelf from now on, and what the making keeps to bring this version back."""
    daemon.athenas.keep(package, space_id)
    look, folder = package.files[LOOK], _folder(daemon, space_id)
    name = hashlib.sha256(look).hexdigest()[:16]
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.webp").write_bytes(look)
    return {"manifest": dict(package.manifest), "look": name}


def alive(daemon: Daemon, space_id: str, raw: bytes) -> None:
    """The window's package. Sent again, it is her next version under the same id."""
    with _held(daemon, space_id) as kept:
        hers = kept.get("kept")
        if hers is None:
            raise ApiError("bad_request", said("makings.picture.first"))
        if (state.picture(kept, hers["picture_id"]) or {}).get("fits") is False:
            raise ApiError("bad_request", said("makings.picture.unfit"))
        if "lids" not in hers:
            raise ApiError("bad_request", said("makings.lids_first"))
        package = read(raw, pinned=(), named=False)
        her = _shelved(daemon, space_id, changed(package, **_hers(kept, hers["picture_id"], package)))
        with session.step(daemon, space_id, "alive", picture_id=hers["picture_id"]) as (kept, _, _told):
            if kept.get("her") == her and kept["step"] != "alive":
                raise session.Nothing
            kept["her"], kept["alive"] = her, hers["picture_id"]
            state.after_alive(kept)


def _hers(kept: Kept, picture_id: str, package: Package) -> dict[str, Any]:
    """What the making knows better than the package that came."""
    row = state.picture(kept, picture_id)
    made = state.made_of(kept, row) if row is not None else {}
    called = kept.get("called", {})
    recipe = state.recipe_of(kept)
    whole = {"recipe": recipe.id, "version": recipe.version, **made} if set(made) == set(FIELDS) else None
    return {
        "id": kept["her_id"],
        "name": called.get("name") or said("makings.name").text,
        "line": called.get("line", ""),
        "day": kept.get("day", False),
        "matter": made.get("matter") or package.manifest.get("matter"),
        "made": whole,
        "by": None,
        "licence": None,
    }


# --- the day, her name -----------------------------------------------------------------------------------


def day(daemon: Daemon, space_id: str, want: bool) -> None:
    with _held(daemon, space_id) as kept:
        if "her" not in kept:
            raise ApiError("bad_request", said("makings.alive_first"))
        her = _shelved(daemon, space_id, _package(daemon, space_id, kept["her"], day=want))
        with session.step(daemon, space_id, "day", want=want) as (kept, _, _told):
            if kept.get("day") == want and kept["step"] != "day":
                raise session.Nothing
            kept["day"], kept["her"] = want, her
            if kept["step"] == "day":
                state.after_alive(kept)


def finish(daemon: Daemon, space_id: str, name: Any, line: Any, *, wear: bool) -> None:
    """Her name and her line, and the project named after her while it still has the name it was given
    here."""
    called = text_of(name, ATHENA_NAME_MAX + 1) if isinstance(name, str) else ""
    if not 1 <= len(called) <= ATHENA_NAME_MAX:
        raise ApiError("bad_request", said("makings.nameless", most=ATHENA_NAME_MAX))
    if line is not None and not isinstance(line, str):
        raise ApiError("bad_request", said("makings.words", most=ATHENA_LINE_MAX))
    with _held(daemon, space_id) as kept:
        if "her" not in kept:
            raise ApiError("bad_request", said("makings.alive_first"))
        had = kept.get("called", {}).get("line", "")
        hers = {"name": called, "line": text_of(line, ATHENA_LINE_MAX) if line is not None else had}
        her = _shelved(daemon, space_id, _package(daemon, space_id, kept["her"], **hers))
        form = daemon.settings.look()["form"]
        with session.step(daemon, space_id, "finish", **hers, wear=wear, form=form) as (kept, _, _told):
            if kept.get("called") == hers and kept["step"] == "done" and (not wear or form == kept["her_id"]):
                raise session.Nothing
            kept["called"], kept["her"] = hers, her
            _name_project(daemon, space_id, kept, called)
            state.go(kept, "done")
        daemon.events.publish({"type": "space_changed", "space_id": space_id})
        if wear:
            _wear(daemon, kept["her_id"])


def _name_project(daemon: Daemon, space_id: str, kept: Kept, name: str) -> None:
    if daemon.spaces.get(space_id)["name"] == kept["named"]:
        daemon.spaces.update(space_id, {"name": name})
        kept["named"] = name


def _wear(daemon: Daemon, form: str) -> None:
    daemon.events.publish({"type": "settings", "look": daemon.settings.set_look({"form": form})})


# --- one step back ---------------------------------------------------------------------------------------


def undo(daemon: Daemon, space_id: str) -> None:
    """The person's newest step, whatever it was. What it began ends; what was drawn stays."""
    makings = Makings(daemon.store)
    with _held(daemon, space_id) as kept:
        last = makings.last(space_id)
        if last is None:
            raise ApiError("bad_request", said("makings.nothing_back"))
        was = last.body["before"]
        _put_back(daemon, space_id, kept, was.get("her"))
        with session.changing(daemon, space_id) as kept:
            makings.amend(last, back=True)  # first, so that ending its work takes nothing back by itself
            for work in desks.of(daemon).all(space_id):
                if work.step == last.n:
                    session.end_work(daemon, space_id, kept, work, said("makings.overtaken"))
            name, kept_name = kept["named"], daemon.spaces.get(space_id)["name"]
            _unbring(kept, last.what, last.body)
            state.restore(kept, was, last.n)
            if kept["named"] != name == kept_name:
                daemon.spaces.update(space_id, {"name": kept["named"]})
            kept.pop("trouble", None)
            session.note(daemon, space_id, "undo", of=last.what, step=last.n)
        if last.what == "finish":
            daemon.events.publish({"type": "space_changed", "space_id": space_id})
            if last.body["wear"] and daemon.settings.look()["form"] == kept["her_id"] != last.body["form"]:
                _wear_again(daemon, last.body["form"])


def _put_back(daemon: Daemon, space_id: str, kept: Kept, was: dict[str, Any] | None) -> None:
    """The version of hers from before that step on the shelf, or none. Nothing when the person took her
    away there."""
    if kept.get("her") == was or card(daemon, kept) is None:
        return
    if was is None:
        daemon.athenas.remove(kept["her_id"])
    else:
        daemon.athenas.keep(_package(daemon, space_id, was), space_id)


def _unbring(kept: Kept, what: str, body: dict[str, Any]) -> None:
    """A picture the person brought leaves the making with that step. Its file stays in the project."""
    if what == "picture" and "round" in body:
        kept["rounds"] = [r for r in kept["rounds"] if r["n"] != body["round"]]
    if what == "lids":
        kept["lids"].pop(body["of"], None)
        if body.get("had"):
            kept["lids"][body["of"]] = body["had"]


def _wear_again(daemon: Daemon, form: str) -> None:
    with suppress(ApiError):  # the one worn before may be gone by now: she stays on
        _wear(daemon, form)
