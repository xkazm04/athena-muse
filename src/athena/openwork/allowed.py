"""The commands an agent may run in a project besides its checks, on the person's word (ADR 0241), and which
may stand in that list at all.

Claude Code works without a sandbox here and is refused what no rule allows, so such a list widens what runs
as the person. It takes a known form only: a script, a target, a test tool or a file of the project's own.
What runs whatever it is handed is refused, and each refusal says why.

What may follow a command is the other half. Further arguments go only where they reach the project's own
script as they stand: after a file given to its interpreter, and after npm's `--`, since npm writes each of
them so that no shell reads it (11.19 on Windows). An option before `--` is npm's own, and `--script-shell`
there names any program. pnpm (9.15 on Windows) hands them to a shell as they come: the argument
`b" & node -p 1 & "` ran `node -p 1`. The others were not tried, so they are allowed exactly as written.
Measured 2 January 2027.

It is no wall: what stands behind a command is the project's own, and an agent can change it, as it can a
test."""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from typing import Any

from athena.codes import said
from athena.contracts import AgentCommand
from athena.errors import ApiError

ALLOWED_MAX = 12
COMMAND_MAX = 200
WHEN_MAX = 240

#: Signs a command here has no use for, by what they would do in a shell; any other is refused by its name.
_SIGNS = (
    ("openwork.may_run.line", "\n\r"),
    ("openwork.may_run.chain", ";&|"),
    ("openwork.may_run.file", "<>"),
    ("openwork.may_run.fill", "$`(){}"),
    ("openwork.may_run.star", "*?[]"),
)
_PLAIN = re.compile(r"[\w ./:@=,+-]")
_SETTING = re.compile(r"\w+=")
_OUTSIDE = re.compile(r"(?:^|[/=])\.\.(?:/|$)|^(?:[\w-]+=)?(?:[/~]|[A-Za-z]:)|://")

#: What runs whatever it is handed: shells, what starts another program, and what fetches one.
_ANYTHING = frozenset(
    """sh bash zsh dash ksh fish csh tcsh busybox cmd powershell pwsh wsl command builtin exec eval source .
    env sudo su doas runas time timeout nice nohup stdbuf setsid ionice flock watch xargs parallel start
    find awk gawk sed expect script osascript ssh docker podman kubectl vagrant nix nix-shell direnv devbox
    mise npx bunx pnpx uvx pipx corepack tsx ts-node""".split()  # noqa: SIM905 - a list of words
)
#: What starts a script of the project's by its name: the options that only say where, those that say how
#: loud, and the verbs that take a name. `test` is a script too.
_RUNNERS = {
    "npm": (("-C", "--prefix", "-w", "--workspace"), ("-s", "--silent"), ("run", "run-script")),
    "pnpm": (("-C", "--dir", "-F", "--filter"), ("-s", "--silent"), ("run",)),
    "yarn": (("--cwd",), ("-s", "--silent"), ("run",)),
    "bun": (("--cwd",), ("--silent",), ("run",)),
    "deno": ((), ("-q", "--quiet"), ("task",)),
}
_HANDS_ON = frozenset({"exec", "x", "dlx", "create", "init", "eval", "repl", "node", "install", "i", "add"})
#: What reads a file of the project's, and how such a file ends.
_READERS = {
    "node": (".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"),
    **dict.fromkeys(("python", "python3", "py"), (".py",)),
    "ruby": (".rb",),
    "php": (".php",),
    "perl": (".pl",),
}
_MODULES = frozenset({"pytest", "unittest", "mypy", "ruff"})  # of `python -m`
#: What runs one of the above in the project's own environment, and its options that change nothing of it.
_WITHIN: dict[str, tuple[str, ...]] = {
    "uv": ("--frozen", "--locked", "--no-sync", "--offline", "-q", "--quiet"),
    **dict.fromkeys(("poetry", "pdm", "pipenv"), ()),
}
#: Test and build tools, and what of them may run; None: their words are targets of the project's, or files.
_TOOLS: dict[str, frozenset[str] | None] = {
    **dict.fromkeys(("pytest", "mypy", "pyright", "tox", "nox", "rspec", "phpunit", "ctest"), None),
    **dict.fromkeys(("make", "just", "task", "rake"), None),
    "ruff": frozenset({"check", "format"}),
    "cargo": frozenset({"test", "check", "clippy", "build", "fmt", "bench", "doc"}),
    "go": frozenset({"test", "vet", "build"}),
    "dotnet": frozenset({"test", "build", "format"}),
    "flutter": frozenset({"test", "analyze"}),
    "dart": frozenset({"test", "analyze", "format"}),
    "swift": frozenset({"test", "build"}),
    "mix": frozenset({"test", "compile", "format"}),
    **dict.fromkeys(("gradle", "gradlew"), frozenset({"test", "check", "build", "assemble", "lint"})),
    **dict.fromkeys(("mvn", "mvnw"), frozenset({"test", "compile", "verify", "package"})),
}
#: Of these each word that is no option is a target of its own.
_TARGETS = frozenset({"gradle", "gradlew", "mvn", "mvnw"})
#: An option of a tool that names a program, code, or settings that do: refused wherever it stands.
_NAMES_A_PROGRAM = re.compile(
    r"--?(?i:(?:\w+-)*(?:exec|toolexec|eval|exe|executable|shell|command|config|config-file|init-script|plugin|"
    r"wrapper|runner|import|require|loader|settings|overrides?)(?:=|$))|-[ceEo]$|-D"
)
#: Files that are not the project's own, though they lie in its folder.
_INSTALLED = frozenset({"node_modules", ".venv", "venv", "site-packages", "vendor", ".git"})
_BATCH = (".cmd", ".bat", ".ps1", ".vbs", ".lnk")
EXAMPLES = {"deno": "deno task check", "uv": "uv run pytest", "node": "node tools/check.mjs"}


def _example(program: str) -> str:
    if program in EXAMPLES:
        return EXAMPLES[program]
    if program in _RUNNERS:
        return f"{program} run check"
    if program in _READERS:
        return f"{program} tools/check{_READERS[program][0]}"
    first = _TOOLS.get(program)
    return f"{program} {min(first) if first else 'test'}" if program in _TOOLS else f"{program} run pytest"


def _no(code: str, **values: Any) -> ApiError:
    return ApiError("bad_request", said(f"openwork.may_run.{code}", **values))


def _plainly(command: str) -> list[str]:
    """Its words, once no sign in it does anything but stand for itself."""
    for c in command:
        for code, signs in _SIGNS:
            if c in signs:
                raise ApiError("bad_request", said(code, **({} if c in "\n\r" else {"sign": c})))
        if c != "\t" and not c.isprintable():
            raise _no("hidden")
        if c != "\t" and not _PLAIN.match(c):
            raise _no("sign", sign=c)
    return command.split()


def _past(words: list[str], named: Sequence[str], alone: Sequence[str]) -> list[str]:
    """The words after the options that change nothing: those with a value of their own, and those without."""
    while words and words[0].startswith("-"):
        name, joined, _ = words[0].partition("=")
        if name not in named and (joined or name not in alone):
            raise _no("option", option=words[0])
        words = words[2 if name in named and not joined else 1 :]
    return words


def _tame(words: Iterable[str], but: str = "") -> None:
    for word in words:
        if word != but and _NAMES_A_PROGRAM.match(word):
            raise _no("option", option=word)


def _runner(program: str, words: list[str]) -> bool:
    named, alone, verbs = _RUNNERS[program]
    words = _past(words, named, alone)
    verb = words[0] if words else ""
    if verb in _HANDS_ON:
        raise _no("anything", program=f"{program} {verb}")
    if verb != "test" and (verb not in verbs or len(words) < 2 or words[1].startswith("-")):
        raise _no("form", program=program, example=_example(program))
    after = words[1:] if verb == "test" else words[2:]
    if program != "npm":
        return False
    mine = after[: after.index("--")] if "--" in after else after
    if odd := next((word for word in mine if word.startswith("-")), None):
        raise _no("npm_option", option=odd)
    return True


def _own(path: str) -> bool:
    """Whether a file is the project's own and gets what follows it as it stands: a batch file gives it to a
    shell, and what was installed is somebody else's."""
    parts = path.casefold().split("/")
    return not (_INSTALLED & set(parts)) and not parts[-1].endswith(_BATCH)


def _reader(program: str, words: list[str]) -> bool:
    first = words[0] if words else ""
    if first == "-m" and program.startswith("py") and len(words) > 1 and words[1] in _MODULES:
        _tame(words[2:])
        return False
    if first == "--test" and program == "node":
        _tame(words[1:])
        return False
    if first.startswith("-"):
        raise _no("anything", program=f"{program} {first}")
    if not first.casefold().endswith(_READERS[program]):
        raise _no("form", program=program, example=_example(program))
    return _own(first)


def _read(words: list[str]) -> bool:
    """Whether further arguments may follow a command. Raises ApiError when it may not stand in the list."""
    program, rest = words[0], words[1:]
    if _SETTING.match(program):
        raise _no("setting", setting=program)
    last = program.casefold().rsplit("/", 1)[-1]
    name = re.sub(r"\.(?:exe|cmd|bat|com|ps1)$", "", last)
    if name in _ANYTHING:
        raise _no("anything", program=program)
    if name == "git":
        raise _no("git", program="git")
    if odd := next((word for word in words if _OUTSIDE.search(word)), None):
        raise _no("outside", path=odd)
    if "/" in program:
        if not last:
            raise _no("unknown", program=program)
        if name in _RUNNERS or name in _READERS or name in _WITHIN or name in _TOOLS:
            # one that lies in the project (a wrapper, an environment's Python) is what it is anywhere
            return _read([name, *rest]) and name in _READERS
        return _own(program)
    if program in _RUNNERS:
        return _runner(program, rest)
    if program in _READERS:
        return _reader(program, rest)
    if program in _WITHIN:
        if not rest or rest[0] != "run":
            raise _no("form", program=program, example=_example(program))
        inner = _past(rest[1:], (), _WITHIN[program])
        if not inner or (inner[0] not in _READERS and inner[0] not in _TOOLS):
            raise _no("form", program=f"{program} run", example=_example(program))
        return _read(inner) and program == "uv"
    if program in _TOOLS:
        return _tool(program, rest)
    raise _no("unknown", program=program)


def _tool(program: str, rest: list[str]) -> bool:
    may, words = _TOOLS[program], [w for w in rest if not w.startswith("-")]
    if may is not None and (not words or not set(words if program in _TARGETS else words[:1]) <= may):
        raise _no("form", program=program, example=_example(program))
    _tame(rest, but="-e" if program == "tox" else "")
    if program in ("make", "just", "task") and (odd := next((w for w in rest if "=" in w), None)):
        raise _no("option", option=odd)
    return False


def _one(item: Any) -> AgentCommand:
    if not isinstance(item, dict) or set(item) - {"command", "further_arguments", "when"}:
        raise _no("shape")
    command, further, when = item.get("command"), item.get("further_arguments", False), item.get("when", "")
    if not isinstance(command, str) or not isinstance(further, bool) or not isinstance(when, str):
        raise _no("shape")
    if not 1 <= len(command.strip()) <= COMMAND_MAX:
        raise _no("long", n=COMMAND_MAX)
    words = _plainly(command.strip())
    if words[-1] == "--":
        words.pop()
    if not words:
        raise _no("shape")
    may_follow = _read(words)
    plain = " ".join(words)
    if further and not may_follow:
        raise _no("exact", command=plain)
    when = " ".join(when.split())
    if len(when) > WHEN_MAX or not when.isprintable():
        raise _no("when", n=WHEN_MAX)
    out: AgentCommand = {"command": plain, "further_arguments": further}
    if when:
        out["when"] = when
    return out


def checked(value: Any) -> list[AgentCommand]:
    """The list as it is kept: each command once, the last of two that are alike. Raises ApiError, in the
    words of the first that may not stand there."""
    if not isinstance(value, list):
        raise _no("shape")
    if len(value) > ALLOWED_MAX:
        raise _no("many", n=ALLOWED_MAX)
    return list({one["command"]: one for one in map(_one, value)}.values())


def standing(value: Any) -> list[AgentCommand]:
    """Of a list that was kept, or that another computer sent: what may stand there by today's rules."""
    out: list[AgentCommand] = []
    for item in value[:ALLOWED_MAX] if isinstance(value, list) else []:
        try:
            out += checked([item])
        except ApiError:
            continue
    return out


# --- for an agent ------------------------------------------------------------------------------------


def _before_more(one: AgentCommand) -> str:
    """A command up to where further arguments begin: npm takes them for its own unless `--` stands before."""
    command = one["command"]
    return f"{command} --" if command.split()[0] == "npm" and " -- " not in command else command


def rules(allowed: Sequence[AgentCommand]) -> list[str]:
    """Claude Code's allow rules for them. A star at the end stands for any text after the space, and Claude
    Code holds the rest: each part of a chain, a pipe or a second line needs a rule of its own, and what a
    substitution would fill in is refused (tried on 2.1.358, 2 January 2027)."""
    out: list[str] = []
    for one in standing(list(allowed)):
        out.append(f"Bash({one['command']})")
        if one["further_arguments"]:
            out.append(f"Bash({_before_more(one)} *)")
    return out


def told(allowed: Sequence[AgentCommand]) -> list[str]:
    """What an agent is told of them, as lines of its brief; none when there are none."""
    found = standing(list(allowed))
    if not found:
        return []
    lines = [
        "",
        "The person lets you run these commands of the project's too. Run one when the project's own "
        "instructions ask for it, or when its note here says so. Each stands by itself: nothing before it, "
        "no pipe, nothing chained to it, and its output goes into no file. Another command may be refused; "
        "then go on without it.",
    ]
    for one in found:
        more = one["further_arguments"]
        how = f"{_before_more(one)} <arguments>" if more else f"{one['command']} (exactly so)"
        lines.append(f"- {how}" + (f": {one['when']}" if "when" in one else ""))
    return lines


def how(one: AgentCommand) -> str:
    """What stands after a command where somebody reads the plan."""
    more = "with further arguments" if one["further_arguments"] else "exactly as written"
    return f" ({more})" + (f": {one['when']}" if "when" in one else "")
