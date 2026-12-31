"""Routes over the usage service (ADR 0071, ADR 0072). Every one is behind the daemon's token; whatever
reads a table, starts a program or calls a provider is off the event loop."""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any, cast

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import BaseRoute, Route

from athena.contracts import ROUTES, UsageAccountBody, UsageAccountList, UsageSettingList
from athena.engine import cli
from athena.errors import ApiError

if TYPE_CHECKING:
    from athena.app import Daemon

DAYS_DEFAULT = 14


async def _body(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ApiError("bad_request", "send a JSON object")
    return data


def routes(daemon: Daemon) -> list[BaseRoute]:
    usage = daemon.usage

    async def answer(work: Callable[[], Any]) -> Response:
        return JSONResponse(await run_in_threadpool(work))

    async def view(_: Request) -> Response:
        return await answer(lambda: usage.view(daemon))

    async def refresh(_: Request) -> Response:
        def work() -> Any:
            cli.look_again()
            usage.round(daemon, force=True)
            return usage.view(daemon)

        return await answer(work)

    async def across(_: Request) -> Response:
        return await answer(lambda: usage.across.view(daemon))

    async def history(request: Request) -> Response:
        asked = request.query_params
        try:
            days = int(asked.get("days", DAYS_DEFAULT))
        except ValueError:
            raise ApiError("bad_request", "days is a whole number") from None
        if days < 1:
            raise ApiError("bad_request", "days is 1 or more")
        return await answer(
            lambda: usage.plans.history(asked.get("source", ""), asked.get("window", ""), days)
        )

    async def settings(request: Request) -> Response:
        if request.method == "POST":
            body = await _body(request)
            if set(body) != {"key", "value"}:
                raise ApiError("bad_request", "send key and value")
            await run_in_threadpool(usage.params.set, body["key"], body["value"])
            usage.changed()
        listed: UsageSettingList = {"settings": usage.params.list()}
        return JSONResponse(listed)

    def accounts_now() -> UsageAccountList:
        return {"accounts": usage.accounts.rows()}

    async def accounts(request: Request) -> Response:
        if request.method == "POST":
            body = cast("UsageAccountBody", await _body(request))
            await run_in_threadpool(usage.accounts.add, body)
            usage.changed()
        return await answer(accounts_now)

    async def account(request: Request) -> Response:
        await run_in_threadpool(usage.accounts.remove, request.path_params["id"])
        usage.changed()
        return await answer(accounts_now)

    async def account_use(request: Request) -> Response:
        await run_in_threadpool(usage.accounts.use, request.path_params["id"])
        usage.changed()
        return await answer(accounts_now)

    async def account_sign_in(request: Request) -> Response:
        return await answer(lambda: usage.accounts.sign_in(request.path_params["id"]))

    async def engine_sign_in(request: Request) -> Response:
        return await answer(lambda: usage.accounts.sign_in_to(request.path_params["id"]))

    async def admin_key(request: Request) -> Response:
        provider = request.path_params["provider"]
        if request.method == "POST":
            body = await _body(request)
            await run_in_threadpool(usage.money.set_admin_key, provider, body.get("key"))
        else:
            await run_in_threadpool(usage.money.clear_admin_key, provider)
        usage.changed()
        return await answer(lambda: usage.view(daemon))

    return [
        Route(ROUTES["usage"], view, methods=["GET"]),
        Route(ROUTES["usage_refresh"], refresh, methods=["POST"]),
        Route(ROUTES["usage_across"], across, methods=["GET"]),
        Route(ROUTES["usage_history"], history, methods=["GET"]),
        Route(ROUTES["usage_settings"], settings, methods=["GET", "POST"]),
        Route(ROUTES["usage_accounts"], accounts, methods=["GET", "POST"]),
        Route(ROUTES["usage_account"], account, methods=["DELETE"]),
        Route(ROUTES["usage_account_use"], account_use, methods=["POST"]),
        Route(ROUTES["usage_account_sign_in"], account_sign_in, methods=["POST"]),
        Route(ROUTES["engine_sign_in"], engine_sign_in, methods=["POST"]),
        Route(ROUTES["usage_admin_key"], admin_key, methods=["POST", "DELETE"]),
    ]
