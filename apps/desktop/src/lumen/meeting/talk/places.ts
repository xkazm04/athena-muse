// Where everything stands. Each kind of moment has its place for her face and for the line; the line is the
// page's ground, so the cards, her words and yours all take their height from it. The numbers were tuned by
// eye in the prototype (first run, round 2), for windows from 1280 by 720 up.

import { OVAL, unitOf } from "../stage/camera";
import { padOf } from "../stage/labels";
import { ASPECT } from "../stage/reliefs";
import type { Line, Stage, StageGoals } from "../types";
import type { Lay, ViewStore } from "../view";

export type PlaceId = "theta" | "talk" | "ask" | "seats" | "name" | "sign" | "close" | "think" | "show" | "field" | "pair" | "sleep" | "plate";

interface Place {
  /** The height of the line, as a share of the window's. */
  line: number;
  her: Partial<StageGoals>;
}

const PLACES: Record<PlaceId, Place> = {
  /** She is the mark: an oval with one line through it. */
  theta: { line: 0.5, her: { eyeX: 0.5, eyeY: 0.5, zoom: 42, cutA: 0.7, cutB: 0.56 } },
  /** Only her words. */
  talk: { line: 0.735, her: { eyeY: 0.335, zoom: 42, cutA: 0.665, cutB: 0.53 } },
  /** A question with cards under the line. */
  ask: { line: 0.655, her: { eyeY: 0.274, zoom: 52.5, cutA: 0.585, cutB: 0.455 } },
  /** The row of her forms needs room to grow under a hand; she is what the question is about. */
  seats: { line: 0.58, her: { eyeY: 0.25, zoom: 57.5, cutA: 0.52, cutB: 0.405 } },
  name: { line: 0.735, her: { eyeY: 0.297, zoom: 47, cutA: 0.6, cutB: 0.49 } },
  /** All that goes out lies under the line, to be read before it is signed. */
  sign: { line: 0.565, her: { eyeY: 0.237, zoom: 58.5, cutA: 0.483, cutB: 0.388 } },
  /** She opens her eyes. */
  close: { line: 0.845, her: { eyeY: 0.385, zoom: 31, cutA: 0.79, cutB: 0.64 } },
  /** She steps aside for what she thinks about. */
  think: { line: 0.765, her: { eyeX: 0.3, eyeY: 0.316, zoom: 45, cutA: 0.68, cutB: 0.54 } },
  /** What she has made for them is large beside her, and hangs from the line. */
  show: { line: 0.655, her: { eyeX: 0.3, eyeY: 0.274, zoom: 52.5, cutA: 0.585, cutB: 0.455 } },
  field: { line: 0.6, her: { eyeY: 0.268, zoom: 54, cutA: 0.55, cutB: 0.43 } },
  /** Your twin beside her. */
  pair: { line: 0.585, her: { eyeY: 0.275, zoom: 54, cutA: 0.545, cutB: 0.43 } },
  sleep: { line: 0.5, her: { eyeX: 0.5, eyeY: 0.262, zoom: 55, cutA: 0.496, cutB: 0.39 } },
  /** The whole blueprint. */
  plate: { line: 0.8, her: { eyeY: 0.36, zoom: 44, cutA: 0.74, cutB: 0.56 } },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Px of the design: the strip at the top, and the least that lies between a label and what stands in the corner. */
const STRIP = 54;
const APART = 14;
/** A picture narrower than this says nothing, and in less than that even words only break. */
const LEAST = { picture: 120, words: 72 };
const MOST = 0.2;

/** The free corner beside the outermost label. It is reckoned from where a question is asked, whatever is asked right
 *  now, so what stands in it does not move from one question to the next. Only the whole blueprint is wider. */
export function cornerOf(w: number, h: number, z: number, place: "ask" | "plate" = "ask"): Lay["corner"] {
  const edge = w / 2 + OVAL.rx * unitOf(PLACES[place].her.zoom!, w, h) + padOf(w);
  const room = w - edge - 2 * APART;
  const wide = room < LEAST.words ? 0 : room;
  const high = wide < LEAST.picture ? 0 : Math.min(h * MOST, wide / ASPECT);
  return { x: Math.round((w + edge) / 2), top: Math.round(STRIP * z), high: Math.round(high), wide: Math.round(wide) };
}

export interface Places {
  /** Everybody goes there. `speed`: how fast her part of it is. */
  go(place: PlaceId, speed?: number): void;
  readonly at: PlaceId;
  place(id: PlaceId): Readonly<Place>;
  /** The line alone, as a share of the height. */
  line(share: number, now?: boolean): void;
  /** Her words make room for what stands on the line; the cards for what stands under it. Pixels. */
  lift(px: number): void;
  drop(px: number): void;
  /** One pixel of the design, for this window. */
  readonly z: number;
  /** How high a name is written on the line. */
  readonly letters: number;
  /** The window has another size. */
  resize(): void;
}

/** What has to stand somewhere: the meeting, or her own page in the app (lumen/avatar). */
export interface Placed {
  view: ViewStore;
  out: { scene: { stage: Pick<Stage, "to">; line: Pick<Line, "goto">; resize(): void }; page: { size(): { w: number; h: number } } };
}

export function createPlaces(m: Placed): Places {
  const { scene, page } = m.out;
  let at: PlaceId = "sleep";
  let share = 0.5;

  const lay = (patch: Partial<Lay>) => m.view.setState({ lay: { ...m.view.getState().lay, ...patch } });
  const corner = () => {
    const { w, h } = page.size();
    return cornerOf(w, h, m.view.getState().lay.z, at === "plate" ? "plate" : "ask");
  };
  /** The line lies between two rows of pixels, so that it stays sharp. */
  const snap = (f: number) => Math.round(f * page.size().h - 0.5) + 0.5;

  const places: Places = {
    go(id, speed = 3.1) {
      const wider = (id === "plate") !== (at === "plate");
      at = id;
      const { line, her } = PLACES[id];
      scene.stage.to(her, speed);
      places.line(line);
      if (wider) lay({ corner: corner() });
    },
    get at() {
      return at;
    },
    place: (id) => PLACES[id],
    line(f, now) {
      share = f;
      const y = snap(f);
      scene.line.goto(y, now);
      scene.stage.to({ lineY: f });
      lay({ line: y });
    },
    lift: (px) => lay({ lift: Math.round(px) }),
    drop: (px) => lay({ drop: Math.round(px) }),
    get z() {
      return m.view.getState().lay.z;
    },
    get letters() {
      return clamp(page.size().h * 0.105, 58, 120);
    },
    resize() {
      const { w, h } = page.size();
      const z = Number(clamp(Math.min(h / 790, w / 1240), 0.92, 1.7).toFixed(3));
      lay({ z });
      lay({ corner: corner() });
      scene.resize();
      places.line(share, true);
    },
  };
  return places;
}
