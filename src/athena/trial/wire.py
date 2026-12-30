"""What this computer says to our service, and how its answers are read.

The names are those of `services/trial/athena_trial/contract.py`, which does not ship with the app, so what is
needed of it stands here once more; `tests/test_trial_wire.py` holds the two together. Whatever the service
answers is typed again before anything reads it."""

from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import secrets
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from athena import clock
from athena.clock import iso, parse_iso
from athena.contracts import TrialGrant, TrialPlan

#: The service's own refusals, by the word `TYPE` in the error it answers with; each has its words in
#: `athena.codes` (`trial.refused.*`). One that is not here reads as `trial.unreadable`.
REFUSALS = (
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
)
#: The refusals a call is tried again after; every other one is final.
PASSING = ("busy", "paused")
TYPE = "athena_trial"
PATHS = {"passes": "/v1/passes", "pass": "/v1/pass", "plan": "/v1/plan", "messages": "/v1/messages"}
CODE_LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789"
CODE_LENGTH = 8
PASS_MAX = 512
GRANTS_MAX = 12
MICRO = 1_000_000


def b64(raw: bytes) -> str:
    """base64url without padding, the service's writing."""
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def signed_text(method: str, path: str, time: str, once: str, body_sha256_hex: str) -> bytes:
    return "\n".join(("athena-trial/1", method.upper(), path, time, once, body_sha256_hex)).encode()


def redeem_text(code: str, public_key: str) -> bytes:
    return "\n".join(("athena-trial/1 redeem", code, public_key)).encode()


def digest(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


def new_once() -> str:
    return b64(secrets.token_bytes(16))


def now() -> str:
    """The computer's own clock: the service holds a call's time against its own."""
    return iso(clock.real_now())


def code_of(typed: object) -> str | None:
    """A typed code in its one writing (`ABCD-EFGH`), however it was typed; None when it cannot be one."""
    if not isinstance(typed, str) or len(typed) > 40:
        return None
    letters = re.sub(r"[\s\-\u2010-\u2015_]", "", typed).upper()
    if len(letters) != CODE_LENGTH or any(c not in CODE_LETTERS for c in letters):
        return None
    half = CODE_LENGTH // 2
    return f"{letters[:half]}-{letters[half:]}"


def _error(body: bytes | str) -> Mapping[str, Any]:
    try:
        data = json.loads(body)
    except (ValueError, TypeError):
        return {}
    return error_of(data)


def error_of(data: object) -> Mapping[str, Any]:
    """The error object of an answer or of a stream's error event, when it is the service's own; {} else."""
    error = data.get("error") if isinstance(data, Mapping) else None
    return error if isinstance(error, Mapping) and error.get("type") == TYPE else {}


def refusal_of(body: bytes | str) -> str | None:
    """The word of a refusal of the service's own; None for anything else, such as an error of Anthropic's."""
    code = _error(body).get("code")
    return code if isinstance(code, str) and code in REFUSALS else None


# --- what a pass has --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Standing:
    """What the service says a pass has, in dollars."""

    stopped: bool
    paused: bool
    left_usd: float
    grants: tuple[TrialGrant, ...]
    plan: TrialPlan | None
    plan_offered: bool


def _usd(raw: object) -> float | None:
    if isinstance(raw, bool) or not isinstance(raw, int | float) or not math.isfinite(raw) or raw < 0:
        return None
    return round(raw / MICRO, 6)


def _time(raw: object) -> str | None:
    when = parse_iso(raw) if isinstance(raw, str) else None
    return iso(when) if when is not None else None


def _grant(raw: object) -> TrialGrant | None:
    if not isinstance(raw, Mapping):
        return None
    kind, granted, spent = raw.get("kind"), _usd(raw.get("granted_micro")), _usd(raw.get("spent_micro"))
    if kind not in ("gift", "month") or granted is None or spent is None:
        return None
    out: TrialGrant = {
        "kind": "gift" if kind == "gift" else "month",
        "granted_usd": granted,
        "spent_usd": spent,
    }
    if (until := _time(raw.get("until"))) is not None:
        out["until"] = until
    return out


def _plan(raw: object) -> TrialPlan | None:
    if not isinstance(raw, Mapping):
        return None
    until = _time(raw.get("until"))
    if until is None:
        return None
    match raw.get("state"):
        case "active" | "ending" | "late" | "ended" as state:
            return {"state": state, "until": until}
    return None


def standing_of(data: object) -> Standing | None:
    """The service's answer typed again; None when it is not one."""
    if not isinstance(data, Mapping):
        return None
    left, grants = _usd(data.get("left_micro")), data.get("grants")
    if left is None or not isinstance(grants, list) or not isinstance(data.get("state"), str):
        return None
    return Standing(
        stopped=data["state"] == "stopped",
        paused=data.get("paused") is True,
        left_usd=left,
        grants=tuple(g for raw in grants[:GRANTS_MAX] if (g := _grant(raw)) is not None),
        plan=_plan(data.get("plan")),
        plan_offered=data.get("plan_offered") is True,
    )


def pass_of(data: object) -> str | None:
    """The pass an exchange answered with, when it can stand in a header."""
    found = data.get("pass") if isinstance(data, Mapping) else None
    if not isinstance(found, str) or not 0 < len(found) <= PASS_MAX:
        return None
    return found if found.isascii() and found.isprintable() and not any(c.isspace() for c in found) else None


def page_of(data: object, *, here: bool) -> tuple[str, bool] | None:
    """The page for a monthly plan and whether it is to look after one there is; None when it is no address a
    browser may be sent to. `here`: the service is a stand-in on this computer, whose page may be too."""
    if not isinstance(data, Mapping) or data.get("page") not in ("take", "manage"):
        return None
    url = data.get("url")
    if not isinstance(url, str) or len(url) > 4000 or any(c.isspace() for c in url):
        return None
    if not url.startswith("https://") and not (here and url.startswith("http://127.0.0.1:")):
        return None
    return url, data["page"] == "manage"
