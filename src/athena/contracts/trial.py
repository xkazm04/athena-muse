"""Group `engines`: the free trial, where an invited person thinks on our key (docs/concepts/trial).

What our service says of money travels here in US dollars. Every answer below is a `TrialView`; a change of it
is the event `trial`."""

from __future__ import annotations

from typing import Literal, NotRequired, TypedDict

from athena.contracts.base import Phrase

#: `none`: no invitation was taken on this computer. `asking`: the browser is open and has not come back.
#: `used_up`: nothing is left, or its time is over. `stopped`: ended by us or by Anthropic. `paused`: for
#: everybody, for a while. `unreachable`: our service did not answer; the figures are the last ones it gave.
TrialState = Literal["none", "asking", "active", "used_up", "stopped", "paused", "unreachable"]
TrialGrantKind = Literal["gift", "month"]  # the package an invitation brings, or a paid month
#: `ending`: cancelled, runs to the end of what is paid. `late`: the last payment failed.
TrialPlanState = Literal["active", "ending", "late", "ended"]


class TrialGrant(TypedDict):
    kind: TrialGrantKind
    granted_usd: float
    spent_usd: float
    until: NotRequired[str]  # a gift has none before it is first used


class TrialPlan(TypedDict):
    state: TrialPlanState
    until: str  # the end of the month that is paid


class TrialAsking(TypedDict):
    url: str  # the page to open in the person's browser
    until: str  # this computer listens for the answer until then


class TrialCost(TypedDict):
    """What one answer, or one page, came to on the trial so far: the middle of `n` of them (est.)."""

    n: int
    usd: float


class TrialView(TypedDict):
    """GET /trial, and the answer of every other route of it. It reads rows only and asks nobody.

    `offered` false: this Athena has no address of our service, `state` is `none`, and a window shows nothing
    of a trial anywhere."""

    offered: bool
    state: TrialState
    in_use: bool  # her Settings, or an open project's own choice, think on it
    plan_offered: bool  # a monthly plan can be taken now
    granted_usd: NotRequired[float]  # over `grants`; these three are absent until a pass was given
    spent_usd: NotRequired[float]
    left_usd: NotRequired[float]  # what running calls have set aside is not in it
    low: NotRequired[bool]  # little is left, by the setting `trial_low_pct`
    until: NotRequired[str]  # when the grant that is used first ends
    grants: list[
        TrialGrant
    ]  # those that still have something, the one that is used first in front; else the last
    plan: NotRequired[TrialPlan]
    asking: NotRequired[TrialAsking]
    read: NotRequired[str]  # when our service gave these figures
    #: Plain words with their code: why `state` is what it is, or why the last invitation was not taken.
    reason: NotRequired[str]
    reason_code: NotRequired[Phrase]
    question: NotRequired[TrialCost]  # by the ledger; absent while it has none
    page: NotRequired[TrialCost]


class TrialCodeBody(TypedDict):
    """POST /trial/code: the code our site shows, as it was typed. Refused (400) with `trial.code_form` when
    it cannot be one, and with our service's own refusal else: `trial.refused.code_wrong`,
    `trial.refused.too_many_tries`, `trial.refused.not_invited`; 503 with `trial.unreachable`."""

    code: str


class TrialPlanPage(TypedDict):
    """POST /trial/plan: a page to open in the person's browser, theirs alone and good for a short while.
    Refused with `trial.refused.no_plan` while none is offered, and with `trial.unreachable`."""

    url: str
    page: Literal["take", "manage"]
