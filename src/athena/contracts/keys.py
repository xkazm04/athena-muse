"""Group `platform`: a key goes in through a masked field of ours, is checked at its provider and sealed (ADR
0223). No shape here ever carries a key back, nor any part of one."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import EngineId
from athena.contracts.engines import KeyOwner, KeyProvider, KeySource
from athena.contracts.trust import UsageRealCost

#: `model`: Athena's own calls run on it (ADR 0033). `admin`: it reads what a whole organisation spent
#: (ADR 0071); Meta has no such report. `drawing`: pictures are drawn on it and nothing else (Leonardo).
KeyKind = Literal["model", "admin", "drawing"]
#: What its provider said to a key: it works, it was refused, or nobody could say.
KeyCheck = Literal["works", "refused", "unchecked"]
#: Why nobody could say: no answer that can be used came, local-only is on, or the answer said neither yes nor
#: no.
KeyUnchecked = Literal["no_answer", "local_only", "unclear"]

#: The one host a provider's key is sent to for its check, over https. The field names it.
KEY_HOSTS: dict[KeyOwner, str] = {
    "meta": "api.meta.ai",
    "anthropic": "api.anthropic.com",
    "openai": "api.openai.com",
    "leonardo": "cloud.leonardo.ai",
}
#: What a provider's key looks like, for one pasted where words go. Read by Python and by the window alike,
#: each after the start or a character no key has. Meta's is from its Llama API and unverified for this one.
#: OpenAI's asks for a capital, a digit and an unbroken run besides: "sk-" also begins ordinary names.
#: Leonardo's has none: its pages do not say what one looks like.
KEY_SHAPES: dict[KeyProvider, str] = {
    "anthropic": "sk-ant-[A-Za-z0-9_-]{16,}",
    "openai": "sk-(?!ant-)(?=[A-Za-z0-9_-]*[0-9])(?=[A-Za-z0-9_-]*[A-Z])"
    "(?:[A-Za-z0-9_-]{40,}|(?=[A-Za-z0-9_-]*[A-Za-z0-9]{16})[A-Za-z0-9_-]{20,})",
    "meta": "LLM\\|[0-9]{6,}\\|[A-Za-z0-9_-]{16,}",
}
#: How an admin key begins; a key that begins otherwise is a model key.
KEY_ADMIN_STARTS = ("sk-ant-admin", "sk-ant-api01-", "sk-admin-")


class KeyRef(TypedDict):
    """Which key: whose, and what for."""

    provider: KeyOwner
    kind: KeyKind


class KeyRow(KeyRef):
    """One key Athena could have, there or not. What it is for stands beside it; the key never does."""

    source: KeySource
    variable: str  # the environment's name for it, which wins over a saved one
    saved: NotRequired[str]  # when it was sealed here, where that is known
    checked: NotRequired[bool]  # its provider said that it works, when it was saved
    engine: NotRequired[EngineId]  # model: what she runs on now, when that is on this key
    projects: NotRequired[int]  # model: how many projects run on it by a choice of their own
    spent_usd: NotRequired[float]  # model, drawing: Athena's own calls this month on it, est.
    real: NotRequired[UsageRealCost]  # admin: what the provider says the whole organisation spent


class KeyList(TypedDict):
    """GET /keys."""

    keys: list[KeyRow]
    sealed: bool  # the operating system seals what is saved; else a file only the owner may read
    local_only: bool
    asked: NotRequired[KeyRef]  # Athena asked for this one, and the person has not answered yet
    simulated: NotRequired[bool]  # a sample world: a stand-in answers for the providers


class KeyBody(TypedDict):
    """POST /keys/{kind}/{provider}: the key itself. It is checked first and sealed only when it works."""

    key: str


class KeyTried(KeyRef):
    """What came of it. A refused key is kept nowhere. One that nobody could check is held in the daemon's
    memory for a few minutes under `held`, which POST /keys/keep takes to seal it all the same."""

    check: KeyCheck
    kept: bool
    why: NotRequired[KeyUnchecked]  # unchecked
    held: NotRequired[str]
    simulated: NotRequired[bool]


class KeyKeepBody(TypedDict):
    """POST /keys/keep: seal the one that could not be checked."""

    held: str
