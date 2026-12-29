// How the map of a design was left, while the window is open: what the person moved, what is unfolded, on which side each
// area stands; and the one row of steps their moves share with the design, so that a move, a tidying up and a change are
// taken back in the order they happened. The daemon keeps it beside the design and knows no step of it (lab/places.py), so
// what was before is remembered here. What is unfolded is no step.

import { create } from "zustand";
import { labPlaces, placeInLab } from "../../lib/api";
import type { LabPlaces } from "../../lib/contract";
import type { Spot } from "../canvas/types";
import { atDepth, type Folds } from "./mind/folds";
import type { Side } from "./mind/tree";

export type Offs = ReadonlyMap<string, Spot>;
export type Sides = ReadonlyMap<string, Side>;
interface Left {
  /** How far a branch was moved, with all that hangs on it. */
  offs: Offs;
  /** Empty: the map deals the areas out anew. */
  sides: Sides;
}
interface GroundState extends Left {
  space: string | null;
  /** The daemon said how it was left, or could not: nothing is drawn before, or it would be seen to move. */
  ready: boolean;
  folds: Folds;
  /** After which of the person's rounds the newest move was made; null when there is none to take back. */
  back: number | null;
  /** What was taken back last and can stand again; of the design with the round that took it back. */
  ahead: "place" | number | null;
}
/** Ms until what has changed is sent. */
const REST = 250;
const BARE = { offs: new Map(), sides: new Map(), folds: atDepth(1) };

const EMPTY: GroundState = { ...BARE, space: null, ready: false, back: null, ahead: null };
export const useGround = create<GroundState>()(() => EMPTY);

// ---------- the row ----------
interface Step {
  after: number;
  was: Left;
}
type Ahead = { of: "place"; step: Step; is: Left } | { of: "round"; n: number };
let row: Step[] = [];
let ahead: Ahead[] = [];
/** What lost its place with a round: gone to another area it begins anew there. */
let went = new Map<number, Offs>();

const now = (): Left => {
  const { offs, sides } = useGround.getState();
  return { offs, sides };
};
const stands = (to: Partial<Left & { folds: Folds }>): void => {
  useGround.setState(to);
  send();
};
const tell = (): void => {
  const last = ahead[ahead.length - 1];
  useGround.setState({ back: row[row.length - 1]?.after ?? null, ahead: last ? (last.of === "place" ? "place" : last.n) : null });
};
const step = (after: number, to: Partial<Left>): void => {
  row.push({ after, was: now() });
  ahead = [];
  stands(to);
  tell();
};

/** The person moved a branch. `after`: their newest round. */
export const move = (moved: Offs, after: number): void => step(after, { offs: new Map([...now().offs, ...moved]) });
/** Something new stands where the person wrote it: that is no step of its own. */
export const settle = (moved: Offs): void => stands({ offs: new Map([...now().offs, ...moved]) });
/** All of it as the map arranges it, the sides too. */
export const tidyUp = (after: number): void => step(after, { offs: BARE.offs, sides: BARE.sides });
export const fold = (folds: Folds): void => stands({ folds });
/** The map dealt the areas out: they stay there. */
export const keepSides = (sides: Sides): void => stands({ sides });
const without = (offs: Offs, ids: Iterable<string>): Offs => {
  const to = new Map(offs);
  for (const id of ids) to.delete(id);
  return to;
};
/** With round `n` these went to another area: the map finds them their place there. */
export function home(ids: readonly string[], n: number): void {
  const { offs } = now();
  const had = new Map(ids.flatMap((id) => (offs.has(id) ? [[id, offs.get(id)!] as const] : [])));
  if (!had.size) return;
  went.set(n, had);
  stands({ offs: without(offs, ids) });
}

/** Takes back the newest step when it was one of these; else it is the design's turn. */
export function placeBack(after: number): boolean {
  const last = row[row.length - 1];
  if (!last || last.after !== after) return false;
  row = row.slice(0, -1);
  ahead.push({ of: "place", step: last, is: now() });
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
export const canAhead = (s: Pick<GroundState, "ahead">, rounds: number): boolean => s.ahead === "place" || s.ahead === rounds;

/** The person made a round. */
export function roundMade(): void {
  ahead = [];
  tell();
}
/** Round `n` was taken back by round `by`. */
export function roundBack(n: number, by: number): void {
  ahead.push({ of: "round", n: by });
  tell();
  const had = went.get(n);
  if (had) stands({ offs: new Map([...now().offs, ...had]) });
}
/** It stands again. */
export function roundAgain(n: number): void {
  if (ahead[ahead.length - 1]?.of === "round") ahead = ahead.slice(0, -1);
  // one of the design can stand again, not two: what lies before another one is out of reach
  ahead = ahead.slice(ahead.map((a) => a.of).lastIndexOf("round") + 1);
  tell();
  const had = went.get(n);
  if (had) stands({ offs: without(now().offs, had.keys()) });
}

// ---------- the daemon ----------
const round = (n: number) => Math.round(n * 10) / 10;
const written = ({ offs, sides, folds }: Left & { folds: Folds }): LabPlaces => ({
  offs: [...offs].map(([id, p]) => ({ id, x: round(p.x), y: round(p.y) })),
  depth: folds.depth,
  own: [...folds.own].map(([id, shows]) => ({ id, shows })),
  sides: [...sides].map(([id, s]) => ({ id, side: s > 0 ? "right" : "left" })),
});
const read = (at: LabPlaces): Left & { folds: Folds } => ({
  offs: new Map(at.offs.map(({ id, x, y }) => [id, { x, y }])),
  folds: { depth: at.depth, own: new Map(at.own.map((o) => [o.id, o.shows])) },
  sides: new Map(at.sides.map((s) => [s.id, s.side === "right" ? 1 : -1])),
});
/** What the daemon has, as far as we know. */
let had = "";
let told: ReturnType<typeof setTimeout> | undefined;
let sent: Promise<unknown> = Promise.resolve();
function send(): void {
  clearTimeout(told);
  told = setTimeout(flush, REST);
}
/** Sends what has changed. What was not taken is sent with the next change: what is drawn stays. */
export function flush(): void {
  clearTimeout(told);
  const s = useGround.getState();
  const { space } = s;
  if (!space || !s.ready) return;
  const [body, from] = [written(s), had];
  const to = JSON.stringify(body);
  if (to === from) return;
  had = to;
  sent = sent
    .then(() => placeInLab(space, body))
    .catch(() => {
      if (useGround.getState().space === space && had === to) had = from;
    });
}

export async function openGround(space: string): Promise<void> {
  if (useGround.getState().space === space) return;
  closeGround();
  useGround.setState({ space });
  let left: Left & { folds: Folds } = BARE;
  try {
    left = read(await labPlaces(space));
  } catch {
    // the design is drawn all the same, as it is arranged
  }
  if (useGround.getState().space !== space) return;
  had = JSON.stringify(written(left));
  useGround.setState({ ...left, ready: true });
}
export function closeGround(): void {
  flush();
  row = [];
  ahead = [];
  went = new Map();
  had = "";
  useGround.setState(EMPTY, true);
}
