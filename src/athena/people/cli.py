"""``athena-people``: share a project with another person from the command line, while there are no
screens for it (ADR 0066).

    athena-people --data <dir> self
    athena-people --data <dir> share <space_id> --name <your name>
    athena-people --data <dir> invite <share_id> [--role contributor|viewer] [--days N] --out <file>
    athena-people --data <dir> offers
    athena-people --data <dir> import <file>
    athena-people --data <dir> accept <invite_id> --name <your name>
    athena-people --data <dir> export [--to <fingerprint>] [--again] --out <file>
    athena-people --data <dir> outbox

It talks to the app's running daemon over the loopback routes, with the port and token the daemon
writes for its windows in ``<dir>/daemon.json``; the token is never printed. An invitation is written
as a bundle file holding it; ``import`` takes a bundle (an invitation, or what another person exported
for you) or a bare invitation. Exit 0 when done, 1 when refused, 2 when the daemon could not be reached.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

import httpx

from athena.people import bundle
from athena.people.keys import b64, unb64
from athena.people.wire import INVITE_MAX_DAYS, ROLES

TIMEOUT_S = 120.0  # a large bundle is read through the door envelope by envelope


class Refused(Exception):
    """The daemon answered no; the text is its reason, fit to show."""


class Unreachable(Exception):
    """The daemon did not answer, or is not running for that folder."""


def connect(data_dir: Path) -> httpx.Client:
    """A client to the daemon of ``data_dir``, from the ``daemon.json`` it writes for its windows."""
    try:
        hand = json.loads((data_dir / "daemon.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise Unreachable("The app is not running for that folder (it has no daemon.json).") from e
    port, token = (hand.get("port"), hand.get("token")) if isinstance(hand, dict) else (None, None)
    if not isinstance(port, int) or not isinstance(token, str) or not token:
        raise Unreachable("The app's daemon.json in that folder cannot be read.")
    return httpx.Client(
        base_url=f"http://127.0.0.1:{port}",
        headers={"Authorization": f"Bearer {token}"},
        trust_env=False,  # the loopback, never through a proxy
        timeout=TIMEOUT_S,
    )


def ask(client: httpx.Client, method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    try:
        answer = client.request(method, path, json=body)
    except httpx.HTTPError as e:
        raise Unreachable(f"The app did not answer ({type(e).__name__}).") from e
    try:
        data = answer.json() if answer.content else {}
    except ValueError:
        data = {}
    if answer.status_code >= 400:
        reason = data.get("reason") if isinstance(data, dict) else None
        raise Refused(str(reason or f"The app said no ({answer.status_code})."))
    return cast(dict[str, Any], data)


# --- the commands --------------------------------------------------------------------------------------


def _self(client: httpx.Client, _: argparse.Namespace) -> None:
    me = ask(client, "GET", "/people/self")
    print(f"{me['name'] or '(no name given yet)'}: code {me['code']}")
    print(f"fingerprint {me['fp']}")


def _share(client: httpx.Client, args: argparse.Namespace) -> None:
    made = ask(client, "POST", f"/people/projects/{args.space_id}/share", {"name": args.name})
    print(made["share_id"])


def _invite(client: httpx.Client, args: argparse.Namespace) -> None:
    body = {"share_id": args.share_id, "role": args.role, "days": args.days}
    made = ask(client, "POST", "/people/invites", body)
    args.out.write_bytes(bundle.export([made["envelope"]]))
    print(f"Invitation {made['invite_id']} lasts until {made['expires']}; written to {args.out}.")
    print("Send that file. Whoever brings it back is shown to you with a code to read aloud with them,")
    print("and nothing is sent to them until you say yes.")


def _offer_line(offer: dict[str, Any]) -> str:
    return (
        f"{offer['invite_id']}  {offer['project_name']} as {offer['role']}, from {offer['owner_name']} "
        f"(code {offer['owner_code']}), {offer['state']}, until {offer['expires']}"
    )


def _offers(client: httpx.Client, _: argparse.Namespace) -> None:
    items = ask(client, "GET", "/people/offers")["items"]
    if not items:
        print("No invitations.")
    for offer in items:
        print(_offer_line(offer))


def _import(client: httpx.Client, args: argparse.Namespace) -> int:
    raw = args.file.read_bytes()
    try:
        doc = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as e:
        raise Refused("That file is not a bundle or an invitation.") from e
    if isinstance(doc, dict) and doc.get("kind") != bundle.KIND and doc.get("type") == "invite":
        invitations: list[Any] = [doc]  # a bare invitation
    else:
        try:
            envelopes = bundle.import_(raw)
        except bundle.BundleError as e:
            raise Refused(str(e)) from e
        invitations = envelopes if envelopes and all(e.get("type") == "invite" for e in envelopes) else []
    if invitations:
        for env in invitations:
            offer = ask(client, "POST", "/people/offers/import", {"envelope": env})
            print(_offer_line(offer))
        print("Read the owner's code with them before you say yes (athena-people accept).")
        return 0
    got = ask(client, "POST", "/people/bundles/import", {"bundle_b64": b64(raw)})
    print(f"{got['envelopes']} read, {got['skipped']} already here, {len(got['refused'])} refused.")
    for refusal in got["refused"]:
        print(f"  refused: {refusal['reason']}")
    return 1 if got["refused"] else 0


def _accept(client: httpx.Client, args: argparse.Namespace) -> None:
    ask(client, "POST", f"/people/offers/{args.invite_id}/accept", {"name": args.name})
    print("You said yes. It goes to the owner directly when you share a network with them;")
    print("otherwise export it for them (athena-people export --out <file>).")


def _export(client: httpx.Client, args: argparse.Namespace) -> None:
    body: dict[str, Any] = {"again": args.again}
    if args.to:
        body["to_fp"] = args.to
    got = ask(client, "POST", "/people/bundles/export", body)
    if not got["envelopes"]:
        print("Nothing waits to be sent.")
        return
    args.out.write_bytes(unb64(got["bundle_b64"]))
    print(f"{got['envelopes']} written to {args.out}; they count as handed over.")
    if got.get("more"):
        print("More waits than one file holds: run export again for the next part.")


def _outbox(client: httpx.Client, _: argparse.Namespace) -> None:
    got = ask(client, "GET", "/people/outbox")
    if not got["items"]:
        print("Nothing was filed for anyone.")
    for item in got["items"]:
        print(f"{item['envelope_id']}  {item['type']:<12} to {item['to_fp'][:16]}  {item['state']}")
    if got.get("too_large"):
        print("These files stay on this computer, each too large to send: " + ", ".join(got["too_large"]))


def parser() -> argparse.ArgumentParser:
    top = argparse.ArgumentParser(prog="athena-people", description=(__doc__ or "").split("\n\n")[0])
    top.add_argument("--data", type=Path, required=True, help="the app's data folder")
    sub = top.add_subparsers(dest="command", required=True)
    sub.add_parser("self", help="this computer's code and fingerprint")
    p = sub.add_parser("share", help="share a project")
    p.add_argument("space_id")
    p.add_argument("--name", required=True, help="the name the people you share it with know you by")
    p = sub.add_parser("invite", help="write a single-use invitation to a file")
    p.add_argument("share_id")
    p.add_argument("--role", choices=ROLES, default="contributor")
    p.add_argument("--days", type=int, default=INVITE_MAX_DAYS)
    p.add_argument("--out", type=Path, required=True)
    sub.add_parser("offers", help="the invitations you were given")
    p = sub.add_parser("import", help="read a bundle or an invitation")
    p.add_argument("file", type=Path)
    p = sub.add_parser("accept", help="say yes to an invitation")
    p.add_argument("invite_id")
    p.add_argument("--name", required=True, help="the name you give yourself in that project")
    p = sub.add_parser("export", help="write what waits to a bundle file")
    p.add_argument("--to", help="only what waits for this fingerprint")
    p.add_argument("--again", action="store_true", help="what was handed over already too")
    p.add_argument("--out", type=Path, required=True)
    sub.add_parser("outbox", help="what was filed for each person, and where it stands")
    return top


COMMANDS: dict[str, Callable[[httpx.Client, argparse.Namespace], int | None]] = {
    "self": _self,
    "share": _share,
    "invite": _invite,
    "offers": _offers,
    "import": _import,
    "accept": _accept,
    "export": _export,
    "outbox": _outbox,
}


def main(argv: list[str] | None = None, *, client: httpx.Client | None = None) -> int:
    """Run one command; ``client`` stands in for the daemon's (a test's Starlette client)."""
    args = parser().parse_args(argv)
    try:
        own = client is None
        talk = connect(args.data) if client is None else client
        try:
            done = COMMANDS[args.command](talk, args)
        finally:
            if own:
                talk.close()
    except Unreachable as e:
        print(str(e), file=sys.stderr)
        return 2
    except Refused as e:
        print(str(e), file=sys.stderr)
        return 1
    except OSError as e:  # the file to read or write: not the app being out of reach, so not 2
        where = f" ({e.filename})" if e.filename else ""
        print(f"The file could not be used{where}: {e.strerror or e}", file=sys.stderr)
        return 1
    return int(done or 0)


if __name__ == "__main__":
    sys.exit(main())
