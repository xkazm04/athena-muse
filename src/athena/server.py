"""The loopback HTTP surface: auth, CORS, the route modules, and the launch handshake.

Binds 127.0.0.1 only. Every route needs `Authorization: Bearer <token>` except `GET /health`,
`/mcp`, whose bearer is an MCP lease the route checks itself (ADR 0015), and `/links/mcp`, whose
bearer is a connected app's own token, checked the same way;
`GET /events` takes `?token=` because EventSource cannot send headers. The token and the port are
written to `<data>/daemon.json` (owner-only) for the desktop shell to read.
"""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import hmac
import json
import os
import secrets
import socket
import sys
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena import engine as engine_mod
from athena import pictures, routes_mcp, routes_planned, routes_state, routes_turn
from athena.agents import routes as routes_agents
from athena.app import Daemon
from athena.apps import routes as routes_apps
from athena.athenas import routes as routes_athenas
from athena.both import routes as routes_both
from athena.browser import routes as routes_browser
from athena.buildup import routes as routes_buildup
from athena.connectors import routes as routes_connectors
from athena.consult import routes as routes_consult
from athena.contracts import VERSION
from athena.copies import Unopened
from athena.develop import routes as routes_develop
from athena.engine import Engine
from athena.errors import ApiError
from athena.fill import run as fill
from athena.frontpage import routes as routes_front
from athena.intake import routes as routes_intake
from athena.keydesk import shapes
from athena.keys import KeyStore
from athena.lab import routes as routes_lab
from athena.links import routes as routes_links
from athena.makings import routes as routes_makings
from athena.many import routes as routes_many
from athena.many.checklist import Checklist
from athena.needs import asks as need_asks
from athena.needs import detail as need_detail
from athena.needs import lifecycle as needs
from athena.needs import routes as routes_needs
from athena.openwork import routes as routes_openwork
from athena.pages import routes as routes_pages
from athena.pages import run as pages
from athena.partner import routes as routes_partner
from athena.peer import devices as peer_devices
from athena.peer import wiring as peer_wiring
from athena.peer.listener import DEFAULT_PEER_PORT as PEER_PORT
from athena.people import routes as routes_people
from athena.portfolio import rounds as portfolio
from athena.portfolio import routes as routes_portfolio
from athena.records import routes as routes_records
from athena.renewal import routes as routes_renewal
from athena.renewal.part import END_S
from athena.replay import routes as routes_replay
from athena.report import routes as routes_report
from athena.routines import routes as routes_routines
from athena.routines.host import TICK_S, Host
from athena.runs import routes as routes_runs
from athena.standing import routes as routes_standing
from athena.swarm import helping as routes_helping
from athena.swarm import routes as routes_swarms
from athena.tidy import routes as routes_tidy
from athena.tidy import run as tidy
from athena.tidy.quiet import by_a_person
from athena.trial import routes as routes_trial
from athena.twins import poller
from athena.twins import routes as routes_twins
from athena.usage import routes as routes_usage
from athena.vitals import load as routes_load
from athena.voice import routes as routes_voice

# The desktop's origins: Tauri on Windows/Linux and macOS, and the Vite dev server.
APP_ORIGINS = ("http://tauri.localhost", "tauri://localhost", "http://localhost:1420")
#: More origins for a browser-driven test run on its own port (the parity runner): comma-separated.
EXTRA_ORIGINS_ENV = "ATHENA_EXTRA_ORIGINS"


def app_origins(env: Mapping[str, str] = os.environ) -> tuple[str, ...]:
    """The desktop's origins, plus any listed in `ATHENA_EXTRA_ORIGINS`."""
    extra = [o.strip() for o in env.get(EXTRA_ORIGINS_ENV, "").split(",") if o.strip()]
    return APP_ORIGINS + tuple(o for o in extra if o not in APP_ORIGINS)


OPEN_PATHS = frozenset({"/health", routes_mcp.LEASE_PATH, routes_links.LINK_PATH})
QUERY_TOKEN_PATHS = frozenset({"/events", peer_devices.EVENTS_PATH})


#: Seconds between looks for a tool she started that has gone unused (ADR 0025).
REAP_EVERY_S = 60.0


async def reap_apps(daemon: Daemon, every_s: float = REAP_EVERY_S) -> None:
    """Stops the app children unused for APP_IDLE_S, once a minute, until cancelled. A failed sweep
    is tried again on the next one."""
    while True:
        await asyncio.sleep(every_s)
        with contextlib.suppress(Exception):
            await asyncio.to_thread(daemon.app_clients.reap_idle)


#: Seconds between memory sweeps (ADR 0039): the trash past its undo window, exchanges past retention.
SWEEP_EVERY_S = 3600.0


async def sweep_memory(daemon: Daemon, every_s: float = SWEEP_EVERY_S) -> None:
    """Sweeps memory once an hour while the app runs (it also sweeps at start); a failed sweep is
    tried again on the next one."""
    while True:
        await asyncio.sleep(every_s)
        with contextlib.suppress(Exception):
            await asyncio.to_thread(daemon.memory.sweep)
        with contextlib.suppress(Exception):
            await asyncio.to_thread(needs.sweep, daemon)
        with contextlib.suppress(Exception):
            await asyncio.to_thread(daemon.helping.sweep)


async def health(_: Request) -> Response:
    return JSONResponse({"ok": True, "version": VERSION})


def create_app(
    daemon: Daemon, token: str, origins: tuple[str, ...] = APP_ORIGINS, *, trying: bool = False
) -> Starlette:
    """`trying`: it answers and starts nothing of its own (ADR 0212)."""
    many = Checklist(daemon)  # all the projects at once (ADR 0189)
    routes: list[BaseRoute] = [
        Route("/health", health),
        *routes_state.routes(daemon),
        *routes_turn.routes(daemon),
        *routes_tidy.routes(daemon),  # what she tidied in her memory by herself
        *routes_twins.routes(daemon),
        *routes_connectors.routes(daemon),
        *routes_browser.routes(daemon),
        *routes_intake.routes(daemon),  # what a project may read
        *routes_mcp.routes(daemon),
        *routes_agents.routes(daemon),
        *routes_records.routes(daemon),
        *routes_report.routes(daemon),
        *routes_routines.routes(daemon),
        *routes_apps.routes(daemon),
        *routes_replay.routes(daemon),
        *routes_needs.routes(daemon),
        *routes_standing.routes(daemon),
        *routes_portfolio.routes(daemon),  # her readings of the projects, her journal, what she did alone
        *routes_partner.routes(daemon),  # the conversation outside any project
        *routes_openwork.routes(daemon),
        *routes_many.routes(many),
        *routes_runs.routes(daemon),
        *routes_both.routes(daemon),  # projects on several computers of the person
        *routes_helping.routes(daemon),  # which paired computers this one works for
        *routes_swarms.routes(daemon),
        *routes_people.routes(daemon),  # ADR 0066: a project shared with other people
        *routes_links.routes(daemon),  # connected apps (spark llm-tooling-wiring)
        *routes_load.routes(daemon),  # how hard this computer works (ADR 0217)
        *routes_usage.routes(daemon),  # plan limits, key budgets, Claude accounts (ADR 0071)
        *routes_renewal.routes(daemon),  # ADR 0212: she brings herself up to date
        *routes_trial.routes(daemon),  # the free trial: an invitation, what is left, the ways on
        *routes_voice.routes(daemon),  # hearing the person, reading her words out
        *routes_buildup.routes(daemon),  # ADR 0080, 0091: a project from one sentence
        *routes_lab.routes(daemon),  # ADR 0101: Think lab, a large design from one sentence
        *routes_consult.routes(daemon),  # ADR 0135: a question put to other makers' models
        *routes_athenas.routes(daemon),  # ADR 0192: Athenas beside the fourteen, and the catalogue
        *routes_makings.routes(daemon),  # ADR 0192: an Athena of one's own, by a recipe
        *routes_develop.routes(daemon),  # ADR 0081, ADR 0094: after delivery, and the Reuse playbooks
        # How a page comes together (COMPOSITION.md): each package serves its own, none until it does.
        *need_asks.routes(daemon),  # panel: a question's own thread
        *need_detail.routes(daemon),  # detail: the layer under a checklist line
        *pictures.routes(daemon),  # detail: a picture's bytes
        *peer_wiring.install(daemon),
        *routes_pages.routes(daemon),  # a page of her own: the page, a press, filling it, a file brought
        *routes_front.routes(daemon),  # ADR 0240: the page of a project added from a folder
        *routes_planned.routes(),  # ADR 0080: last, so a built route always matches first
    ]

    async def guard(request: Request, call_next: RequestResponseEndpoint) -> Response:
        if request.method == "OPTIONS" or request.url.path in OPEN_PATHS:
            return await call_next(request)
        given = ""
        header = request.headers.get("authorization", "")
        if header.lower().startswith("bearer "):
            given = header[7:].strip()
        elif request.url.path in QUERY_TOKEN_PATHS:
            given = request.query_params.get("token", "")
        if not given or not hmac.compare_digest(given, token):
            return ApiError("unauthorized", "missing or wrong token").response()
        if by_a_person(request.method, request.url.path):  # what she does by herself ends
            daemon.quiet.stir()
        try:
            if shapes.takes_words(request.method, request.url.path):  # ADR 0223
                shapes.refuse_body(await request.body())
            return await call_next(request)
        except ApiError as e:
            return e.response()

    async def api_error(_: Request, exc: Exception) -> Response:
        assert isinstance(exc, ApiError)
        return exc.response()

    @asynccontextmanager
    async def lifespan(_: Starlette) -> AsyncIterator[None]:
        """The routine host (the daemon's only background host, the twins' missions folded in) ticks
        while the app runs, unless ATHENA_TWIN_POLL is 0 (the tests); the peer host's tick and presence
        probe run while it does, when the daemon has one. The app children are reaped while it runs and
        all stopped when it ends (ADR 0025); memory is swept once an hour (ADR 0039).
        The voice ends its programs and any download with it (ADR 0069)."""
        if trying:
            yield
            return
        if daemon.peers is not None:
            await asyncio.to_thread(daemon.peers.start)
        await asyncio.to_thread(daemon.voice.start)
        await asyncio.to_thread(daemon.intake.start, daemon)  # files that still waited to be read
        await asyncio.to_thread(many.round.resume)  # the projects she was still reading (ADR 0189)
        reaper = asyncio.create_task(reap_apps(daemon))
        sweeper = asyncio.create_task(sweep_memory(daemon))
        try:
            seconds = poller.interval()
            if seconds is None:
                yield
                return
            keys = KeyStore(daemon.data_dir)

            def engine(space_id: str = "") -> Engine:
                return engine_mod.for_daemon(daemon, keys, space_id=space_id, transport=routes_turn.TRANSPORT)

            running = Host(daemon, engine, tick_s=min(TICK_S, seconds), engine_for=engine)
            running.start()
            await asyncio.to_thread(daemon.room.start)  # with no other device too
            watching = asyncio.create_task(daemon.usage.watch(daemon))
            daemon.awake.watch(daemon)  # the screen and the lid, until it is closed below
            night = asyncio.create_task(daemon.runs.watch())  # agent runs overnight
            reading = asyncio.create_task(portfolio.watch(daemon))  # how each project stands
            tidying = asyncio.create_task(tidy.watch(daemon, engine))  # her memory, once a day
            renewing = asyncio.create_task(daemon.renewal.watch())  # is a newer Athena there
            try:
                yield
            finally:
                daemon.renewal.shutdown()  # a try ends, which its look would wait for
                for task in (renewing, reading, tidying, night, watching):
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await task
                await running.stop()
        finally:
            for task in (reaper, sweeper):
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
            # The rest of the shutdown runs even when stopping the app children fails.
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.app_clients.shutdown)
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.voice.shutdown)
            with contextlib.suppress(Exception):
                await asyncio.to_thread(many.shutdown)  # she goes on reading with the next start
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.intake.shutdown)  # one being read waits for the next start
            with contextlib.suppress(Exception):
                await asyncio.to_thread(fill.shutdown, daemon)  # what is in stays, and goes on when asked
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.swarms.shutdown)  # its agents here end, and are asked after
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.away.shutdown)  # followed again after the next start
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.helping.shutdown)
            with contextlib.suppress(Exception):
                await asyncio.to_thread(pages.shutdown, daemon)  # the writing of a page goes on next time
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.athenas.close)  # those taken away go for good
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.runs.shutdown)  # no agent outlives her
            daemon.trial.close()  # no browser is waited for any more
            with contextlib.suppress(Exception):
                await asyncio.to_thread(daemon.room.stop)
            daemon.awake.close()  # the computer sleeps again as it always did
            if daemon.peers is not None:
                await asyncio.to_thread(daemon.peers.close)

    app = Starlette(
        lifespan=lifespan,
        routes=routes,
        middleware=[
            Middleware(
                CORSMiddleware,
                allow_origins=list(origins),
                allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                allow_headers=["authorization", "content-type"],
            ),
            Middleware(BaseHTTPMiddleware, dispatch=guard),
        ],
        exception_handlers={ApiError: api_error},
    )
    app.state.many = many  # a test asks it to look now
    return app


def write_handshake(data_dir: Path, port: int, token: str) -> Path:
    """`daemon.json` = `{port, token, pid}`, owner-only, written whole."""
    path = data_dir / "daemon.json"
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"port": port, "token": token, "pid": os.getpid()}, f)
    os.replace(tmp, path)
    return path


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="athena-daemon")
    parser.add_argument("--data", type=Path, required=True, help="data directory (the app's data dir)")
    parser.add_argument("--port", type=int, default=0, help="0 = any free port")
    parser.add_argument(
        "--peer-port", type=int, default=PEER_PORT, help="port for other devices (overlay only)"
    )
    parser.add_argument("--no-peer", action="store_true", help="turn the whole multi-device surface off")
    parser.add_argument(
        "--try", dest="trying", action="store_true", help="open a copy of the data and only answer"
    )
    args = parser.parse_args(argv)

    try:
        peers = not (args.no_peer or args.trying)
        daemon = Daemon.open(args.data, peers=peers, peer_port=args.peer_port, trying=args.trying)
    except Unopened as e:  # ADR 0174: the window words it on its starting screen
        print(e.line(), file=sys.stderr, flush=True)
        raise SystemExit(3) from None
    serve(daemon, args.data, args.port, trying=args.trying)


def serve(daemon: Daemon, data: Path, port: int = 0, *, trying: bool = False) -> None:
    """Serves an open daemon on loopback until it is stopped; the handshake in `data` says where."""
    token = os.environ.get("ATHENA_TOKEN") or secrets.token_urlsafe(32)

    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("127.0.0.1", port))
    port = sock.getsockname()[1]
    daemon.mcp_url = f"http://127.0.0.1:{port}/mcp"
    write_handshake(data, port, token)
    print(f"athena-daemon listening on 127.0.0.1:{port}", flush=True)

    app = create_app(daemon, token, app_origins(), trying=trying)
    server = uvicorn.Server(uvicorn.Config(app, log_level="warning", access_log=False))

    def end() -> None:
        """For a renewal. The windows listen to a stream without an end: it is cut after a moment."""
        server.config.timeout_graceful_shutdown = END_S
        server.should_exit = True

    daemon.renewal.end = end
    server.run(sockets=[sock])


if __name__ == "__main__":
    main()
