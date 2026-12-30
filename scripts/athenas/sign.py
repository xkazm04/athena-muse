"""The owner's side of a signed Athena (ADR 0192): makes the key, signs, checks, writes the catalogue.

    uv run python scripts/athenas/sign.py key <file>                       a new key, outside every repository
    uv run python scripts/athenas/sign.py pack <folder> <out.zip> --key <file>
    uv run python scripts/athenas/sign.py check <package.zip> [--key <file> | --public <key>]
    uv run python scripts/athenas/sign.py list <folder> --number <n> --key <file> [--withdraw <id> ...]

`key` writes the secret to the file it is given and prints the public half, which belongs into `PINNED` of
`src/athena/athenas/trust.py`. The secret is never printed, and nothing here sends anything. Keep a copy of
the file somewhere safe: without it nothing can be signed that an app already out there believes.

`pack` takes a folder with `manifest.json`, `look.webp` and, for one with a program, her scripts (`being.js`
and what it needs). It writes `code` into the manifest itself, from the scripts it finds. `list` reads every
package in `<folder>/packages/`, puts their pictures into `<folder>/pictures/`, writes `<folder>/list.json`;
without `--key` the list is good only for the folder inside the app.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from nacl import signing

from athena.athenas import archive, listing, manifest, package, still, trust
from athena.athenas.package import LOOK, MANIFEST
from athena.errors import ApiError
from athena.people.keys import b64, unb64

HEAD = "athena signing key, secret: whoever has this file can sign programs that run in the app"


class Wrong(Exception):
    """What the person at the command line is told."""


def _repository(path: Path) -> Path | None:
    """The repository `path` lies in: a secret does not belong into any."""
    return next((p for p in path.resolve().parents if (p / ".git").exists()), None)


def make_key(path: Path) -> str:
    """A new key in a file that is not there yet; answers its public half."""
    if (inside := _repository(path)) is not None:
        raise Wrong(f"{path} lies inside the repository {inside.name}. Name a place outside of it.")
    key = signing.SigningKey.generate()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        held = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        raise Wrong(f"{path} is there already and stays as it is.") from None
    with os.fdopen(held, "w", encoding="ascii", newline="\n") as f:
        f.write(f"{HEAD}\n{b64(bytes(key))}\n")
    return public(key)


def read_key(path: Path) -> signing.SigningKey:
    try:
        head, secret = path.read_text(encoding="ascii").split("\n")[:2]
        if head != HEAD:
            raise ValueError
        return signing.SigningKey(unb64(secret))
    except (OSError, ValueError, TypeError):  # never with what was read
        raise Wrong(f"{path} holds no signing key.") from None


def public(key: signing.SigningKey) -> str:
    return b64(bytes(key.verify_key))


def pack(folder: Path, key: signing.SigningKey) -> bytes:
    """The folder as a signed package, read back by the app's own rules before it is given out."""
    if any(p.is_symlink() or os.path.isjunction(p) for p in folder.rglob("*")):
        raise Wrong(f"{folder} holds a link.")
    held = {p.relative_to(folder).as_posix(): p for p in folder.rglob("*") if p.is_file()}
    held.pop(trust.SIGNATURE, None)
    if not {MANIFEST, LOOK} <= set(held):
        raise Wrong(f"{folder} needs {MANIFEST} and {LOOK}.")
    code = sorted(set(held) - {MANIFEST, LOOK}, key=lambda n: (n != manifest.BODY, n))
    try:
        about = json.loads(held[MANIFEST].read_bytes())
    except ValueError:
        about = None
    if not isinstance(about, dict):
        raise Wrong(f"{MANIFEST} is no JSON object.")
    about.pop("code", None)
    if code:
        about["code"] = code
    look = held[LOOK].read_bytes()
    size = still.read(look)
    ours = manifest.written(manifest.checked(json.dumps(about).encode(), size.width, size.height))
    files = {MANIFEST: ours, LOOK: look, **{n: held[n].read_bytes() for n in code}}
    files[trust.SIGNATURE] = trust.signed({n: trust.sha256(d) for n, d in files.items()}, key)
    raw = archive.write(files)
    package.read(raw, pinned=[public(key)])
    return raw


def make_list(
    folder: Path, number: int, key: signing.SigningKey | None, withdrawn: Sequence[str] = ()
) -> bytes:
    """`list.json` over the packages in `folder/packages`, their pictures laid beside them."""
    pinned = [public(key)] if key is not None else list(trust.PINNED)
    if (bad := next((i for i in withdrawn if not manifest.is_id(i)), None)) is not None:
        raise Wrong(f"{bad} is no Athena's id.")
    entries: list[dict[str, Any]] = []
    seen: set[str] = set()
    for path in sorted((folder / "packages").glob("*.zip")):
        packed = path.read_bytes()
        one = package.read(packed, pinned=pinned)
        if one.id in seen:
            raise Wrong(f"two packages have the id {one.id}.")
        seen.add(one.id)
        picture = f"pictures/{one.id}{'.png' if one.look.type == 'image/png' else '.webp'}"
        (folder / "pictures").mkdir(exist_ok=True)
        (folder / picture).write_bytes(one.files[LOOK])
        entries.append(listing.entry(one, packed, f"packages/{path.name}", picture))
    raw = listing.written(number, entries, withdrawn, key)
    back = listing.read(raw, None if key is None else pinned)
    if len(back.entries) != len(seen - set(withdrawn)):
        raise Wrong("an entry cannot be read back: a package's file name is not one the app takes.")
    return raw


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="sign.py", description="Signs Athenas with the owner's key.")
    of = parser.add_subparsers(dest="what", required=True)
    one = of.add_parser("key", help="makes a new key")
    one.add_argument("file", type=Path)
    one = of.add_parser("pack", help="signs a folder into a package")
    one.add_argument("folder", type=Path)
    one.add_argument("out", type=Path)
    one.add_argument("--key", type=Path, required=True)
    one = of.add_parser("check", help="reads a package by the app's own rules")
    one.add_argument("package", type=Path)
    one.add_argument("--key", type=Path, help="believe this key as well as the app's")
    one.add_argument("--public", help="the same, by its public half")
    one = of.add_parser("list", help="writes and signs the catalogue's list")
    one.add_argument("folder", type=Path)
    one.add_argument("--number", type=int, required=True, help="higher than the last one's")
    one.add_argument("--key", type=Path)
    one.add_argument("--withdraw", action="append", default=[], metavar="ID")
    asked = parser.parse_args(argv)
    try:
        if asked.what == "key":
            shown = make_key(asked.file)
            print(f"The secret is in {asked.file}. Its public half, for PINNED in trust.py:\n{shown}")
        elif asked.what == "pack":
            raw = pack(asked.folder, read_key(asked.key))
            asked.out.write_bytes(raw)
            print(f"{asked.out}: {len(raw)} bytes, signed")
        elif asked.what == "check":
            extra = [public(read_key(asked.key))] if asked.key else [asked.public] if asked.public else []
            found = package.read(asked.package.read_bytes(), pinned=[*trust.PINNED, *extra])
            print(json.dumps(package.card(found, "file"), ensure_ascii=False, indent=1))
        else:
            key = read_key(asked.key) if asked.key else None
            raw = make_list(asked.folder, asked.number, key, asked.withdraw)
            (asked.folder / "list.json").write_bytes(raw)
            print(f"{asked.folder / 'list.json'}: list {asked.number}, {'signed' if key else 'not signed'}")
    except ApiError as e:
        print(f"Refused: {e.reason}", file=sys.stderr)
        return 1
    except (Wrong, OSError) as e:
        print(e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
