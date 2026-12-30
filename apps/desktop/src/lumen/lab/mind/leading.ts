// She leads: her answer in the lab is read out, and the map goes where each sentence is about as it begins (ADR 0176). The
// person's hand always wins: once it is on the map she leads no more in this answer, and nothing is moved back.

import { create } from "zustand";
import type { Lab, LabRound, LabStep } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { t } from "../../locale/t";
import { canRead, readReply, readSentences, stopReading, useReading, wholeSentences } from "../../voice/readout";
import { calledIn } from "../above/impact";
import { pointOf } from "../model";
import { useStanding } from "../above/standing";
import { show } from "../views/Switch";
import { useLab } from "../store";
import { namesOf } from "../words";
import { kidsOf } from "./inside";
import { fromAbove, useLead, type Lead } from "./lead";
import { tourOf } from "./tour";

/** With nothing named, these are all of the design. */
const ALL = new Set<LabStep["near"]>(["whole", "above"]);
/** Ms a sentence takes to be read in silence: for each of its characters, and the least. */
const READS = { char: 55, least: 2500 } as const;

/** Ms before her first step: the map draws what her answer changed, and a way begun before that would be cut off. */
export const DRAWN = 500;

interface LeadingState {
  /** Her answer to the person's words, until something else happens or they close it. */
  words: string | null;
  /** Where she has led, in words; null while she does not lead. */
  said: string | null;
  /** The answer that is read out or was last, by its number for the voice; null for none. */
  seq: number | null;
  /** She goes through what something new touches: that is what Read again means then. */
  tours: boolean;
  /** Steps of hers are still to come: nothing else moves the view meanwhile. */
  walks: boolean;
}
const NONE: LeadingState = { words: null, said: null, seq: null, tours: false, walks: false };
export const useLeading = create<LeadingState>()(() => NONE);

/** Counted up whenever something else begins or ends. */
let turn = 0;
/** Ends what goes on for one answer. */
let end: (() => void) | null = null;

/** She leads no more in this answer. Her voice goes on. */
export function stopLeading(): void {
  turn++;
  end?.();
  end = null;
  const { said, walks } = useLeading.getState();
  if (said !== null || walks) useLeading.setState({ said: null, walks: false });
}

/** The answer is over: another one, or the person, comes. */
export function endAnswer(): void {
  stopLeading();
  const { seq } = useLeading.getState();
  if (seq !== null && useReading.getState().seq === seq) stopReading("idle");
  if (useLeading.getState() !== NONE) useLeading.setState(NONE, true);
}

/** The person has read it. */
export const closeWords = (): void => useLeading.setState({ words: null });

const shows = (s: LabStep | undefined): boolean => !!s && (s.ids.length > 0 || ALL.has(s.near));

/** Reads her answer out while her voice is on, and leads over the map with it. */
export function lead(round: LabRound): void {
  endAnswer();
  const { reply, steps = [] } = round;
  if (!reply) return;
  useLeading.setState({ words: reply });
  const seq = -round.n;
  const aloud = canRead();
  if (steps.some(shows) && useLead.getState().lead) follow({ reply, changed: round.changed.length > 0 }, steps, aloud ? seq : null);
  if (!aloud) return;
  useLeading.setState({ seq });
  // sentence by sentence and to its end where the map goes with it; without steps the person's own "how much" holds
  void (steps.some(shows) ? readSentences(seq, reply) : readReply(seq, reply));
}

/** Below every number an answer of hers has. */
const TOUR = -1_000_000;
/** She goes through what something new touches: she says what it comes to and then why at each place, and the view from above
 *  goes along. Without her voice it goes at the pace of who reads it. False where nothing new is on the table. */
export function tour(): boolean {
  const { lab } = useLab.getState();
  const way = lab && tourOf(lab);
  if (!way) return false;
  endAnswer();
  const now = turn;
  const seq = TOUR - now;
  fromAbove(() => {
    if (now !== turn) return;
    const aloud = canRead();
    useLeading.setState({ said: t("lab.wish.tour"), seq: aloud ? seq : null, tours: true });
    follow({ reply: way.text, changed: false, every: true }, way.steps, aloud ? seq : null);
    const leads = end;
    // led elsewhere, or by hand, her words about places one does not look at any more end too
    end = () => {
      leads?.();
      const reads = useReading.getState();
      if (reads.seq === seq && (reads.phase === "making" || reads.phase === "reading")) stopReading("idle");
    };
    if (aloud) void readSentences(seq, way.text, true);
  });
  return true;
}

/** One step inside for what has something in it: it stands in the middle of the map then. What has nothing is shown. */
export function stepInto(lab: Lab, id: string, lead: Lead | null): void {
  show("canvas");
  if (lab.areas.some((a) => a.id === id) || kidsOf(lab, id).length) useStanding.getState().step?.(id);
  else (useLead.getState().map ?? lead)?.show([id], "near");
}
/** One step out of the place that stands in the middle, to what it is a part of; false on the whole map. */
export function stepOut(lab: Lab): boolean {
  const { middle, step } = useStanding.getState();
  if (!middle) return false;
  const point = pointOf(lab, middle);
  step?.(point ? (point.under ?? point.area) : null);
  return true;
}

/** Where one step of hers goes: to a place on the view that is open, onto the view from above, or into a place on the map. */
function goes(lab: Lab, lead: Lead, ids: readonly string[], near: LabStep["near"]): void {
  if (near === "above") return fromAbove((over) => over.show(ids, ids.length ? "area" : "whole"));
  if (near === "into") return stepInto(lab, ids[0]!, lead);
  lead.show(ids, near);
}

/** `every`: also in silence each step is taken, for as long as its sentence takes to be read. */
function follow({ reply, changed, every = false }: { reply: string; changed: boolean; every?: boolean }, steps: readonly LabStep[], seq: number | null): void {
  useLead.getState().lead?.begin("hers");
  useLeading.setState({ walks: true });
  let last = "";
  const calm = motionStilled();
  let at = -1;
  let moved = false;
  let due = -1;
  let drawn = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const draws = setTimeout(() => {
    drawn = true;
    take(due);
  }, DRAWN);
  const take = (n: number): void => {
    const step = steps[n];
    if (n <= at || !step) return;
    if (!drawn) return void (due = n);
    at = n;
    const map = useLead.getState().lead;
    const { lab } = useLab.getState();
    if (!map || !lab || map.held()) return stopLeading();
    // with little movement asked for, the map jumps, and once is enough
    if (calm && moved && !every) return;
    const ids = step.ids.filter((id) => calledIn(lab, id));
    if (!ids.length && !ALL.has(step.near)) return map.show([], "near");
    if (!ids.length && step.ids.length) return;
    moved = true;
    // several sentences about one place are one step
    const to = `${step.near} ${ids.join(" ")}`;
    if (to === last) return;
    last = to;
    goes(lab, map, ids, step.near);
    useLeading.setState({ said: ids.length ? t("lab.wish.show", { names: namesOf(ids.map((id) => calledIn(lab, id)!)) }) : t(every ? "lab.wish.tour" : "lab.wish.whole") });
  };
  /** Without sound all of it is there at once: the map goes to the first and the last of them only. */
  const silently = (): void => {
    if (every) {
      const said = wholeSentences(reply);
      const each = (n: number): void => {
        take(n);
        if (end) timer = setTimeout(() => (n + 1 < steps.length ? each(n + 1) : stopLeading()), Math.max(READS.least, (said[n]?.length ?? 0) * READS.char));
      };
      return each(0);
    }
    const first = steps.findIndex(shows);
    const last = steps.map(shows).lastIndexOf(true);
    const before = wholeSentences(reply).slice(0, last).join(" ").length;
    take(first);
    if (!end) return;
    timer = setTimeout(() => (take(last), over()), last > first ? Math.max(READS.least, before * READS.char) : READS.least);
  };
  /** What she changed can be taken back from that same line, so hers does not stay in its place. */
  const over = (): void => (changed || every ? stopLeading() : useLeading.setState({ walks: false }));

  let off = (): void => undefined;
  end = () => {
    off();
    clearTimeout(timer);
    clearTimeout(draws);
  };
  if (seq === null) return silently();
  off = useReading.subscribe((s) => {
    if (s.seq !== seq) return;
    if (s.now >= 0) take(s.lines[s.now]?.of ?? s.now);
    if (!["refused", "stopped", "done"].includes(s.phase)) return;
    off();
    // nothing could be heard: then it is an answer to be read
    if (s.phase !== "stopped" && !s.lines.some((l) => l.state === "read")) silently();
    else over();
  });
}
