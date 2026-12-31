// A canvas on Athena's page that is drawn only while something on it moves. It wears the colours the page has at this
// moment, so it is right in every light and in the colour the person chose, and it stands still for who asked for calm.

import { motionStilled } from "../../../../ui/look";

export type Rgb = readonly [r: number, g: number, b: number];

export interface Inks {
  /** Hers, the bright middle of her line, and the person's. */
  cool: Rgb;
  hot: Rgb;
  you: Rgb;
  /** On paper a line is ink: it has no light around it. */
  paper: boolean;
}

export const mix = (a: Rgb, b: Rgb, share: number): Rgb => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share];
export const ink = (c: Rgb, alpha: number): string => `rgba(${c.map(Math.round).join()},${alpha.toFixed(3)})`;

const hex = (text: string, or: Rgb): Rgb => {
  const found = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(text.trim());
  return found ? [parseInt(found[1]!, 16), parseInt(found[2]!, 16), parseInt(found[3]!, 16)] : or;
};
/** Any colour a sheet can say, as numbers: a canvas is asked, because a token may be a mixture. */
function rgbOf(c: CanvasRenderingContext2D, text: string, or: Rgb): Rgb {
  if (!text.trim()) return or;
  c.fillStyle = "#010203";
  c.fillStyle = text;
  const said = String(c.fillStyle);
  if (said !== "#010203" && said.startsWith("#")) return hex(said, or);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 1, 1);
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  c.clearRect(0, 0, 1, 1);
  c.restore();
  return [r!, g!, b!];
}

/** More than this between two pictures is not caught up with (seconds). */
const LONGEST = 0.05;

export abstract class Drawn {
  /** The window it is drawn over; nothing is drawn before that is known. */
  protected w = 0;
  protected h = 0;
  protected inks: Inks = { cool: [170, 196, 255], hot: [243, 247, 255], you: [255, 190, 122], paper: false };
  protected calm = motionStilled();
  private readonly c: CanvasRenderingContext2D | null;
  private readonly worn: MutationObserver | null = null;
  private frame = 0;
  private last = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.c = typeof CanvasRenderingContext2D === "undefined" ? null : canvas.getContext("2d");
    const page = canvas.closest("[data-lumen]");
    if (!this.c || !page) return;
    this.worn = new MutationObserver(() => this.wear());
    this.worn.observe(page, { attributes: true, attributeFilter: ["data-palette", "data-her", "data-accent", "style"] });
    this.wear();
  }

  size(w: number, h: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const [pw, ph] = [Math.round(w * dpr), Math.round(h * dpr)];
    [this.w, this.h] = [w, h];
    // one that is given its size again is empty
    if (this.canvas.width !== pw || this.canvas.height !== ph) [this.canvas.width, this.canvas.height] = [pw, ph];
    this.draw();
  }

  private wear(): void {
    const c = this.c;
    if (!c) return;
    const css = getComputedStyle(this.canvas);
    const of = (name: string, or: Rgb) => rgbOf(c, css.getPropertyValue(name), or);
    const bg = of("--lm-mt-bg", [4, 6, 12]);
    const next: Inks = { cool: of("--lm-mt-cool", this.inks.cool), hot: of("--lm-mt-hot", this.inks.hot), you: of("--lm-mt-you", this.inks.you), paper: bg[0] + bg[1] + bg[2] > 380 };
    if (JSON.stringify(next) === JSON.stringify(this.inks)) return;
    this.inks = next;
    this.draw();
  }

  /** Something is to move: it is drawn, picture by picture, until it stands. */
  protected ask(): void {
    if (this.frame || !this.c) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }
  private readonly step = (now: number): void => {
    const dt = this.last ? Math.min(LONGEST, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    const more = this.move(dt);
    this.draw();
    this.frame = more ? requestAnimationFrame(this.step) : 0;
  };

  private draw(): void {
    const c = this.c;
    if (!c || !this.w) return;
    const dpr = this.canvas.width / this.w;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    this.paint(c);
  }

  /** One step in time. False once nothing moves any more. */
  protected abstract move(dt: number): boolean;
  protected abstract paint(c: CanvasRenderingContext2D): void;

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.worn?.disconnect();
  }
}
