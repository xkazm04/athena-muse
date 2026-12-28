// The seam between the map and how it looks. A look says how large a card is, where everything stands when nobody has
// moved it, and how each part is drawn at each distance. It never hears of the camera, the wheel or the daemon.

import type { ComponentType } from "react";
import type { Box, Distance, Size, Spot } from "../../canvas/types";
import type { CardStyle, Measured, Says, Sizes } from "./measure";
import type { Area, Scene, Thing } from "./scene";

export interface AreaPlace {
  /** The ground it takes in the world. */
  box: Box;
  /** Where its name stands, and to which side its things lie: 1 right, -1 left, 0 below. */
  head: Spot;
  side: 1 | -1 | 0;
}
export interface Arrangement {
  /** Each thing: its top left corner and its size. */
  boxes: ReadonlyMap<string, Box>;
  areas: ReadonlyMap<string, AreaPlace>;
  /** The middle: what the whole design is about. */
  heart: Box;
  bounds: Box;
}

/** How a thing stands while another one is looked at: itself, what it rests on, what rests on it, or none of it. */
export type Lit = "self" | "on" | "by" | "clash" | "dim" | null;
export interface Signs {
  /** Something under it changed: does it still hold? */
  again: boolean;
  clash: boolean;
  /** Made or changed by the last step, until the person does something. */
  fresh: boolean;
  /** Her question can change it. */
  asked: boolean;
  /** What she proposes and the person has not taken yet: a new one, other words, or that it goes. */
  ghost: "new" | "changed" | "out" | null;
}

export interface CardProps {
  thing: Thing;
  box: Box;
  measured: Measured;
  /** What can be read of it now (measure.ts): nothing, the name alone in `measured.alone`, or all of it. */
  says: Says;
  distance: Distance;
  lit: Lit;
  picked: boolean;
  signs: Signs;
}
export interface GroundProps {
  scene: Scene;
  at: Arrangement;
  distance: Distance;
  /** While something is looked at the rest steps back. */
  quiet: boolean;
}
export interface TiesProps extends GroundProps {
  /** What is looked at, and how each of its ties runs; the look draws them over the ground and under the cards. */
  of: string;
  lit: ReadonlyMap<string, Lit>;
}
export interface HeadProps {
  area: Area;
  place: AreaPlace;
  distance: Distance;
  /** How many stand in it, and how many of them wait for the person. */
  count: number;
  waits: number;
  /** What part of its own width in the world it can have: a name that keeps its size on the screen is wider than its area. */
  part: number;
  quiet: boolean;
}
export interface HeartProps {
  scene: Scene;
  box: Box;
  /** Whether letters of this size in the world can be read now: what cannot is left out. */
  reads: (size: number) => boolean;
  distance: Distance;
}
/** The name of what is looked at and of what it is tied to, where their cards are too small to say it: over the canvas,
 *  in its own size on the screen (names.ts); at rest of the heaviest. */
export interface NameProps {
  thing: Thing;
  /** Its box on the screen: the words were measured for it. */
  size: Size;
}

/** The measures a look arranges with, in px at 100 %: what comes later is set in as the rest was. */
export interface Steps {
  /** Between two under each other. */
  gap: number;
  /** What hangs under a thing: how far in from its inner edge, and how far below it. */
  into: number;
  level: number;
  /** Between two side by side. */
  beside: number;
  /** From an area's name to the first thing below it. */
  below: number;
  /** Between the ground of two areas, and between one and the middle. */
  apart: number;
}

export interface Look {
  id: string;
  name: string;
  card: CardStyle;
  /** The type of its headings and of its names, as CSS names it: words are measured in the face they are drawn in. */
  face: string;
  /** Pure: the same design and the same sizes give the same picture, and one more thing moves the others as little as it can. */
  arrange: (scene: Scene, sizes: Sizes) => Arrangement;
  steps: Steps;
  /** Its middle is round: it is taken hold of along that rim. */
  round?: boolean;
  /** Px a large card keeps under its words beside what was measured. */
  bears?: number;
  Ground: ComponentType<GroundProps>;
  Ties: ComponentType<TiesProps>;
  Card: ComponentType<CardProps>;
  Head: ComponentType<HeadProps>;
  Heart: ComponentType<HeartProps>;
  Name: ComponentType<NameProps>;
  /** Its names are written to the side their area's things lie to (`AreaPlace.side`); else always from their place on. */
  sided?: boolean;
  /** At rest few names lie over the cards (`calmNames`, names.ts), and what is looked at has the nearest ones only. */
  calm?: boolean;
  /** How many there are to be looked at stands over an area's name, and may reach these px into its box from above; or
   *  beside it. */
  brim?: number | "beside";
  /** An area's name is written in px at 100 % and pinned at `AreaPlace.head`: it grows with the world between these two
   *  zooms and keeps its size below and above them. `headSize` is its box in px at 100 % from that place, `wide`
   *  what it has for its lines. */
  head: { least: number; most: number };
  headSize: (area: Area, wide: number) => { w: number; h: number; dx: number; dy: number };
}
