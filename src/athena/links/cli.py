"""``athena-apps``: connect a program to this Athena from the command line, and use what it was given (ADR
0231).

    athena-apps --data <dir> ask --name "Claude Code"
    athena-apps --data <dir> status
    athena-apps --data <dir> setup --name "Claude Code"
    athena-apps --data <dir> call --name "Claude Code" <tool> [<arguments as JSON, or - to read them>]
    athena-apps --data <dir> page --name "Claude Code" <project> <folder with page.html and files.json>

``ask`` files the card that says what the program may do: the person's projects and computers and how Athena
is set up, and nothing of what she remembers. It cannot sign it: only the person does, in Athena's window.
``setup`` prints the one command that adds her to Claude Code. ``call`` uses the connection as the program
itself would, with that connection's own key and never with the window's, so it can do what was signed and
nothing else. ``page`` is ``call`` for a page that lies in two files, which this program reads: Athena is
never given a path.

Each takes ``--json``. Exit 0 when done, 1 when refused, 2 when Athena could not be reached, 3 while the card
waits for the person.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from pathlib import Path
from typing import Any

import httpx

from athena.contracts import LinkTool
from athena.link_bridge import Bridge
from athena.people.cli import Refused, Unreachable, ask
from athena.people.cli import connect as reach

DONE, REFUSED, UNREACHED, WAITS = 0, 1, 2, 3
#: What a program that looks after projects is given. Left out: asking her, who answers from what she
#: remembers, a project's report, and routines.
TOOLS: tuple[LinkTool, ...] = (
    "projects_list",
    "cards_waiting",
    "card_status",
    "devices_list",
    "device_connect",
    "device_connect_status",
    "project_show",
    "project_add",
    "project_configure",
    "project_plan",
    "project_share",
    "project_offers",
    "project_take",
    "work_settings",
    "project_page",
    "project_page_put",
    "project_page_back",
    "setup_show",
    "setup_change",
)
SIGN = "It waits for you in Athena's window on this computer: read what it may do, and sign it there."

Answer = tuple[int, dict[str, Any], str]  # the exit code, what --json prints, and the words


def _links(client: httpx.Client) -> list[dict[str, Any]]:
    return [one for one in ask(client, "GET", "/links")["links"] if one["state"] != "revoked"]


def _named(client: httpx.Client, name: str) -> dict[str, Any]:
    found = next((o for o in _links(client) if o["label"].casefold() == name.casefold()), None)
    if found is None:
        raise Refused(f"Nothing named {name} is connected. `ask` asks the person for it.")
    return found


def _stands(link: dict[str, Any]) -> str:
    return f"{link['label']}: {'connected' if link['state'] == 'active' else 'waits for your signature'}"


def _ask(client: httpx.Client, args: argparse.Namespace) -> Answer:
    there = next((o for o in _links(client) if o["label"].casefold() == args.name.casefold()), None)
    if there is not None:
        missing = [t for t in TOOLS if t not in there["tools"]]
        if missing:
            raise Refused(
                f"{there['label']} is connected already, without {', '.join(missing)}. What was signed never "
                "changes: disconnect it in Athena's settings, or ask with another --name."
            )
        code = DONE if there["state"] == "active" else WAITS
        return code, there, _stands(there) if code == DONE else SIGN
    made = ask(client, "POST", "/links", {"label": args.name, "tools": list(TOOLS)})
    return WAITS, made, SIGN


def _status(client: httpx.Client, _: argparse.Namespace) -> Answer:
    links = _links(client)
    return DONE, {"links": links}, "\n".join(map(_stands, links)) or "No program is connected."


def _setup(client: httpx.Client, args: argparse.Namespace) -> Answer:
    given = ask(client, "GET", f"/links/{_named(client, args.name)['id']}/config")
    return DONE, given, given["claude_code"]


def _call(client: httpx.Client, args: argparse.Namespace) -> Answer:
    text = sys.stdin.read() if args.arguments == "-" else args.arguments
    try:
        given = json.loads(text)
    except ValueError:
        given = None
    if not isinstance(given, dict):
        raise Refused("Send the arguments as one JSON object.")
    return _use(client, args, args.tool, given)


def _use(client: httpx.Client, args: argparse.Namespace, tool: str, given: dict[str, Any]) -> Answer:
    link = _named(client, args.name)
    result = Bridge(link["id"], args.data, lambda _: None).call(tool, given)
    words = result["content"][0]["text"]
    code = WAITS if link["state"] == "waiting" else REFUSED if result.get("isError") else DONE
    return code, result, words


def _page(client: httpx.Client, args: argparse.Namespace) -> Answer:
    try:
        html = (args.folder / "page.html").read_text(encoding="utf-8")
        files = json.loads((args.folder / "files.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise Refused(f"That folder holds no page.html with a files.json: {type(e).__name__}.") from None
    if not isinstance(files, dict) or set(files) != {"files"}:
        raise Refused('files.json holds one list named "files".')
    given = {"space_id": args.project, "html": html, "files": files["files"]}
    return _use(client, args, "project_page_put", given)


COMMANDS = {"ask": _ask, "status": _status, "setup": _setup, "call": _call, "page": _page}


def parser() -> argparse.ArgumentParser:
    top = argparse.ArgumentParser(prog="athena-apps", description=(__doc__ or "").split("\n\n")[0])
    top.add_argument("--data", type=Path, required=True, help="the app's data folder")
    sub = top.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="the programs that are connected")
    for name, words in (
        ("ask", "ask the person to connect a program"),
        ("setup", "the command that adds Athena to Claude Code"),
        ("call", "use a connection that is signed"),
        ("page", "give a project the page that lies in a folder"),
    ):
        one = sub.add_parser(name, help=words)
        one.add_argument("--name", default="Claude Code", help="what the program is called")
    call = sub.choices["call"]
    call.add_argument("tool", choices=TOOLS)
    call.add_argument("arguments", nargs="?", default="{}")
    page = sub.choices["page"]
    page.add_argument("project", help="the project's id, from projects_list")
    page.add_argument("folder", type=Path, help="where page.html and files.json lie")
    for command in sub.choices.values():
        command.add_argument("--json", action="store_true", help="print the app's own answer")
    return top


def main(argv: list[str] | None = None, *, client: httpx.Client | None = None) -> int:
    """Run one command; ``client`` stands in for the daemon's (a test's Starlette client)."""
    args = parser().parse_args(argv)
    try:
        own = client is None
        if own:  # a project's name may hold letters this console has none for
            for stream in (sys.stdout, sys.stderr):
                if isinstance(stream, io.TextIOWrapper):
                    stream.reconfigure(errors="backslashreplace")
        talk = reach(args.data) if client is None else client
        try:
            code, answer, words = COMMANDS[args.command](talk, args)
        finally:
            if own:
                talk.close()
    except (Unreachable, Refused) as e:
        print(json.dumps({"ok": False, "reason": str(e)}) if args.json else str(e), file=sys.stderr)
        return UNREACHED if isinstance(e, Unreachable) else REFUSED
    print(json.dumps(answer, ensure_ascii=True) if args.json else words)
    return code


if __name__ == "__main__":
    sys.exit(main())
