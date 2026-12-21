"""The people routes on the loopback (ADR 0066), behind the daemon's bearer like every other route.

Each is a thin door onto ``members``, ``streams``, ``outbox``, ``bundle`` and ``inbound``; every answer
is typed in the wire contract (``people/wire.py``, named in ``contracts.py``). A refusal of a message
from another person (an invitation that is forged or ran out, an envelope in a bundle) answers the
``Refusal`` with its status (``envelope.STATUS``); every other failure is the daemon's ApiError.

The verbs of each thing made here: a shared project is made (``share``), read (``members``) and left
(``leave``; its owner erases it instead, with the project); an invitation is made and withdrawn while
unused; an offer (an invitation this install was given) is imported, read, answered yes (``accept``)
or declined; a member is read and removed. Nothing is updated in place in v1: a role is fixed by the
invitation, so changing it is removing the person and inviting them again.
"""

from __future__ import annotations

import binascii
from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.people import bundle, delivery, envelope, inbound, members, outbox, streams
from athena.people.keys import Keys, b64, unb64
from athena.people.wire import (
    BUNDLE_MAX_BYTES,
    INVITE_MAX_DAYS,
    BundleAnswer,
    OffersAnswer,
    OkAnswer,
    OutboxAnswer,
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


def outbox_answer(store: Store) -> OutboxAnswer:
    """Every envelope filed for another person and where it stands, and the files of the projects this
    side sends in that stay here, each over the size a file may travel as."""
    answer = OutboxAnswer(items=outbox.items(store))
    shared = store.query("SELECT space_id FROM people_projects WHERE role_of_me != 'viewer' ORDER BY rowid")
    large = [name for row in shared for name in streams.too_large(store, str(row["space_id"]))]
    if large:
        answer["too_large"] = large
    return answer


def export_bundle(store: Store, to_fp: str | None, again: bool) -> BundleAnswer:
    """What waits, as one bundle part; each row it carries is delivered (handing it out is the
    disclosure). ``more``: what did not fit waits for the next call."""
    taken, more = outbox.take(store, to_fp=to_fp, again=again)
    return BundleAnswer(
        envelopes=len(taken), skipped=0, refused=[], bundle_b64=b64(bundle.export(taken)), more=more
    )


def import_bundle(daemon: Daemon, raw: bytes) -> BundleAnswer:
    """Each envelope of the bundle through the one door, in its order; refusals are listed."""
    try:
        envelopes = bundle.import_(raw)
    except bundle.BundleError as e:
        raise ApiError("bad_request", str(e)) from e
    ctx = inbound.Ctx(daemon, members.keys_for(daemon))
    skipped = 0
    refusals: list[Refusal] = []
    for env in envelopes:
        got = inbound.receive(daemon.store, ctx, env)
        if isinstance(got, inbound.ReceiveResult):
            skipped += got.status == "skipped"
        else:
            refusals.append(got)
    return BundleAnswer(envelopes=len(envelopes), skipped=skipped, refused=refusals)


def routes(daemon: Daemon) -> list[BaseRoute]:
    store = daemon.store

    def keys() -> Keys:
        return members.keys_for(daemon)

    async def self_view(_: Request) -> Response:
        mine = await run_in_threadpool(keys)
        return JSONResponse(
            SelfView(
                fp=mine.fingerprint,
                code=mine.code,
                pub=mine.public_b64,
                name=my_name(store, mine.fingerprint),
            )
        )

    async def share(request: Request) -> Response:
        space_id = str(request.path_params["space_id"])
        data = await _body(request)
        name = data.get("name")
        if not isinstance(name, str):
            raise ApiError("bad_request", "name is the name the people you share it with know you by")

        def run() -> str:
            # "core" names the core, as everywhere on the loopback: it is yours alone, never shared
            return streams.share(
                daemon, "" if space_id == "core" else space_id, name, delivery.my_reach(daemon)
            )

        return JSONResponse(ShareAnswer(share_id=await run_in_threadpool(run)))

    async def invite(request: Request) -> Response:
        data = await _body(request)
        share_id, role, days = data.get("share_id"), data.get("role"), data.get("days", INVITE_MAX_DAYS)
        if not isinstance(share_id, str):
            raise ApiError("bad_request", "share_id names the shared project")

        def run() -> Any:
            return members.invite(store, keys(), share_id, cast(str, role), days, delivery.my_reach(daemon))

        return JSONResponse(await run_in_threadpool(run))

    async def revoke(request: Request) -> Response:
        members.revoke_invite(store, keys(), str(request.path_params["invite_id"]))
        return JSONResponse(OK)

    async def offers(_: Request) -> Response:
        return JSONResponse(OffersAnswer(items=members.offers(store)))

    async def import_offer(request: Request) -> Response:
        data = await _body(request)
        got = members.import_offer(store, data.get("envelope"))
        return refused(cast(Refusal, got)) if "error" in got else JSONResponse(got)

    async def accept(request: Request) -> Response:
        invite_id = str(request.path_params["invite_id"])
        data = await _body(request)

        def run() -> None:
            members.accept_offer(
                store, keys(), invite_id, cast(str, data.get("name")), delivery.my_reach(daemon)
            )

        await run_in_threadpool(run)
        return JSONResponse(OK)

    async def decline(request: Request) -> Response:
        members.decline_offer(store, str(request.path_params["invite_id"]))
        return JSONResponse(OK)

    async def listing(request: Request) -> Response:
        return JSONResponse(members.members(store, str(request.path_params["share_id"])))

    async def remove(request: Request) -> Response:
        share_id, fp = str(request.path_params["share_id"]), str(request.path_params["fp"])
        return JSONResponse(members.remove_member(store, keys(), share_id, fp))

    async def leave(request: Request) -> Response:
        members.leave(store, keys(), str(request.path_params["share_id"]))
        return JSONResponse(OK)

    async def outbox_view(_: Request) -> Response:
        return JSONResponse(outbox_answer(store))

    async def export(request: Request) -> Response:
        data = await _body(request, empty_ok=True)
        to_fp, again = data.get("to_fp"), data.get("again", False)
        if to_fp is not None and not isinstance(to_fp, str):
            raise ApiError("bad_request", "to_fp is a person's fingerprint")
        if not isinstance(again, bool):
            raise ApiError("bad_request", "again is true or false")
        return JSONResponse(await run_in_threadpool(export_bundle, store, to_fp, again))

    async def import_(request: Request) -> Response:
        data = await _body(request)
        text = data.get("bundle_b64")
        if not isinstance(text, str):
            raise ApiError("bad_request", "bundle_b64 is the bundle file's bytes, base64")
        if len(text) > BUNDLE_MAX_BYTES * 4 // 3 + 4:
            raise ApiError("bad_request", "This file is too large to be a bundle.")
        try:
            raw = unb64(text)
        except (ValueError, binascii.Error) as e:
            raise ApiError("bad_request", "This file is not a bundle.") from e
        return JSONResponse(await run_in_threadpool(import_bundle, daemon, raw))

    return [
        Route(ROUTES["people_self"], self_view, methods=["GET"]),
        Route(ROUTES["people_share"], share, methods=["POST"]),
        Route(ROUTES["people_invites"], invite, methods=["POST"]),
        Route(ROUTES["people_invite"], revoke, methods=["DELETE"]),
        Route(ROUTES["people_offers"], offers, methods=["GET"]),
        Route(ROUTES["people_offers_import"], import_offer, methods=["POST"]),  # before {invite_id}
        Route(ROUTES["people_offer"], decline, methods=["DELETE"]),
        Route(ROUTES["people_offer_accept"], accept, methods=["POST"]),
        Route(ROUTES["people_members"], listing, methods=["GET"]),
        Route(ROUTES["people_member"], remove, methods=["DELETE"]),
        Route(ROUTES["people_leave"], leave, methods=["POST"]),
        Route(ROUTES["people_outbox"], outbox_view, methods=["GET"]),
        Route(ROUTES["people_bundle_export"], export, methods=["POST"]),
        Route(ROUTES["people_bundle_import"], import_, methods=["POST"]),
    ]
