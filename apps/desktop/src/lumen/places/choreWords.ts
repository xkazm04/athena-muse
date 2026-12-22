// The chore library's words, order and rules (ADR 0005), for the chores place. Pure: the rows, the detail
// and the tests read from here, so the rules ("a rehearsed chore is never green") live in one place.

import type { BenchWord, ChoreSummary, EngineId, FeaturedStatus, SenseName } from "../../lib/contract";
import { dollarsOf, numberFormat } from "../locale/format";
import { t, type MessageKey } from "../locale/t";

/** The library's areas, in `playbooks/taxonomy.json`'s order (a test holds the two equal). */
export const AREAS = ["health", "freight", "commerce", "employment", "consumer", "benefits", "housing", "public", "construction", "family"] as const;
export type Area = (typeof AREAS)[number];
export const areaWord = (id: string): string => ((AREAS as readonly string[]).includes(id) ? t(`places.area.${id as Area}`) : id);

/** The jobs a chore does, in `playbooks/taxonomy.json`'s order. */
export const JOBS = ["recover", "claim", "contest", "comply"] as const;
export type Job = (typeof JOBS)[number];
export const jobWord = (id: string): string => ((JOBS as readonly string[]).includes(id) ? t(`places.job.${id as Job}`) : id);

export const SENSE: Record<SenseName, MessageKey> = {
  paper: "places.sense.paper",
  call: "places.sense.call",
  walk: "places.sense.walk",
  circle: "places.sense.circle",
};

/** Featured status in words. Good (green) means proven on Meta and nothing else. */
export const STATUS: Record<FeaturedStatus, { word: MessageKey; tone: "good" | "info" | "bad" | "quiet" }> = {
  proven: { word: "places.chore.proven", tone: "good" },
  rehearsed: { word: "places.chore.rehearsed", tone: "info" },
  failing: { word: "places.chore.failing", tone: "bad" },
  unproven: { word: "places.chore.unproven", tone: "quiet" },
};

/** The bench verdict. Never green: a verdict reached on fixtures or a development engine must not read as proven. */
export const VERDICT: Record<BenchWord, { word: MessageKey; tone: "info" | "warn" }> = {
  exceeds: { word: "places.bench.exceeds", tone: "info" },
  meets: { word: "places.bench.meets", tone: "info" },
  short: { word: "places.bench.short", tone: "warn" },
};

export const ENGINE: Record<EngineId, MessageKey> = {
  muse: "places.engine.muse",
  muse_code: "places.engine.muse_code",
  claude_code: "places.engine.claude_code",
  codex: "places.engine.codex",
  claude_api: "places.engine.claude_api",
  openai_api: "places.engine.openai_api",
  local: "places.engine.local",
  scripted: "places.engine.scripted",
};

/** A proof's pass mark: green only when the chore is proven on Meta, so fixtures never look proven. */
export function passTone(passed: boolean, featured: FeaturedStatus): "good" | "info" | "bad" {
  if (!passed) return "bad";
  return featured === "proven" ? "good" : "info";
}

const RANK: Record<FeaturedStatus, number> = { proven: 0, rehearsed: 1, failing: 2, unproven: 3 };
const byTitle = (a: ChoreSummary, b: ChoreSummary) => a.title.localeCompare(b.title);

/** Featured chores (non-empty `senses`) ordered proven, rehearsed, failing, unproven, then title; the rest by title. */
export function arrange(chores: readonly ChoreSummary[]): ChoreSummary[] {
  const featured = chores.filter((c) => c.senses.length > 0).sort((a, b) => RANK[a.featured] - RANK[b.featured] || byTitle(a, b));
  const others = chores.filter((c) => c.senses.length === 0).sort(byTitle);
  return [...featured, ...others];
}

/** How many chores stand at each status. */
export function tally(chores: readonly ChoreSummary[]): Record<FeaturedStatus, number> {
  const out: Record<FeaturedStatus, number> = { proven: 0, rehearsed: 0, failing: 0, unproven: 0 };
  for (const c of chores) out[c.featured] += 1;
  return out;
}

/** Dollars as the bench measured them on invented cases: "$10,400", "$1,234.50". */
export function dollars(n: number): string {
  const cents = Number.isInteger(n) ? 0 : 2;
  return dollarsOf(`$${numberFormat({ minimumFractionDigits: cents, maximumFractionDigits: cents }).format(n)}`);
}

/** The command that rehearses a chore on its bench. */
export const benchCommand = (id: string) => `python -m athena.bench ${id}`;
