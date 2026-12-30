// What a daemon says of Athena renewing herself, in the contract's shape. For the tests; simulated.

import type { RenewalState, RenewalView } from "../../lib/contract";

export const ORIGIN = "https://example.test/athena.git";
export const off = (over: Partial<RenewalView> = {}): RenewalView => ({ state: "off", on: false, origin: ORIGIN, version: "4c5c5de", ...over });
export const at = (state: RenewalState, over: Partial<RenewalView> = {}): RenewalView => off({ state, on: true, looked: "2026-12-30T12:00:00Z", ...over });
export const NEWER: Partial<RenewalView> = { newer: "9f2e1ab", commits: 3, what: ["fix(night): one run", "feat: <b>bold</b>"] };
