// She leads: her answer in the lab is read out, and the map goes where each sentence is about as it begins (ADR 0176). The
// person's hand always wins: once it is on the map she leads no more in this answer, and nothing is moved back.

import { create } from "zustand";
import type { Lab, LabRound, LabStep } from "../../../lib/contract";
import { motionStilled } from "../../../ui/look";
import { t } from "../../locale/t";
import { canRead, readSentences, stopReading, useReading, wholeSentences } from "../../voice/readout";
import { nameOf } from "../model";
import { useLab } from "../store";
import { namesOf } from "../words";
import { useLead, type Lead } from "./lead";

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
}
const NONE: LeadingState = { words: null, said: null, seq: null };
export const useLeading = create<LeadingState>()(() => NONE);

/** Ends what goes on for one answer. */
let end: (() => void) | null = null;

/** She leads no more in this answer. Her voice goes on. */
export function stopLeading(): void {
  end?.();
  end = null;
  if (useLeading.getState().said !== null) useLeading.setState({ said: null });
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

/** All of the map from afar, with no light on it. The areas are named until the map takes "whole" without a name. */
export function fromAfar(map: Lead, lab: Lab): void {
  map.show(lab.areas.map((a) => a.id), "whole");
  map.show([], "whole");
}

const shows = (s: LabStep | undefined): boolean => !!s && (s.ids.length > 0 || s.near === "whole");

/** Reads her answer out while her voice is on, and leads over the map with it. */
export function lead(round: LabRound): void {
  endAnswer();
  const { reply, steps = [] } = round;
  if (!reply) return;
  useLeading.setState({ words: reply });
  const seq = -round.n;
  const aloud = canRead();
  if (steps.some(shows) && useLead.getState().lead) follow(round, steps, aloud ? seq : null);
  if (!aloud) return;
  useLeading.setState({ seq });
  void readSentences(seq, reply);
}

function follow(round: LabRound, steps: readonly LabStep[], seq: number | null): void {
  useLead.getState().lead?.begin("hers");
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
    if (calm && moved) return;
    const ids = step.ids.filter((id) => nameOf(lab, id));
    if (!ids.length && step.near !== "whole") return map.show([], "near");
    if (!ids.length && step.ids.length) return;
    moved = true;
    if (ids.length) map.show(ids, step.near);
    else fromAfar(map, lab);
    useLeading.setState({ said: ids.length ? t("lab.wish.show", { names: namesOf(ids.map((id) => nameOf(lab, id)!)) }) : t("lab.wish.whole") });
  };
  /** Without sound all of it is there at once: the map goes to the first and the last of them only. */
  const silently = (): void => {
    const first = steps.findIndex(shows);
    const last = steps.map(shows).lastIndexOf(true);
    const before = wholeSentences(round.reply!).slice(0, last).join(" ").length;
    take(first);
    if (!end) return;
    timer = setTimeout(() => (take(last), over()), last > first ? Math.max(READS.least, before * READS.char) : READS.least);
  };
  /** What she changed can be taken back from that same line, so hers does not stay in its place. */
  const over = (): void => void (round.changed.length && stopLeading());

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
