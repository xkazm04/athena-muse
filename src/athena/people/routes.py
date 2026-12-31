"""The people routes on the loopback (ADR 0066), behind the daemon's bearer like every other route.

Each is a thin door onto ``members``, ``streams``, ``sync`` and ``inbound``; every answer
is typed in the wire contract (``people/wire.py``, named in ``contracts/reach.py``). A refusal of a message
from another person (an invitation that is forged or ran out, an envelope in a bundle) answers the
``Refusal`` with its status (``envelope.STATUS``); every other failure is the daemon's ApiError.

The verbs of each thing made here: a shared project is made (``share``), read (``members``) and left
(``leave``; its owner erases it instead, with the project); an invitation is made and withdrawn while
unused; an offer (an invitation this install was given) is imported, read, answered yes (``accept``)
or declined; a member is read and removed. A role is fixed by the invitation, so changing it is removing
the person and inviting them again. What a shared project holds is written and removed through the same
routes as any project's (its records and files): sharing adds no second way.
"""

from __future__ import annotations

import binascii
from typing import TYPE_CHECKING, Any, cast

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.offloop import body_of
from athena.people import apply, delivery, envelope, inbound, members, parcel, roster, sent, streams, sync
from athena.people.keys import Keys, b64, unb64
from athena.people.wire import (
    BUNDLE_MAX_BYTES,
    INVITE_MAX_DAYS,
    BundleAnswer,
    InvitesAnswer,
    OffersAnswer,
    OkAnswer,
    ProjectsAnswer,
    ReceivedReports,
    Refusal,
    SelfView,
    ShareAnswer,
)

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

OK: OkAnswer = {"ok": True}


async def _body(request: Request, *, empty_ok: bool = False) -> dict[str, Any]:
    raw = await request.body()
    if empty_ok and not raw.strip():
        return {}
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def refused(refusal: Refusal) -> JSONResponse:
    return JSONResponse(dict(refusal), status_code=envelope.STATUS[refusal["error"]])


def my_name(store: Store, fp: str) -> str:
    """The name this install last went by in a shared project; empty before it gave one."""
    rows = store.query(
        "SELECT name FROM people_members WHERE fp = ? ORDER BY added DESC, rowid DESC LIMIT 1", (fp,)
    )
    return str(rows[0]["name"]) if rows else ""


def export_bundle(daemon: Daemon, to_fp: str | None, again: bool) -> BundleAnswer:
    """The next bundle file of what others still have to be given. Handing it out is the disclosure, so
    what it carries counts as handed over; ``more``: what did not fit waits for the next call."""
    made = sync.export(daemon, to_fp, again=again, reach=delivery.my_reach(daemon))
    answer = BundleAnswer(
        envelopes=made.envelopes, skipped=0, held=0, files=made.files, refused=[], more=made.more
    )
    if made.raw:
        answer["bundle_b64"] = b64(made.raw)
    return answer


def import_bundle(daemon: Daemon, raw: bytes) -> BundleAnswer:
    """Every parcel in the bundle that is for this install, through the one door."""
    try:
        parcels = parcel.unbundle(raw)
    except parcel.BundleError as e:
        raise ApiError("bad_request", str(e)) from e
    answer = BundleAnswer(envelopes=0, skipped=0, held=0, files=0, refused=[])
    mine = 0
    for sealed in parcels:
        got = inbound.receive(daemon, sealed)
        if got is None:
            continue
        mine += 1
        if not isinstance(got, inbound.Received):
            answer["refused"].append(got)
            continue
        answer["envelopes"] += got.placed
        answer["skipped"] += got.skipped
        answer["held"] += got.held
        answer["files"] += got.files
        answer["refused"] += got.refused
    if not mine:
        raise ApiError("bad_request", "Nothing in this bundle is for this computer.")
    return answer


def routes(daemon: Daemon) -> list[BaseRoute]:
    store = daemon.store

    def keys() -> Keys:
        return roster.keys_for(daemon)

    def self_view(_: Request) -> Response:
        mine = keys()
        return JSONResponse(
            SelfView(
                fp=mine.fingerprint,
                code=mine.code,
                pub=mine.public_b64,
                name=my_name(store, mine.fingerprint),
            )
        )

    def share(request: Request) -> Response:
        space_id = str(request.path_params["space_id"])
        data = body_of(_body, request)
        name = data.get("name")
        if not isinstance(name, str):
            raise ApiError("bad_request", "name is the name the people you share it with know you by")

        def run() -> str:
            # "core" names the core, as everywhere on the loopback: it is yours alone, never shared
            return streams.share(
                daemon, "" if space_id == "core" else space_id, name, delivery.my_reach(daemon)
            )

        return JSONResponse(ShareAnswer(share_id=run()))

    def invite(request: Request) -> Response:
        data = body_of(_body, request)
        share_id, role, days = data.get("share_id"), data.get("role"), data.get("days", INVITE_MAX_DAYS)
        if not isinstance(share_id, str):
            raise ApiError("bad_request", "share_id names the shared project")

        def run() -> Any:
            return members.invite(store, keys(), share_id, cast(str, role), days, delivery.my_reach(daemon))

        return JSONResponse(run())

    def invites(_: Request) -> Response:
        return JSONResponse(InvitesAnswer(items=members.invites(store)))

    def projects(_: Request) -> Response:
        return JSONResponse(ProjectsAnswer(items=sync.projects(daemon)))

    def friends(_: Request) -> Response:
        return JSONResponse(daemon.friends.view(daemon))

    def ask_friends(_: Request) -> Response:
        return JSONResponse(daemon.friends.ask(daemon))

    def reports(request: Request) -> Response:
        share_id = str(request.path_params["share_id"])
        if roster.project(store, share_id) is None:
            raise ApiError("unknown_ref", "no such shared project")
        return JSONResponse(ReceivedReports(items=apply.received_reports(store, share_id)))

    def received(_: Request) -> Response:
        return JSONResponse(sent.every(daemon))

    def one_report(request: Request) -> Response:
        params = request.path_params
        return JSONResponse(sent.one(daemon, str(params["share_id"]), int(params["version"])))

    def ask(request: Request) -> Response:
        data = body_of(_body, request)
        share_id, text = str(request.path_params["share_id"]), data.get("text")
        if not isinstance(text, str):
            raise ApiError("bad_request", "text is what you ask")
        return JSONResponse(streams.ask(daemon, share_id, text))

    def revoke(request: Request) -> Response:
        members.revoke_invite(store, keys(), str(request.path_params["invite_id"]))
        return JSONResponse(OK)

    def offers(_: Request) -> Response:
        return JSONResponse(OffersAnswer(items=members.offers(store, keys().fingerprint)))

    def import_offer(request: Request) -> Response:
        data = body_of(_body, request)
        got = members.import_offer(store, keys().fingerprint, data.get("envelope"))
        return refused(cast(Refusal, got)) if "error" in got else JSONResponse(got)

    def accept(request: Request) -> Response:
        invite_id = str(request.path_params["invite_id"])
        data = body_of(_body, request)

        def run() -> None:
            members.accept_offer(
                store, keys(), invite_id, cast(str, data.get("name")), delivery.my_reach(daemon)
            )

        run()
        return JSONResponse(OK)

    def decline(request: Request) -> Response:
        members.decline_offer(store, keys().fingerprint, str(request.path_params["invite_id"]))
        return JSONResponse(OK)

    def listing(request: Request) -> Response:
        return JSONResponse(members.members(store, str(request.path_params["share_id"])))

    def remove(request: Request) -> Response:
        share_id, fp = str(request.path_params["share_id"]), str(request.path_params["fp"])
        return JSONResponse(members.remove_member(store, keys(), share_id, fp))

    def leave(request: Request) -> Response:
        members.leave(store, keys(), str(request.path_params["share_id"]))
        return JSONResponse(OK)

    def export(request: Request) -> Response:
        data = body_of(_body, request, empty_ok=True)
        to_fp, again = data.get("to_fp"), data.get("again", False)
        if to_fp is not None and not isinstance(to_fp, str):
            raise ApiError("bad_request", "to_fp is a person's fingerprint")
        if not isinstance(again, bool):
            raise ApiError("bad_request", "again is true or false")
        return JSONResponse(export_bundle(daemon, to_fp, again))

    def import_(request: Request) -> Response:
        data = body_of(_body, request)
        text = data.get("bundle_b64")
        if not isinstance(text, str):
            raise ApiError("bad_request", "bundle_b64 is the bundle file's bytes, base64")
        if len(text) > BUNDLE_MAX_BYTES * 4 // 3 + 4:
            raise ApiError("bad_request", "This file is too large to be a bundle.")
        try:
            raw = unb64(text)
        except (ValueError, binascii.Error) as e:
            raise ApiError("bad_request", "This file is not a bundle.") from e
        return JSONResponse(import_bundle(daemon, raw))

    return [
        Route(ROUTES["people_self"], self_view, methods=["GET"]),
        Route(ROUTES["people_share"], share, methods=["POST"]),
        Route(ROUTES["people_projects"], projects, methods=["GET"]),
        Route(ROUTES["people_friends"], friends, methods=["GET"]),
        Route(ROUTES["people_friends_ask"], ask_friends, methods=["POST"]),
        Route(ROUTES["people_requests"], ask, methods=["POST"]),
        Route(ROUTES["people_reports"], reports, methods=["GET"]),
        Route(ROUTES["people_received"], received, methods=["GET"]),
        Route(ROUTES["people_report"].replace("{version}", "{version:int}"), one_report, methods=["GET"]),
        Route(ROUTES["people_invites"], invites, methods=["GET"]),
        Route(ROUTES["people_invites"], invite, methods=["POST"]),
        Route(ROUTES["people_invite"], revoke, methods=["DELETE"]),
        Route(ROUTES["people_offers"], offers, methods=["GET"]),
        Route(ROUTES["people_offers_import"], import_offer, methods=["POST"]),  # before {invite_id}
        Route(ROUTES["people_offer"], decline, methods=["DELETE"]),
        Route(ROUTES["people_offer_accept"], accept, methods=["POST"]),
        Route(ROUTES["people_members"], listing, methods=["GET"]),
        Route(ROUTES["people_member"], remove, methods=["DELETE"]),
        Route(ROUTES["people_leave"], leave, methods=["POST"]),
        Route(ROUTES["people_bundle_export"], export, methods=["POST"]),
        Route(ROUTES["people_bundle_import"], import_, methods=["POST"]),
    ]
