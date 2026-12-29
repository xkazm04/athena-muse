// How she sits in the row of the eleven (ADR 0109): where in her picture the film looks, and when. The eleven were
// placed by eye (scripts/athenas/films.mjs); here it comes out of her places. What is made of it, a film or for the
// time being a still, is laid out by the same script (public/athenas/matter/film.js).

import type { AthenaPlaces } from "../../lib/contract";
import list from "../meeting/films.json";
import { faceOf, headOf } from "./place";
import { bringOnce } from "./script";

/** What a seat looks at, in points of her picture, and the seconds of her waking it shows. */
export interface SeatView {
  x: number;
  eyes: number;
  chin: number;
  from: number;
  rest: number;
  /** She grows fainter over so many px of the film at its upper edge. */
  top: number;
  /** So much larger than by the way from her eyes to her chin alone. */
  size: number;
  /** How strong the strongest of her is at the size of a seat at least, 0 to 1: she gets light or ink for it. */
  least: number;
}

/** How a film is laid out, and the moment at which she rests. */
export interface FilmShape {
  width: number;
  height: number;
  columns: number;
  moments: number;
  rest: number;
}
const { width, height, columns, moments } = list;
/** Everybody rests at the same moment: the one the eleven have. */
export const FILM: FilmShape = { width, height, columns, moments, rest: list.rest.flock.night };

/** Seconds of waking: before the first there is nothing of her to see, and at the second she is all there. Whatever
 *  she looks like, embers come together in the same time. */
const COMES = { from: 1.5, rest: 3.9 };
/** Nobody looked at her hair before she came: high hair ends softly, and not along the edge of a picture. */
const TOP = 26;
/** As strong as most of the built-in ones are in their seats; the faintest has 0.56. By day and by night. */
const LEAST = 0.7;
export function seatOf(places: AthenaPlaces): SeatView {
  const { eyes, chin } = faceOf(places);
  const line = (eyes[0][1] + eyes[1][1]) / 2;
  return {
    // a head that is turned has its chin beside the middle of its eyes: the seat is under both
    x: ((eyes[0][0] + eyes[1][0]) / 2 + chin[0]) / 2,
    eyes: line,
    chin: chin[1],
    size: (chin[1] - line) / headOf(places),
    ...{ top: TOP, least: LEAST },
    ...COMES,
  };
}

/** Works that can stop at every `yield`. */
type Work = Generator<void, void, void>;
type Rgb255 = readonly number[];

/** What public/athenas/matter/film.js puts on the page. */
export interface FilmKit {
  secondOf(moment: number, seat: SeatView, film: FilmShape): number;
  heldAt(second: number, seat: SeatView): { eyes: Record<"left" | "right" | "x" | "y", number>; head: Record<"yaw" | "pitch" | "roll", number> };
  placeOf(seat: SeatView, film: FilmShape, larger?: number): { W: number; H: number; dpr: number; to: [number, number, number]; line: number };
  offTheGround(data: Uint8ClampedArray, seat: SeatView, film: FilmShape, ground: Rgb255): Work;
  inHerNight(data: Uint8ClampedArray, seat: SeatView, film: FilmShape): Work;
  take(how: {
    seat: SeatView;
    film: FilmShape;
    sheet: HTMLCanvasElement;
    ground(): Rgb255;
    play(second: number): Work;
    paint(at: ReturnType<FilmKit["placeOf"]>): CanvasImageSource;
    canvas(width: number, height: number): HTMLCanvasElement;
    apart?: boolean;
  }): Work;
  whole(work: Work): void;
  QUALITY: number;
}

export async function filmKit(): Promise<FilmKit> {
  await bringOnce("matter/film.js");
  const { FilmKit: kit } = window as unknown as { FilmKit?: FilmKit };
  if (!kit) throw new Error("matter/film.js does not say how a film is taken");
  return kit;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  [c.width, c.height] = [width, height];
  return c;
}
