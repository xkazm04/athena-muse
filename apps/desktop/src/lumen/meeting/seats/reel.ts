// One of her films in the window (ADR 0109): scripts/athenas/films.mjs takes them from the living beings, and of a
// package this window takes them itself (lumen/athenas/films.ts); until then there is a still of her.
// A film that is unpacked takes 14.6 MB, and there are ten. So it is whole only while she wakes up or is
// awake, small while she comes into her seat, and in between there is only the one moment at which she rests.
// What cannot be had is simply not there: her seat stays empty and nothing breaks.

import films from "../films.json";
import { athenaFile } from "../../../lib/athenas";
import { FILM } from "../../athenas/seat";
import { cardOf } from "../../athenas/shelf";
import { stillOf } from "../../athenas/still";
import { isBuiltIn } from "../forms";
import type { AthenaForm, BuiltInForm, Light } from "../types";
import type { Unpacker } from "./unpack";

const { width: W, height: H, columns: COLUMNS, moments: MOMENTS } = films;
const ROWS = Math.ceil(MOMENTS / COLUMNS);

/** How large a film is unpacked: `SMALL` is enough for a seat at rest, and little enough for ten at once. */
export const WHOLE = 1;
export const SMALL = 0.5;

const RESTS: Partial<Record<BuiltInForm, Partial<Record<Light, number>>>> = films.rest;
/** A still has no moments before the one it shows. It only needs a few to come up in. */
const STILL_RESTS = 6;

const addressOf = (form: AthenaForm, light: Light): string => `${import.meta.env.BASE_URL}athenas/films/${form}-${light}.webp`;

/** Her film for a light; null where there is none. */
async function filmOf(form: AthenaForm, light: Light): Promise<{ file: Blob; rest: number } | null> {
  if (!isBuiltIn(form)) return cardOf(form)?.films?.includes(light) ? { file: await athenaFile(form, `film-${light}.webp`), rest: FILM.rest } : null;
  const rest = RESTS[form]?.[light];
  if (!rest) return null;
  const answer = await fetch(addressOf(form, light));
  return answer.ok ? { file: await answer.blob(), rest } : null;
}

/** Where a moment lies in the film. */
const cell = (moment: number): [x: number, y: number] => [(moment % COLUMNS) * W, Math.floor(moment / COLUMNS) * H];

/** A piece of a picture. */
export interface Cut {
  from: ImageBitmap | HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

export class Reel {
  private file: Blob | null = null;
  /** The moment at which she rests, as large as the film has it. */
  private still: ImageBitmap | null = null;
  private film: ImageBitmap | null = null;
  /** How large the film is, or will be in a moment; 0 is none. */
  private size = 0;
  private gone = false;
  /** The moment at which she is all there with her eyes closed. */
  rest = 0;

  constructor(
    readonly form: AthenaForm,
    readonly light: Light,
    private readonly unpacker: Unpacker,
  ) {}

  /** Her film is being unpacked, and there is nothing to run yet. */
  get waiting(): boolean {
    return this.size > 0 && !this.film;
  }

  /** Brings the film. Answers whether she can be had. */
  async load(): Promise<boolean> {
    try {
      const film = await filmOf(this.form, this.light);
      if (!film && isBuiltIn(this.form)) return false;
      this.rest = film?.rest ?? STILL_RESTS;
      const still = film ? await this.unpacker.run(film.file, { cut: [...cell(this.rest), W, H] }, () => !this.gone) : await stillOf(this.form, this.light);
      if (!still) return false;
      if (this.gone) {
        still.close();
        return false;
      }
      [this.file, this.still] = [film?.file ?? null, still];
      return true;
    } catch {
      return false;
    }
  }

  /** Unpacks the film, so that it can run. A larger one takes the place of a smaller one. */
  async open(size: number): Promise<void> {
    const { file } = this;
    if (!file || size <= this.size) return;
    this.size = size;
    const how = size === WHOLE ? {} : { size: [W * COLUMNS * size, H * ROWS * size] as const };
    const film = await this.unpacker.run(file, how, () => this.size === size, size === WHOLE);
    if (this.size !== size) return film?.close();
    this.film?.close();
    this.film = film;
    if (!film) this.size = 0;
  }

  /** It stands still: the one moment at which she rests is enough. */
  close(): void {
    this.size = 0;
    this.film?.close();
    this.film = null;
  }

  dispose(): void {
    this.gone = true;
    this.close();
    this.still?.close();
    this.still = this.file = null;
  }

  /** Her picture at the moment `at`; between two moments a little of both. */
  picture(at: number): Cut | null {
    const { film, still } = this;
    // without a film she is not seen before the moment at which she rests
    if (!film) return still && at >= this.rest ? { from: still, x: 0, y: 0, width: W, height: H } : null;
    const first = Math.min(MOMENTS - 1, Math.max(0, Math.floor(at)));
    const between = at - first;
    if (between < 0.01 || first + 1 >= MOMENTS) return cut(film, first);
    return blend(cut(film, first), cut(film, first + 1), between);
  }
}

function cut(film: ImageBitmap, moment: number): Cut {
  const size = film.width / (W * COLUMNS);
  const [x, y] = cell(moment);
  return { from: film, x: x * size, y: y * size, width: W * size, height: H * size };
}

let mixing: HTMLCanvasElement | null = null;

/** Two moments become one picture before it meets its neighbours, or one would shine through the other. */
function blend(a: Cut, b: Cut, share: number): Cut {
  mixing ??= document.createElement("canvas");
  if (mixing.width !== W) [mixing.width, mixing.height] = [W, H];
  const c = mixing.getContext("2d")!;
  c.globalCompositeOperation = "copy";
  c.globalAlpha = 1;
  c.drawImage(a.from, a.x, a.y, a.width, a.height, 0, 0, W, H);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = share;
  c.drawImage(b.from, b.x, b.y, b.width, b.height, 0, 0, W, H);
  return { from: mixing, x: 0, y: 0, width: W, height: H };
}
