"""``athena-people``: share a project with another person from the command line, while there are no
screens for it (ADR 0066).

    athena-people --data <dir> self
    athena-people --data <dir> status
    athena-people --data <dir> share <space_id> --name <your name>
    athena-people --data <dir> invite <share_id> [--role contributor|viewer] [--days N] --out <file>
    athena-people --data <dir> invites [--withdraw <invite_id>]
    athena-people --data <dir> offers
    athena-people --data <dir> import <file>
    athena-people --data <dir> accept <invite_id> --name <your name>
    athena-people --data <dir> decline <invite_id>
    athena-people --data <dir> members <share_id> [--remove <fingerprint>]
    athena-people --data <dir> leave <share_id>
    athena-people --data <dir> export [--to <fingerprint>] [--again] --out <file>
    athena-people --data <dir> list <space_id> [--kind <kind>]
    athena-people --data <dir> note <space_id> <title> <text>
    athena-people --data <dir> event <space_id> <title> <starts_at> [--ends-at ..] [--place ..] [--status ..]
    athena-people --data <dir> rsvp <space_id> <event key> yes|no|maybe
    athena-people --data <dir> ask <share_id> <text>
    athena-people --data <dir> delete <record_id>
    athena-people --data <dir> reports <share_id>

It talks to the app's running daemon over the loopback routes, with the port and token the daemon
writes for its windows in ``<dir>/daemon.json``; the token is never printed. ``import`` takes an
invitation file or a bundle someone exported for you. A bundle is sealed: only the people it is for can
read it. An invitation is not, since it is for whoever you give it to. Exit 0 when done, 1 when refused,
2 when the daemon could not be reached.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

import httpx

from athena.people import parcel
from athena.people.keys import b64, unb64
from athena.people.wire import INVITE_MAX_DAYS, ROLES
from athena.records.kinds import KINDS

TIMEOUT_S = 120.0  # a large bundle is read through the door envelope by envelope


class Refused(Exception):
    """The daemon answered no; the text is its reason, fit to show, and ``said`` its whole answer."""

    def __init__(self, reason: str, said: dict[str, Any] | None = None) -> None:
        super().__init__(reason)
        self.said = said or {}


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
        said = data if isinstance(data, dict) else {}
        raise Refused(str(said.get("reason") or f"The app said no ({answer.status_code})."), said)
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
    args.out.write_bytes(parcel.invitation_file(made["envelope"]))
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
    invitation = parcel.read_invitation(raw)
    if invitation is not None:
        print(_offer_line(ask(client, "POST", "/people/offers/import", {"envelope": invitation})))
        print("Read the owner's code with them before you say yes (athena-people accept).")
        return 0
    if not raw.startswith(parcel.BUNDLE_MAGIC):
        raise Refused("That file is not a bundle or an invitation.")
    got = ask(client, "POST", "/people/bundles/import", {"bundle_b64": b64(raw)})
    print(
        f"{got['envelopes']} new, {got['skipped']} already here, {got['files']} files completed, "
        f"{len(got['refused'])} refused."
    )
    if got["held"]:
        print(f"{got['held']} wait for an earlier part: ask for the bundle before this one.")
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
    if "bundle_b64" not in got:
        print("Nothing waits to be sent.")
        return
    args.out.write_bytes(unb64(got["bundle_b64"]))
    print(f"{got['envelopes']} messages and parts of {got['files']} files written to {args.out}.")
    print("Each person can read only what is for them. If the file is lost, export again with --again.")
    if got.get("more"):
        print("More waits than one file holds: run export again for the next part.")


#: Where a person's copy stands, as a person reads it.
STANDING = {
    "never": "nothing exchanged yet",
    "up_to_date": "up to date",
    "waiting": "something still waits",
    "handed_over": "handed over, not confirmed yet",
    "unreachable": "could not be reached",
    "refused": "their computer said no",
}


def _status(client: httpx.Client, _: argparse.Namespace) -> None:
    found = ask(client, "GET", "/people/projects")["items"]
    if not found:
        print("Nothing is shared.")
    for project in found:
        whose = "yours" if project["owner"] else f"{project['owner_name']}'s, you are {project['state']}"
        closed = ", closed" if project["closed"] else ""
        print(f"{project['name']} ({whose}{closed})  {project['share_id']}  {project['space_id']}")
        for person in project["people"]:
            line = f"  {person['name']} ({person['role']}): {STANDING[person['state']]}"
            if person["waiting"] or person["files_waiting"]:
                line += f", {person['waiting']} messages and {person['files_waiting']} files to go"
            print(line + (f", last heard {person['last_heard']}" if "last_heard" in person else ""))
        for missing in project["missing_files"]:
            print(f"  still arriving: {missing['name']} ({missing['here']} of {missing['size']} bytes)")
        if project.get("left_out"):
            print("  too large to share: " + ", ".join(project["left_out"]))


def _invites(client: httpx.Client, args: argparse.Namespace) -> None:
    if args.withdraw:
        ask(client, "DELETE", f"/people/invites/{args.withdraw}")
        print("Withdrawn.")
        return
    found = ask(client, "GET", "/people/invites")["items"]
    if not found:
        print("No open invitations.")
    for invite in found:
        print(f"{invite['invite_id']}  {invite['share_id']} as {invite['role']}, until {invite['expires']}")


def _decline(client: httpx.Client, args: argparse.Namespace) -> None:
    ask(client, "DELETE", f"/people/offers/{args.invite_id}")
    print("Declined.")


def _members(client: httpx.Client, args: argparse.Namespace) -> None:
    if args.remove:
        holds = ask(client, "DELETE", f"/people/projects/{args.share_id}/members/{args.remove}")["holds"]
        print("Removed. Nothing more goes to them. They keep what they were already given:")
        print(f"  {holds['records']} records, {holds['files']} files, {holds['reports']} reports.")
        return
    for person in ask(client, "GET", f"/people/projects/{args.share_id}/members")["members"]:
        print(f"{person['fp']}  {person['name']} ({person['role']}), {person['state']}")


def _leave(client: httpx.Client, args: argparse.Namespace) -> None:
    ask(client, "POST", f"/people/projects/{args.share_id}/leave")
    print("You left. What you had stays on this computer; export once more so the owner hears it.")


def _said(record: dict[str, Any]) -> str:
    body = record["body"]
    text = "  ".join(f"{k}: {v}" for k, v in body.items() if isinstance(v, (str, int, float, bool)))
    return f"{record['id']}  {record['kind']} [{record['key']}] by {record['by']}  {text}"


def _list(client: httpx.Client, args: argparse.Namespace) -> None:
    path = f"/spaces/{args.space_id}/records" + (f"?kind={args.kind}" if args.kind else "")
    found = ask(client, "GET", path)["records"]
    if not found:
        print("No records.")
    for record in found:
        print(_said(record))


def _put(client: httpx.Client, space_id: str, kind: str, body: dict[str, Any]) -> None:
    kept = {k: v for k, v in body.items() if v is not None}
    print(_said(ask(client, "POST", f"/spaces/{space_id}/records", {"kind": kind, "body": kept})))


def _note(client: httpx.Client, args: argparse.Namespace) -> None:
    _put(client, args.space_id, "note", {"title": args.title, "text": args.text})


def _event(client: httpx.Client, args: argparse.Namespace) -> None:
    body = {
        "title": args.title,
        "starts_at": args.starts_at,
        "ends_at": args.ends_at,
        "place": args.place,
        "status": args.status,
    }
    _put(client, args.space_id, "event", body)


def _rsvp(client: httpx.Client, args: argparse.Namespace) -> None:
    _put(client, args.space_id, "rsvp", {"event_key": args.event_key, "answer": args.answer})


def _ask(client: httpx.Client, args: argparse.Namespace) -> None:
    print(_said(ask(client, "POST", f"/people/projects/{args.share_id}/requests", {"text": args.text})))


def _delete(client: httpx.Client, args: argparse.Namespace) -> None:
    ask(client, "DELETE", f"/records/{args.record_id}")
    print("Removed here, and from everyone's copy when the project is shared.")


def _reports(client: httpx.Client, args: argparse.Namespace) -> None:
    found = ask(client, "GET", f"/people/projects/{args.share_id}/reports")["items"]
    if not found:
        print("No reports from the owner.")
    for report in found:
        print(f"{report['version']}  {report['title']} ({len(report['blocks'])} parts), {report['received']}")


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
    sub.add_parser("status", help="every shared project, and where each person's copy stands")
    p = sub.add_parser("invites", help="your invitations nobody used yet")
    p.add_argument("--withdraw", metavar="INVITE_ID")
    p = sub.add_parser("decline", help="say no to an invitation")
    p.add_argument("invite_id")
    p = sub.add_parser("members", help="who is in a shared project")
    p.add_argument("share_id")
    p.add_argument("--remove", metavar="FINGERPRINT")
    p = sub.add_parser("leave", help="leave a project someone shared with you")
    p.add_argument("share_id")
    p = sub.add_parser("list", help="a project's records")
    p.add_argument("space_id")
    p.add_argument("--kind", choices=sorted(KINDS))
    p = sub.add_parser("note", help="write a note, or change the one of that title")
    for name in ("space_id", "title", "text"):
        p.add_argument(name)
    p = sub.add_parser("event", help="put an event on the project's calendar")
    for name in ("space_id", "title", "starts_at"):
        p.add_argument(name)
    p.add_argument("--ends-at")
    p.add_argument("--place")
    p.add_argument("--status", choices=("planned", "confirmed", "cancelled"), default="planned")
    p = sub.add_parser("rsvp", help="answer an event")
    p.add_argument("space_id")
    p.add_argument("event_key")
    p.add_argument("answer", choices=("yes", "no", "maybe"))
    p = sub.add_parser("ask", help="leave a request for the people a project is shared with")
    p.add_argument("share_id")
    p.add_argument("text")
    p = sub.add_parser("delete", help="remove a record, from every copy when the project is shared")
    p.add_argument("record_id")
    p = sub.add_parser("reports", help="the owner's reports you were sent")
    p.add_argument("share_id")
    return top


COMMANDS: dict[str, Callable[[httpx.Client, argparse.Namespace], int | None]] = {
    "self": _self,
    "share": _share,
    "invite": _invite,
    "offers": _offers,
    "import": _import,
    "accept": _accept,
    "export": _export,
    "status": _status,
    "invites": _invites,
    "decline": _decline,
    "members": _members,
    "leave": _leave,
    "list": _list,
    "note": _note,
    "event": _event,
    "rsvp": _rsvp,
    "ask": _ask,
    "delete": _delete,
    "reports": _reports,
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
