// What Athena does on her own (business Phase 2), in the reader's words. Nothing here computes a figure:
// every count, time and spend is the daemon's, and the screen only words it. The daemon's note on a run is
// already in screen words and is shown as given, beside the line.

import type { Phrase, Routine, RoutineKind, RoutineRun, SkipReason } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { dateFormat } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { focusPanel } from "../../shell/state";
import { ago } from "../load";

const SKIP: Record<SkipReason, MessageKey> = {
  running: "places.rt.skip.running",
  live_turn: "places.rt.skip.live_turn",
  paused: "places.rt.skip.paused",
  no_browser: "places.rt.skip.no_browser",
  signed_out: "places.rt.skip.signed_out",
  no_engine: "places.rt.skip.no_engine",
  no_twin: "places.rt.skip.no_twin",
  no_channel: "places.rt.skip.no_channel",
  nothing_to_do: "places.rt.skip.nothing_to_do",
  plan_low: "places.rt.skip.plan_low",
  budget_reached: "places.rt.skip.budget_reached",
};

/** Where a signed-out run could not get in, by what it reads. */
const SIGNED_OUT: Partial<Record<RoutineKind, MessageKey>> = {
  inbox: "places.rt.skip.signed_out.inbox",
  stats: "places.rt.skip.signed_out.stats",
};

/** Where the person ends what keeps a routine waiting, or null when no page of Athena's does it (her
 *  browser is the desktop app). The sign-in is on the project's Sites panel. */
export function endOf(reason: SkipReason | undefined, spaceId: string): { label: MessageKey; go: () => void } | null {
  const { navigate } = useMain.getState();
  if (reason === "signed_out") {
    const go = () => {
      const { route } = useMain.getState();
      if (route.view === "project" && route.id === spaceId) return focusPanel("sites");
      navigate({ view: "project", id: spaceId });
      setTimeout(() => focusPanel("sites"), 0); // a new stage starts with nothing focused
    };
    return { label: "places.sites.signIn", go };
  }
  if (reason === "no_engine") return { label: "places.rt.end.engine", go: () => navigate({ view: "settings", item: "engine" }) };
  if (reason === "budget_reached") return { label: "places.rt.end.budget", go: () => navigate({ view: "settings", item: "costs" }) };
  return null;
}

/** What `of` counts, by what it reads (only these kinds say how many there were). */
const OF: Partial<Record<RoutineKind, MessageKey>> = {
  watch: "places.rt.of.watch",
  twin: "places.rt.of.twin",
};

/** The page an inbox or stats routine reads, asked for by name when it has none. */
export const URL_ASK: Partial<Record<RoutineKind, { label: MessageKey; placeholder: MessageKey }>> = {
  inbox: { label: "places.rt.url.inbox", placeholder: "places.rt.url.inbox.placeholder" },
  stats: { label: "places.rt.url.stats", placeholder: "places.rt.url.stats.placeholder" },
};

/** "found 3, kept 1, 1 draft for you". */
function counts(run: RoutineRun): string {
  const base = t("places.rt.counts", { found: run.found, kept: run.kept });
  return run.cards > 0 ? `${base}, ${t("places.rt.drafts", { n: run.cards })}` : base;
}

/** It reached its spending limit: what it spent is at least what it may spend (both the daemon's). */
export const atLimit = (routine: Routine, run: RoutineRun): boolean =>
  run.outcome === "partial" && run.spent_usd !== undefined && run.spent_usd >= routine.ceiling_usd;

/** The daemon's note that part of the page was not read, alone or among a note's sentences. */
export function cutShort(run: RoutineRun | undefined): boolean {
  const sentences = run?.note_code?.values.sentences;
  const all = Array.isArray(sentences) ? (sentences as Phrase[]) : [run?.note_code];
  return all.some((p) => p?.code === "routines.fetch.cut");
}

/** What a run did, in one line: "Ran · found 3, kept 1, 1 draft for you"; "Skipped: her browser is closed". */
export function runLine(routine: Routine, run: RoutineRun): string {
  if (run.outcome === "ran") {
    const line = t("places.rt.ran", { what: counts(run) });
    return cutShort(run) ? `${line} · ${t("places.rt.cut")}` : line;
  }
  if (run.outcome === "partial") {
    const unit = OF[routine.kind];
    const of = run.of !== undefined && unit ? `${t(unit, { n: run.of })}, ` : "";
    return t(atLimit(routine, run) ? "places.rt.limit" : "places.rt.part", { what: `${of}${counts(run)}` });
  }
  if (run.outcome === "failed") return t("places.rt.failed");
  const reason = run.reason ?? "nothing_to_do";
  const why = reason === "signed_out" ? (SIGNED_OUT[routine.kind] ?? SKIP.signed_out) : SKIP[reason];
  return t("places.rt.skipped", { why: t(why) });
}

/** "Next in 4 hours", "Paused", read from the daemon's next_at only. */
export function nextLine(routine: Routine, now: Date): string {
  if (routine.state === "paused") return t("places.rt.paused");
  if (routine.trust) return t(routine.trust === "waiting" ? "standing.row.waiting" : "standing.row.missing"); // a schedule's site
  if (!routine.next_at || Number.isNaN(new Date(routine.next_at).getTime())) return t("places.rt.next.none");
  if (new Date(routine.next_at).getTime() <= now.getTime()) return t("places.rt.next.soon");
  return t("places.rt.next", { when: ago(routine.next_at, now) });
}

const DAY_MS = 86_400_000;

/** "The computer slept Tue 01:10 – 07:30: 3 runs missed, checked again since", for a day after it woke
 *  (`contracts/routines.py`); "" when it missed nothing. Whether it was checked is what a run that read
 *  something after waking says. */
export function asleepLine(routine: Routine, now: Date): string {
  const { asleep, last_run: run } = routine;
  if (!asleep) return "";
  const [from, to] = [new Date(asleep.since), new Date(asleep.until)];
  if (!(now.getTime() - to.getTime() < DAY_MS) || Number.isNaN(from.getTime())) return "";
  const when = dateFormat({ weekday: "short", hour: "2-digit", minute: "2-digit" }).formatRange(from, to);
  const checked = !!run && run.outcome !== "skipped" && run.outcome !== "failed" && new Date(run.started) >= to;
  const missed = t("places.rt.missed", { n: asleep.missed });
  const line = t(asleep.why === "slept" ? "places.rt.slept" : "places.rt.stopped", { when, missed });
  return checked ? t("places.rt.checked", { line }) : line;
}

/** What a run spent, as the daemon priced it: "$0.30 est."; "" when it gave no price. */
export function spentLine(run: RoutineRun | undefined): string {
  if (run?.spent_usd === undefined) return "";
  return run.spent_usd > 0 && run.spent_usd < 0.01 ? t("places.rt.spent.under") : t("places.rt.spent", { cost: `$${run.spent_usd.toFixed(2)}` });
}

/** What needs the person (a sign-in, a failure, a limit) is a warning; a run is quiet. */
export function toneOf(routine: Routine): "ok" | "warn" | "quiet" {
  const run = routine.last_run;
  if (!run) return "quiet";
  if (run.outcome === "failed" || run.outcome === "partial" || run.reason === "signed_out" || cutShort(run)) return "warn";
  return run.outcome === "ran" ? "ok" : "quiet";
}

/** The routine has no page of its own yet and needs one to read (an inbox, an analytics page). */
export const needsUrl = (routine: Routine): boolean => !routine.url && URL_ASK[routine.kind] !== undefined;
