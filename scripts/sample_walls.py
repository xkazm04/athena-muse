"""What the sample world (`sample_world.py`) runs inside: nothing of this computer's person comes in, and
nothing goes out past this computer.

Three walls, each closed before any of Athena's own code is imported:

- **The environment.** Every variable that names a key, a token, a model, an address, a proxy or one of
  Athena's own settings is taken out (`tests/hermetic.py` keeps the list; `SECRET` catches the rest by name).
- **The network.** A name lookup, a connection or a message to anything but loopback is refused
  (`tests/hermetic.py`, and the hook below for the messages).
- **Programs.** A program is started only when `ALLOWED` names it. So no coding agent, no overlay and no
  browser of the person's is started or asked who they are. The programs of the plans are found nowhere.

What was refused stands in `walls.jsonl` in the sample's folder, one line each, so that a run can be asked
what it tried. A refused lookup, connection or program is an `OSError` to the code that asked, as if the
network were down or the program were not there."""

from __future__ import annotations

import json
import os
import re
import shutil
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

import hermetic

#: The programs that may be started, by their name without its ending: git reads the made-up folders of code,
#: and the others only say how this computer is.
ALLOWED = frozenset({"git", "nvidia-smi"})
#: A variable that holds a secret or steers an engine, whoever's it is.
SECRET = re.compile(
    r"(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?)(_|$)"
    r"|^(ATHENA|ANTHROPIC|CLAUDE|OPENAI|CODEX|META|XAI|GEMINI|GOOGLE|AWS|AZURE|GH|GITHUB|HF)_",
    re.IGNORECASE,
)
LOG = "walls.jsonl"
_FIRST = re.compile(r'"[^"]+"|\S+')

_lock = threading.Lock()
_log: Path | None = None


def note(what: str, where: str) -> None:
    """One refused attempt, written down. What was asked is kept, never what was sent."""
    if _log is None:
        return
    with _lock, _log.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"what": what, "where": where}, ensure_ascii=False) + "\n")


def tried(folder: Path) -> list[dict[str, str]]:
    """What the runs over `folder` were refused, the oldest first."""
    try:
        lines = (folder / LOG).read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return []
    return [json.loads(line) for line in lines]


class _Written(hermetic.Guard):
    """The guard of the tests, which also writes each attempt down."""

    def refuse(self, how: str, host: Any, port: Any) -> hermetic.OffLoopback:
        note(how, f"{host}:{port}")
        return super().refuse(how, host, port)


def _name(program: Any) -> str:
    text = os.fsdecode(program) if isinstance(program, str | bytes | os.PathLike) else str(program)
    return re.split(r"[\\/]", text.strip('"'))[-1].rsplit(".", 1)[0].lower()


def _started(event: str, args: tuple[Any, ...]) -> None:
    """The interpreter's own word that a program is about to be started, whichever way that is done, or that a
    message without a connection leaves."""
    if event == "socket.sendto" and isinstance(args[1], tuple) and not hermetic.is_loopback(args[1][0]):
        note("message", f"{args[1][0]}:{args[1][1]}")
        raise hermetic.OffLoopback(f"the sample world stays on this computer: {args[1][0]}")
    if event == "subprocess.Popen":
        line = args[1]  # on Windows one line, its first word in quotes when there is a space in it
        first = _FIRST.match(line) if isinstance(line, str) else None
        program = args[0] or (first.group(0) if first else line[0])
    elif event in ("os.system", "os.startfile", "os.exec", "os.posix_spawn"):
        program = args[0]
    else:
        return
    if _name(program) not in ALLOWED:
        note("program", _name(program))
        raise FileNotFoundError(f"the sample world starts no {_name(program)}")


def scrub() -> list[str]:
    """Takes every such variable out of this process; answers the names, never a value."""
    hermetic.scrub()
    out = [name for name in os.environ if SECRET.search(name)]
    for name in out:
        del os.environ[name]
    return out


def close(folder: Path | None) -> None:
    """Closes all three for the rest of this process. `folder` keeps what was refused."""
    global _log
    scrub()
    _log = folder / LOG if folder is not None else None
    hermetic.install(_Written())
    found = shutil.which
    shutil.which = lambda cmd, *a, **k: found(cmd, *a, **k) if _name(cmd) in ALLOWED else None  # type: ignore[assignment]
    sys.modules["keyring"] = None  # type: ignore[assignment]  # a made-up key never rests in the person's own keystore
    webbrowser.open = lambda *_a, **_k: False  # type: ignore[assignment]
    sys.addaudithook(_started)
