// What stands around her in a test: ways to think, devices and friends, as the daemon tells them. Every moment is
// counted from Home's own (home/testing/homes.ts): a Sunday, 27 December 2026, twenty to eight in the evening.

import type { FriendItem, FriendsAnswer, UsageAcross, UsageOn, UsageWay, UsageWindow } from "../../../lib/contract";
import type { DevicesView, PeerView } from "../../../lib/fleet";
import { NOW } from "../../home/testing/homes";

const HOUR = 3_600_000;
/** So many hours after that moment; before it with a minus. */
export const inHours = (hours: number): string => new Date(NOW + hours * HOUR).toISOString();

export const HERE: UsageOn = { name: "Desk", online: true, in_use: false };
/** Another computer of theirs. */
export const there = (name = "Laptop", over: Partial<UsageOn> = {}): UsageOn => ({ name, online: true, in_use: false, peer_id: `dev_${name.toLowerCase()}`, said: inHours(-0.01), ...over });

/** A week that is 62 % used, three quarters gone, and starts again on Tuesday at four. */
export const week = (over: Partial<UsageWindow> = {}): UsageWindow => ({
  id: "week",
  label: "This week",
  state: "ok",
  read_at: inHours(-0.1),
  used_pct: 62,
  resets_at: new Date(2026, 11, 29, 16).toISOString(),
  length_s: 604_800,
  elapsed_pct: 74,
  pace: "on_pace",
  ...over,
});
export const session = (over: Partial<UsageWindow> = {}): UsageWindow => week({ id: "session", label: "This session", used_pct: 21, resets_at: inHours(2.5), length_s: 18_000, elapsed_pct: 50, ...over });

/** Claude Max on this computer, in use. */
export const plan = (over: Partial<UsageWay> = {}): UsageWay => ({
  id: "plan:claude_code:acc_default",
  kind: "plan",
  engine: "claude_code",
  provider: "anthropic",
  on: [{ ...HERE, in_use: true, model: "claude-opus-5-5" }],
  state: "ok",
  room: "ok",
  plan: "max",
  windows: [session(), week()],
  first: "week",
  ...over,
});
/** ChatGPT Plus; its week is 81 % used and ends on Monday night at this pace, two days early. */
export const gpt = (over: Partial<UsageWay> = {}): UsageWay =>
  plan({
    id: "plan:codex",
    engine: "codex",
    provider: "openai",
    plan: "plus",
    on: [there("Laptop", { in_use: true, model: "gpt-5.5-codex" }), HERE],
    room: "low",
    windows: [week({ used_pct: 81, elapsed_pct: 57, resets_at: new Date(2026, 11, 31, 9).toISOString(), run_out_at: new Date(2026, 11, 29, 9).toISOString(), pace: "ahead" })],
    ...over,
  });
export const key = (over: Partial<UsageWay> = {}, spent: Partial<NonNullable<UsageWay["spent"]>> = {}): UsageWay => ({
  id: "key:anthropic",
  kind: "key",
  engine: "claude_api",
  provider: "anthropic",
  on: [HERE],
  state: "ok",
  room: "ok",
  windows: [],
  spent: { month: "2026-12", spent_usd: 11.4, held_usd: 0, cost_estimated: true, budget_usd: 20, used_pct: 57, ...spent },
  ...over,
});
export const local = (over: Partial<UsageWay> = {}): UsageWay => ({
  id: "dev_studio/local",
  kind: "local",
  engine: "local",
  on: [there("Studio PC", { in_use: true, model: "qwen3-coder-30b" })],
  state: "ok",
  room: "ok",
  windows: [],
  ...over,
});

/** Five plans and five keys of Anthropic, and one of each other: as much as the panel has to hold. */
export const many = (): UsageWay[] => [
  ...["Studio", "Agency", "Personal", "Research", "Reserve"].map((name, i) =>
    plan({ id: `plan:claude_code:${i}`, name, plan: i < 2 ? "max" : "pro", on: [{ ...HERE, in_use: i === 0, ...(i === 0 ? { model: "claude-opus-5-5" } : {}) }], room: i === 3 ? "low" : "ok", windows: [session({ used_pct: 12 + i * 9 }), week({ used_pct: 91 - i * 13 })], first: i % 2 ? "session" : "week" }),
  ),
  gpt(),
  plan({ id: "plan:muse_code", engine: "muse_code", provider: "meta", plan: undefined, on: [HERE], windows: [week({ used_pct: 8 })], first: "week" }),
  ...["Shop", "Bakery", "Game", "Letters", "Tests"].map((name, i) => key({ id: `key:anthropic:${i}`, name, on: [{ ...HERE, in_use: i === 1 }] }, { spent_usd: 2.2 + i * 3.1, used_pct: 11 + i * 15 })),
  key({ id: "key:openai", engine: "openai_api", provider: "openai" }, { spent_usd: 3.8, budget_usd: undefined, used_pct: undefined }),
];

export const across = (ways: UsageWay[], silent: UsageOn[] = []): UsageAcross => ({ ways, silent });

export const pc = (name: string, over: Partial<PeerView> = {}): PeerView => ({
  peer_id: `dev_${name.toLowerCase()}`,
  name,
  kind: "pc",
  grants: ["chat"],
  created: inHours(-200),
  expires: null,
  last_seen: inHours(0),
  presence: "online",
  ...over,
});
export const phone = (name: string, over: Partial<PeerView> = {}): PeerView => pc(name, { kind: "phone", presence: null, last_seen: inHours(-0.01), ...over });
export const devices = (...peers: PeerView[]): DevicesView => ({
  ok: true,
  self: { device_id: "dev_desk", name: "Desk" },
  peers,
  pending: [],
  beacon: { on: false, url: null },
  overlay: { state: "absent" },
  listener: { up: false, address: null, port: 0, error: null },
  joining: [],
});

export const friend = (name: string, over: Partial<FriendItem> = {}): FriendItem => ({ fp: `fp_${name.toLowerCase()}`, name, state: "online", heard: inHours(-0.01), projects: [{ space_id: "spc_cafe", name: "Café on Linden Street" }], ...over });
export const friends = (...items: FriendItem[]): FriendsAnswer => ({ items, online: items.filter((f) => f.state === "online").length, every_s: 60 });
