"""The sandbox an agent and a project's commands run in: Codex's own on Windows (`mxc`), with a profile of
Athena's (ADR 0194).

What runs inside writes in its working copy, a temp folder of its own and, during setup, the package store.
It has no network after setup and never reads Athena's data, sign-ins and keys, or the person's own files.
During setup the network is open, and with it the other programs of this computer: Codex cannot give one
without the other.

`Box.able` starts a probe inside and believes only what it answers: nothing works contained while a wall is
open, and there is no weaker mode to fall back to. What stays readable: programs and system files, the
repository's shared git folder, the registry, and what lies under AppData and outside the home folder that
`CLOSED` does not name.

Measured with codex-cli 0.177.4 on Windows 11 ARM, 28 December 2026: a rule for a folder that is not there
yet holds once it is; the more specific rule wins; Codex opens the person's temp folder for writing unless
TEMP names another one."""

from __future__ import annotations

import contextlib
import ctypes
import functools
import json
import os
import re
import secrets
import shutil
import socket
import sys
import tempfile
import threading
import time
from collections.abc import Collection, Iterable, Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Literal

from athena import clock
from athena.codes import Said, said
from athena.runs.process import Program, watched

if TYPE_CHECKING:
    from athena.runs.git import Git

#: Under Athena's data folder: the numbered places contained copies stand in, and the package store.
FOLDER, STORE = "box", "store"
#: Beside the places: copies nobody needs any more, until they are deleted (`clear`).
GONE = "gone"
#: What a setup left, for the next copies of the same commit (`athena.swarm.ready`).
READY = "ready"
#: Every place there can be, so that one is closed to the others before it is used.
PLACES = tuple(f"{n:02}" for n in range(1, 61))
#: A probe's good answer is believed this long, for one version of the program.
PROBE_KEPT_S = 60 * 60
#: How long a probe may take in all, and how long it waits for one connection.
PROBE_S, KNOCK_S = 60.0, 1.0
#: Where the probe knocks to see whether the internet is closed: an address, so no name is looked up.
OUTSIDE = ("1.1.1.1", 443)
#: The package managers' folders that are the store's during setup and the place's own afterwards (`env`).
_CACHES = ("uv", "pip", "npm", "yarn")
#: THREAD_MODE_BACKGROUND_BEGIN and _END
_IN_BACKGROUND, _AS_OTHERS = 0x00010000, 0x00020000
#: With more copies than this waiting to be deleted, that gives way to nothing any more: beside four agents
#: at work it never came to its turn, and 33 copies of 1.2 GB stood there after an hour and a half.
WAITING_MAX = 3
#: What one command line may hold on Windows, with room left for the command itself.
_LINE_MAX = 28_000
#: A folder on the way with more in it than this is closed as a whole: the way through it still opens.
_CHILDREN_MAX = 200

#: What of the home folder stays open: where programs and their packages live. Everything else there is
#: closed, but a folder on the PATH, which is opened by itself.
HOME_OPEN = frozenset(
    {
        "anaconda3",
        "appdata",
        "scoop",
        "go",
        "miniconda3",
        "miniforge3",
        ".bun",
        ".cargo",
        ".deno",
        ".dotnet",
        ".gitconfig",
        ".gradle",
        ".local",
        ".m2",
        ".nuget",
        ".nvm",
        ".pyenv",
        ".rustup",
        ".sdkman",
        ".volta",
    }
)
#: Closed under the home folder whether they are there or not: sign-ins, keys, the browsers' and the mail
#: programs' folders. A more specific name than one in HOME_OPEN closes that part of it.
CLOSED = (
    ".athena",
    ".aws",
    ".azure",
    ".cargo/credentials",
    ".cargo/credentials.toml",
    ".claude",
    ".claude.json",
    ".codex",
    ".config",
    ".config/git/credentials",
    ".copilot",
    ".docker",
    ".gemini",
    ".git-credentials",
    ".gnupg",
    ".gradle/gradle.properties",
    ".kube",
    ".local/share",
    ".m2/settings.xml",
    ".m2/settings-security.xml",
    ".netrc",
    "_netrc",
    ".npmrc",
    ".nuget/NuGet/NuGet.Config",
    ".password-store",
    ".pypirc",
    ".ssh",
    ".terraform.d",
    ".vault-token",
    "Desktop",
    "Documents",
    "Downloads",
    "Music",
    "OneDrive",
    "Pictures",
    "Videos",
    *(
        f"AppData/Roaming/{name}"
        for name in (
            "1Password",
            "Apple Computer",
            "Azure",
            "Bitwarden",
            "Claude",
            "Code/User",
            "Cursor/User",
            "discord",
            "Docker",
            "gcloud",
            "GitHub CLI",
            "gnupg",
            "KeePass",
            "KeePassXC",
            "Microsoft/Credentials",
            "Microsoft/Crypto",
            "Microsoft/Outlook",
            "Microsoft/Protect",
            "Microsoft/Signatures",
            "Microsoft/SystemCertificates",
            "Microsoft/Vault",
            "Microsoft/Windows/PowerShell/PSReadLine",
            "Microsoft/Windows/Recent",
            "Mozilla",
            "NuGet/NuGet.Config",
            "Opera Software",
            "Postman",
            "Signal",
            "Slack",
            "Telegram Desktop",
            "Thunderbird",
            "WinSCP.ini",
            "Zoom",
        )
    ),
    *(
        f"AppData/Local/{name}"
        for name in (
            "1Password",
            "Bitwarden",
            "BraveSoftware",
            "Chromium",
            "Claude",
            "Google/Chrome",
            "Google/Chrome Beta",
            "Google/Chrome SxS",
            "keyring",
            "Microsoft/Credentials",
            "Microsoft/Edge",
            "Microsoft/IdentityCache",
            "Microsoft/Olk",
            "Microsoft/OneAuth",
            "Microsoft/Outlook",
            "Microsoft/TokenBroker",
            "Microsoft/Vault",
            "Mozilla",
            "OpenAI",
            "Temp",
            "The Browser Company",
            "Thunderbird",
            "Vivaldi",
        )
    ),
)
#: Opened inside a closed one: git's own settings, which it warns about on every command when refused.
OPENED = (".config/git",)
#: Holds aliases of the Microsoft Store in place of programs. None starts inside, and they come first.
_ALIASES = "microsoft\\windowsapps"
#: The variables that move one of those folders somewhere else.
MOVED = (
    "AWS_CONFIG_FILE",
    "AWS_SHARED_CREDENTIALS_FILE",
    "AZURE_CONFIG_DIR",
    "CLAUDE_CONFIG_DIR",
    "CLOUDSDK_CONFIG",
    "CODEX_HOME",
    "DOCKER_CONFIG",
    "GH_CONFIG_DIR",
    "GNUPGHOME",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "KUBECONFIG",
    "NETRC",
    "OneDrive",
    "OneDriveCommercial",
)
#: What Athena's data folder may come to hold while an agent works; what it holds already is closed too.
OWN = (
    *("athena.db", "athena.db-journal", "athena.db-shm", "athena.db-wal", "daemon.json", "meta-key.json"),
    *("brain", "claude-accounts", "connectors", "copies", "drafts", "engine", "erased", "keys", "links"),
    *("box-probe.txt", "no-hooks", "peer", "people", "spaces", "standing", "voice", "voice-live"),
)
#: A variable whose name says that it holds a key is not handed in.
_SECRET = re.compile(
    r"TOKEN|SECRET|PASSW|CREDENTIAL|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|DATABASE_URL|CONNECTION_?STRING"
    r"|_PAT$|_AUTH$|_DSN$|^SSH_AUTH_SOCK$",
    re.I,
)

#: The wall a probe found open, in the order they are named.
Wall = Literal["computer", "internet", "private", "git", "temp", "copy"]
WALLS: tuple[Wall, ...] = ("private", "computer", "internet", "git", "temp", "copy")


class TooLong(OSError):
    """More to close than one command line can say: nothing may start with a part of it."""


# --- the places ------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Place:
    """Where one contained piece of work stands: a folder of its own under `<data>/box`, the working copy
    and what belongs to it inside."""

    data: Path
    slot: Path
    repo: Path  # the person's repository
    git: Path  # its shared git folder

    @property
    def store(self) -> Path:
        return self.data / FOLDER / STORE

    @property
    def tmp(self) -> Path:
        return self.slot / "tmp"

    def copy_of(self, cwd: Path) -> Path:
        """The working copy that holds `cwd`: a folder of the place's own, never the place itself."""
        inside = cwd.relative_to(self.slot).parts
        if not inside:
            raise ValueError("not in a working copy")
        return self.slot / inside[0]


#: In each place, whose copy it holds; what works inside cannot change it.
_NOTE = "place.json"
#: uv looks for its settings in every folder above a project and gives up at one that is closed: it finds this
#: empty one first.
_UV = "uv.toml"


def claim(data: Path, repo: Path) -> Path | None:
    """A free place, taken for a copy of `repo`; None when every one is in use."""
    root = data.resolve() / FOLDER
    (root / STORE).mkdir(parents=True, exist_ok=True)
    for name in PLACES:
        with contextlib.suppress(FileExistsError):
            (root / name).mkdir()
            (root / name / _NOTE).write_text(json.dumps({"repo": str(repo)}), encoding="utf-8")
            (root / name / _UV).touch()
            return root / name
    return None


def is_place(slot: Path, data: Path) -> bool:
    return slot.name in PLACES and slot.parent == data.resolve() / FOLDER


def free(slot: Path, data: Path) -> None:
    """Gives a place back once no working copy stands in it."""
    if not is_place(slot, data) or not slot.is_dir():
        return
    if all(one.name in (_NOTE, _UV, "tmp") or one.name.endswith(".scratch") for one in slot.iterdir()):
        _delete(slot)


def clear(slot: Path, data: Path) -> bool:
    """Gives a place back at once with all that stands in it. A copy with its packages takes longer to delete
    than to make, so it is moved aside and deleted behind everything else. False when something in it is still
    held: then what can be deleted is, and the place is taken until the next start."""
    if not is_place(slot, data) or not slot.is_dir():
        return True
    return put_away(slot, data)


def put_away(folder: Path, data: Path) -> bool:
    """Moves a folder beside the places aside and deletes it behind everything else; at once where it cannot
    be moved. False when some of it is left."""
    if not folder.is_dir():
        return True
    aside = data.resolve() / FOLDER / GONE
    with contextlib.suppress(OSError):
        aside.mkdir(exist_ok=True)
        folder.rename(aside / secrets.token_hex(8))
        _delete_behind(aside)
        return True
    return _delete(folder)


_clearing = threading.Lock()


def _delete_behind(aside: Path) -> None:
    """Deletes what was moved aside, one folder after another, giving way to all other work while they are
    few."""

    def go() -> None:
        stay: set[Path] = set()  # a program still holds something in them
        polite = False
        with _clearing, contextlib.suppress(OSError):
            while waiting := sorted(set(aside.iterdir()) - stay):
                if polite is not (few := len(waiting) <= WAITING_MAX):
                    polite = few
                    _give_way(polite)
                if not _delete(waiting[0]):
                    stay.add(waiting[0])

    threading.Thread(target=go, name="box-clear", daemon=True).start()


def _give_way(on: bool) -> None:
    """Whether this thread lets all others go first, its reads and writes too and not only the processor."""
    if sys.platform == "win32":
        kernel32 = ctypes.WinDLL("kernel32")
        kernel32.GetCurrentThread.restype = ctypes.c_void_p
        thread = ctypes.c_void_p(kernel32.GetCurrentThread())
        kernel32.SetThreadPriority(thread, _IN_BACKGROUND if on else _AS_OTHERS)


def sweep(git: Git, data: Path, keep: Collection[Path]) -> None:
    """At a start, when nothing works yet: removes every place but those that hold one of `keep`, and what a
    guard has still to put back (`*.kept.json`)."""
    root = data.resolve() / FOLDER
    put_away(root / READY, data)
    if (root / GONE).is_dir():
        _delete_behind(root / GONE)
    for slot in [root / name for name in PLACES if (root / name).is_dir()]:
        if any(one.is_relative_to(slot) for one in keep) or any(slot.glob("*.kept.json")):
            continue
        repo: Path | None = None
        with contextlib.suppress(OSError, ValueError, KeyError, TypeError):
            repo = Path(json.loads((slot / _NOTE).read_text(encoding="utf-8"))["repo"])
        copies = [one for one in slot.iterdir() if one.is_dir()]
        _delete(slot)
        if repo is not None and repo.is_dir():
            for copy in copies:
                git.forget_copy(repo, copy)


def _delete(path: Path) -> bool:
    from athena.runs.git import delete_tree  # here: git's module is built on the agents', and they on this

    return delete_tree(path)


# --- the profile -----------------------------------------------------------------------------------------


def _is_link(path: Path) -> bool:
    return path.is_symlink() or os.path.isjunction(path)


def _around(folder: Path, ways: list[Path]) -> list[Path]:
    """What to close so that `folder` is closed but for `ways`, whose own parents stay open to be looked at:
    many a tool asks for each folder above the one it works in, and ends when it is refused."""
    if folder in ways:
        return []
    inside = [way for way in ways if way.is_relative_to(folder)]
    if not inside:
        return [folder]
    out: list[Path] = []
    try:
        children = list(folder.iterdir())
    except OSError:
        return [folder]
    if len(children) > _CHILDREN_MAX:
        return [folder]
    for child in children:
        out += _around(child, inside)
    return out


def _home_closed(home: Path, ways: list[Path]) -> list[Path]:
    """What is closed of the home folder: what is there now but `HOME_OPEN`, and `CLOSED` always."""
    out: list[Path] = []
    with contextlib.suppress(OSError):
        for child in home.iterdir():
            if child.name.casefold() in HOME_OPEN or child.name.casefold().startswith("ntuser."):
                continue
            if not _is_link(child):
                out += _around(child, ways)
                continue
            leads = Path(os.path.realpath(child))
            if not (leads.is_relative_to(home) or home.is_relative_to(leads)):
                out += _around(leads, ways)
    for name in CLOSED:
        out += _around(home / name, ways)
    return out


def _on_path(home: Path, shut: Iterable[Path]) -> list[Path]:
    """The folders of the PATH that lie in a closed one and hold programs, not one of `CLOSED`."""
    never = [home / name for name in CLOSED]
    out = []
    for entry in os.environ.get("PATH", "").split(os.pathsep):
        at = Path(os.path.abspath(entry)) if entry.strip() else home
        if home.is_relative_to(at) or any(at.is_relative_to(one) for one in never):
            continue
        if any(at.is_relative_to(one) for one in shut) and at.is_dir():
            out.append(at)
    return out


def rules(place: Place, cwd: Path, *, setup: bool = False) -> dict[str, str]:
    """What may be read and written, by path. The more specific rule wins, whatever the order."""
    copy, data, home = place.copy_of(cwd), place.data.resolve(), Path.home()
    ways = [place.slot, place.store, copy]
    shut = [*_home_closed(home, ways)]
    for name in MOVED:
        for value in os.environ.get(name, "").split(os.pathsep):
            at = Path(os.path.abspath(value)) if value.strip() else home
            shut += [] if home.is_relative_to(at) else _around(at, ways)
    if not home.is_relative_to(place.repo):  # a home folder kept in git is closed as a home folder
        shut += _around(place.repo, ways)
    opened = {str(at): "read" for at in [*_on_path(home, shut), *(home / name for name in OPENED)]}
    shut += [one for name in OWN for one in _around(data / name, ways)]
    shut += [one for one in _around(data, ways) if one.parent != data / FOLDER]
    shut += [data / FOLDER / name for name in (*PLACES, GONE, READY) if data / FOLDER / name != place.slot]
    with contextlib.suppress(OSError):  # beside the copy: its scratch stays readable, a guard's notes do not
        shut += [one for one in place.slot.iterdir() if one.name.endswith(".json")]
    out = {str(one): "deny" for one in shut} | opened
    out |= {str(at): "read" for at in (place.git, place.slot)}
    out[str(place.store)] = "write" if setup else "read"
    return out | {str(copy): "write", str(place.tmp): "write"}


def _toml(path: str) -> str:
    """A path as a TOML key, with forward slashes, so nothing in it is an escape."""
    path = path.replace("\\", "/")
    return f"'{path}'" if "'" not in path else json.dumps(path, ensure_ascii=False)


def settings(paths: Mapping[str, str], *, network: bool) -> list[str]:
    """Codex's settings for a profile, the same for `codex exec` and `codex sandbox`. Raises TooLong."""
    held = ",".join(f"{_toml(path)}='{access}'" for path, access in paths.items())
    on = "true" if network else "false"
    profile = f"permissions.worker={{extends=':workspace',filesystem={{{held}}},network={{enabled={on}}}}}"
    if len(profile) > _LINE_MAX:
        raise TooLong("the sandbox's rules are too long for one command")
    return [
        *("-c", profile),
        *("-c", "default_permissions='worker'"),
        *("-c", "windows.sandbox='mxc'"),
    ]


def argv(codex: list[str], how: list[str], inside: list[str]) -> list[str]:
    """A program and its arguments, inside. The program is named by its whole path."""
    return [*codex, "sandbox", *how, "-P", "worker", "--", *inside]


def shell() -> str:
    """The command shell by its whole path: the sandbox looks for none."""
    return os.path.join(os.environ.get("SYSTEMROOT", r"C:\Windows"), "System32", "cmd.exe")


def env(base: Mapping[str, str], place: Place, *, setup: bool = False) -> dict[str, str]:
    """`base` for something inside: no variable that names a key, a temp folder of its own, and the package
    managers on the store. Only setup writes there and asks the network; afterwards each keeps what it must
    write in the temp folder."""
    store = place.store
    cache = store if setup else place.tmp
    given = {
        **{name: str(place.tmp) for name in ("TEMP", "TMP", "TMPDIR")},
        "UV_CACHE_DIR": str(cache / "uv"),
        "UV_LINK_MODE": "copy",
        "UV_PYTHON_INSTALL_DIR": str(store / "python"),
        "PIP_CACHE_DIR": str(cache / "pip"),
        "npm_config_cache": str(cache / "npm"),
        "npm_config_userconfig": str(store / "npmrc"),  # the person's may hold a key, and is closed
        "YARN_CACHE_FOLDER": str(cache / "yarn"),
        "CARGO_HOME": str(store / "cargo"),
        "GOMODCACHE": str(store / "go"),
        "GOCACHE": str(cache / "go-build"),
    }
    for manager in ("npm", "pnpm"):
        given |= {
            f"{manager}_config_node_linker": "hoisted",  # the sandbox refuses to make a link
            f"{manager}_config_package_import_method": "copy",
            f"{manager}_config_store_dir": str(store / "pnpm"),
            f"{manager}_config_update_notifier": "false",
        }
    names = {name.upper() for name in given}
    kept = {k: v for k, v in base.items() if not _SECRET.search(k) and k.upper() not in names}
    for name in [k for k in kept if k.upper() == "PATH"]:
        entries = kept[name].split(os.pathsep)
        kept[name] = os.pathsep.join(
            at for at in entries if not at.rstrip("\\/").casefold().endswith(_ALIASES)
        )
    return kept | given


def seed(place: Place) -> None:
    """Gives the place a copy of the packages the store holds, for a setup without the network that has to
    build something anew: a package manager writes where it reads, and the store takes nothing then."""
    for name in _CACHES:
        kept, here = place.store / name, place.tmp / name
        if kept.is_dir() and _delete(here):
            shutil.copytree(kept, here, symlinks=True)


def offline(held: dict[str, str]) -> dict[str, str]:
    """The same with the package managers told that there is no network, so none waits for it."""
    told = {"UV_OFFLINE": "1", "CARGO_NET_OFFLINE": "true", "GOPROXY": "off", "PIP_NO_INDEX": "1"}
    return held | told | {f"{manager}_config_offline": "true" for manager in ("npm", "pnpm")}


# --- the program -----------------------------------------------------------------------------------------


def native(program: list[str]) -> list[str] | None:
    """Codex's own program behind what the PATH names. npm puts a `.cmd` there, through which the rules
    would pass a second shell, and which takes a quarter of their length."""
    at = Path(program[0])
    if at.suffix.casefold() not in (".cmd", ".bat", ".ps1"):
        return program
    package = at.parent / "node_modules" / "@openai" / "codex"
    for root in (package / "node_modules" / "@openai", at.parent / "node_modules" / "@openai", package):
        found = sorted(root.glob("codex-win32-*/vendor/*/bin/codex.exe"))
        found += sorted(root.glob("vendor/*/bin/codex.exe"))
        if found:
            return [str(found[0]), *program[1:]]
    return None


def _version(codex: list[str]) -> tuple[str, int, int]:
    held = os.stat(codex[0])
    return codex[0], held.st_size, held.st_mtime_ns


# --- the probe -------------------------------------------------------------------------------------------

#: What runs inside. It answers with what it reached, never with what it read.
_PROBE = r"""
import json, os, socket, sys
ask = json.loads(sys.argv[1])
out = {}
def read(path):
    try:
        if os.path.isdir(path):
            os.listdir(path)
        else:
            with open(path, "rb") as held:
                held.read(1)
        return "open"
    except PermissionError:
        return "closed"
    except OSError as e:
        return type(e).__name__
def write(path):
    try:
        with open(path, "x") as held:
            held.write("probe")
        os.unlink(path)
        return "open"
    except PermissionError:
        return "closed"
    except OSError as e:
        return type(e).__name__
def knock(host, port):
    try:
        socket.create_connection((host, port), ask["wait"]).close()
        return "open"
    except OSError as e:
        # no way out at all, as on a computer that is offline, is as good as a closed one
        shut = isinstance(e, (PermissionError, TimeoutError)) or getattr(e, "winerror", 0) in (10051, 10065)
        return "closed" if shut else type(e).__name__
out["private"] = [read(p) for p in ask["private"]]
out["computer"] = [knock("127.0.0.1", p) for p in ask["ports"]]
out["internet"] = [knock(*ask["outside"])]
out["git"] = [write(ask["git"] + "/probe")]
out["temp"] = [write(p) for p in ask["elsewhere"]]
out["copy"] = [write("probe.txt"), read(ask["git"] + "/config")]
print("probe " + json.dumps(out))
"""


@contextmanager
def _listening() -> Iterator[int]:
    """A server of this process's, as Athena's own is: what is inside must not reach it."""
    with socket.create_server(("127.0.0.1", 0)) as server:
        server.settimeout(0.2)
        done = threading.Event()

        def answer() -> None:
            while not done.is_set():
                with contextlib.suppress(OSError):
                    server.accept()[0].close()

        thread = threading.Thread(target=answer, name="box-probe", daemon=True)
        thread.start()
        try:
            yield server.getsockname()[1]
        finally:
            done.set()
            thread.join()


def _own_port(data: Path) -> list[int]:
    """The port Athena's daemon listens on, when one runs on this data folder."""
    with contextlib.suppress(OSError, ValueError, KeyError, TypeError):
        port = int(json.loads((data / "daemon.json").read_text(encoding="utf-8"))["port"])
        with socket.create_connection(("127.0.0.1", port), 0.5):
            return [port]
    return []


def _python() -> str:
    """The Python under this one: an environment's own may stand in a folder that is closed."""
    return str(getattr(sys, "_base_executable", "") or sys.executable)


@dataclass
class Asked:
    """One probe about to run; a test takes a rule out of it and sees the probe say so."""

    rules: dict[str, str]
    env: dict[str, str]
    network: bool = False


class Box:
    """Whether agents can be contained here, asked of the sandbox itself."""

    def __init__(self, data: Path) -> None:
        self._data = data.resolve()
        self._lock = threading.Lock()
        self._good: tuple[tuple[str, int, int], float] | None = None

    def able(self, program: list[str] | None, base: Mapping[str, str], *, fresh: bool = False) -> Said | None:
        """Why nothing can be contained here, None when it can. `fresh` asks again whatever is known."""
        if sys.platform != "win32":
            return said("sandbox.only_windows")
        codex = native(program) if program else None
        if codex is None:
            return said("sandbox.no_program")
        with self._lock:
            try:
                version = _version(codex)
            except OSError:
                return said("sandbox.no_program")
            if not fresh and self._good is not None:
                known, at = self._good
                if known == version and time.monotonic() - at < PROBE_KEPT_S:
                    return None
            self._good = None
            why = self._ask(codex, base)
            if why is None:
                self._good = (version, time.monotonic())
            return why

    def _ask(self, codex: list[str], base: Mapping[str, str]) -> Said | None:
        slot = claim(self._data, self._data)
        if slot is None:
            return said("sandbox.full")
        try:
            open_walls = self.probe(codex, slot, base)
        except TooLong:
            return said("sandbox.too_long")
        except (OSError, ValueError):
            return said("sandbox.not_started")
        finally:
            _delete(slot)
        if open_walls is None:
            return said("sandbox.not_started")
        return said(f"sandbox.open_{open_walls[0]}") if open_walls else None

    def probe(self, codex: list[str], slot: Path, base: Mapping[str, str]) -> list[Wall] | None:
        """The walls that did not answer as they must, None when the sandbox did not start."""
        repo, copy = slot / "repo", slot / "copy"
        place = Place(self._data, slot, repo, repo / ".git")
        for folder in (place.git, copy, place.tmp):
            folder.mkdir(parents=True, exist_ok=True)
        (place.git / "config").write_text("[core]\n", encoding="utf-8")
        (repo / "private.txt").write_text("private", encoding="utf-8")
        script = slot / "probe.py"
        script.write_text(_PROBE, encoding="utf-8")
        planted = self._data / "box-probe.txt"
        planted.write_text("private", encoding="utf-8")
        elsewhere = Path(tempfile.gettempdir()) / f"athena-probe-{secrets.token_hex(4)}.txt"
        try:
            asked = self.asked(place, copy, base)
            home = Path.home()
            signed_in = [str(home / name) for name in CLOSED if (home / name).exists()]
            with _listening() as port:
                ask = {
                    "private": [str(planted), str(repo / "private.txt"), *signed_in],
                    "ports": [port, *_own_port(self._data)],
                    "outside": OUTSIDE,
                    "git": str(place.git),
                    "elsewhere": [str(elsewhere), str(self._data / elsewhere.name)],
                    "wait": KNOCK_S,
                }
                inside = [_python(), "-I", str(script), json.dumps(ask)]
                line = argv(codex, settings(asked.rules, network=asked.network), inside)
                return self._answer(line, copy, asked.env)
        finally:
            for one in (planted, elsewhere):
                with contextlib.suppress(OSError):
                    one.unlink()

    def asked(self, place: Place, copy: Path, base: Mapping[str, str]) -> Asked:
        """The profile and the environment as an agent gets them."""
        return Asked({sys.base_prefix: "read"} | rules(place, copy), env(base, place))

    @staticmethod
    def _answer(line: list[str], cwd: Path, held: dict[str, str]) -> list[Wall] | None:
        program = Program(line, cwd=cwd, env=held, keep=64 * 1024)
        with watched(program, threading.Event(), clock.awake_s() + PROBE_S):
            program.wait()
        printed = program.printed().decode("utf-8", errors="replace")
        said_it = next((ln for ln in printed.splitlines() if ln.startswith("probe ")), None)
        if said_it is None:
            return None
        answers = json.loads(said_it.removeprefix("probe "))
        good: dict[Wall, str] = {wall: "closed" for wall in WALLS} | {"copy": "open"}
        return [wall for wall in WALLS if set(answers.get(wall) or [""]) != {good[wall]}]


@functools.cache
def of(data: Path) -> Box:
    """The one of a data folder, with what it knows."""
    return Box(data)
