"""What Athena does with the readings (ADR 0072): routines that can wait are held, another Claude account
takes over when the person asked for that, and the person is told once.

Only a known, fresh reading ever holds, switches or tells. A plan in any state but `ok`, a window past its
reset and a figure that is not there are unknown, and unknown is neither "fine" nor "used up" (ADR 0059): a
routine then runs as it always did. No engine or model is changed here (ADR 0032). A switch changes only which
of the person's Claude accounts the next call uses.

What was told is kept in `usage_notices`, written before it is answered, so a restart never tells twice.
"""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from athena import clock
from athena.codes import said
from athena.contracts import (
    EngineId,
    TrialView,
    UsageAccount,
    UsageHold,
    UsageKey,
    UsageNotice,
    UsageNoticeKind,
    UsagePlan,
    UsageProvider,
    UsageWindow,
)
from athena.errors import ApiError
from athena.usage.accounts import Accounts
from athena.usage.money import Money
from athena.usage.pace import same_window
from athena.usage.params import Params
from athena.usage.plans import Plans

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.store import Store

#: The windows every model of a plan counts against. A switch looks at these alone; `week:<model>` is one
#: model's own limit inside the week.
WHOLE = ("session", "week")
MODEL_WEEK = "week:"
#: How long a told notice is remembered: longer than any window or month it could be about.
TOLD_KEPT = timedelta(days=60)
TRIAL = "trial"
LAST_SWITCH = "last_switch"  # the row of `usage_notices` with the time of the last switch
PLAN_NAMES: dict[EngineId, str] = {"claude_code": "Claude", "codex": "ChatGPT"}
PROVIDER_NAMES: dict[UsageProvider, str] = {"meta": "Meta", "anthropic": "Anthropic", "openai": "OpenAI"}


def pct(value: float) -> str:
    """Rounded down, so a plan never reads as used up before it is."""
    return f"{math.floor(value)}%"


def at_words(when: datetime, now: datetime) -> str:
    """A time a person can place: the weekday within the next six days, the date past that."""
    when = when.astimezone(UTC)
    if timedelta(0) <= when - now < timedelta(days=6):
        return when.strftime("%A %H:%M UTC")
    return f"{when.day} {when.strftime('%B %H:%M UTC')}"


def window_words(window_id: str) -> str:
    if window_id.startswith(MODEL_WEEK):
        return f"week for {window_id.removeprefix(MODEL_WEEK).capitalize()}"
    return window_id


def next_month(month: str) -> datetime | None:
    """When the calendar month after `YYYY-MM` starts, UTC."""
    try:
        first = datetime.strptime(month, "%Y-%m").replace(tzinfo=UTC)
    except ValueError:
        return None
    return (first + timedelta(days=32)).replace(day=1)


def _used(window: UsageWindow) -> float | None:
    """How much of the window is used, when that is known now."""
    return window.get("used_pct") if window["state"] == "ok" else None


def _reset(window: UsageWindow) -> datetime | None:
    return clock.parse_iso(window["resets_at"]) if "resets_at" in window else None


def _reaching(windows: list[UsageWindow], share: float) -> list[UsageWindow]:
    return [w for w in windows if (used := _used(w)) is not None and used >= share]


def _waits(held: list[UsageHold], source: str, reset: datetime | None, now: datetime) -> str:
    """The sentence that routines are held, while one is, for `source`; "" while none is, since saying it to
    a person who marked no routine as able to wait would be untrue. `reset` picks the hold it is about."""
    mine = [h for h in held if h["source"] == source]
    if not mine:
        return ""
    ends = clock.iso(reset) if reset is not None else None
    hold = next((h for h in mine if h.get("until") == ends), mine[0])
    until = clock.parse_iso(hold["until"]) if "until" in hold else None
    return " Routines that can wait are held" + (f" until {at_words(until, now)}." if until else ".")


class Acting:
    def __init__(self, store: Store, params: Params, plans: Plans, accounts: Accounts, money: Money) -> None:
        self._store, self._params = store, params
        self._plans, self._accounts, self._money = plans, accounts, money

    # --- holds ----------------------------------------------------------------------------------------

    def hold(
        self, daemon: Daemon, engine: EngineId, model: str, now: datetime | None = None
    ) -> UsageHold | None:
        """Why a routine that can wait should wait, on `engine` and `model`; None when it may run. Only a
        known, fresh reading holds."""
        from athena.engine import KEYED

        now = now or clock.now()
        if engine in PLAN_NAMES:
            plan = self._plans.plan_for(daemon, engine, now)
            return self._plan_hold(daemon, plan, model, now) if plan is not None else None
        if engine in KEYED:
            key = self._money.key_for(daemon, KEYED[engine], now)
            return self._key_hold(key, now) if key is not None else None
        if engine == "athena_trial" and daemon.trial.view()["state"] == "used_up":
            return {"reason": "plan_low", "source": TRIAL, "words": said("trial.holds").text}
        return None

    def _plan_hold(self, daemon: Daemon, plan: UsagePlan, model: str, now: datetime) -> UsageHold | None:
        full = self._full(plan, model)
        if not full:
            return None
        # A switch is on its way, so waiting for this account's reset would be waiting for nothing. One
        # model's own week never brings a switch, so it holds all the same.
        if any(w["id"] in WHOLE for w in full) and self._takers(daemon, plan, now):
            return None
        resets = [_reset(w) for w in full]
        known = [r for r in resets if r is not None]
        out: UsageHold = {"reason": "plan_low", "source": plan["source"], "words": ""}
        worst = full[0]
        until = ""
        if len(known) == len(resets):  # one reset not known: when there is room again is not known either
            last = max(known)
            worst = full[resets.index(last)]
            out["until"] = clock.iso(last)
            until = f" until {at_words(last, now)}"
        out["words"] = (
            f"{self._subject(plan, worst)} is {pct(worst['used_pct'])} used, "
            f"so routines that can wait are held{until}."
        )
        return out

    def _full(self, plan: UsagePlan, model: str) -> list[UsageWindow]:
        """The windows a call on `model` counts against that are used up to the holding share."""
        if plan["state"] != "ok":
            return []
        name = model.lower()

        def counts(window_id: str) -> bool:
            if window_id.startswith(MODEL_WEEK):
                own = window_id.removeprefix(MODEL_WEEK)
                return bool(own) and own in name
            return window_id in WHOLE

        mine = [w for w in plan["windows"] if counts(w["id"])]
        return _reaching(mine, self._params.number("hold_at_pct"))

    def _key_hold(self, key: UsageKey, now: datetime) -> UsageHold | None:
        budget = key.get("budget_usd")
        if budget is None or key["spent_usd"] + key["held_usd"] < budget:
            return None
        out: UsageHold = {"reason": "budget_reached", "source": f"key:{key['provider']}", "words": ""}
        reset = next_month(key["month"])
        until = ""
        if reset is not None:
            out["until"] = clock.iso(reset)
            until = f" until {at_words(reset, now)}"
        out["words"] = (
            f"This month's {PROVIDER_NAMES[key['provider']]} budget of ${budget:.2f} is reached (est.), "
            f"so routines that can wait are held{until}."
        )
        return out

    def holding(self, daemon: Daemon, now: datetime | None = None) -> list[UsageHold]:
        """The holds in force for the engines in use (Settings' and each project's own)."""
        return self._holds(daemon, self._choosers(), now or clock.now())

    def _choosers(self) -> list[str]:
        """Whose choice of an engine counts: Settings' (""), then the open projects' that made their own.
        Projects on one engine and model run the same, so one of each is asked."""
        rows = self._store.query(
            "SELECT MIN(id) AS id FROM spaces WHERE COALESCE(engine, '') != ''"
            " AND COALESCE(phase, '') != 'closed'"
            " GROUP BY engine, COALESCE(model, '') ORDER BY MIN(rowid)"
        )
        return ["", *(r["id"] for r in rows)]

    def runs(self, daemon: Daemon) -> dict[EngineId, str]:
        """Each engine in use and the model it runs: Settings' own where Settings use it (ADR 0118)."""
        from athena.engine import EngineError, would_run
        from athena.keys import KeyStore

        keys, out = KeyStore(daemon.data_dir), dict[EngineId, str]()
        for space_id in self._choosers():
            try:
                engine, model = would_run(daemon, keys, space_id)
            except EngineError:  # an engine that cannot be named runs nothing
                continue
            out.setdefault(engine, model)
        return out

    def _held_routines(self, daemon: Daemon, now: datetime) -> list[UsageHold]:
        """The holds that keep a routine waiting now: one that is on, may wait and is in an open project."""
        rows = self._store.query(
            "SELECT MIN(r.space_id) AS id FROM routines r LEFT JOIN spaces s ON s.id = r.space_id"
            " WHERE r.can_wait = 1 AND r.kind != 'twin' AND r.state != 'paused'"
            " AND COALESCE(s.phase, '') != 'closed'"
            " GROUP BY COALESCE(s.engine, ''), COALESCE(s.model, '') ORDER BY MIN(r.rowid)"
        )
        return self._holds(daemon, [r["id"] for r in rows], now)

    def _holds(self, daemon: Daemon, spaces: list[str], now: datetime) -> list[UsageHold]:
        from athena.engine import EngineError, would_run
        from athena.keys import KeyStore

        if not spaces:
            return []
        keys = KeyStore(daemon.data_dir)
        out: list[UsageHold] = []
        seen: set[tuple[EngineId, str]] = set()
        for space_id in spaces:
            try:
                runs = would_run(daemon, keys, space_id)
            except EngineError:  # an engine that cannot be named runs nothing, so it holds nothing
                continue
            if runs in seen:
                continue
            seen.add(runs)
            held = self.hold(daemon, *runs, now)
            if held is not None and held not in out:
                out.append(held)
        return out

    # --- the account switch (Claude only) ---------------------------------------------------------------

    def _takers(self, daemon: Daemon, plan: UsagePlan, now: datetime) -> list[tuple[UsageAccount, UsagePlan]]:
        """The other Claude accounts that could take over from `plan`'s, the soonest week reset first (what
        is left there is lost soonest). None unless the person asked Athena to switch by herself."""
        if plan["engine"] != "claude_code" or not self._params.on("auto_switch"):
            return []
        most = self._params.number("switch_at_pct")
        plans = {
            p.get("account_id"): p for p in self._plans.view(daemon, now) if p["engine"] == "claude_code"
        }
        found: list[tuple[UsageAccount, UsagePlan]] = []
        for account in self._accounts.rows():
            other = plans.get(account["id"])
            if account["id"] == plan.get("account_id") or account["active"] or other is None:
                continue
            if account["state"] != "signed_in" or other["state"] != "ok":
                continue
            used = [_used(w) for w in other["windows"] if w["id"] in WHOLE]
            if used and all(u is not None and u < most for u in used):
                found.append((account, other))

        def soonest(taker: tuple[UsageAccount, UsagePlan]) -> tuple[bool, datetime]:
            reset = next((_reset(w) for w in taker[1]["windows"] if w["id"] == "week"), None)
            return reset is None, reset or now

        return sorted(found, key=soonest)

    def _switch(self, daemon: Daemon, now: datetime) -> UsageNotice | None:
        """Moves to another Claude account when the one in use is nearly used up; None when it stayed."""
        plan = self._plans.plan_for(daemon, "claude_code", now)
        if plan is None or plan["state"] != "ok":
            return None
        whole = [w for w in plan["windows"] if w["id"] in WHOLE]
        full = _reaching(whole, self._params.number("switch_at_pct"))
        if not full or self._switched_lately(now):
            return None
        for account, other in self._takers(daemon, plan, now):
            try:
                self._accounts.use(account["id"])
            except ApiError:  # signed out since it was read, say: the next one may still take over
                continue
            self._store.run(
                "INSERT INTO usage_notices(key, at) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET at = excluded.at",
                (LAST_SWITCH, clock.iso(now)),
            )
            worst = max(full, key=lambda w: w["used_pct"])
            return {
                "kind": "switched",
                "source": other["source"],
                "words": f"Your Claude {window_words(worst['id'])} ({self._label(plan)}) is "
                f"{pct(worst['used_pct'])} used, so Athena now uses another account: {account['label']}.",
            }
        return None

    def _switched_lately(self, now: datetime) -> bool:
        """So two accounts near their limits do not trade places every minute."""
        rows = self._store.query("SELECT at FROM usage_notices WHERE key = ?", (LAST_SWITCH,))
        last = clock.parse_iso(rows[0]["at"]) if rows else None
        # A time ahead of now is from before the computer's clock was set back: it blocks nothing.
        every = timedelta(minutes=self._params.number("switch_every_min"))
        return last is not None and timedelta(0) <= now - last < every

    def _label(self, plan: UsagePlan) -> str:
        """The account's name as the person wrote it, else the plan's."""
        named = {a["id"]: a["label"] for a in self._accounts.rows()}
        return named.get(plan.get("account_id", ""), plan["label"])

    def _subject(self, plan: UsagePlan, window: UsageWindow) -> str:
        """ "Your Claude week", with the account's name once there is more than one."""
        said = f"Your {PLAN_NAMES.get(plan['engine'], plan['label'])} {window_words(window['id'])}"
        if "account_id" in plan and len(self._accounts.rows()) > 1:
            said += f" ({self._label(plan)})"
        return said

    # --- notices ----------------------------------------------------------------------------------------

    def after_poll(
        self, daemon: Daemon, now: datetime | None = None, *, tell: bool = True
    ) -> list[UsageNotice]:
        """After a poll: switches account when it should, and answers the notices not yet given. With `tell`
        false (no window is listening) nothing is told and nothing marked as told: the next round tells."""
        now = now or clock.now()
        self._store.run(  # what was told of the trial is kept: a package used up stays so
            "DELETE FROM usage_notices WHERE at < ? AND key NOT LIKE 'trial%'", (clock.iso(now - TOLD_KEPT),)
        )
        switched = self._switch(daemon, now)
        if not tell or not self._params.on("notices"):
            # Nothing is marked as told, so turning them on, or opening a window, still tells.
            if switched is not None:
                daemon.events.publish({"type": "usage"})
            return []
        out = [switched] if switched is not None else []
        held = self._held_routines(daemon, now)
        for plan in self._plans.view(daemon, now):
            if plan["watched"] and plan["state"] == "ok":
                for window in plan["windows"]:
                    out += self._about_window(plan, window, held, now)
        for key in self._money.view(daemon, now):
            out += self._about_budget(key, held, now)
        return out + self._about_trial(daemon.trial.view(), now)

    def _about_window(
        self, plan: UsagePlan, window: UsageWindow, held: list[UsageHold], now: datetime
    ) -> list[UsageNotice]:
        used, reset = _used(window), _reset(window)
        if used is None:
            return []
        source, subject = plan["source"], self._subject(plan, window)
        yours = f"your{subject.removeprefix('Your')}"
        out: list[UsageNotice] = []

        def tell(kind: UsageNoticeKind, words: str) -> None:
            if self._first(kind, source, window["id"], reset, now):
                out.append({"kind": kind, "source": source, "words": words})

        if used >= self._params.number("hold_at_pct"):
            words = f"{subject} is {pct(used)} used."
            waits = _waits(held, source, reset, now)
            if waits:
                words += waits
            elif reset is not None:
                words += f" It starts again {at_words(reset, now)}."
            tell("plan_low", words)
        elif reset is not None and reset > now:
            out_at = clock.parse_iso(window["run_out_at"]) if "run_out_at" in window else None
            early = timedelta(hours=self._params.number("notify_early_h"))
            if (
                out_at is not None
                and reset - out_at >= early
                and not self._told("plan_low", source, window["id"], reset)  # it was told the graver thing
            ):
                tell(
                    "runs_out_early",
                    f"At this pace {yours} runs out {at_words(out_at, now)} (est.). "
                    f"It starts again {at_words(reset, now)}.",
                )
        # The whole week only: one model's own limit left unused loses the person nothing.
        unused = window.get("unused_pct")
        within = timedelta(hours=self._params.number("notify_unused_within_h"))
        if (
            window["id"] == "week"
            and unused is not None
            and unused >= self._params.number("notify_unused_pct")
            and reset is not None
            and timedelta(0) < reset - now <= within
        ):
            tell(
                "unused_near_reset",
                f"About {pct(unused)} of {yours} would go unused (est.). "
                f"It starts again {at_words(reset, now)}.",
            )
        return out

    def _about_budget(self, key: UsageKey, held: list[UsageHold], now: datetime) -> list[UsageNotice]:
        """From Athena's own figures. What the provider says is the whole organisation's, not this key's."""
        budget = key.get("budget_usd")
        if budget is None:
            return []
        source, spent = f"key:{key['provider']}", key["spent_usd"]
        name = PROVIDER_NAMES[key["provider"]]
        kind: UsageNoticeKind
        if spent >= budget:
            kind = "budget_reached"
            words = f"This month's {name} budget of ${budget:.2f} is reached (est.)."
            words += _waits(held, source, next_month(key["month"]), now)
        elif 100 * spent / budget >= self._params.number("notify_budget_pct"):
            kind = "budget_near"
            words = (
                f"{pct(100 * spent / budget)} of this month's {name} budget is spent: "
                f"${spent:.2f} of ${budget:.2f} (est.)."
            )
        else:
            return []
        if not self._first(kind, source, "month", next_month(key["month"]), now):
            return []
        return [{"kind": kind, "source": source, "words": words}]

    def _about_trial(self, view: TrialView, now: datetime) -> list[UsageNotice]:
        """That little is left, and that nothing is: once each for every package, and for every paid month."""
        ending = "until" in view and any(g["kind"] == "month" for g in view["grants"])
        month = view["until"][:10] if ending else ""
        used_up = view["state"] == "used_up"
        if not used_up and not view.get("low"):
            return []
        kind: UsageNoticeKind = "trial_used_up" if used_up else "trial_low"
        if not self._first(kind, TRIAL, month or "gift", None, now):
            return []
        if used_up:
            words = said("trial.told.month_used_up" if month else "trial.told.used_up")
        else:
            words = said("trial.told.low", usd=view.get("left_usd", 0.0))
        return [{"kind": kind, "source": TRIAL, "words": words.text, "words_code": words.code}]

    # --- told once ----------------------------------------------------------------------------------------

    def _told(self, kind: str, source: str, window: str, reset: datetime | None) -> bool:
        """Whether this was told for the window that ends at `reset`. The kept reset is compared by distance:
        rounding it would only move the edge where a wobble tells twice."""
        start = f"{kind}|{source}|{window}|"
        rows = self._store.query(
            "SELECT key FROM usage_notices WHERE substr(key, 1, ?) = ?", (len(start), start)
        )
        return any(same_window(clock.parse_iso(r["key"][len(start) :]), reset) for r in rows)

    def _first(self, kind: str, source: str, window: str, reset: datetime | None, now: datetime) -> bool:
        """Marks it as told; False when it was already."""
        if self._told(kind, source, window, reset):
            return False
        until = clock.iso(reset) if reset is not None else ""
        self._store.run(
            "INSERT OR IGNORE INTO usage_notices(key, at) VALUES (?, ?)",
            (f"{kind}|{source}|{window}|{until}", clock.iso(now)),
        )
        return True
