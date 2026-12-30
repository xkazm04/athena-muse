"""Sending one in: her package as a file where the person finds it, and the address of the form that asks for
it. Nothing is sent and nothing is opened: the person puts the file into the form themselves.

The address names only what comes out of a list: her id, what she is made of, which app this is. Her name and
her words are in the file and nowhere in the address, which a browser keeps and a server logs."""

from __future__ import annotations

import contextlib
from pathlib import Path
from urllib.parse import urlencode

from athena.contracts import VERSION, AthenaCard

REPOSITORY = "https://github.com/xkazm04/athena-muse"
#: The form in the repository's `.github/ISSUE_TEMPLATE/`; `athena`, `matter` and `version` are its fields.
FORM = "athena.yml"
_NAMES_MAX = 1000


def downloads() -> Path | None:
    """The person's Downloads, when there is one."""
    with contextlib.suppress(RuntimeError, OSError):  # a computer that knows no home
        found = Path.home() / "Downloads"
        return found if found.is_dir() else None
    return None


def file_name(id: str) -> str:
    return f"athena-{id}.zip"


def write(raw: bytes, id: str, folder: Path) -> Path:
    """The file, under a name nothing there has yet: a file of the person's is never written over."""
    name = file_name(id).removesuffix(".zip")
    for n in range(1, _NAMES_MAX):
        path = folder / (f"{name}.zip" if n == 1 else f"{name} ({n}).zip")
        try:
            with path.open("xb") as f:
                try:
                    f.write(raw)
                    f.flush()
                except OSError:
                    f.close()
                    path.unlink(missing_ok=True)
                    raise
            return path
        except FileExistsError:
            continue
    raise FileExistsError(f"{folder} holds too many of her")


def form_url(card: AthenaCard) -> str:
    fields = {"template": FORM, "athena": card["id"], "version": VERSION}
    if "matter" in card:
        fields["matter"] = card["matter"]
    return f"{REPOSITORY}/issues/new?{urlencode(fields)}"
