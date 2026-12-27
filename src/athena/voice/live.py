"""The files a window hears and speaks with by itself while a conversation with her is open (ADR 0112).

`ears` find speech, judge whether a thought is whole and write it down. `voice` says words nobody recorded.
Both run in the window. The daemon only keeps their files: it downloads them when the person asks, under the
rules of any voice download (`install.Installer`), says how they stand, and hands a window what the manifest
names, once the whole part is as it was downloaded. No sound comes here.

They have a folder of their own beside the voice's (`FOLDER`). Every daemon sweeps out of the voice's what it
does not know, so an older Athena started on the same data folder would delete them there.

Her quick voice has no public address yet, so it is not offered and its download is refused. Where its files
are there all the same (`scripts/live_files.py` puts them there) it works like any other part.
"""

from __future__ import annotations

from pathlib import Path

from athena.contracts import LiveFiles, LivePart, LiveStatus
from athena.errors import ApiError
from athena.events import Events
from athena.voice.children import Children
from athena.voice.install import NO_ADDRESS, Installer

FOLDER = "voice-live"
PARTS: tuple[LivePart, ...] = ("ears", "voice")
#: Said here, since a computer's own list of types is not the same everywhere, and a window compiles the
#: runtime as it arrives only when it comes as WebAssembly.
KINDS = {".wasm": "application/wasm", ".json": "application/json"}
OTHER_KIND = "application/octet-stream"

NOT_YET = "Its files are not on this computer yet."
COMING = "It is still being downloaded."
NOT_WHOLE = f"Its files are not the ones Athena expects. {NO_ADDRESS}"


class Live:
    def __init__(self, data_dir: Path | None, children: Children, events: Events) -> None:
        self._events = events
        root = data_dir / FOLDER if data_dir is not None else None
        self.installer = Installer(root, children, self._announce, parts=PARTS)

    def status(self) -> LiveStatus:
        return {"ears": self._files("ears"), "voice": self._files("voice")}

    def _files(self, part: LivePart) -> LiveFiles:
        pack = self.installer.pinned(part)
        assert pack is not None  # these files are the same on every system
        now = self.installer.side(part)
        out: LiveFiles = {"state": now["state"], "size_mb": pack.size_mb, "offered": pack.offered}
        reason = now.get("reason")
        if not pack.offered:  # the installer's words would send the person to a download there is none of
            reason = {"absent": NO_ADDRESS, "broken": NOT_WHOLE}.get(now["state"])
        if reason:
            out["reason"] = reason
        if "progress" in now:
            out["progress"] = now["progress"]
        return out

    def file(self, part: str, name: str) -> tuple[Path, str]:
        """Where one file of a part lies, and its type. Only the manifest's names are files here, so nothing
        a caller writes becomes a path, and only a part that is ready hands any out."""
        asked = next((p for p in PARTS if p == part), None)
        pack = self.installer.pinned(asked) if asked is not None else None
        if asked is None or pack is None or name not in {d.keep[0] for d in pack.downloads}:
            raise ApiError("unknown_ref", "there is no such file")
        now = self._files(asked)
        if now["state"] != "ready":
            missing = COMING if now["state"] == "installing" else NOT_YET
            raise ApiError("engine_unavailable", now.get("reason", missing))
        path = self.installer.folder(asked) / name
        return path, KINDS.get(path.suffix, OTHER_KIND)

    def _announce(self) -> None:
        self._events.publish({"type": "voice", "live": self.status()})
