"""How the gateway says no: one exception, one shape (`contract.Refused`), its words for a person."""

from __future__ import annotations

from starlette.responses import JSONResponse

from athena_trial.contract import STATUS, Refusal, Refused

#: Refusals that may pass by themselves; every other one is final for the call that got it.
PASSING: tuple[Refusal, ...] = ("busy", "paused")

SAID: dict[Refusal, str] = {
    "sign_in": "The Google sign-in could not be checked. Please sign in again.",
    "not_invited": "This Google account has no invitation yet.",
    "code_wrong": "This code is wrong, used already or too old. Please ask for a new one.",
    "too_many_tries": "Too many wrong codes came from this address. Please try again in an hour.",
    "pass_unknown": "This pass is not known here, or it was replaced by a newer one.",
    "signature_wrong": "The call is not signed by the computer this pass was given to, its time is off, "
    "or it came a second time.",
    "used_up": "The trial is used up.",
    "too_little_left": "What is left of the trial is too little for a call this large.",
    "stopped": "The trial was stopped for this Google account.",
    "paused": "The trial is paused for the moment.",
    "not_allowed": "The trial does not allow this call.",
    "busy": "Too much is running at once. Please try again in a moment.",
    "no_plan": "There is no monthly plan to take at the moment.",
    "plan_exists": "There is a monthly plan already. Give it a moment if it was just paid.",
    "not_found": "There is nothing here.",
}


class Refuse(Exception):
    """A call the gateway turns away. Raised in a transaction, nothing of that transaction is kept."""

    def __init__(
        self, code: Refusal, message: str = "", *, retry_after: int | None = None, plan_offered: bool = False
    ) -> None:
        super().__init__(code)
        self.plan_offered = plan_offered
        self.code: Refusal = code
        self.message = message or SAID[code]
        self.retry_after = retry_after


def answer(refuse: Refuse) -> JSONResponse:
    body: Refused = {"error": {"type": "athena_trial", "code": refuse.code, "message": refuse.message}}
    if refuse.code in ("used_up", "too_little_left"):
        body["error"]["plan_offered"] = refuse.plan_offered
    headers = {"cache-control": "no-store"}
    if refuse.code not in PASSING:
        headers["x-should-retry"] = "false"
    elif refuse.retry_after is not None:
        headers["retry-after"] = str(refuse.retry_after)
    return JSONResponse(body, STATUS[refuse.code], headers)
