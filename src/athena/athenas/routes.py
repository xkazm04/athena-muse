"""Routes over the Athenas on this computer and the catalogue (ADR 0192). A body that is a file is read
piece by piece and left at its limit, so nothing large is ever held whole."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.app import Daemon
from athena.athenas import archive, films
from athena.athenas.refused import too_big
from athena.athenas.sending import file_name
from athena.contracts import ROUTES
from athena.errors import ApiError
from athena.offloop import body_of

#: No answer is taken for something else than it is, and nothing in it may reach out by itself.
_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
    "Cache-Control": "no-store",
}


async def body(request: Request, most: int, refusal: Callable[[], ApiError]) -> bytes:
    """The request's body, or `refusal` as soon as it is known to be longer than `most`."""
    told = request.headers.get("content-length", "")
    if told.isascii() and told.isdigit() and int(told[:20]) > most:
        raise refusal()
    out = bytearray()
    async for chunk in request.stream():
        if len(out) + len(chunk) > most:
            raise refusal()
        out += chunk
    return bytes(out)


def routes(daemon: Daemon) -> list[BaseRoute]:
    shelf = daemon.athenas

    def _json(work: Callable[..., Any], *args: Any) -> Response:
        return JSONResponse(work(*args))

    def _file(work: Callable[..., tuple[bytes, str]], *args: Any) -> Response:
        data, kind = work(*args)
        return Response(data, headers={**_HEADERS, "Content-Type": kind})

    def everyone(_: Request) -> Response:
        return _json(shelf.all)

    def remove(request: Request) -> Response:
        return _json(shelf.remove, request.path_params["id"])

    def restore(request: Request) -> Response:
        return _json(shelf.restore, request.path_params["id"])

    def file(request: Request) -> Response:
        return _file(shelf.file, request.path_params["id"], request.path_params["file"])

    def film(request: Request) -> Response:
        raw = body_of(body, request, films.BYTES_MAX, films.too_big)
        return _json(shelf.film, request.path_params["id"], request.path_params["light"], raw)

    def package(request: Request) -> Response:
        id = request.path_params["id"]
        raw, _ = shelf.package(id)
        named = {"Content-Disposition": f'attachment; filename="{file_name(id)}"'}
        return Response(raw, media_type="application/zip", headers={**_HEADERS, **named})

    def send(request: Request) -> Response:
        return _json(shelf.send, request.path_params["id"])

    def opened(request: Request) -> Response:
        most = archive.BYTES_MAX
        return _json(shelf.open, body_of(body, request, most, lambda: too_big(most)))

    def take(request: Request) -> Response:
        return _json(shelf.take, request.path_params["offer"])

    def catalogue(_: Request) -> Response:
        return _json(shelf.catalogue)

    def offer(request: Request) -> Response:
        return _json(shelf.catalogue_offer, request.path_params["id"])

    def picture(request: Request) -> Response:
        return _file(shelf.catalogue_picture, request.path_params["id"])

    return [
        Route(ROUTES["athenas"], everyone, methods=["GET"]),
        Route(ROUTES["athena_open"], opened, methods=["POST"]),
        Route(ROUTES["athena_take"], take, methods=["POST"]),
        Route(ROUTES["athena"], remove, methods=["DELETE"]),
        Route(ROUTES["athena_file"].replace("{file}", "{file:path}"), file, methods=["GET"]),
        Route(ROUTES["athena_film"], film, methods=["PUT"]),
        Route(ROUTES["athena_restore"], restore, methods=["POST"]),
        Route(ROUTES["athena_package"], package, methods=["GET"]),
        Route(ROUTES["athena_send"], send, methods=["POST"]),
        Route(ROUTES["catalogue"], catalogue, methods=["GET"]),
        Route(ROUTES["catalogue_offer"], offer, methods=["POST"]),
        Route(ROUTES["catalogue_picture"], picture, methods=["GET"]),
    ]
