"""``athena-devices``: connect this computer with another one of yours from the command line (ADR 0201).

    athena-devices --data <dir> status
    athena-devices --data <dir> connect [--to <name or address>]
    athena-devices --data <dir> wait [--seconds N]
    athena-devices --data <dir> check [<name>]
    athena-devices --data <dir> stop

Each takes ``--json`` and then prints the app's own answer. It asks, waits and reads. It cannot approve: only
the person does, in Athena's window on each of the two computers, and no command here leads there (ADR
0202).

It talks to the running app as ``athena-people`` does and never prints its token. Exit 0 when done, 1 when
refused, ended without a connection, or a line of the check does not work, 2 when the app could not be
reached, 3 while it waits for a person or for the other computer.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx

from athena.peer.plain import Unclear, address_of, check_line, computer_of, others, shown, standing
from athena.people.cli import Refused, Unreachable, ask
from athena.people.cli import connect as reach

DONE, REFUSED, UNREACHED, WAITS = 0, 1, 2, 3
#: The check waits for the other computer to look here twice, and for one answer of the Athena there.
CHECK_S = 600.0
WAIT_S = 60.0
LOOK_EVERY_S = 1.0
#: How connecting ended or stands, as an exit code.
_CODE = {"connected": DONE, "declined": REFUSED, "expired": REFUSED, "wire_mismatch": REFUSED}

Answer = tuple[int, dict[str, Any], str]  # the exit code, what --json prints, and the words


def _status(client: httpx.Client, _: argparse.Namespace) -> Answer:
    seen = ask(client, "GET", "/devices")
    lines = [f"This computer: {shown(seen['self']['name'])}"]
    network = {"absent": "Tailscale is not installed.", "logged_out": "Tailscale is not signed in."}
    if (missing := network.get(seen["overlay"]["state"])) is not None:
        lines.append(missing)
    elif not seen["listener"]["up"]:
        lines.append("Other computers cannot reach Athena here now.")
    paired = [p for p in seen["peers"] if p["kind"] == "pc"]
    there = {"online": "answers now", "asleep": "is on, with Athena closed", "unreachable": "does not answer"}
    lines += [f"{shown(p['name'])}: {there.get(p['presence'], 'not seen yet')}" for p in paired]
    if not paired:
        lines.append("No other computer is connected.")
    if "connect" in seen:
        lines.append(standing(seen["connect"]))
    if seen["pending"]:
        lines.append("A request waits for you in Athena's window on this computer.")
    return DONE, seen, "\n".join(lines)


def _connect(client: httpx.Client, args: argparse.Namespace) -> Answer:
    body = {}
    if args.to:
        body["address"] = address_of(args.to, others(ask(client, "GET", "/devices/overlay").get("peers")))
    try:
        made = ask(client, "POST", "/devices/connect", body)
    except Refused as no:
        if no.said.get("error") == "already_connected":
            return DONE, no.said, str(no)
        if no.said.get("error") == "choose_computer":
            found = [
                f"  {shown(c['name'])} ({c['address']}), {'on' if c.get('online') else 'off'}"
                for c in no.said.get("choices", [])
            ]
            return REFUSED, no.said, "\n".join(["Say which computer with --to:", *found])
        raise
    return _CODE.get(made["connect"]["state"], WAITS), made, standing(made["connect"])


def _wait(client: httpx.Client, args: argparse.Namespace) -> Answer:
    ends = time.monotonic() + args.seconds
    while True:
        connect = ask(client, "GET", "/devices").get("connect")
        if connect is None:
            raise Refused("This computer is not asking for a connection.")
        code = _CODE.get(connect["state"], WAITS)
        left = ends - time.monotonic()
        if code != WAITS or left <= 0:
            return code, {"ok": True, "connect": connect}, standing(connect)
        time.sleep(min(LOOK_EVERY_S, left))


def _check(client: httpx.Client, args: argparse.Namespace) -> Answer:
    peer = computer_of(args.name, ask(client, "GET", "/devices")["peers"])
    client.timeout = CHECK_S
    found = ask(client, "POST", f"/devices/{quote(peer['peer_id'])}/check", {})
    failed = any(line["state"] == "failed" for line in found["lines"])
    words = "\n".join(check_line(line, peer["name"]) for line in found["lines"])
    return REFUSED if failed else DONE, found, words


def _stop(client: httpx.Client, _: argparse.Namespace) -> Answer:
    done = ask(client, "DELETE", "/devices/connect")
    words = "This computer stopped asking." if done.get("stopped") else "This computer was not asking."
    return DONE, done, words


COMMANDS: dict[str, Callable[[httpx.Client, argparse.Namespace], Answer]] = {
    "status": _status,
    "connect": _connect,
    "wait": _wait,
    "check": _check,
    "stop": _stop,
}


def parser() -> argparse.ArgumentParser:
    top = argparse.ArgumentParser(prog="athena-devices", description=(__doc__ or "").split("\n\n")[0])
    top.add_argument("--data", type=Path, required=True, help="the app's data folder")
    sub = top.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="this computer, the connected ones, and what waits")
    p = sub.add_parser("connect", help="ask another computer of yours to connect")
    p.add_argument("--to", metavar="NAME_OR_ADDRESS", help="which one, when there is more than one")
    p = sub.add_parser("wait", help="wait until it is approved, or say what it waits for")
    p.add_argument("--seconds", type=float, default=WAIT_S)
    p = sub.add_parser("check", help="try everything between the two")
    p.add_argument("name", nargs="?")
    sub.add_parser("stop", help="stop asking")
    for command in sub.choices.values():
        command.add_argument("--json", action="store_true", help="print the app's own answer")
    return top


def main(argv: list[str] | None = None, *, client: httpx.Client | None = None) -> int:
    """Run one command; ``client`` stands in for the daemon's (a test's Starlette client)."""
    args = parser().parse_args(argv)
    try:
        own = client is None
        if own:  # a computer's name may hold letters this console has none for
            for stream in (sys.stdout, sys.stderr):
                if isinstance(stream, io.TextIOWrapper):
                    stream.reconfigure(errors="backslashreplace")
        talk = reach(args.data) if client is None else client
        try:
            code, answer, words = COMMANDS[args.command](talk, args)
        finally:
            if own:
                talk.close()
    except (Unreachable, Refused, Unclear) as e:
        if args.json:
            print(json.dumps(getattr(e, "said", None) or {"ok": False, "reason": str(e)}))
        else:
            print(str(e), file=sys.stderr)
        return UNREACHED if isinstance(e, Unreachable) else REFUSED
    print(json.dumps(answer, ensure_ascii=True) if args.json else words)
    return code


if __name__ == "__main__":
    sys.exit(main())
