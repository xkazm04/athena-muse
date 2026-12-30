// What a daemon says of one project on several computers, in the contract's shape. For the tests; simulated.

import type { AgentRun, BothKept, BothOffer, BothView } from "../../lib/contract";

export const HERE = "dev_here";
export const LAPTOP = { device: "dev_laptop", name: "Laptop" };
export const STUDIO = { device: "dev_studio", name: "Studio" };

export const alone = (over: Partial<BothView> = {}): BothView => ({ space_id: "spc_a", on: false, devices: [], others: [LAPTOP], here: HERE, kept: 0, ...over });
export const onBoth = (over: Partial<BothView> = {}): BothView =>
  alone({ on: true, devices: [{ ...LAPTOP, state: "in_step", heard: "2026-12-30T09:00:00Z" }], others: [], charge: HERE, charge_name: "Desk", ...over });

export const KEPT: BothKept = { id: "kept_1", what: "goal", title: "Keep the basket", text: "It survives a reload.", device_name: "Laptop", at: "2026-12-30T09:00:00Z" };

export const OFFER: BothOffer = {
  space_id: "spc_pof",
  device: LAPTOP.device,
  device_name: "Laptop",
  name: "Relay",
  brief: "A small shop",
  repo: "c0ffee",
  folder_name: "relay",
  digest: "d1",
  way: { autonomy: "approves", containment: "none", agents: ["claude_code"], checks: ["npm test", "npm run lint -- --max-warnings 0"], setup: ["npm ci"] },
};
export const FOUND = ["C:/code/relay", "C:/old/relay"];

export const RUN: AgentRun = {
  id: "run_there",
  goal: "goal_1",
  agent: "claude_code",
  sandboxed: false,
  branch: "athena/keep-the-basket-1",
  status: "running",
  started: "2026-12-29T10:00:00Z",
  checks: [],
};
