// Where things stand on a design's canvas while the window is open, and the one row of steps they share with the design:
// a move, a tidying up and a change of the design are taken back in the order they happened. The daemon keeps the places
// beside the design and knows no step of them (lab/places.py), so what was before is remembered here.

import { create } from "zustand";
import { labPlaces, placeInLab } from "../../lib/api";
import type { LabPlacesBody, LabStood } from "../../lib/contract";
import type { Spot } from "../canvas/types";
import type { Spots } from "./map/place";
import type { Settled, Stood } from "./map/stand";

interface GroundState {
  space: string | null;
  /** The daemon said where things stand, or could not: nothing is drawn before, or it would be seen to move. */
  ready: boolean;
  /** What the person put somewhere, whatever the canvas looks like. */
  spots: Spots;
  /** The look that is worn, and where all the rest came to stand in each: their cards have other sizes. Not there, or null:
   *  the look arranges it now. */
  look: string;
  rest: Readonly<Record<string, Settled | null>>;
  /** After which of the person's rounds the newest move was made; null when there is none to take back. */
  back: number | null;
  /** What was taken back last and can stand again; of the design with the round that took it back. */
  ahead: "place" | number | null;
}
const BARE: Spots = new Map();
/** Ms until what has changed is sent. */
const REST = 250;

const EMPTY = { space: null, ready: false, spots: BARE, rest: {}, back: null, ahead: null };
export const useGround = create<GroundState>()(() => ({ ...EMPTY, look: "" }));
export const settledIn = (s: GroundState): Settled | null => s.rest[s.look] ?? null;

// ---------- the row ----------
interface Stands {
  spots: Spots;
  look: string;
  settled: Settled | null;
}
interface Step {
  after: number;
  was: Stands;
}
type Ahead = { of: "place"; step: Step; is: Stands } | { of: "round"; n: number };
let row: Step[] = [];
let ahead: Ahead[] = [];
/** Where things had settled before a round, and once it was taken back after it. */
let rounds = new Map<number, { look: string; was: Settled | null; is?: Settled | null; moved?: { from: ReadonlyMap<string, Spot | null>; to: Spots } }>();

const now = (): Stands => {
  const s = useGround.getState();
  return { spots: s.spots, look: s.look, settled: settledIn(s) };
};
const stands = ({ spots, look, settled }: Stands): void => {
  useGround.setState((s) => ({ spots, rest: { ...s.rest, [look]: settled } }));
  send();
};
const tell = (): void => {
  const last = ahead[ahead.length - 1];
  useGround.setState({ back: row[row.length - 1]?.after ?? null, ahead: last ? (last.of === "place" ? "place" : last.n) : null });
};
const step = (after: number, to: Partial<Stands>): void => {
  begun = null;
  const was = now();
  row.push({ after, was });
  ahead = [];
  stands({ ...was, ...to });
  tell();
};

/** The person moved things. `after`: their newest round. */
export const move = (moved: Spots, after: number): void => step(after, { spots: new Map([...now().spots, ...moved]) });
/** The look arranges all of it anew. */
export const tidyUp = (after: number): void => step(after, { spots: BARE, settled: null });
/** Things got a place with a step of the design, not by one of their own. Given with its round, they stand where they
 *  stood before once that is taken back. */
export function give(given: Spots, n?: number): void {
  const had = now().spots;
  const of = n === undefined ? undefined : rounds.get(n);
  if (of) of.moved = { from: new Map([...given.keys()].map((id) => [id, had.get(id) ?? null])), to: given };
  stands({ ...now(), spots: new Map([...had, ...given]) });
}
/** The canvas came to rest. */
export const settle = (settled: Settled): void => stands({ ...now(), settled });

/** Takes back the newest step when it was one of these; else it is the design's turn. */
export function placeBack(after: number): boolean {
  const last = row[row.length - 1];
  if (!last || last.after !== after) return false;
  row = row.slice(0, -1);
  ahead.push({ of: "place", step: last, is: { ...now(), look: last.was.look, settled: useGround.getState().rest[last.was.look] ?? null } });
  stands(last.was);
  tell();
  return true;
}
/** What was taken back last stands again when it was one of these. */
export function placeAhead(): boolean {
  const last = ahead[ahead.length - 1];
  if (last?.of !== "place") return false;
  ahead = ahead.slice(0, -1);
  row.push(last.step);
  stands(last.is);
  tell();
  return true;
}
/** Whether something can stand again. The daemon gives a round back only while nothing came after it was taken. */
export const canAhead = (s: GroundState, rounds: number): boolean => s.ahead === "place" || s.ahead === rounds;

/** How it had settled when the person's act was sent. The design may be heard of and drawn before the act is answered. */
let begun: Pick<Stands, "look" | "settled"> | null = null;
export const roundBegins = (): void => {
  begun = now();
};
const settledThen = (): Settled | null => {
  const { look, settled } = now();
  const was = begun?.look === look ? begun.settled : settled;
  begun = null;
  return was;
};
/** The person made round `n`. */
export function roundMade(n: number): void {
  ahead = [];
  rounds.set(n, { look: useGround.getState().look, was: settledThen() });
  tell();
}
/** The same with these where they were, or nowhere of their own. */
const without = (spots: Spots, from: ReadonlyMap<string, Spot | null>): Spots => {
  const to = new Map(spots);
  for (const [id, p] of from) if (p) to.set(id, p); else to.delete(id);
  return to;
};
/** Round `n` was taken back by round `by`: what had made way for it goes back. */
export function roundBack(n: number, by: number): void {
  ahead.push({ of: "round", n: by });
  tell();
  const of = rounds.get(n);
  if (of?.moved) stands({ ...now(), spots: without(now().spots, of.moved.from) });
  if (!of || of.look !== useGround.getState().look) return;
  of.is = settledThen();
  if (of.was) stands({ ...now(), settled: of.was });
}
/** It stands again, and what made way for it makes way again. */
export function roundAgain(n: number): void {
  if (ahead[ahead.length - 1]?.of === "round") ahead = ahead.slice(0, -1);
  // one of the design can stand again, not two: what lies before another one is out of reach
  ahead = ahead.slice(ahead.map((a) => a.of).lastIndexOf("round") + 1);
  tell();
  const of = rounds.get(n);
  if (of?.moved) stands({ ...now(), spots: new Map([...now().spots, ...of.moved.to]) });
  if (of?.is && of.look === useGround.getState().look) stands({ ...now(), settled: of.is });
}

// ---------- the daemon ----------
/** What the daemon has, as far as we know. */
let had: Stands = { spots: BARE, look: "", settled: null };
let told: ReturnType<typeof setTimeout> | undefined;
let sent: Promise<unknown> = Promise.resolve();

const round = (n: number) => Math.round(n * 10) / 10;
const rowOf = ([id, b]: [string, Stood]): LabStood => ({ id, x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h), ...(b.head ? { name_x: round(b.head.x), name_y: round(b.head.y) } : {}) });
const stoodOf = ({ name_x, name_y, x, y, w, h }: LabStood): Stood => ({ x, y, w, h, ...(name_x !== undefined && name_y !== undefined ? { head: { x: name_x, y: name_y } } : {}) });

/** What has to be sent so that the daemon has `to`; null when it has it. */
function difference(to: Stands): LabPlacesBody | null {
  const moved = [...to.spots].filter(([id, p]) => had.spots.get(id)?.x !== p.x || had.spots.get(id)?.y !== p.y);
  const clear = [...had.spots.keys()].filter((id) => !to.spots.has(id));
  // not arranged yet: that comes a moment later
  const rest = to.settled && (to.settled !== had.settled || to.look !== had.look);
  if (!moved.length && !clear.length && !rest) return null;
  return { set: moved.map(([id, p]) => ({ id, ...p })), clear, ...(rest ? { look: to.look, settled: [...to.settled!].filter(([, s]) => !s.gone).map(rowOf) } : {}) };
}
function send(): void {
  clearTimeout(told);
  told = setTimeout(flush, REST);
}
/** Sends what has changed. What was not taken is sent with the next change: what is drawn stays. */
export function flush(): void {
  clearTimeout(told);
  const { space, ready } = useGround.getState();
  if (!space || !ready) return;
  const [to, from] = [now(), had];
  const body = difference(to);
  if (!body) return;
  had = to;
  sent = sent
    .then(() => placeInLab(space, body))
    .catch(() => {
      if (useGround.getState().space === space) had = from;
    });
}

export async function openGround(space: string): Promise<void> {
  if (useGround.getState().space === space) return;
  closeGround();
  useGround.setState({ space });
  let has: Stands = { spots: BARE, look: "", settled: null };
  try {
    const at = await labPlaces(space);
    has = { spots: new Map(at.spots.map(({ id, x, y }) => [id, { x, y }])), look: at.look ?? "", settled: at.settled?.length ? new Map(at.settled.map((s) => [s.id, stoodOf(s)])) : null };
  } catch {
    // the design is drawn all the same, as it is arranged
  }
  if (useGround.getState().space !== space) return;
  had = has;
  useGround.setState({ ready: true, spots: has.spots, rest: { [has.look]: has.settled } });
}
export function closeGround(): void {
  flush();
  row = [];
  ahead = [];
  rounds = new Map();
  begun = null;
  had = { spots: BARE, look: "", settled: null };
  useGround.setState({ ...EMPTY });
}
/** The canvas wears another look. */
export function wearGround(look: string): void {
  if (useGround.getState().look !== look) useGround.setState({ look });
}
