"""A package, read whole: the file, her picture, what is said about her, who signed her. Nothing is on the
disk before all of it held.

`read` takes a file from anywhere. `of_files` takes the same files as they lie in her folder, by the same
rules, so what is on this computer is believed no more than what comes in. What a package holds afterwards is
what was written here: her manifest anew from the checked values. For a signed one that has to be byte for
byte what was signed, so `scripts/athenas/sign.py` writes it the same way.
"""

from __future__ import annotations

import hashlib
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from typing import Any, cast

from athena.athenas import archive, manifest, still, trust
from athena.athenas.refused import Refused, too_big
from athena.contracts import AthenaCame, AthenaCard, AthenaManifest, AthenaTrust

MANIFEST, LOOK = "manifest.json", "look.webp"
#: One without a program: a picture and some numbers. The largest of the trial is 0.7 MB.
PICTURES_MAX = 6_000_000


@dataclass(frozen=True)
class Package:
    manifest: AthenaManifest
    files: Mapping[str, bytes]  # the manifest first, then her picture, her program and the signature
    trust: AthenaTrust
    look: still.Still

    @property
    def id(self) -> str:
        return self.manifest["id"]

    @property
    def hashes(self) -> dict[str, str]:
        """Each file that makes her what she is; the signature speaks about them and is none."""
        return {n: trust.sha256(data) for n, data in self.files.items() if n != trust.SIGNATURE}

    @property
    def digest(self) -> str:
        return digest_of(self.hashes)

    @property
    def bytes(self) -> int:
        return sum(len(data) for n, data in self.files.items() if n != trust.SIGNATURE)


def digest_of(hashes: Mapping[str, str]) -> str:
    """Which version she is: one hash over her files by name and content."""
    return hashlib.sha256("".join(f"{n}\0{hashes[n]}\n" for n in sorted(hashes)).encode()).hexdigest()


def read(raw: bytes, *, pinned: Collection[str] = trust.PINNED, named: bool = True) -> Package:
    """The package in a file from outside, or `Refused` with the sentence that says why not."""
    parts = archive.parts(raw)
    names = {p.name for p in parts}
    if not {"signature.json"} & names:
        _only_hers(names)
        if sum(p.size for p in parts) > PICTURES_MAX:
            raise too_big(PICTURES_MAX)
    return of_files({p.name: archive.unpack(raw, p) for p in parts}, pinned=pinned, named=named)


def _only_hers(names: Collection[str]) -> None:
    """What an unsigned one may hold, told apart by what is wrong with the rest."""
    more = set(names) - {MANIFEST, LOOK}
    if any(n.endswith(".js") for n in more):
        raise Refused("code")
    if any("/" in n for n in more):
        raise Refused("folder")
    if more:
        raise Refused("stranger")


def of_files(
    files: Mapping[str, bytes], *, pinned: Collection[str] = trust.PINNED, named: bool = True
) -> Package:
    if MANIFEST not in files:
        raise Refused("no_card")
    if LOOK not in files:
        raise Refused("no_picture")
    sign = files.get(trust.SIGNATURE)
    if sign is None:
        _only_hers(files)
    else:  # before anything else in it is read: what is signed is believed only because it is
        trust.check(sign, {n: trust.sha256(d) for n, d in files.items() if n != trust.SIGNATURE}, pinned)
    look = still.read(files[LOOK])
    if not (still.LEAST <= look.width <= still.MOST and still.LEAST <= look.height <= still.MOST):
        raise Refused("picture_size", least=still.LEAST, most=still.MOST)
    if look.height < look.width:
        raise Refused("picture_wide")
    said = manifest.checked(files[MANIFEST], look.width, look.height, named=named)
    code = said.get("code", [])
    if code and sign is None:
        raise Refused("code")
    if set(files) != {MANIFEST, LOOK, *code, *([trust.SIGNATURE] if sign is not None else [])}:
        raise Refused("code_parts" if code else "stranger")
    ours = manifest.written(said)
    if sign is not None and ours != files[MANIFEST]:
        raise Refused("signature")
    kept = {MANIFEST: ours, LOOK: files[LOOK], **{n: files[n] for n in code}}
    if sign is not None:
        kept[trust.SIGNATURE] = sign
    return Package(said, kept, "pictures" if sign is None else "signed", look)


def changed(package: Package, **said: Any) -> Package:
    """The same Athena with other values in her manifest (her name, her line, whether she has a day), held to
    every rule again. A key given as None goes. Never one that is signed."""
    if package.trust != "pictures":
        raise ValueError("a signed Athena is never changed")
    values = {k: v for k, v in {**package.manifest, **said}.items() if v is not None}
    raw = manifest.written(cast("AthenaManifest", values))
    return of_files({MANIFEST: raw, LOOK: package.files[LOOK]}, named="name" in said)


def write(package: Package) -> bytes:
    """The file she travels in."""
    return archive.write(package.files)


def card(package: Package, came: AthenaCame) -> AthenaCard:
    """Everything the package says about her. What only this computer knows is added by `shelf.py`."""
    said = package.manifest
    out: AthenaCard = {
        "id": said["id"],
        "trust": package.trust,
        "came": came,
        "bytes": package.bytes,
        "digest": package.digest,
    }
    return describe(out, said)


def describe(out: AthenaCard, said: Mapping[str, Any]) -> AthenaCard:
    """`out` with what is said of her; a key with nothing to say is left out."""
    for key in ("name", "line", "by", "licence", "matter", "made"):
        if said.get(key):
            out[key] = said[key]
    return out
