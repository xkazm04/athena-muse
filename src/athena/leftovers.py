"""The folders an erased project or an old draft left on disk (ADR NEXT-ag).

On Windows a file another program holds open cannot be deleted, so a removal is owed until it is done.
The order is written under `<data_dir>/erased/` before the rows go: a file named after the project (or
the draft), its drafts' ids inside, taken away once every folder is gone. A start tries what is owed
again. Only an order removes anything, so a data folder whose database was lost keeps its files; and
only `spaces/<id>` and `drafts/<id>` inside the data folder, for an id no row holds, reached through no
link. A link found inside such a folder goes as a link: what it leads to is never touched. The copies made
before an upgrade are owed the same way, under the name `copies`."""

from __future__ import annotations

import logging
import os
import re
from collections.abc import Collection
from pathlib import Path

from athena import copies
from athena.contracts import SPACE_PREFIX
from athena.runs.git import delete_tree
from athena.store import Store

log = logging.getLogger(__name__)

ORDERS = "erased"
#: How a draft's folder is named. Nothing writes one any more; an old one is still swept with its project.
DRAFT_PREFIX = "drf_"
#: What a folder's name must be, to say which of the two it is and which table would still hold it.
_KINDS = (
    (re.compile(re.escape(SPACE_PREFIX) + r"[0-9A-Za-z]+"), "spaces"),
    (re.compile(re.escape(DRAFT_PREFIX) + r"[0-9a-f]{12}"), "drafts"),
)
#: The folder of a project's agent runs, which hold what puts the person's repository back.
_WORK = "work"


def _kind(name: str) -> str | None:
    return next((kind for shape, kind in _KINDS if shape.fullmatch(name)), None)


def _inside(data_dir: Path, folder: str, name: str) -> Path | None:
    """`<data_dir>/<folder>/<name>`, or None when a link on the way would take it somewhere else."""
    path = data_dir.resolve() / folder / name
    if os.path.normcase(os.path.realpath(path)) != os.path.normcase(path):
        log.warning("%s/%s is a link to somewhere else: nothing in it was removed", folder, name)
        return None
    return path


def _remove(path: Path) -> bool:
    try:
        return delete_tree(path)
    except Exception as e:  # whatever stops it, the order stays and a later start tries again
        log.warning("a folder of something erased was not removed (%s)", type(e).__name__)
        return False


def _remove_all_but_work(path: Path) -> bool:
    """A project's folder while its runs may still be ending: everything but their folder."""
    if not (path / _WORK).is_dir():
        return _remove(path)
    for child in path.iterdir():
        if child.name != _WORK:
            _remove(child)
    return False


def owe(data_dir: Path | None, owner: str, also: Collection[str] = ()) -> None:
    """Writes the order to remove `owner`'s folder, and those of `also`, before their rows go."""
    if data_dir is None or _kind(owner) is None:
        return
    order = _inside(data_dir, ORDERS, owner)
    if order is None:
        return
    try:
        order.parent.mkdir(parents=True, exist_ok=True)
        order.write_text("\n".join(also), encoding="utf-8")
    except OSError as e:  # the folders are still tried now, only not again
        log.warning("the order to remove an erased folder was not written (%s)", type(e).__name__)


def clear(
    data_dir: Path | None,
    store: Store,
    owner: str,
    also: Collection[str] = (),
    *,
    keep_work: bool = False,
) -> bool:
    """Carries `owner`'s order out; `also` stands in for one that could not be written. True while something
    is left. An id a row still holds (an erase that
    did not go through) is left alone and its order dropped. `keep_work` leaves a project's `work`
    folder for the call that follows the end of its runs."""
    if data_dir is not None and owner == copies.OWED.name:
        return not copies.drop(data_dir)  # ADR NEXT-up: they hold what was erased
    if data_dir is None or _kind(owner) is None:
        return False
    order = _inside(data_dir, ORDERS, owner)
    if order is None:
        return True
    try:
        also = order.read_text(encoding="utf-8").split()
    except FileNotFoundError:
        pass  # done already, or never written
    except (OSError, UnicodeDecodeError) as e:
        log.warning("an order to remove an erased folder was not read (%s)", type(e).__name__)
        return True
    left = False
    for name in (owner, *also):
        kind = _kind(name)
        if kind is None:
            log.warning("an order named something that is no project and no draft: nothing was removed")
            continue
        if store.query(f"SELECT 1 FROM {kind} WHERE id = ?", (name,)):
            continue
        path = _inside(data_dir, kind, name)
        if path is None:
            left = True
            continue
        gone = _remove_all_but_work(path) if keep_work and kind == "spaces" else _remove(path)
        left = left or not gone
    if not left:
        try:
            order.unlink(missing_ok=True)
        except OSError:
            return True
    return left


def sweep(data_dir: Path | None, store: Store) -> int:
    """At the daemon's start: every order still owed, tried again. Answers how many stay owed."""
    if data_dir is None:
        return 0
    orders = data_dir.resolve() / ORDERS
    if not orders.is_dir():
        return 0
    return sum(clear(data_dir, store, order.name) for order in list(orders.iterdir()))
