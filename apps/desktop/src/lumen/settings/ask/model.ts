// What Settings is drawn from (ADR 0197): every single thing that can be changed, in six groups, with how it stands.
// The items (settings/items.ts) and the daemon's catalogue of limits (`usage/params.py`) are one list here, so what is
// found and what a group holds are the same things. Data only; the controls themselves are made in controls.tsx.

import type { ReactNode } from "react";
import type { UsageSetting } from "../../../lib/contract";
import type { Item, Standing } from "../types";

/** The groups, in the order a person comes to them. */
export const GROUPS = ["mind", "manner", "reach", "work", "look", "keeps"] as const;
export type Group = (typeof GROUPS)[number];

/** What stands together inside a group. The items' own parts come first (`own`), then the catalogue by topic. */
export const TOPICS = {
  mind: ["own", "plans", "budgets", "forecast", "others", "answers"],
  manner: ["own", "first", "tells", "asks"],
  reach: ["own", "web", "folder"],
  work: ["portfolio", "night", "several", "runs", "swarms", "schedules", "pages", "pictures", "lab", "roadmap", "new"],
  look: ["own"],
  keeps: ["own", "memory", "version"],
} as const satisfies Record<Group, readonly string[]>;
export type Topic = (typeof TOPICS)[Group][number];

/** Where an item belongs. An item added to ITEMS does not compile until it has a place here. */
export const GROUP_OF: Record<Item, Group> = {
  engine: "mind",
  spend: "mind",
  costs: "mind",
  who: "mind",
  manner: "manner",
  voice: "manner",
  accounts: "reach",
  links: "reach",
  people: "reach",
  lab: "work",
  look: "look",
  data: "keeps",
  version: "keeps",
};

/** Items that have a page of their own now: Settings leads there and repeats nothing of it. */
export const MOVED = { spend: "monitoring", costs: "monitoring" } as const satisfies Partial<Record<Item, string>>;
export const isMoved = (id: string): id is keyof typeof MOVED => id in MOVED;

const PLACED: { [G in Group]?: { [T in (typeof TOPICS)[G][number]]?: readonly string[] } } = {
  mind: {
    plans: ["hold_at_pct", "limit_stop_pct", "limit_near", "auto_switch", "switch_at_pct", "switch_every_min", "watch.claude_code", "watch.codex"],
    budgets: ["budget_usd.anthropic", "budget_usd.openai", "budget_usd.meta"],
    forecast: ["pace_band_pct", "pace_after_pct", "pace_recent_h", "forecast_after_days", "poll_min", "stale_rounds", "cost_min"],
    others: ["consult_seats", "consult_wait_s"],
    answers: ["answer_max_s", "memory_frame_chars", "reply_threads", "reply_talk_waits", "reply_parts_at_once", "reply_outline_model", "reply_build_model", "reply_repeat_share"],
  },
  manner: {
    first: ["partner_nudges_a_day", "partner_nudge_gap_minutes", "partner_quiet_from", "partner_quiet_to", "partner_silent_days", "partner_waiting_hours", "partner_balance_hours"],
    tells: ["notify_finds", "notices", "notify_budget_pct", "trial_low_pct", "notify_early_h", "notify_unused_pct", "notify_unused_within_h", "blind_after_runs"],
    asks: ["questions_first", "asks_max", "options_max", "trade_asks", "fill_asks_at_once"],
  },
  reach: {
    own: ["friends_ask_min", "setup_wait_min", "devices_findable", "both_look_s", "knock_wait_min", "knock_again_min"],
    web: ["read_sites", "search_with", "pages_read_max", "page_text_max"],
    folder: ["adopt_read_kb", "adopt_file_kb", "adopt_commits"],
  },
  work: {
    portfolio: ["portfolio_on", "portfolio_quiet_min", "portfolio_per_day", "portfolio_categories_max", "journal_on", "journal_hour"],
    night: ["night_from_hour", "night_until_hour", "night_max_runs", "keep_awake", "awake_before_h"],
    several: ["runs_at_once", "runs_by_day", "agents_even", "refill_below", "refill_day_max", "room_ram_pct", "room_cpu_pct", "work_cpu_pct"],
    runs: ["run_max_minutes", "run_hands", "run_tail_lines", "run_sent_back", "puts_in_day_max"],
    swarms: ["swarm_workers", "swarm_tidy", "swarm_tests_apart", "swarm_tries", "swarm_attempts_max", "swarm_tokens_max", "swarm_try_tokens", "swarm_minutes_max", "swarm_lost_minutes", "swarm_bundle_mb"],
    schedules: ["schedules_max", "fetch_max_items", "fetch_retry_minutes", "page_read_chars"],
    pages: ["page_own_look", "page_carry", "page_carry_quiet_ms", "fill_read", "page_model", "page_mender", "page_mends", "page_call_s", "page_letters_goal", "overview_thread", "listings_max", "since_lines"],
    pictures: ["pictures_generator", "pictures_openai_month_max", "pictures_openai_quality", "pictures_leonardo_month_max", "pictures_at_once", "making_pictures_round", "making_pictures_max", "pictures_generate", "pictures_site", "pictures_generated_max", "pictures_generated_bytes_max"],
    lab: ["lab_ahead", "lab_drafts_max", "lab_drafts_step", "lab_asks_ready", "lab_lookups_max", "lab_pictures", "lab_pictures_max"],
    roadmap: ["roadmap_draft_priorities", "roadmap_draft_goals", "roadmap_draft_kb"],
  },
  keeps: {
    memory: ["memory_tidy", "need_keep_days", "projects_max", "partner_focus_minutes", "partner_projects_shown", "partner_look_chars", "partner_history_turns", "partner_history_chars", "history_days"],
    version: ["update_check", "update_check_hours", "update_look_min", "update_every_h", "update_wait_min"],
  },
};

/** The place of every setting of the catalogue that has one, in the order it is shown. */
export const PLACE: ReadonlyMap<string, { group: Group; topic: Topic }> = new Map(
  GROUPS.flatMap((group) => Object.entries(PLACED[group] ?? {}).flatMap(([topic, keys]) => (keys as readonly string[]).map((key) => [key, { group, topic: topic as Topic }] as const))),
);
/** One the daemon has and this window does not know yet stands under what she does, as new. */
export const NEW_PLACE: { group: Group; topic: Topic } = { group: "work", topic: "new" };
export const placeOf = (key: string) => PLACE.get(key) ?? NEW_PLACE;
const ORDER = new Map([...PLACE.keys()].map((key, i) => [key, i]));
export const orderOf = (key: string) => ORDER.get(key) ?? ORDER.size;

export type Value = number | boolean | string;

export interface Option {
  value: string;
  label: string;
  hint?: string;
  /** Drawn before its name (the colours of a light). */
  mark?: ReactNode;
  /** Why it cannot be chosen. */
  blocked?: string;
}

/** How a thing is changed. The page draws them itself; a panel is an item's own control, as it is. A fact is only told,
 * and an act is done once. */
export type Way =
  | { kind: "flag"; on: boolean; set(on: boolean): Promise<unknown> }
  | { kind: "choice"; value: string; options: readonly Option[]; set(value: string): Promise<unknown> }
  | { kind: "number"; setting: UsageSetting; set(value: number | null): Promise<unknown> }
  | { kind: "panel"; draw(): ReactNode }
  | { kind: "away"; go(): void }
  | { kind: "act"; label: string; does(): Promise<unknown> }
  | { kind: "fact" };

export interface Control {
  id: string;
  group: Group;
  topic: Topic;
  /** The item it is a part of: `#settings/<item>` opens there. Null for the catalogue. */
  item: Item | null;
  title: string;
  /** What it means, or what must be said beside it. */
  hint?: string;
  /** Everyday words it is found by. */
  words: string;
  /** What the daemon calls it: it is found by that too, whatever language is read. */
  label?: string;
  /** How it stands, in words; null while nobody knows. */
  value: string | null;
  /** The same for a program: a change is noticed by it. */
  raw: string | null;
  /** How it comes, in words, where it stands otherwise. */
  usual?: string;
  /** Puts it back to how it comes. */
  reset?: () => Promise<unknown>;
  /** What is wrong with it or missing, and what is said about that. */
  needs?: { standing: Exclude<Standing, "done">; why: string };
  way: Way;
}

/** What asks for the person first: what is missing before what was only never chosen, in the order of the groups. */
export const needing = (all: readonly Control[]): Control[] => [...all.filter((c) => c.needs?.standing === "missing"), ...all.filter((c) => c.needs && c.needs.standing !== "missing")];
/** What stands otherwise than it comes. */
export const unusual = (all: readonly Control[]): Control[] => all.filter((c) => c.usual !== undefined && !c.needs);

export interface Shelf {
  topic: Topic;
  controls: Control[];
}
/** A group's controls by topic; a topic with nothing in it is not there. */
export const shelvesOf = (group: Group, all: readonly Control[]): Shelf[] =>
  (TOPICS[group] as readonly Topic[]).map((topic) => ({ topic, controls: all.filter((c) => c.group === group && c.topic === topic) })).filter((s) => s.controls.length > 0);

/** So many settings stand on a page of a group before the next page begins, unless one part alone has more. */
const PAGE_MAX = 12;

/** A group's parts as pages, in their order: small ones stand together, so that no page is all but empty and none grows
 * with the group. */
export function pagesOf(shelves: readonly Shelf[], most = PAGE_MAX): Shelf[][] {
  const pages: Shelf[][] = [];
  let room = 0;
  for (const s of shelves) {
    const n = s.controls.length;
    if (!pages.length || n > room) {
      pages.push([s]);
      room = most - n;
    } else {
      pages[pages.length - 1]!.push(s);
      room -= n;
    }
  }
  return pages;
}

// ---------- a number, and the steps it goes by ----------

const STEPS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000] as const;
/** So many presses lead from one end of a range to the other, about. */
const PRESSES = 40;

/** One press of plus or minus: a round number, small enough to meet what is meant. */
export function stepOf(min: number, max: number): number {
  const span = max - min;
  if (span <= 1) return 0.05;
  return STEPS.find((s) => span / s <= PRESSES) ?? STEPS[STEPS.length - 1]!;
}

/** The next value of a press: on the round numbers, and never past an end. Hours of the day go round. */
export function pressed(now: number, by: 1 | -1, { min = 0, max = Infinity, unit }: Pick<UsageSetting, "min" | "max" | "unit">): number {
  if (isHour(unit)) return (now + by + 24) % 24;
  const step = stepOf(min, max);
  const on = by > 0 ? Math.floor(now / step + 1e-9) * step + step : Math.ceil(now / step - 1e-9) * step - step;
  return Math.min(max, Math.max(min, Math.round(on * 100) / 100));
}

export const isHour = (unit: string | undefined) => unit === "hour" || unit === "o'clock";
/** Told and typed in percent, kept as a share of one. */
export const isShare = (unit: string | undefined) => unit === "of words";

/** What was typed as the value to keep, or null when it does not fit. */
export function typed(text: string, { min = -Infinity, max = Infinity, unit }: Pick<UsageSetting, "min" | "max" | "unit">): number | null {
  const plain = text.replace(/[%\s\u00a0]/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(plain)) return null;
  const n = isShare(unit) ? Number(plain) / 100 : Number(plain);
  if (unit !== "USD" && unit !== "million tokens" && !isShare(unit) && !Number.isInteger(n)) return null;
  return n >= min && n <= max ? n : null;
}
