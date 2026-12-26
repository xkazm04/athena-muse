"""This computer's power (ADR 0103): whether it is plugged in, and a request that it stays awake.

The request is Windows' own, and `powercfg /requests` lists it with its reason. It holds back the sleep that
comes because nobody has touched the computer for a while and, on a computer with Modern Standby, the pause of
every desktop program that follows once the screen is dark. The screen itself may go dark. It holds back no
sleep that somebody asks for: the lid, the power button, Sleep in the menu. On battery Windows lets go of it
five minutes after the computer would have slept. It ends with the process that made it.

Off Windows there is none yet: `available` says so, and nothing is held."""

from __future__ import annotations

import ctypes
import sys
import threading

#: A name of its own, so a test can stand in for Windows without changing `sys` for everyone.
PLATFORM: str = sys.platform
_SIMPLE_STRING = 0x00000001  # REASON_CONTEXT.Flags: the reason is plain text
#: PowerRequestSystemRequired and PowerRequestExecutionRequired: the first holds back sleep, the second the
#: pause of programs.
_KINDS = (1, 3)
_NO_HANDLE = ctypes.c_void_p(-1).value
#: SYSTEM_POWER_STATUS: the line is on mains, and a battery flag that says there is none (255: not known).
_ON_MAINS, _NO_BATTERY = 1, 128


class _Detailed(ctypes.Structure):
    _fields_ = (
        ("LocalizedReasonModule", ctypes.c_void_p),
        ("LocalizedReasonId", ctypes.c_uint32),
        ("ReasonStringCount", ctypes.c_uint32),
        ("ReasonStrings", ctypes.c_void_p),
    )


class _Reason(ctypes.Union):
    _fields_ = (("Detailed", _Detailed), ("SimpleReasonString", ctypes.c_wchar_p))


class _Context(ctypes.Structure):
    _fields_ = (("Version", ctypes.c_uint32), ("Flags", ctypes.c_uint32), ("Reason", _Reason))


class _Status(ctypes.Structure):
    _fields_ = (
        ("ACLineStatus", ctypes.c_uint8),
        ("BatteryFlag", ctypes.c_uint8),
        ("BatteryLifePercent", ctypes.c_uint8),
        ("SystemStatusFlag", ctypes.c_uint8),
        ("BatteryLifeTime", ctypes.c_uint32),
        ("BatteryFullLifeTime", ctypes.c_uint32),
    )


def available() -> bool:
    """Whether this computer can be asked to stay awake."""
    return PLATFORM == "win32"


def on_mains(line: int, battery: int) -> bool:
    """What Windows' two figures say. A computer that cannot say is taken for one on battery, unless it has
    none. Pure."""
    return line == _ON_MAINS or battery == _NO_BATTERY


def plugged_in() -> bool:
    """Whether the computer runs on mains now."""
    if sys.platform != "win32":
        return False
    status = _Status()
    if not ctypes.WinDLL("kernel32").GetSystemPowerStatus(ctypes.byref(status)):
        return False
    return on_mains(status.ACLineStatus, status.BatteryFlag)


class Request:
    """A held request; `close` ends it."""

    def __init__(self, why: str) -> None:
        """`why` is what Windows lists beside it. Raises OSError when Windows does not take it."""
        self._lock = threading.Lock()
        self._handle = _ask(why)

    def close(self) -> None:
        """Lets the computer sleep again. May be called more than once."""
        with self._lock:
            handle, self._handle = self._handle, None
        if handle is not None:
            _end(handle)


def _ask(why: str) -> int | None:
    if sys.platform != "win32":
        raise OSError("this computer cannot be asked to stay awake")
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.PowerCreateRequest.argtypes = [ctypes.POINTER(_Context)]
    kernel32.PowerCreateRequest.restype = ctypes.c_void_p
    kernel32.PowerSetRequest.argtypes = [ctypes.c_void_p, ctypes.c_int]
    context = _Context(0, _SIMPLE_STRING, _Reason(SimpleReasonString=why))
    handle: int | None = kernel32.PowerCreateRequest(ctypes.byref(context))
    if handle is None or handle == _NO_HANDLE:
        raise ctypes.WinError(ctypes.get_last_error())
    for kind in _KINDS:
        if not kernel32.PowerSetRequest(handle, kind):
            code = ctypes.get_last_error()
            _end(handle)
            raise ctypes.WinError(code)
    return handle


def _end(handle: int) -> None:
    if sys.platform != "win32":
        return
    kernel32 = ctypes.WinDLL("kernel32")
    kernel32.PowerClearRequest.argtypes = [ctypes.c_void_p, ctypes.c_int]
    kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
    for kind in _KINDS:
        kernel32.PowerClearRequest(handle, kind)
    kernel32.CloseHandle(handle)
