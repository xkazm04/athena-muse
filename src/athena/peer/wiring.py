"""Where the peer surface meets the rest of the daemon (ADR 0017).

:func:`install` is called once by ``create_app``. It registers each feature's routes on the peer
listener (``host.add_routes(<module>.peer_routes(host, daemon))``) and returns the loopback routes
to mount on the app. A feature adds one line here and touches no other shared file.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.peer import account
from athena.peer import apps as peer_apps
from athena.peer import check as peer_check
from athena.peer import devices as peer_devices
from athena.peer import phone as peer_phone
from athena.peer import remote as peer_remote
from athena.peer import replicate as peer_replicate
from athena.peer import setup as peer_setup
from athena.peer import work as peer_work
from athena.peer.listener import PeerHost
from athena.peer.presence import build_here
from athena.people import delivery as people_delivery
from athena.vitals.service import VitalsService


def check_of(host: PeerHost, daemon: Daemon) -> Callable[[Request], Awaitable[Response]]:
    async def post_check(request: Request) -> Response:
        status, body = await asyncio.to_thread(peer_check.run, host, daemon, request.path_params["peer_id"])
        return JSONResponse(body, status_code=status)

    return post_check


def _clear_check(daemon: Daemon) -> None:
    peer_check.clear(daemon)  # the marked line of a check that was cut off


def install(daemon: Daemon) -> list[BaseRoute]:
    host = daemon.peers
    if host is None:
        return []
    host.look = daemon.settings.look  # the hello carries the look, and only that
    params = daemon.usage.params
    host.same_account = account.same_account
    host.knock_wait_s = lambda: params.number("knock_wait_min") * 60
    host.knock_again_s = lambda: params.number("knock_again_min") * 60

    def be_found() -> None:
        host.findable = lambda: params.on("devices_findable")
        build_here()  # once, before a hello waits for it

    host.on_start.append(lambda: _clear_check(daemon))
    host.on_start.append(be_found)  # a daemon that is only built listens for nobody; the tick binds
    daemon.usage.across.join(host, daemon)  # ADR 0118: to a computer, what each can think with
    daemon.friends.join(host, daemon)  # ADR 0118: to a computer, which person's key is theirs
    host.add_routes(peer_replicate.peer_routes(host, daemon.memory))
    remote_turns = peer_remote.RemoteTurns()
    host.add_routes(peer_remote.peer_routes(host, daemon, remote_turns))
    host.add_routes(peer_phone.peer_routes(host))
    host.add_routes(peer_apps.peer_routes(host, daemon))
    host.add_routes(people_delivery.peer_routes(host, daemon))  # ADR 0066: a person's envelopes
    host.add_routes(peer_work.peer_routes(daemon))  # ADR 0193: work for a paired computer
    host.on_trust.append(daemon.helping.recheck)
    daemon.both.join(host, daemon)  # ADR NEXT-ba: projects on several computers of the person
    host.add_routes(daemon.both.peer_routes())
    loopback: list[BaseRoute] = []
    loopback.extend(peer_replicate.loopback_routes(host))
    loopback.extend(peer_remote.loopback_routes(host))
    loopback.extend(peer_apps.loopback_routes(daemon))
    loopback.append(Route("/devices/{peer_id}/check", check_of(host, daemon), methods=["POST"]))
    peer_setup.of(daemon)  # the hello's setup_phase and the listener's setup hold
    loopback.extend(peer_setup.routes(daemon))
    if daemon.data_dir is not None:
        loopback.extend(VitalsService(data_dir=daemon.data_dir, host=host).routes())
    # Specific loopback routes (/devices/<peer>/message ...) go BEFORE the catch-all DELETE
    # /devices/{peer_id} in devices.routes, so extend `loopback` first and append devices last.
    loopback.extend(peer_devices.routes(host))
    return loopback
