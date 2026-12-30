"""The free trial on this computer, built once by the daemon: taking an invitation, how the trial stands, and
who hears when that moves.

**Taking it.** `ask` opens a listener on this computer for ten minutes (`connectors/oauth.py`) and answers the
page to open. The page signs the person in and sends the browser back with a one-time code, which is worth
nothing without the secret this process kept. `code` takes a code typed by hand instead. Either way the pass
that comes is sealed with a key pair made for it alone. Nothing here chooses the engine: that is the person's
own step (ADR 0032).

**How it stands** is our service's figure and never a sum of ours. It is kept in one row (`KEY`) with the time
it was given, and read again after each answer that used it, at most once in `AGAIN_S`: many answers at once
are one look, and one more after the last of them. A look that fails keeps the figures and says why."""

from __future__ import annotations

import json
import logging
import threading
import time
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, cast

from athena import clock
from athena.clock import iso, parse_iso
from athena.codes import Said, english, said, sentence
from athena.connectors.oauth import FLOW_TTL_S, FlowManager, OAuthFlow
from athena.connectors.spec import AuthSpec
from athena.contracts import Phrase, TrialGrant, TrialState, TrialView
from athena.errors import ApiError
from athena.trial import address, costs, gateway, wire
from athena.trial.custody import Custody, NewKey, NoSeal

if TYPE_CHECKING:
    from athena.app import Daemon
    from athena.spend import Hold
    from athena.usage.params import Params

log = logging.getLogger(__name__)

#: The row that holds how the trial stands. No secret is in it: figures, days and a code.
KEY = "trial.standing"
#: The shortest time between two looks that follow answers.
AGAIN_S = 4.0
#: Our service turns what a call set aside into its cost as the answer ends: it is given a moment for that.
SETTLES_S = 1.0
#: Without an answer that used it, it is looked at this often: a paid month begins, or we ended it.
EVERY = timedelta(minutes=15)
CLIENT = "athena"
_FLOW = "trial"


def _refused(why: gateway.Refused) -> ApiError:
    return ApiError("bad_request" if why.word else "engine_unavailable", why.why)


class Trial:
    def __init__(self, daemon: Daemon, params: Params) -> None:
        self._daemon, self._params = daemon, params
        self._custody: Custody | None = None
        self._flows = FlowManager()
        self._lock = threading.RLock()
        self._looking = threading.Lock()
        self._timer: threading.Timer | None = None
        self._looked = float("-inf")  # the steady clock at the last look
        self._closed = False

    # --- the pass -----------------------------------------------------------------------------------------

    @property
    def custody(self) -> Custody:
        if self._custody is None:  # opening a daemon must not touch the seal
            self._custody = Custody(self._daemon.data_dir)
        return self._custody

    def _row(self) -> dict[str, Any]:
        try:
            row = json.loads(self._daemon.settings.get(KEY) or "{}")
        except ValueError:
            row = {}
        return row if isinstance(row, dict) else {}

    def _keep(self, row: dict[str, Any]) -> None:
        self._daemon.settings.set(KEY, json.dumps(row))

    def has_pass(self) -> bool:
        return address.offered() and self.custody.held() is not None

    # --- how it stands ------------------------------------------------------------------------------------

    def view(self) -> TrialView:
        out: TrialView = {
            "offered": address.offered(),
            "state": "none",
            "in_use": False,
            "plan_offered": False,
            "grants": [],
        }
        if not out["offered"]:
            return out
        row, flow = self._row(), self._flows.for_connector(_FLOW)
        out["in_use"] = "athena_trial" in self._daemon.usage.acting.runs(self._daemon)
        out["plan_offered"] = row.get("plan_offered") is True
        asking = flow is not None and flow.phase in ("awaiting_consent", "exchanging")
        if flow is not None and asking:
            began = clock.now() - timedelta(seconds=time.monotonic() - flow.started)
            out["asking"] = {"url": flow.authorize_url, "until": iso(began + timedelta(seconds=flow.ttl_s))}
        held = self.custody.held() is not None
        why: Phrase | None = row.get("why")
        if held and "read" in row:
            grants = cast("list[TrialGrant]", row["grants"])
            out |= {
                "state": self._now(row),
                "grants": grants,
                "granted_usd": round(sum(g["granted_usd"] for g in grants), 6),
                "spent_usd": round(sum(g["spent_usd"] for g in grants), 6),
                "left_usd": row["left_usd"],
                "read": row["read"],
            }
            if out["state"] == "used_up" and row["state"] != "used_up":
                why = said("trial.time_over").code
            if self._low(out):
                out["low"] = True
            if (until := next((g["until"] for g in grants if "until" in g), None)) is not None:
                out["until"] = until
            if "plan" in row:
                out["plan"] = row["plan"]
        elif asking:
            out["state"] = "asking"
        elif self.custody.locked():
            why = said("trial.locked").code
        if flow is not None and flow.phase == "failed":
            why = _why_not(flow).code
        if why is not None and not asking:
            out["reason"], out["reason_code"] = english(why), why
        costs.add(self._daemon.store, out)
        return out

    def _now(self, row: dict[str, Any]) -> TrialState:
        """The state kept, and that a grant's time ran out since."""
        state: TrialState = row["state"]
        ends = [g.get("until") for g in row["grants"]]
        if state == "active" and ends and all(e is not None and _past(e) for e in ends):
            return "used_up"
        return state

    def _low(self, view: TrialView) -> bool:
        granted, left = view.get("granted_usd", 0.0), view.get("left_usd", 0.0)
        share = self._params.number("trial_low_pct") / 100
        return view["state"] in ("active", "unreachable") and granted > 0 and left <= granted * share

    def _stand(self, new: wire.Standing) -> None:
        """What our service says now is kept, and told when it is another."""
        before = self._row()
        grants = list(new.grants)
        spent = sum(g["spent_usd"] for g in grants)
        why: Said | None = None
        if new.stopped:
            state, why = "stopped", said("trial.refused.stopped")
        elif new.paused:
            state, why = "paused", said("trial.refused.paused")
        # nothing left only because calls still run is not the end: what they set aside comes back
        elif new.left_usd <= 0 and spent >= sum(g["granted_usd"] for g in grants):
            state = "used_up"
            over = not grants and any(_past(g.get("until", "")) for g in before.get("grants", []))
            why = said("trial.time_over" if over else "trial.refused.used_up")
        else:
            state = "active"
        row: dict[str, Any] = {
            "state": state,
            "left_usd": new.left_usd,
            # a grant that is over is told no more by the service: what it was stays on the page
            "grants": _in_play(grants) or before.get("grants", []),
            "plan_offered": new.plan_offered,
            "read": clock.now_iso(),
        }
        if new.plan is not None:
            row["plan"] = new.plan
        if why is not None:
            row["why"] = why.code
        self._change(before, row)

    def _change(self, before: dict[str, Any], row: dict[str, Any]) -> None:
        self._keep(row)
        if {**before, "read": ""} != {**row, "read": ""}:
            self._tell()

    def _tell(self) -> None:
        self._daemon.events.publish({"type": "trial"})

    def _fault(self, e: gateway.Refused) -> None:
        """A look that brought no figures: the last ones stay, and why stands beside them."""
        before = self._row()
        if e.word == "pass_unknown":  # it is another computer's now: a pass that opens nothing is not kept
            self.custody.drop()
            self._change(before, {"why": e.why.code})
            self._engine_moved()
            return
        if "read" not in before:
            return
        by_word: dict[str, TrialState] = {"stopped": "stopped", "paused": "paused", "used_up": "used_up"}
        if e.word not in by_word and before["state"] in ("stopped", "used_up"):
            return  # what has ended has ended, whether or not our service answers now
        state = by_word.get(e.word, "unreachable")
        self._change(before, {**before, "state": state, "why": e.why.code})

    def look(self) -> None:
        """Asks our service what is left, now. Blocking; a failure is kept, never raised."""
        with self._looking:
            held = self.custody.held() if address.offered() and not self._closed else None
            if held is None or self._daemon.settings.local_only():
                return
            self._looked = time.monotonic()
            try:
                standing = gateway.standing(held)
            except gateway.Refused as e:
                with self._lock:
                    self._fault(e)
            else:
                with self._lock:
                    if self.custody.held() is not None:  # given back meanwhile: it says nothing more
                        self._stand(standing)

    def poll(self, *, force: bool = False) -> None:
        """The usage round's look: when the person asks, and now and then."""
        if not address.offered():
            return
        read = parse_iso(str(self._row().get("read", "")))
        if force or read is None or not timedelta(0) <= clock.now() - read < EVERY:
            self.look()

    # --- after an answer ----------------------------------------------------------------------------------

    def after(self, hold: Hold) -> None:
        """A call ended (`Spend`): one on the trial moved what is left. A refusal says how it stands."""
        if hold.engine != "athena_trial":
            return
        coded = sentence(hold.error) if hold.error else None
        word = coded["code"].removeprefix("trial.refused.") if coded is not None else ""
        if word in ("used_up", "stopped", "paused"):
            with self._lock:
                self._fault(gateway.Refused(said(f"trial.refused.{word}"), word))
        self._soon()

    def _soon(self) -> None:
        with self._lock:
            if self._timer is not None or self._closed:
                return  # one look follows for all that ended meanwhile
            wait = max(SETTLES_S, self._looked + AGAIN_S - time.monotonic())
            self._timer = threading.Timer(wait, self._due)
            self._timer.daemon = True
            self._timer.start()

    def _due(self) -> None:
        with self._lock:
            self._timer = None
            if self._closed:
                return
        try:
            self.look()
        except Exception as e:  # the folder closed under it, say: the next look tells
            log.warning("what is left of the trial was not read (%s)", type(e).__name__)

    def close(self) -> None:
        """Nothing is asked of our service from now on, and no browser is waited for."""
        with self._lock:
            self._closed = True
            if self._timer is not None:
                self._timer.cancel()
        self._flows.cancel_all()

    # --- taking an invitation -----------------------------------------------------------------------------

    def _may(self) -> None:
        if not address.offered():
            raise ApiError("unknown_ref", said("trial.not_offered"))

    def _may_take(self) -> None:
        self._may()
        if self._daemon.settings.local_only():
            raise ApiError("engine_unavailable", said("trial.local_only"))
        if not self.custody.can_keep:
            raise ApiError("engine_unavailable", said("trial.no_seal"))

    def ask(self) -> TrialView:
        """Listens for the browser, and answers the page to open in it. A newer ask takes its place."""
        self._may_take()
        page = address.page()
        if not page:
            raise ApiError("engine_unavailable", said("trial.no_page"))
        auth = AuthSpec(type="oauth", authorize_url=page)
        flow = OAuthFlow(_FLOW, auth, client_id=CLIENT, on_code=self._came, ttl_s=FLOW_TTL_S)
        self._flows.add(flow)
        self._tell()
        return self.view()

    def unask(self) -> TrialView:
        self._may()
        self._flows.forget(_FLOW, "stopped")
        self._tell()
        return self.view()

    def _came(self, flow: OAuthFlow, code: str) -> str:
        """The browser came back with a code. Runs on the listener's own thread."""
        try:
            self._redeem(wire.code_of(code) or code, flow.verifier, flow)
        finally:
            threading.Timer(0.05, self._tell).start()  # a moment later, when the flow says how it ended
        return ""

    def code(self, typed: object) -> TrialView:
        """A code typed by hand."""
        self._may_take()
        code = wire.code_of(typed)
        if code is None:
            raise ApiError("bad_request", said("trial.code_form"))
        try:
            self._redeem(code, "", None)
        except gateway.Refused as e:
            raise _refused(e) from e
        self._flows.forget(_FLOW, "stopped")  # the browser's answer is not waited for any more
        return self.view()

    def _redeem(self, code: str, verifier: str, flow: OAuthFlow | None) -> None:
        key = NewKey()
        pass_, standing = gateway.redeem(code, verifier, key)
        if flow is not None and not flow.claim():
            raise gateway.Refused(said("trial.unfinished"))
        with self._lock:
            try:
                self.custody.keep(pass_, key)
            except NoSeal as e:
                raise gateway.Refused(said("trial.no_seal")) from e
            self._looked = time.monotonic()
            self._stand(standing)
        self._engine_moved()

    def _engine_moved(self) -> None:
        """Whether the engine can run is another thing now, so the windows' lamps hear it."""
        from athena import engine as engine_mod
        from athena.keys import KeyStore

        try:
            status = engine_mod.daemon_status(self._daemon, KeyStore(self._daemon.data_dir))
        except engine_mod.EngineError:
            return
        self._daemon.events.publish({"type": "engine", "status": status})

    # --- the ways on --------------------------------------------------------------------------------------

    def plan(self) -> tuple[str, bool]:
        self._may()
        held = self.custody.held()
        if held is None:
            raise ApiError("bad_request", said("trial.no_pass"))
        try:
            return gateway.plan_page(held)
        except gateway.Refused as e:
            raise _refused(e) from e

    def give_back(self) -> TrialView:
        """The pass goes, here and at our service. When that cannot be told it goes here all the same: without
        its key pair it is worth nothing. The balance stays with the account. The engine that was chosen stays
        chosen and says what it lacks (ADR 0032)."""
        self._may()
        held = self.custody.held()
        self._flows.forget(_FLOW, "stopped")
        if held is not None:
            try:
                gateway.give_back(held)
            except gateway.Refused as e:
                log.info("our service was not told that the trial was given back: %s", e.why.code["code"])
        with self._lock:
            self.custody.drop()
            self._keep({})
        self._tell()
        self._engine_moved()
        return self.view()


def _in_play(grants: list[TrialGrant]) -> list[TrialGrant]:
    """What is counted together: the grants that still have something. A package used up before a month was
    paid would else be a third of that month gone, with the package's last day; when nothing has anything
    left, it is the last one that ended."""
    return [g for g in grants if g["spent_usd"] < g["granted_usd"]] or grants[-1:]


def _past(until: str) -> bool:
    when: datetime | None = parse_iso(until)
    return when is not None and when <= clock.now()


def _why_not(flow: OAuthFlow) -> Said:
    """Why the browser's way did not end with a pass."""
    if isinstance(flow.error, gateway.Refused):
        return flow.error.why
    if "access_denied" in flow.detail:
        return said("trial.denied")
    if "not answered in time" in flow.detail:
        return said("trial.late")
    return said("trial.unfinished")
