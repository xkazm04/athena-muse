"""What the gateway, the website and the app say to each other. The one place where these names stand.

Money is whole millionths of a US dollar (`micro`). Times are UTC, ISO 8601, seconds, with a Z. A field
without
a value is left out, never null. What the gateway does not know it refuses; what a caller does not know
it ignores."""

from __future__ import annotations

import re
from typing import Literal, NotRequired, TypedDict
from urllib.parse import urlencode

#: Where a person stands. `waiting`: on the list. `invited`: may redeem. `active`: has had a pass.
#: `stopped`: by us or
#: by Anthropic. Whether anything is left is not a state: it is `Standing.left`.
PersonState = Literal["waiting", "invited", "active", "stopped"]

#: What a grant of thinking is. `gift`: the package an invited person gets once. `month`: one paid month's
#: allowance.
GrantKind = Literal["gift", "month"]

#: A monthly plan as the payment service last told of it. `ending`: cancelled, runs to the end of what is
#: paid.
#: `late`: the last payment failed; nothing new is granted until it comes.
PlanState = Literal["active", "ending", "late", "ended"]

#: Every refusal, with its HTTP status. All but `busy` and `paused` are final for this call (`x-should-retry:
#: false`).
Refusal = Literal[
    "sign_in",
    "not_invited",
    "code_wrong",
    "too_many_tries",
    "pass_unknown",
    "signature_wrong",
    "used_up",
    "too_little_left",
    "stopped",
    "paused",
    "not_allowed",
    "busy",
    "no_plan",
    "plan_exists",
    "not_found",
]
STATUS: dict[str, int] = {
    "sign_in": 401,
    "not_invited": 403,
    "code_wrong": 400,
    "too_many_tries": 403,
    "pass_unknown": 401,
    "signature_wrong": 401,
    "used_up": 403,
    "too_little_left": 403,
    "stopped": 403,
    "paused": 503,
    "not_allowed": 400,
    "busy": 429,
    "no_plan": 409,
    "plan_exists": 409,
    "not_found": 404,
}

PATHS = {
    "list": "/v1/list",  # GET, POST: website, with a Google sign-in
    "codes": "/v1/codes",  # POST: website, with a Google sign-in
    "me": "/v1/me",  # DELETE: website, with a Google sign-in
    "passes": "/v1/passes",  # POST: app, with a code
    "pass": "/v1/pass",  # GET, DELETE: app, with its pass
    "plan": "/v1/plan",  # POST: app, with its pass; answers the page where a plan is taken or looked after
    "messages": "/v1/messages",  # POST: app, with its pass; Anthropic's own request and answer
    "paid": "/v1/paid",  # POST: the payment service
    "health": "/health",
}

#: The headers of every call the app makes with a pass. `athena-signature` is Ed25519 over `signed_text`,
#: base64url
#: without padding, by the key the pass was given to. `athena-once` is 16 random bytes in the same writing.
PASS_HEADERS = ("authorization", "athena-time", "athena-once", "athena-signature")
#: A call whose `athena-time` is further off than this is refused, and its `athena-once` is remembered for
#: twice as long.
CLOCK_SKEW_S = 300

#: The one-time code: this many characters of `CODE_LETTERS`, written with a dash in the middle.
CODE_LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
CODE_LENGTH = 8

#: The page of the website that the app opens in the browser is asked the way an OAuth authorize request is
#: (RFC 6749, 4.1.1): `response_type=code`, `client_id=athena`, `redirect_uri`, `state`, `code_challenge` and
#: `code_challenge_method=S256`. The challenge goes into `CodeBody`. The page sends the browser on with `code`
#: and `state`, or with `error=access_denied` and `state` when the person says no; nothing else goes along.
#:
#: It sends a code to this one address only: whoever reads a code reads somebody's way in, and an address of
#: another shape would be another computer's. A page asked without one shows a code to be typed instead.
BACK = r"http://127\.0\.0\.1:[1-9][0-9]{0,4}/callback"


def back(redirect_uri: str, state: str, **answer: str) -> str | None:
    """Where the page sends the browser: `answer` is the code or the error. None for an address it may not."""
    if not re.fullmatch(BACK, redirect_uri):
        return None
    return f"{redirect_uri}?{urlencode({**answer, 'state': state})}"


def signed_text(method: str, path: str, time: str, once: str, body_sha256_hex: str) -> bytes:
    """What the app signs for one call. The body's digest is of the bytes as sent; of none, the digest
    of nothing."""
    return "\n".join(("athena-trial/1", method.upper(), path, time, once, body_sha256_hex)).encode()


def redeem_text(code: str, public_key: str) -> bytes:
    """What the app signs when it redeems a code: it shows that it holds the private half of `public_key`."""
    return "\n".join(("athena-trial/1 redeem", code, public_key)).encode()


class RefusedError(TypedDict):
    type: Literal["athena_trial"]
    code: Refusal
    message: str  # plain English for a person; the app says it in its own words by the code
    plan_offered: NotRequired[bool]  # with `used_up` and `too_little_left`: a monthly plan can be taken now


class Refused(TypedDict):
    """The body of every refusal of the gateway's own. Anthropic's errors pass as they are, without
    this `type`."""

    error: RefusedError


class ListBody(TypedDict):
    note: NotRequired[str]  # what the person wants off their mind, at most 300 characters


class Listed(TypedDict):
    """GET and POST /v1/list: where the signed-in person stands."""

    state: PersonState


class CodeBody(TypedDict):
    challenge: NotRequired[str]  # the app's PKCE challenge (S256); a code to be typed in has none


class Code(TypedDict):
    code: str
    until: str


class PassBody(TypedDict):
    code: str
    verifier: NotRequired[str]  # needed when the code was made with a challenge
    public_key: str  # Ed25519, base64url without padding
    signature: str  # over `redeem_text`


class Grant(TypedDict):
    kind: GrantKind
    granted_micro: int
    spent_micro: int
    until: NotRequired[str]  # a gift has none before its first use


class Plan(TypedDict):
    state: PlanState
    until: str  # the end of the month that is paid


class Standing(TypedDict):
    """What a pass has: GET /v1/pass, and with the pass itself when it is given out."""

    state: PersonState
    paused: bool  # nothing is served now: the switch for everybody, or this person's account is stopped
    left_micro: int  # over all grants that hold now, less what running calls have set aside; never below 0
    grants: list[Grant]  # those that hold now, the one that is used first in front
    plan: NotRequired[Plan]
    plan_offered: bool  # a monthly plan can be taken now


class PassGiven(Standing):
    pass_: str  # sent as `pass`: PASS_FIELD


#: `pass` is a word of Python's own, so the field is written by hand where it is sent.
PASS_FIELD = "pass"


class PlanPage(TypedDict):
    """POST /v1/plan: a page to open in the person's browser, theirs alone and good for a short while."""

    url: str
    page: Literal["take", "manage"]
