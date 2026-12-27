"""This computer's power (ADR 0103, 0107): whether it is plugged in, a request that it stays awake, and what
becomes of its screen and its lid.

The request is Windows' own, and `powercfg /requests` lists it with its reason. It holds back the sleep that
comes because nobody has touched the computer for a while and, on a computer with Modern Standby, the pause of
every desktop program that follows once the screen is dark. The screen itself may go dark. It holds back no
sleep that somebody asks for: the lid, the power button, Sleep in the menu. On battery Windows lets go of it
five minutes after the computer would have slept. It ends with the process that made it.

A program that switches the screen off, as some screen savers do, counts for Windows as somebody's wish to
sleep: it drops the requests made before, and pauses programs a few seconds later. So `Watch` tells of the
dark at once, and `why_dark` what it meant.

Off Windows there is none yet: `available` says so, and nothing is held."""

from __future__ import annotations

import ctypes
import logging
import re
import subprocess
import sys
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal

log = logging.getLogger(__name__)

#: A name of its own, so a test can stand in for Windows without changing `sys` for everyone.
PLATFORM: str = sys.platform
_SIMPLE_STRING = 0x00000001  # REASON_CONTEXT.Flags: the reason is plain text
#: PowerRequestSystemRequired and PowerRequestExecutionRequired: the first holds back sleep, the second the
#: pause of programs.
_KINDS = (1, 3)
_NO_HANDLE = ctypes.c_void_p(-1).value
#: SYSTEM_POWER_STATUS: the line is on mains, and a battery flag that says there is none (255: not known).
_ON_MAINS, _NO_BATTERY = 1, 128

#: A thing Windows names by a GUID, in its four parts.
Name = tuple[int, int, int, tuple[int, ...]]
#: What it tells of (GUID_CONSOLE_DISPLAY_STATE, GUID_LIDSWITCH_STATE_CHANGE): 0 is a dark screen, and a lid
#: that is shut. It is told by a call of ours (DEVICE_NOTIFY_CALLBACK).
SCREEN: Name = (0x6FE69556, 0x704A, 0x47A0, (0x8F, 0x24, 0xC2, 0x8D, 0x93, 0x6F, 0xDA, 0x47))
LID: Name = (0xBA3E0F4D, 0xB817, 0x4094, (0xA2, 0xD1, 0xD5, 0x63, 0x79, 0xE6, 0xA0, 0xF3))
_BY_CALL = 2
#: The settings that say what the lid and the buttons do, and which of their values are a wish to sleep: to
#: sleep, to hibernate, to shut down. 0 is nothing at all, and 4 switches only the screen off.
_BUTTONS: Name = (0x4F971E89, 0xEEBD, 0x4455, (0xA8, 0xDE, 0x9E, 0x59, 0x04, 0x0E, 0x73, 0x47))
_SHUT: Name = (0x5CA83367, 0x6E45, 0x459F, (0xA2, 0x7B, 0x47, 0x6B, 0x1D, 0x01, 0xC9, 0x36))
_POWER: Name = (0x7648EFA3, 0xDD9C, 0x4E3E, (0xB5, 0x66, 0x50, 0xF9, 0x29, 0x38, 0x62, 0x80))
_SLEEP: Name = (0x96996BC0, 0xAD50, 0x47EC, (0x92, 0x3B, 0x6F, 0x41, 0x87, 0x4D, 0xD9, 0xEB))
_TO_SLEEP = (1, 2, 3)

#: What a dark screen means: somebody put the computer to `sleep`; a `program` switched the screen off;
#: nobody had touched it for a while, or only the `screen` was meant; or something `else`, such as the heat.
WhyDark = Literal["sleep", "program", "screen", "else"]
#: The reasons Windows writes down for it on a computer with Modern Standby (POWER_MONITOR_REQUEST_REASON in
#: winnt.h): a program (3); nobody there (12, 21, 52); lit up for the plug and off again (5, 28); Sleep in a
#: menu (7, 11).
_REASONS: dict[int, WhyDark] = {
    3: "program",
    **dict.fromkeys((5, 12, 21, 28, 52), "screen"),
    **dict.fromkeys((7, 11), "sleep"),
}
#: The power button, the sleep button and the lid, which do what they are set to.
_ACTS = {1: _POWER, 14: _SLEEP, 15: _SHUT}
#: From here on it is no reason of its own: the computer was up for a moment in the dark and goes back.
_BACK = 0x1000000
_LOG_TIMEOUT_S = 5
#: What Windows calls into, by the handle that ends it. It stays here until then, whatever became of its
#: `Watch`: Windows keeps only the address.
_CALLED: dict[int | None, tuple[object, ...]] = {}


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


class _Guid(ctypes.Structure):
    _fields_ = (
        ("Data1", ctypes.c_uint32),
        ("Data2", ctypes.c_uint16),
        ("Data3", ctypes.c_uint16),
        ("Data4", ctypes.c_uint8 * 8),
    )


class _Told(ctypes.Structure):
    """POWERBROADCAST_SETTING: which setting, and what it is now."""

    _fields_ = (("PowerSetting", _Guid), ("DataLength", ctypes.c_uint32), ("Data", ctypes.c_uint32))


class _Subscription(ctypes.Structure):
    _fields_ = (("Callback", ctypes.c_void_p), ("Context", ctypes.c_void_p))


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


# --- the screen and the lid (ADR 0107) --------------------------------------------------------------------


class Watch:
    """Hears a state Windows tells of (`SCREEN`, `LID`); `close` ends it."""

    def __init__(self, what: Name, heard: Callable[[int], None]) -> None:
        """`heard` gets how it is now, then each change, on a thread of Windows' own. Raises OSError when
        Windows does not tell."""
        self._lock = threading.Lock()
        self._end: Callable[[], None] | None = _listen(what, heard)

    def close(self) -> None:
        """Hears nothing more. May be called more than once."""
        with self._lock:
            end, self._end = self._end, None
        if end is not None:
            end()


def why_dark(at: datetime, near: timedelta) -> WhyDark | None:
    """What it meant that the screen went dark at `at`, by what Windows wrote down within `near` of it. None
    when nothing is written there: not yet, or a computer without Modern Standby. Raises OSError when it
    cannot be read."""
    meant = [_meant(reason) for reason in reasons(_written(at - near, at + near), at)]
    return "sleep" if "sleep" in meant else meant[0] if meant else None


def reasons(events: str, at: datetime) -> list[int]:
    """The reasons written in `events`, the nearest to `at` first. Pure."""
    found = list[tuple[float, int]]()
    for event in events.split("</Event>"):
        when = re.search(r"SystemTime=['\"]([^'\"]+)['\"]", event)
        why = re.search(r"Name=['\"]Reason['\"]>(\d+)<", event)
        if when is not None and why is not None and int(why[1]) < _BACK:
            found.append((abs((datetime.fromisoformat(when[1]) - at).total_seconds()), int(why[1])))
    return [reason for _, reason in sorted(found)]


def _meant(reason: int) -> WhyDark:
    act = _ACTS.get(reason)
    if act is None:
        return _REASONS.get(reason, "else")
    return "sleep" if _sleeps(act) else "screen"


def lid_sleeps() -> bool:
    """Whether shutting the lid is set to put this computer to sleep."""
    return _sleeps(_SHUT)


def _sleeps(act: Name) -> bool:
    """Whether the lid or a button is set to put this computer to sleep, on mains or on battery, as it runs
    now. What cannot be read is taken for a yes, as computers come."""
    if sys.platform != "win32":
        return True
    powrprof, scheme, value = ctypes.WinDLL("powrprof"), ctypes.c_void_p(), ctypes.c_uint32()
    if powrprof.PowerGetActiveScheme(None, ctypes.byref(scheme)):
        return True
    read = powrprof.PowerReadACValueIndex if plugged_in() else powrprof.PowerReadDCValueIndex
    code = read(None, scheme, ctypes.byref(_guid(_BUTTONS)), ctypes.byref(_guid(act)), ctypes.byref(value))
    ctypes.WinDLL("kernel32").LocalFree(scheme)
    return bool(code) or value.value in _TO_SLEEP


def _guid(name: Name) -> _Guid:
    first, second, third, rest = name
    return _Guid(first, second, third, (ctypes.c_uint8 * 8)(*rest))


def _written(since: datetime, until: datetime) -> str:
    """What Windows' log says of going to Modern Standby between two times, as XML."""
    if sys.platform != "win32":
        return ""
    first, last = (t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z" for t in (since, until))
    query = (
        "*[System[Provider[@Name='Microsoft-Windows-Kernel-Power'] and EventID=506 and "
        f"TimeCreated[@SystemTime>='{first}' and @SystemTime<='{last}']]]"
    )
    folder = ctypes.create_unicode_buffer(260)
    ctypes.WinDLL("kernel32").GetSystemDirectoryW(folder, len(folder))
    try:
        done = subprocess.run(
            [str(Path(folder.value, "wevtutil.exe")), "qe", "System", f"/q:{query}", "/f:xml", "/c:20"],
            capture_output=True,
            timeout=_LOG_TIMEOUT_S,
            check=False,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
    except subprocess.SubprocessError as e:
        raise OSError(f"Windows' log was not read: {type(e).__name__}") from e
    if done.returncode:
        raise OSError(f"Windows' log was not read: {done.returncode}")
    return done.stdout.decode("ascii", "replace")


def _listen(what: Name, heard: Callable[[int], None]) -> Callable[[], None]:
    if sys.platform != "win32":
        raise OSError("this computer does not tell of its screen or its lid")

    def told(_context: int | None, _kind: int, setting: int | None) -> int:
        try:
            if setting:
                heard(_Told.from_address(setting).Data)
        except Exception as e:  # nothing may be raised into Windows
            log.warning("what became of the screen or the lid was not taken in (%s)", type(e).__name__)
        return 0

    powrprof = ctypes.WinDLL("powrprof")
    prototype = ctypes.WINFUNCTYPE(ctypes.c_uint32, ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p)
    call = prototype(told)
    asked = _Subscription(ctypes.cast(call, ctypes.c_void_p), None)
    handle = ctypes.c_void_p()
    code = powrprof.PowerSettingRegisterNotification(
        ctypes.byref(_guid(what)), _BY_CALL, ctypes.byref(asked), ctypes.byref(handle)
    )
    if code:
        raise ctypes.WinError(code)
    _CALLED[handle.value] = (call, asked)

    def end() -> None:
        if not powrprof.PowerSettingUnregisterNotification(handle):  # waits for what it is telling just now
            _CALLED.pop(handle.value, None)

    return end
