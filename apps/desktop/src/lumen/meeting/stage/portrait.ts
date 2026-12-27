// The words the twin's portrait is cut out of (ADR 0113): the person's own sentences, set in rows inside the side
// view of a plain head, bright where light would fall on it. They are set once, at the size they are needed. Every
// habit has a layer of its own, so that its places can light up alone.

import type { TwinPiece } from "../types";
import type { Rgb255, TwinColours } from "./colours";
import { FACE, whenFaceComes } from "./faces";
import { ASPECT, BACK, FRONT, RELIEF } from "./profile";

export const ROWS = 28;
const WEIGHT = 640;
/** The letters are a little higher than their row, so the rows close into a surface. */
const LETTERS = 1.04;
const BASELINE = 0.8;
/** The darkest place still shows its words. */
const DARKEST = 58;
const LIGHTS = 1.1;

const css = ([r, g, b]: Rgb255) => `rgb(${r} ${g} ${b})`;

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const x = canvas.getContext("2d");
  return x && [canvas, x];
}

/** How the light lies on the head, as something the words can be cut out with. */
function reliefOf(): HTMLCanvasElement | null {
  const made = canvasOf(RELIEF.width, RELIEF.height);
  if (!made) return null;
  const [canvas, x] = made;
  const image = x.createImageData(RELIEF.width, RELIEF.height);
  const bytes = atob(RELIEF.bytes);
  for (let i = 0; i < bytes.length; i++) {
    image.data.fill(255, i * 4, i * 4 + 3);
    image.data[i * 4 + 3] = Math.min(255, DARKEST + bytes.charCodeAt(i) * LIGHTS);
  }
  x.putImageData(image, 0, 0);
  return canvas;
}

/** The outline of the head, so many px high. */
function outline(high: number): Path2D {
  const p = new Path2D();
  const last = FRONT.length - 1;
  FRONT.forEach((x, i) => p.lineTo(x * high, (i / last) * high));
  for (let i = last; i >= 0; i--) p.lineTo(BACK[i]! * high, (i / last) * high);
  p.closePath();
  return p;
}

export interface Portrait {
  /** Px of the page it was set for. */
  high: number;
  all: HTMLCanvasElement;
  habits: ReadonlyMap<string, HTMLCanvasElement>;
}

/** Where a row of words begins. They begin before the face, and never one under the other. */
function begins(row: number, high: number, letters: number): number {
  const front = FRONT[Math.min(FRONT.length - 1, Math.round((row / ROWS) * (FRONT.length - 1)))]!;
  return Math.max(0, front - 0.06) * high - ((row * 37) % 23) * letters * 0.16;
}

export class Words {
  private relief: HTMLCanvasElement | null = null;
  private pieces: TwinPiece[] = [];

  /** `again`: the face they are written in came later than they did. */
  take(lines: readonly (readonly TwinPiece[])[], again: () => void): void {
    // two words that lie in two pieces do not run into one another; a comma stays with its word
    const apart = ({ k, t }: TwinPiece, i: number, line: readonly TwinPiece[]) => ({ k, t: /\S$/.test(t) && /^[\p{L}\p{N}]/u.test(line[i + 1]?.t ?? "") ? `${t} ` : t });
    this.pieces = lines.flatMap((line) => [...line.map(apart), { k: "", t: "   " }]);
    whenFaceComes(`${WEIGHT} 20px ${FACE}`, this.pieces.map((p) => p.t).join(""), again);
  }

  /** Null when there is nothing to set, or nothing to draw on. */
  set(high: number, ratio: number, colours: TwinColours): Portrait | null {
    if (!this.pieces.some((p) => p.t.trim())) return null;
    const all = this.layer(high, ratio, (x, width) => {
      const ramp = x.createLinearGradient(0, 0, width, 0);
      ramp.addColorStop(0, css(colours.front));
      ramp.addColorStop(0.55, css(colours.front));
      ramp.addColorStop(1, css(colours.back));
      return ramp;
    });
    if (!all) return null;
    const habits = new Map<string, HTMLCanvasElement>();
    for (const k of new Set(this.pieces.map((p) => p.k))) {
      const own = k && this.layer(high, ratio, () => css(colours.edge), k);
      if (own) habits.set(k, own);
    }
    return { high, all, habits };
  }

  private layer(
    high: number,
    ratio: number,
    ink: (x: CanvasRenderingContext2D, width: number) => string | CanvasGradient,
    only?: string,
  ): HTMLCanvasElement | null {
    const px = Math.max(2, Math.round(high * ratio));
    const width = Math.ceil(px * ASPECT) + 2;
    const made = canvasOf(width, px);
    this.relief ??= reliefOf();
    if (!made || !this.relief) return null;
    const [canvas, x] = made;
    x.save();
    x.clip(outline(px));
    x.fillStyle = ink(x, width);
    this.write(x, px, width, only);
    x.restore();
    x.globalCompositeOperation = "destination-in";
    x.imageSmoothingQuality = "high";
    x.drawImage(this.relief, 0, 0, width, px);
    return canvas;
  }

  /** Row after row, the sentences again and again until the head is full. */
  private write(x: CanvasRenderingContext2D, high: number, width: number, only?: string): void {
    const row = high / ROWS;
    const letters = row * LETTERS;
    x.font = `${WEIGHT} ${letters}px ${FACE}`;
    x.textBaseline = "alphabetic";
    const widths = this.pieces.map((p) => x.measureText(p.t).width);
    const least = letters * 0.1;
    for (let r = 0; r <= ROWS; r++) {
      let at = begins(r, high, letters);
      for (let k = (r * 5) % this.pieces.length; at < width; k = (k + 1) % this.pieces.length) {
        const piece = this.pieces[k]!;
        if (only === undefined || piece.k === only) x.fillText(piece.t, at, (r + BASELINE) * row);
        at += Math.max(least, widths[k]!);
      }
    }
  }
}
