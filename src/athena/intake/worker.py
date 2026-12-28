"""The program that reads one file and ends (ADR NEXT-in).

What is in a file was written by strangers, so it is read outside the daemon: a file that breaks its reader,
fills the memory or never ends takes this program with it and nothing else. It gets no key, no address and
no name of the project. It is told on stdin which file and where to write, and writes one line of JSON for
each part it found, so that what it had read when it was ended still stands.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

if __name__ == "__main__":  # run by its path, with nothing of the environment to say where Athena is
    sys.path[0:0] = [str(Path(__file__).resolve().parents[2])]

from athena.intake.kinds import any_file
from athena.intake.parts import Enough, Sink, Unreadable


def main() -> int:
    asked = json.loads(sys.stdin.read())
    _bounded(int(asked["memory"]))
    folder = Path(asked["folder"])
    with (folder / "parts.jsonl").open("w", encoding="utf-8", newline="\n", errors="replace") as f:
        out = Sink(f, folder)
        try:
            any_file(Path(asked["path"]), str(asked["name"]), out)
        except (Unreadable, Enough) as e:
            out.unread(e.code, **e.values)
        except MemoryError:
            out.unread("files.unread.memory")
        except RecursionError:
            out.unread("files.unread.damaged")
        out.flush()
        f.write('{"end":1}\n')
    return 0


def _bounded(memory: int) -> None:
    """Elsewhere than Windows, where the daemon's job holds it."""
    if sys.platform == "win32":
        return
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (memory, memory))


if __name__ == "__main__":
    sys.exit(main())
