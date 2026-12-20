// Relay: release readiness, the one mocked use case of the Lumen preview. Fictional team, tracker,
// CI and beta records (docs/concepts/next-gen-ui). Simulated: nothing here reads a real project.

export type StreamId = "platform" | "identity" | "sync" | "storage" | "desktop" | "mobile" | "observability" | "rollout";
export type LeverId = "descope" | "lend" | "mobileBeta" | "canary" | "freeze";
export type Levers = Partial<Record<LeverId, boolean>>;

export interface Stream {
  id: StreamId;
  name: string;
  owner: string;
  done: number;
  /** Story points left. */
  remaining: number;
  /** The part that cannot start until every dependency is done. */
  gated: number;
  deps: StreamId[];
  /** Points finished per week over the last eight weeks (tracker export, fictional). */
  history: number[];
  gate: string;
  note: string;
  open?: { code: string; title: string; points: number; worker?: boolean }[];
}

export const TODAY = new Date(2027, 1, 24, 12); // Wed 24 Feb 2027, the capture date
export const TARGET = new Date(2027, 2, 18, 12); // Thu 18 Mar 2027

export const STREAMS: Stream[] = [
  { id: "platform", name: "Platform", owner: "I. Hart", done: 31, remaining: 0, gated: 0, deps: [], history: [6, 5, 7, 6, 5, 6, 4, 5],
    gate: "Reproducible builds", note: "Signed artifacts match across two clean builds." },
  { id: "identity", name: "Identity", owner: "S. Ito", done: 26, remaining: 0, gated: 0, deps: ["platform"], history: [5, 4, 6, 5, 6, 5, 5, 4],
    gate: "Session controls", note: "Expired tokens rejected in all 120 replay cases." },
  { id: "sync", name: "Sync engine", owner: "M. Cole", done: 30, remaining: 10, gated: 0, deps: ["identity"], history: [9, 6, 10, 4, 8, 9, 3, 7],
    gate: "Conflict recovery", note: "2 of 120 offline merges lost the newer edit, both after a reconnect during replay.",
    open: [
      { code: "R-428", title: "Replay interrupted merges", points: 3, worker: true },
      { code: "R-431", title: "Resolve duplicate writes", points: 2 },
      { code: "R-433", title: "Conflict UI contract", points: 3 },
      { code: "R-436", title: "Merge fixtures at scale", points: 2 },
    ] },
  { id: "storage", name: "Storage", owner: "L. Diaz", done: 22, remaining: 6, gated: 0, deps: ["platform"], history: [6, 7, 4, 8, 6, 7, 5, 5],
    gate: "Restore drill", note: "The 42 GB restore took 37 minutes. The launch objective is 30." },
  { id: "desktop", name: "Desktop", owner: "A. Rao", done: 29, remaining: 7, gated: 3, deps: ["sync"], history: [7, 8, 6, 9, 7, 5, 8, 6],
    gate: "Offline edits", note: "Automatic retries stay off until conflict recovery passes." },
  { id: "mobile", name: "Mobile", owner: "J. Park", done: 21, remaining: 9, gated: 4, deps: ["sync"], history: [6, 5, 7, 4, 6, 7, 4, 6],
    gate: "Device handoff", note: "Handoff needs a clean outbox after the laptop returns online." },
  { id: "observability", name: "Observability", owner: "N. Bell", done: 20, remaining: 4, gated: 2, deps: ["storage"], history: [4, 5, 3, 6, 4, 5, 4, 3],
    gate: "Paging rehearsal", note: "A simulated outage reached the secondary responder after 11 minutes. Goal: under 5." },
  { id: "rollout", name: "Rollout", owner: "E. Fox", done: 7, remaining: 5, gated: 3, deps: ["desktop", "mobile", "observability"], history: [5, 6, 6, 4, 5, 6, 4, 5],
    gate: "Go-live review", note: "Needs desktop, mobile and alerting sign-off before the first canary." },
];
export const STREAM = Object.fromEntries(STREAMS.map((s) => [s.id, s])) as Record<StreamId, Stream>;

interface Model {
  streams: Record<StreamId, { remaining: number; gated: number; boost: [number, number] | null }>;
  creep: number;
}

export interface Lever {
  id: LeverId;
  label: string;
  short: string;
  owner: string;
  cost: string;
  apply: (m: Model) => void;
}

export const LEVERS: Lever[] = [
  { id: "descope", label: "Move conflict-resolution UI to 1.1", short: "Descope conflict UI", owner: "A. Rao",
    cost: "Until 1.1, a conflict shows a plain “keep both copies” prompt.",
    apply: (m) => { m.streams.sync.remaining -= 3; m.streams.desktop.remaining -= 3; m.streams.desktop.gated -= 2; } },
  { id: "lend", label: "Lend L. Diaz to Sync for two weeks", short: "Lend Diaz to Sync", owner: "L. Diaz",
    cost: "The restore drill reaches its 30-minute objective about a week later.",
    apply: (m) => { m.streams.sync.boost = [1.4, 10]; m.streams.storage.boost = [0.55, 10]; } },
  { id: "mobileBeta", label: "Ship mobile as a read-only beta", short: "Mobile read-only beta", owner: "J. Park",
    cost: "Approvals from the phone arrive in 1.1.",
    apply: (m) => { m.streams.mobile.remaining -= 4; m.streams.mobile.gated -= 2; } },
  { id: "canary", label: "Start a 5% canary on 11 March", short: "Canary on 11 Mar", owner: "E. Fox",
    cost: "Someone from support is on call the weekend of 13 March.",
    apply: (m) => { m.streams.rollout.remaining -= 1; m.streams.rollout.gated -= 1; } },
  { id: "freeze", label: "Freeze new scope until release", short: "Freeze scope", owner: "You",
    cost: "Three requests wait, including Mara’s CSV export.",
    apply: (m) => { m.creep = 0.08; } },
];

/** Mulberry32: a seeded generator, so a selection of levers always gives the same runs. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addWorkdays(date: Date, n: number): Date {
  const d = new Date(date);
  let left = Math.round(n);
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() % 6 !== 0) left--;
  }
  return d;
}

export function workdays(a: Date, b: Date): number {
  let n = 0;
  const d = new Date(a);
  while (d < b) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() % 6 !== 0) n++;
  }
  return n;
}

export interface Forecast {
  trials: number;
  /** Working days from today to the target. */
  targetDay: number;
  /** Share of runs that ship by the target. */
  p: number;
  p10: number;
  p50: number;
  p85: number;
  p95: number;
  /** Runs per ship day (working days from today). */
  hist: Record<number, number>;
  /** Share of runs in which each stream is on the chain that sets the date. */
  criticality: Record<StreamId, number>;
  streamMedian: Record<StreamId, number>;
}

const IDS = STREAMS.map((s) => s.id);

/**
 * Monte Carlo over working days. Each day every unblocked stream burns a sample of its own weekly
 * throughput / 5; new scope appears with probability `creep` per stream per week.
 */
export function simulate(on: Levers = {}, { trials = 2000, seed = 7 } = {}): Forecast {
  const r = rng(seed);
  const m: Model = { streams: {} as Model["streams"], creep: 0.3 };
  for (const s of STREAMS) m.streams[s.id] = { remaining: s.remaining, gated: s.gated, boost: null };
  for (const l of LEVERS) if (on[l.id]) l.apply(m);

  const finish = Object.fromEntries(IDS.map((id) => [id, new Int16Array(trials)])) as Record<StreamId, Int16Array>;
  const ship = new Int16Array(trials);
  const critical = Object.fromEntries(IDS.map((id) => [id, 0])) as Record<StreamId, number>;

  for (let t = 0; t < trials; t++) {
    const left = {} as Record<StreamId, number>;
    const fin: Partial<Record<StreamId, number>> = {};
    for (const id of IDS) {
      left[id] = Math.max(0, m.streams[id].remaining);
      if (left[id] <= 0) fin[id] = 0;
    }
    let day = 0;
    while (Object.keys(fin).length < IDS.length && day < 120) {
      day++;
      for (const s of STREAMS) {
        const id = s.id;
        if (fin[id] !== undefined) continue;
        const depsDone = s.deps.every((d) => fin[d] !== undefined && fin[d]! < day);
        const free = left[id] - Math.max(0, m.streams[id].gated);
        if (!depsDone && free <= 0) continue;
        let rate = s.history[Math.floor(r() * s.history.length)]! / 5;
        const b = m.streams[id].boost;
        if (b && day <= b[1]) rate *= b[0];
        let burn = rate * (0.75 + r() * 0.5);
        if (!depsDone) burn = Math.min(burn, free);
        left[id] -= burn;
        if (day % 5 === 0 && r() < m.creep) left[id] += 1 + Math.floor(r() * 3);
        if (left[id] <= 0.001) fin[id] = day;
      }
    }
    for (const id of IDS) finish[id][t] = fin[id] ?? 120;
    ship[t] = finish.rollout[t]! + 1; // the go-live review the day after rollout work completes
    // Walk back the chain of latest dependencies to credit the critical path.
    let cur: StreamId | null = "rollout";
    while (cur) {
      critical[cur]++;
      const deps: StreamId[] = STREAM[cur].deps.filter((d) => finish[d][t]! > 0);
      if (!deps.length) break;
      cur = deps.reduce((a, b) => (finish[a][t]! >= finish[b][t]! ? a : b));
    }
  }

  const sorted = [...ship].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(trials - 1, Math.floor(p * (trials - 1)))]!;
  const targetDay = workdays(TODAY, TARGET);
  const hits = sorted.filter((d) => d <= targetDay).length;
  const hist: Record<number, number> = {};
  for (const d of ship) hist[d] = (hist[d] ?? 0) + 1;
  const streamMedian = Object.fromEntries(
    IDS.map((id) => [id, [...finish[id]].sort((a, b) => a - b)[Math.floor(trials / 2)]!]),
  ) as Record<StreamId, number>;
  return {
    trials, targetDay, p: hits / trials, p10: q(0.1), p50: q(0.5), p85: q(0.85), p95: q(0.95), hist,
    criticality: Object.fromEntries(IDS.map((id) => [id, critical[id] / trials])) as Record<StreamId, number>,
    streamMedian,
  };
}

const keyOf = (on: Levers) => LEVERS.filter((l) => on[l.id]).map((l) => l.id).join("+");
const forecasts = new Map<string, Forecast>();

/** The full forecast for a selection of levers. The seed is fixed, so a selection is computed once. */
export function forecastFor(on: Levers): Forecast {
  const k = keyOf(on);
  let f = forecasts.get(k);
  if (!f) forecasts.set(k, (f = simulate(on)));
  return f;
}

/** The change in chance from switching one lever, on top of the current selection, on the same runs. */
export function impacts(on: Levers): Record<LeverId, number> {
  const base = forecastFor(on).p;
  return Object.fromEntries(
    LEVERS.map((l) => [l.id, on[l.id] ? base - forecastFor({ ...on, [l.id]: false }).p : forecastFor({ ...on, [l.id]: true }).p - base]),
  ) as Record<LeverId, number>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtDay = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
/** The calendar date a ship day (working days from today) falls on. */
export const dayOf = (n: number) => fmtDay(addWorkdays(TODAY, n));

export interface Signal {
  id: "flaky" | "crash" | "p1" | "restore" | "paging";
  label: string;
  source: string;
  unit: string;
  now: number;
  target: number;
  better: "lower" | "higher";
  series: number[];
  detail: string;
  /** The stream this signal is evidence about. */
  stream: StreamId;
}

export const SIGNALS: Signal[] = [
  { id: "flaky", label: "Flaky test rate", source: "CI", unit: "%", now: 3.1, target: 1.5, better: "lower", stream: "sync",
    series: [1.2, 1.1, 1.4, 1.3, 1.6, 1.9, 2.0, 2.2, 2.1, 2.6, 2.8, 2.7, 3.0, 3.1], detail: "sync::replay_interrupted_merge failed 14 of 120 runs" },
  { id: "crash", label: "Crash-free sessions", source: "Beta, 412 people", unit: "%", now: 99.31, target: 99.5, better: "higher", stream: "sync",
    series: [99.62, 99.58, 99.55, 99.6, 99.41, 99.38, 99.35, 99.4, 99.29, 99.33, 99.3, 99.27, 99.31, 99.31], detail: "61% of crashes start in the reconnect handler" },
  { id: "p1", label: "Open P1 bugs", source: "Tracker", unit: "", now: 7, target: 0, better: "lower", stream: "desktop",
    series: [12, 12, 11, 13, 12, 10, 10, 9, 9, 8, 9, 8, 7, 7], detail: "2 have no owner" },
  { id: "restore", label: "Restore drill", source: "Runbook", unit: " min", now: 37, target: 30, better: "lower", stream: "storage",
    series: [52, 52, 48, 48, 44, 44, 44, 41, 41, 41, 39, 39, 37, 37], detail: "42 GB archive on a clean host" },
  { id: "paging", label: "Time to second responder", source: "Paging rehearsal", unit: " min", now: 11, target: 5, better: "lower", stream: "observability",
    series: [18, 18, 18, 16, 16, 14, 14, 14, 13, 13, 12, 12, 11, 11], detail: "Escalation waits on a manual acknowledgment" },
];

export const SOURCES = [
  { id: "tracker", label: "Tracker", meta: "214 issues · 8 streams" },
  { id: "ci", label: "CI", meta: "1,682 runs · 14 days" },
  { id: "beta", label: "Beta telemetry", meta: "412 people" },
  { id: "runbooks", label: "Runbooks", meta: "6 drills" },
  { id: "mail", label: "Mail", meta: "Studio · 1 thread" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

export const MAIL = { from: "Mara Okafor", org: "Lumio (client)", received: "09:12" };

/** The twin may acknowledge and propose. Only the owner can promise a date. */
export function draftReply(f: Forecast): string {
  if (f.p >= 0.8) return "Hi Mara, we’re on track for 18 March. I’ll confirm in writing on Friday 5 March, once the sync recovery tests pass. Book the press slot for the 18th. — Kai";
  if (f.p >= 0.5)
    return `Hi Mara, 18 March is our target and it looks achievable, but one piece of sync work is still being tested. I’ll confirm on Friday 5 March. If the press slot has to be booked before then, ${dayOf(f.p85)} is the date I can stand behind. — Kai`;
  return `Hi Mara, thanks for checking. 18 March is at risk: our sync work needs more testing. The most likely launch is around ${dayOf(f.p50)}, and ${dayOf(f.p85)} is a date I can stand behind. I’ll confirm on Friday 5 March. — Kai`;
}

export const pct = (p: number) => `${Math.round(p * 100)}%`;
export const pp = (d: number) => `${d >= 0 ? "+" : "−"}${Math.abs(Math.round(d * 100))} pp`;
export const int = (n: number) => Math.round(n).toLocaleString("en-US");
