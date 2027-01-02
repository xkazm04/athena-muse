"""Which commands an agent may be allowed besides the checks (ADR 0241): what may stand in that list, what may
follow it, the rules Claude Code is given for it, and what an agent is told of it."""

from __future__ import annotations

from typing import Any

import pytest

from athena.errors import ApiError
from athena.openwork import allowed


def one(command: str, further: bool = False, when: str = "") -> dict[str, Any]:
    return {"command": command, "further_arguments": further, **({"when": when} if when else {})}


def why(command: str, further: bool = False) -> str:
    """Why a command may not stand there, by the last word of its code; "" when it may."""
    try:
        allowed.checked([one(command, further)])
    except ApiError as e:
        assert e.code is not None, e.reason
        return e.code["code"].removeprefix("openwork.may_run.")
    return ""


EXACTLY = (
    "npm run brief", "npm test", "npm run test:unit", "npm --prefix apps/desktop run lint",
    "npm -w app run build", "npm run brief -- src/a.ts --deep", "pnpm run brief",
    "pnpm -C apps/desktop test", "pnpm --filter app run lint", "yarn run check", "bun run check",
    "bun test", "deno task check", "deno test", "node tools/brief.mjs", "node --test tests/a.test.mjs",
    "python tools/brief.py --all", "python3 -m pytest -q", "python -m unittest tests.test_a",
    "uv run pytest -q tests/test_a.py", "uv run --frozen python tools/x.py", "poetry run pytest",
    "pytest tests/test_a.py -k one", "ruff check", "ruff format src", "mypy", "tox -e py312",
    "cargo test --workspace", "cargo clippy", "go test ./...", "dotnet test", "make lint",
    "make -C sub test", "just brief", "gradle test", "./gradlew test lint", "mvn -q verify",
    "flutter test", "tools/brief.sh", "./tools/brief", "node_modules/.bin/vitest run",
    ".venv/Scripts/python.exe tools/x.py",
)  # fmt: skip
FURTHER = (
    "npm run brief", "npm test", "npm --prefix apps/desktop run lint", "npm run brief -- --deep",
    "node tools/brief.mjs", "python tools/brief.py", "py tools/brief.py", "uv run python tools/brief.py",
    "ruby tools/x.rb", "tools/brief.sh", "./tools/brief",
)  # fmt: skip


@pytest.mark.parametrize("command", EXACTLY)
def test_what_runs_a_part_of_the_project_may_be_allowed_as_it_is_written(command: str) -> None:
    assert allowed.checked([one(command)]) == [{"command": command, "further_arguments": False}]


@pytest.mark.parametrize("command", FURTHER)
def test_further_arguments_may_follow_where_they_reach_a_script_of_the_projects(command: str) -> None:
    assert allowed.checked([one(command, True)])[0]["further_arguments"] is True


#: What could run anything, each by its own trick, under the reason it is refused with: a shell and what
#: starts another program; an interpreter given code; what fetches a package; git, and programs nobody knows
#: here (one with a Cyrillic letter); a chain, a file, what a shell fills in, a wildcard; quotation marks and
#: escapes; a setting before it; characters that hide or turn round; what lies outside; options that name a
#: program.
HOSTILE: dict[str, tuple[str, ...]] = {
    "anything": (
        "sh -c ls", "bash tools/x.sh", "cmd /c dir", "cmd.exe", "powershell -File x.ps1", "pwsh",
        "PowerShell.exe -Command ls", "env npm test", "sudo npm test", "timeout 5 npm test",
        "xargs npm test", "find . -delete", "ssh host ls", "eval ls", ". tools/x.sh", "tools/bash -c ls",
        "docker run x", "node -e 1", "node --eval=1", "node -p 1", "node --import=./x.mjs tools/a.mjs",
        "python -c 1", "python -m pip install x", "perl -e 1", "ruby -e 1",
        ".venv/Scripts/python.exe -c 1", "uv run python -c 1", "npx vitest run", "npx.cmd vitest",
        "npm exec vitest", "npm x vitest", "pnpm dlx x", "pnpm exec x", "yarn dlx x", "bunx x", "uvx ruff",
        "npm install", "npm create x", "node_modules/.bin/tsx -e 1", "node_modules/.bin/npx x",
    ),
    "outside": (
        "node ../x.mjs", "node /tmp/x.mjs", "node C:/x.mjs", "npm --prefix ../other test",
        "npm --prefix=../other test", "../x.sh", "tools/../../x.sh", "python https://x.test/a.py",
        "/bin/ls",
    ),
    "form": (
        "node", "python", "node inspect", "uv run bash", "uv pip install x", "npm publish", "npm",
        "npm run", "gradle --init-script x test", "cargo run", "cargo install x", "go run x.go",
        "go generate", "dotnet nuget push", "gradle test publish", "mvn deploy", "deno run x.ts",
        "pnpm brief", "yarn brief",
    ),
    "option": (
        "uv run --with x pytest", "npm --script-shell=node test", "pnpm --config.script-shell=node test",
        "go test -exec calc ./...", "go build -toolexec calc", "cargo test --config x.toml",
        "mvn -Dexec.executable=calc test", "mypy --python-executable calc", "pytest -c x.ini",
        "make SHELL=calc", "make --eval=x", "node --test --import ./x.mjs", "gradle test --init-script=x",
        "rake -e x",
    ),
    "git": (
        "git push", "git status", "git.exe log", "git -C . push",
    ),
    "unknown": (
        "curl x", "rm -rf src", "gh pr merge", "vitest run", "NPM run x", "n\u043fm run brief",
        "-- npm test", "./",
    ),
    "chain": (
        "npm test && node x.js", "npm test; ls", "npm test | tee x", "npm test & ls", "npm test || ls",
    ),
    "line": (
        "npm test\nls", "npm test\r\nls",
    ),
    "file": (
        "npm test > ../x", "npm test < x",
    ),
    "fill": (
        "npm run $X", "npm run `ls`", "npm run $(ls)", "npm run ${X}", "(npm test)", "{ npm test",
    ),
    "star": (
        "npm run *", "npm run brief:*", "npm run b?ief", "npm run [ab]", "npm *",
    ),
    "sign": (
        'npm run "brief"', "npm run 'brief'", "npm run brief\\", "npm run brief #", "npm run brief !x",
        "npm run %X%", "npm run ^x", "node ~/x.mjs",
    ),
    "setting": (
        "FOO=1 npm test", "NODE_OPTIONS=--import=./x.mjs npm test", "PATH=. npm test",
    ),
    "hidden": (
        "npm run brief\u202e", "npm run bri\u200bef", "npm\xa0test", "npm\u2028test", "npm run brief\x00",
        "npm run brief\x1b",
    ),
    "npm_option": (
        "npm test --script-shell=node", "npm run brief --prefix other",
    ),
}  # fmt: skip


@pytest.mark.parametrize(("command", "code"), [(c, code) for code, them in HOSTILE.items() for c in them])
def test_what_could_run_anything_is_refused_and_says_why(command: str, code: str) -> None:
    assert why(command) == code
    assert why(command, further=True) == code


#: Good as they stand, and not with more after them: what follows goes through a shell, or to a program that
#: takes options of its own.
ONLY_EXACTLY = (
    "pnpm run brief", "pnpm test", "yarn run check", "bun run check", "bun test", "deno task check",
    "node --test", "node --test tests/a.mjs", "python -m pytest", "uv run pytest", "pytest", "ruff check",
    "mypy", "poetry run python tools/x.py", "cargo test", "go test ./...", "make lint", "just brief",
    "gradle test",
    "tools/brief.cmd", "tools/brief.bat", "tools/brief.ps1", "node_modules/.bin/vitest run",
    "node node_modules/tsx/dist/cli.mjs", "./gradlew test", "vendor/bin/phpunit", "./tools/npm run x",
)  # fmt: skip


@pytest.mark.parametrize("command", ONLY_EXACTLY)
def test_what_follows_a_command_that_hands_it_on_is_never_open(command: str) -> None:
    assert [why(command), why(command, further=True)] == ["", "exact"]


def test_the_list_is_short_plain_and_kept_once() -> None:
    had = [
        one("  npm   run\tbrief  --"),
        one("npm run brief", True, "before  you change\na file"),
        one("npm test"),
    ]
    assert allowed.checked(had) == [
        {"command": "npm run brief", "further_arguments": True, "when": "before you change a file"},
        {"command": "npm test", "further_arguments": False},
    ]
    assert allowed.checked([]) == []
    shapes: tuple[Any, ...] = (
        None, {}, "npm test", ["npm test"], [{}], [{"command": 1}], [{"command": "--"}],
        [{"command": "npm test", "further_arguments": "yes"}],
        [{"command": "npm test", "when": 3}], [{"command": "npm test", "shell": True}],
    )  # fmt: skip
    for value in shapes:
        with pytest.raises(ApiError) as e:
            allowed.checked(value)
        assert e.value.code is not None and e.value.code["code"] == "openwork.may_run.shape"
    for value, code in (
        ([one(f"npm run a{n}") for n in range(13)], "many"),
        ([one("npm run " + "a" * 200)], "long"), ([one("   ")], "long"),
        ([one("npm test", when="x" * 241)], "when"), ([one("npm test", when="x\u202ey")], "when"),
    ):  # fmt: skip
        with pytest.raises(ApiError) as e:
            allowed.checked(value)
        assert e.value.code is not None and e.value.code["code"] == f"openwork.may_run.{code}"


def test_one_bad_command_keeps_a_whole_change_out_and_only_itself_out_of_what_was_kept() -> None:
    both = [one("npm test"), one("npx x"), one("npm run b", True)]
    with pytest.raises(ApiError):
        allowed.checked(both)
    assert [c["command"] for c in allowed.standing(both)] == ["npm test", "npm run b"]
    assert allowed.standing(None) == allowed.standing("npm test") == allowed.standing([None, 3]) == []


def test_claude_code_is_given_each_as_written_and_a_star_only_where_more_may_follow() -> None:
    found = allowed.checked(
        [
            one("npm run brief", True),
            one("npm run deep -- --all", True),
            one("node tools/x.mjs", True),
            one("pnpm run lint"),
        ]
    )
    assert allowed.rules(found) == [
        "Bash(npm run brief)",
        "Bash(npm run brief -- *)",  # before `--` stands what npm takes for itself
        "Bash(npm run deep -- --all)",
        "Bash(npm run deep -- --all *)",
        "Bash(node tools/x.mjs)",
        "Bash(node tools/x.mjs *)",
        "Bash(pnpm run lint)",
    ]
    # a row that somebody wrote past the door gives no rule
    assert allowed.rules([one("sh", True), one("pnpm run x", True), one("node *", True)]) == []  # type: ignore[list-item]


def test_an_agent_is_told_what_it_may_run_how_and_when() -> None:
    found = allowed.checked(
        [one("npm run brief", True, "before you change a file, with its path"), one("make size")]
    )
    words = "\n".join(allowed.told(found))
    assert (
        "- npm run brief -- <arguments>: before you change a file, with its path\n- make size (exactly so)"
        in words
    )
    assert "no pipe" in words
    assert allowed.told([]) == []
