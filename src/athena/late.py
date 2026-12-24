"""Libraries a start does not need, read at their first use.

`importlib.util.LazyLoader` does not serve here: on Python 3.12 a second `import httpx` asks the module for
its `__spec__`, which that loader takes for a use. `Held` is read only when something it does not have yet is
asked of it, so a module may name the library at its top as usual. It must not touch it there: a name taken
from it while importing reads it at once (`tests/test_daemon_start.py` holds that).
"""

from __future__ import annotations

import importlib.util
import sys
import threading
from types import ModuleType
from typing import Any

#: The HTTP client a model call needs, and the seals of a project shared with people.
LATE = ("httpx", "nacl.signing", "nacl.public")

_reading = threading.RLock()


class Held(ModuleType):
    """A module in its place and not read yet. It becomes a plain module once it is."""

    def __getattr__(self, name: str) -> Any:
        with _reading:  # another thread's first use waits for this one's
            held = self.__dict__
            if type(self) is Held and not held.get("_begun"):
                spec = held["__spec__"]
                held["_begun"] = True
                try:
                    spec.loader.exec_module(self)
                    object.__setattr__(self, "__class__", ModuleType)
                finally:
                    held.pop("_begun", None)
            if name in held:
                return held[name]
        raise AttributeError(f"module {self.__name__!r} has no attribute {name!r}")


def hold(name: str) -> None:
    """Puts the library `name` in its place unread. One already read, or not installed, is left as it is."""
    if name in sys.modules:
        return
    spec = importlib.util.find_spec(name)
    if spec is None or spec.loader is None:
        return
    made = importlib.util.module_from_spec(spec)
    made.__class__ = Held
    sys.modules[name] = made
    parent, _, child = name.rpartition(".")
    if parent:
        setattr(sys.modules[parent], child, made)
