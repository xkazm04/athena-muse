// How a free trial stands in a test, as the daemon tells it.

import type { TrialView, UsageWay } from "../../../lib/contract";
import { HERE, inHours } from "../../around/testing/around";

export const NO_SERVICE: TrialView = { offered: false, state: "none", in_use: false, plan_offered: false, grants: [] };
export const NONE: TrialView = { ...NO_SERVICE, offered: true };
/** $3.20 of $5 is left, until 23 days from now. */
export const trialOf = (over: Partial<TrialView> = {}): TrialView => ({
  ...NONE,
  state: "active",
  in_use: true,
  granted_usd: 5,
  spent_usd: 1.8,
  left_usd: 3.2,
  until: inHours(23 * 24),
  grants: [{ kind: "gift", granted_usd: 5, spent_usd: 1.8, until: inHours(23 * 24) }],
  read: inHours(-0.1),
  ...over,
});
export const USED_UP = trialOf({ state: "used_up", spent_usd: 5, left_usd: 0, reason: "Your free trial is used up.", reason_code: { code: "trial.refused.used_up", values: {} } });

/** The same as one of the ways she can think. */
export const trialWay = (over: Partial<UsageWay> = {}, trial: Partial<NonNullable<UsageWay["trial"]>> = {}): UsageWay => ({
  id: "trial",
  kind: "trial",
  engine: "athena_trial",
  on: [{ ...HERE, in_use: true, model: "claude-sonnet-5-6" }],
  state: "ok",
  room: "ok",
  windows: [],
  trial: { kind: "gift", state: "active", granted_usd: 5, left_usd: 3.2, until: inHours(23 * 24), ...trial },
  ...over,
});
