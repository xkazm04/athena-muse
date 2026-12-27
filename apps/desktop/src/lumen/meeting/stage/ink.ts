// Your own hand on the line (ADR 0113). A point is kept with the moment it was drawn, so a quick stroke comes
// out thinner than a slow one, as a pen does. Heights are measured from the line: the ink moves with it. Only
// strokes are kept, never sent anywhere from here.

import type { Stroke } from "../types";

type Pen = [x: number, fromLine: number, seconds: number];

/** Px: nearer than this the pen has not moved. */
const NEAR = 1.6;
const WIDEST = 3.1;
const THINNEST = 0.9;
/** Px of air around a signature that is drawn again somewhere else. */
const MARGIN = 16;

export class Ink {
  strokes: Stroke[] = [];
  private current: Stroke | null = null;
  private began = 0;
  private t = 0;

  move(dt: number): void {
    this.t += dt;
  }

  down(x: number, fromLine: number): void {
    this.current = { p: [[x, fromLine, 0]], len: 0 };
    this.began = this.t;
    this.strokes.push(this.current);
  }

  to(x: number, fromLine: number): void {
    const stroke = this.current;
    if (!stroke) return;
    const last = stroke.p[stroke.p.length - 1]!;
    const step = Math.hypot(x - last[0], fromLine - last[1]);
    if (step < NEAR) return;
    stroke.len += step;
    stroke.p.push([x, fromLine, this.t - this.began]);
  }

  up(): void {
    this.current = null;
  }

  get writing(): boolean {
    return this.current !== null;
  }

  clear(): void {
    this.strokes = [];
    this.current = null;
  }

  /** The window got wider or narrower: what is written stays in its middle. */
  shift(dx: number): void {
    for (const s of this.strokes) for (const p of s.p) p[0] += dx;
  }

  /** The caller has set the colour, and the light around it, if there is any. */
  draw(x: CanvasRenderingContext2D, y: number): void {
    for (const s of this.strokes) {
      // the light once for a whole stroke: around each of its many short pieces it costs more than all the rest
      if (x.shadowBlur) {
        x.beginPath();
        s.p.forEach((p, i) => (i ? x.lineTo(p[0], y + p[1]) : x.moveTo(p[0], y + p[1])));
        x.lineWidth = 2;
        x.stroke();
      }
      x.save();
      x.shadowBlur = 0;
      x.shadowColor = "transparent";
      drawStroke(x, s.p, 0, y, 1);
      x.restore();
    }
  }

  /** The whole signature, as large as it fits, in another canvas. */
  into(canvas: HTMLCanvasElement, colour: string): boolean {
    const all = this.strokes.flatMap((s) => s.p);
    const x = canvas.getContext("2d");
    if (!all.length || !x) return false;
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = Math.min(canvas.width / (right - left + MARGIN), canvas.height / (bottom - top + MARGIN));
    x.clearRect(0, 0, canvas.width, canvas.height);
    x.lineCap = "round";
    x.strokeStyle = colour;
    const atX = (canvas.width - (left + right) * scale) / 2;
    const atY = (canvas.height - (top + bottom) * scale) / 2;
    for (const s of this.strokes) drawStroke(x, s.p, atX, atY, scale);
    return true;
  }
}

/** How wide the pen is at this speed, in px a second. */
export const penWidth = (speed: number): number => WIDEST - Math.min(1.9, speed / 900);

function drawStroke(x: CanvasRenderingContext2D, points: readonly Pen[], atX: number, atY: number, scale: number): void {
  const first = points[0];
  if (first && points.length === 1) {
    // a dot over an i
    x.beginPath();
    x.arc(atX + first[0] * scale, atY + first[1] * scale, Math.max(THINNEST, WIDEST * scale) / 2, 0, 7);
    x.fillStyle = x.strokeStyle;
    x.fill();
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const speed = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.008, b[2] - a[2]);
    x.beginPath();
    x.lineWidth = Math.max(THINNEST, penWidth(speed) * Math.max(scale, 0.5));
    x.moveTo(atX + a[0] * scale, atY + a[1] * scale);
    x.lineTo(atX + b[0] * scale, atY + b[1] * scale);
    x.stroke();
  }
}
