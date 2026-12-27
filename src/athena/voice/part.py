"""The daemon's voice: what is chosen for each side, what is ready, what is refused (ADR 0069), and the files
a window hears and speaks with by itself (`live.py`, ADR 0112).

Hearing and speaking are chosen apart and start off. What is stored is the choice only; whether it can
run is read from the files or the program each time (`status`). Under local-only a side on ChatGPT is
refused when it is chosen, at every session and at every line, and switching local-only on ends what is
live. Athena never moves a side to another engine: a side that cannot run says why and stays put.
"""

from __future__ import annotations

import contextlib
import threading
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from athena.contracts import VoiceDirection, VoiceHeard, VoiceHere, VoiceNote, VoiceSide, VoiceStatus
from athena.errors import ApiError
from athena.events import Events
from athena.settings import Settings, VoiceChoice
from athena.voice import kokoro, whisper
from athena.voice.children import Children
from athena.voice.codex_realtime import Realtime, check_line
from athena.voice.install import Installer
from athena.voice.live import Live
from athena.voice.manifest import LEAVES_DEVICE, voices

LOCAL_ONLY = (
    "Local-only is on, and ChatGPT's voice sends {what} to OpenAI. Use the voice on this computer, or turn "
    "local-only off in Settings."
)
WHAT: dict[VoiceDirection, str] = {"hear": "your voice", "speak": "Athena's words"}
OFF: dict[VoiceDirection, str] = {
    "hear": "Hearing is off. Choose how Athena hears you in Settings.",
    "speak": "Speaking is off. Choose Athena's voice in Settings.",
}
SIDES: tuple[VoiceDirection, ...] = ("hear", "speak")
SWITCHED = "The voice was changed in Settings, so this one stopped."


class Voice:
    def __init__(self, settings: Settings, events: Events, data_dir: Path | None) -> None:
        self._settings = settings
        self._events = events
        self.children = Children()
        root = data_dir / "voice" if data_dir is not None else None
        self.installer = Installer(root, self.children, self.announce)
        self.live = Live(data_dir, self.children, events)
        self.realtime = Realtime(self.chatgpt_refusal, self._moment, self.announce, root=root)
        settings.on_local_only(self._local_only)

    # --- what is chosen and what is ready -------------------------------------------------------------

    def status(self) -> VoiceStatus:
        chosen = self._settings.voice()
        hear, speak = self.installer.side("hear"), self.installer.side("speak")
        out: VoiceStatus = {
            "hear": self._side("hear", hear),
            "speak": self._side("speak", speak),
            "voice": chosen["voice"],
            "voices": voices(chosen["speak"]),
            "rate": chosen["rate"],
        }
        here = self._here(hear, speak)
        if here is not None:
            out["here"] = here
        return out

    def _here(self, hear: VoiceSide, speak: VoiceSide) -> VoiceHere | None:
        """What each side would need on this computer, whichever engine it has now, so a window can show the
        size of the download before the person chooses it (ADR 0112). None on a system with nothing to
        download: a size would promise one."""
        hears, speaks = self.installer.pinned("hear"), self.installer.pinned("speak")
        if hears is None or speaks is None:
            return None
        return {
            "hear": {"state": hear["state"], "size_mb": hears.size_mb},
            "speak": {"state": speak["state"], "size_mb": speaks.size_mb},
        }

    def _side(self, side: VoiceDirection, here: VoiceSide) -> VoiceSide:
        """The side on the engine it has; `here` is how it stands on this computer."""
        engine = self._settings.voice()[side]
        if engine == "off":
            return {"engine": "off", "state": "off"}
        refused = self._refused(side)
        if refused is not None:
            return {"engine": engine, "state": "refused", "reason": refused}
        if engine == "on_device":
            return here
        state, reason = self.realtime.state()
        out: VoiceSide = {"engine": engine, "state": state}
        if reason:
            out["reason"] = reason
        return out

    def choose(self, body: dict[str, Any]) -> VoiceStatus:
        before = self._settings.voice()
        self.refuse(body)
        self._settings.set_voice(body)
        return self.settled(before)

    def refuse(self, body: Mapping[str, Any]) -> None:
        """Local-only's no to a choice that would send the person's voice or her words to OpenAI, raised
        before anything is written. The tone's seam (`tone.set_voice`, ADR 0096) asks it too."""
        for side in SIDES:
            if body.get(side) in LEAVES_DEVICE and self._settings.local_only():
                raise ApiError("engine_unavailable", LOCAL_ONLY.format(what=WHAT[side]))

    def settled(self, before: VoiceChoice) -> VoiceStatus:
        """After a choice is stored, through `POST /settings/voice` or the tone: a side that changed ends what
        it had live, and every window is told."""
        after = self._settings.voice()
        for side in SIDES:
            if after[side] != before[side]:
                self.realtime.end_all(SWITCHED, (side,))
        self.realtime.forget_failure()
        if "chatgpt" not in (after["hear"], after["speak"]):
            self.realtime.shutdown(SWITCHED)
        self.announce()
        return self.status()

    def announce(self) -> None:
        self._events.publish({"type": "voice", "voice": self.status()})

    def _moment(self, note: VoiceNote) -> None:
        self._events.publish({"type": "voice_session", "session": note})

    # --- the rules ------------------------------------------------------------------------------------

    def _refused(self, side: VoiceDirection) -> str | None:
        """Local-only's no for this side, or None."""
        leaves = self._settings.voice()[side] in LEAVES_DEVICE
        return LOCAL_ONLY.format(what=WHAT[side]) if leaves and self._settings.local_only() else None

    def chatgpt_refusal(self, side: VoiceDirection) -> str | None:
        """Why this side may not use ChatGPT right now; None when it may."""
        engine = self._settings.voice()[side]
        if engine == "off":
            return OFF[side]
        if engine != "chatgpt":
            return "This side of the voice runs on this computer, so nothing is sent to ChatGPT."
        return self._refused(side)

    def _local_only(self, on: bool) -> None:
        if on:
            self.realtime.shutdown("Local-only was turned on, so ChatGPT's voice stopped.")
        self.announce()

    def _on_device(self, side: VoiceDirection) -> Path:
        """The folder of this side's checked files, or why it cannot run on this computer now."""
        engine = self._settings.voice()[side]
        if engine == "off":
            raise ApiError("engine_unavailable", OFF[side])
        if engine != "on_device":
            raise ApiError("bad_request", "ChatGPT is chosen for this; open a voice session instead.")
        now = self.installer.side(side)
        if now["state"] != "ready":
            missing = "Its files are not on this computer yet. Download them in Settings."
            if now["state"] == "installing":
                missing = "It is still being downloaded."
            raise ApiError("engine_unavailable", now.get("reason", missing))
        return self.installer.folder(side)

    # --- the models on this computer ------------------------------------------------------------------

    def hear(self, wav: bytes) -> VoiceHeard:
        folder = self._on_device("hear")
        with self.children.turn("hear"), self.installer.scratch() as tmp:
            return whisper.hear(self.children, folder, tmp, wav)

    def say(self, text: object) -> bytes:
        line = check_line(text)
        folder = self._on_device("speak")
        chosen = self._settings.voice()
        with self.children.turn("speak"), self.installer.scratch() as tmp:
            return kokoro.say(self.children, folder, tmp, line, chosen["voice"], chosen["rate"])

    # --- life -----------------------------------------------------------------------------------------

    def start(self) -> None:
        """At the daemon's start: deletes what an ended daemon left behind, and looks at the files that are
        there in the background, so the first answer to a window does not wait for hashing them. A side that
        is off is looked at too, since every answer says how it stands (`_here`)."""
        self.installer.sweep()
        self.live.installer.sweep()
        threading.Thread(target=self._warm, name="voice-check", daemon=True).start()

    def _warm(self) -> None:
        for installer in (self.installer, self.live.installer):
            for part in installer.parts:
                with contextlib.suppress(Exception):  # a look that fails is made again when it is asked for
                    installer.side(part)

    def shutdown(self) -> None:
        self.realtime.shutdown()
        self.installer.close()
        self.live.installer.close()
        self.children.stop()
