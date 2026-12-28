// A project's emblem on the page: the flower of flower.ts in lines, and round it the ring of its steps. It is drawn once
// for a size and a palette, and then it is a picture: forty of them cost nothing while the page is scrolled.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type Kind, kindOf, type Petal, petals, petalsOf, pointOf, RING } from "./flower";
import type { Item } from "./model";

/** From one point of a line to the next, of a petal's length. */
const POINTS = 18;
/** The light comes from above and a little from the side: where that is, as a direction. */
const LIGHT = [-0.45, -0.89] as const;
/** So wide a flower has all of its lines; a smaller one has fewer, or they would run together. */
const FULL_PX = 150;
/** The light in a heart that waits is so many rings. */
const GLOWS = 12;

/** The palette and the light may change while the page stands. */
function usePaint(): string {
  const read = () => {
    const { palette, theme } = document.documentElement.dataset;
    return `${palette} ${theme}`;
  };
  const [paint, setPaint] = useState(read);
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const watch = new MutationObserver(() => setPaint(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette", "data-theme"] });
    return () => watch.disconnect();
  }, []);
  return paint;
}

export function Flower({ item }: { item: Item }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const paint = usePaint();
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const read = () => setSize(canvas.clientWidth);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(read);
    watch.observe(canvas);
    return () => watch.disconnect();
  }, []);
  const { id, steps } = item;
  const waits = item.life === "waits";
  useLayoutEffect(() => {
    if (ref.current && size) draw(ref.current, size, id, steps, waits);
  }, [size, paint, id, steps, waits]);
  return <canvas ref={ref} className="lm-pp-projects__flower" data-life={item.life} aria-hidden="true" />;
}

interface Inks {
  own: string;
  hot: string;
  you: string;
  ground: string;
}

function draw(canvas: HTMLCanvasElement, size: number, id: string, steps: Item["steps"], waits: boolean): void {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * dpr);
  const c = canvas.getContext("2d");
  if (!c) return;
  // the sheet says the colours: its own, the brightest, the person's, and the ground a petal covers what is under it with
  const { color: own, fill: hot, stroke: you, outlineColor: ground } = getComputedStyle(canvas);
  const inks: Inks = { own, hot, you: waits ? you : hot, ground };
  const r = size / 2;
  c.setTransform(r * dpr, 0, 0, r * dpr, r * dpr, r * dpr);
  c.lineCap = c.lineJoin = "round";
  const kind = kindOf(id);
  const shown = petalsOf(steps);
  if (!shown.length) stalk(c, r, inks);
  for (const p of petals(kind, steps)) petal(c, r, p, shown.length ? kind : { ...kind, bend: 0, widest: 0.46, full: 0.85 }, inks, !shown.length);
  if (shown.length) heart(c, r, kind, inks, waits);
  ring(c, r, shown, inks);
}

function petal(c: CanvasRenderingContext2D, r: number, p: Petal, kind: Kind, { own, hot, ground }: Inks, closed: boolean): void {
  const line = (side: number) => {
    for (let i = 0; i <= POINTS; i++) {
      const [x, y] = pointOf(p, kind, i / POINTS, side);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
  };
  const edge = () => {
    c.beginPath();
    line(-1);
    for (let i = POINTS; i >= 0; i--) c.lineTo(...pointOf(p, kind, i / POINTS, 1));
    c.closePath();
  };
  const ahead = p.state === "ahead" && !closed;
  edge();
  c.globalAlpha = 1;
  c.fillStyle = ground;
  c.fill();
  c.strokeStyle = own;
  if (ahead) {
    c.setLineDash([0.4 / r, 4 / r]);
    c.lineWidth = 1.5 / r;
    c.globalAlpha = 0.8;
    c.stroke();
    c.setLineDash([]);
    return;
  }
  const now = p.state === "now";
  // a breath of its colour, stronger to the tip
  const [tx, ty] = pointOf(p, kind, 1, 0);
  const wash = c.createLinearGradient(0, 0, tx, ty);
  wash.addColorStop(0, ground);
  wash.addColorStop(1, now ? hot : own);
  c.globalAlpha = now ? 0.2 : 0.24;
  c.fillStyle = wash;
  c.fill();
  const lines = Math.max(5, Math.round((kind.lines * Math.min(1, r / (FULL_PX / 2)) * (p.row ? 0.6 : 1)) / 2) * 2 + 1);
  const [ax, ay] = [Math.cos(p.at), Math.sin(p.at)];
  for (let i = 0; i < lines; i++) {
    const side = (i / (lines - 1)) * 2 - 1;
    // it is a bowl: the side that turns to the light is brighter
    const lit = 0.5 - 0.5 * side * (ax * -LIGHT[0] + ay * -LIGHT[1]) * -1;
    c.beginPath();
    line(side);
    c.strokeStyle = now || lit > 0.8 ? hot : own;
    c.globalAlpha = Math.abs(side) === 1 ? 0.95 : 0.34 + 0.6 * lit;
    c.lineWidth = (Math.abs(side) === 1 ? 1.5 : 0.7 + 0.6 * lit) / r;
    c.stroke();
  }
}

function stalk(c: CanvasRenderingContext2D, r: number, { own }: Inks): void {
  c.strokeStyle = own;
  c.lineWidth = 1.6 / r;
  c.globalAlpha = 0.7;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(0.03, 0.4, -0.05, 0.94);
  c.moveTo(0, 0.5);
  c.quadraticCurveTo(0.22, 0.42, 0.3, 0.18);
  c.quadraticCurveTo(0.06, 0.22, 0, 0.5);
  c.stroke();
}

function heart(c: CanvasRenderingContext2D, r: number, kind: Kind, { own, hot, you, ground }: Inks, waits: boolean): void {
  const wide = 0.15;
  // its own light, as rings that grow weaker: a gradient to nothing would go through grey on a light ground
  if (waits) {
    c.fillStyle = you;
    c.globalAlpha = 0.045;
    for (let k = 1; k <= GLOWS; k++) {
      c.beginPath();
      c.arc(0, 0, wide + (0.26 * k) / GLOWS, 0, 2 * Math.PI);
      c.fill();
    }
  }
  c.globalAlpha = 1;
  c.fillStyle = ground;
  c.beginPath();
  c.arc(0, 0, wide * 0.8, 0, 2 * Math.PI);
  c.fill();
  c.fillStyle = c.strokeStyle = waits ? you : hot;
  const dot = (x: number, y: number, px: number) => {
    c.beginPath();
    c.arc(x, y, px / r, 0, 2 * Math.PI);
    c.fill();
  };
  if (kind.heart === "threads")
    for (let i = 0; i < 13; i++) {
      const at = (i / 13) * 2 * Math.PI + kind.turn;
      const far = wide * (i % 2 ? 1.5 : 1.15);
      const [x, y] = [Math.sin(at) * far, -Math.cos(at) * far];
      c.lineWidth = 0.8 / r;
      c.beginPath();
      c.moveTo(x * 0.25, y * 0.25);
      c.lineTo(x, y);
      c.stroke();
      dot(x, y, 1.5);
    }
  // each seed a golden turn on from the one before
  else if (kind.heart === "seeds") for (let i = 0; i < 26; i++) dot(Math.sin(i * 2.4) * wide * Math.sqrt(i / 26) * 1.15, -Math.cos(i * 2.4) * wide * Math.sqrt(i / 26) * 1.15, 1.25);
  else
    for (const k of [1, 0.66, 0.3]) {
      c.lineWidth = 1.2 / r;
      c.beginPath();
      c.arc(0, 0, wide * k, 0, 2 * Math.PI);
      if (k === 0.3) c.fill();
      else c.stroke();
    }
  c.strokeStyle = own;
}

/** The road, closed to a ring: it begins at the top, each step over its petal. */
function ring(c: CanvasRenderingContext2D, r: number, steps: Item["steps"], { own, hot, you }: Inks): void {
  const each = (2 * Math.PI) / steps.length;
  const gap = steps.length > 1 ? 5 / (r * RING) : 0;
  steps.forEach((s, i) => {
    const middle = i * each - Math.PI / 2;
    c.strokeStyle = s.state === "now" ? you : s.state === "done" ? hot : own;
    c.lineWidth = (s.state === "now" ? 3.2 : s.state === "done" ? 1.8 : 1.6) / r;
    c.globalAlpha = s.state === "ahead" ? 0.8 : 1;
    c.setLineDash(s.state === "ahead" ? [0.1 / r, 5 / r] : []);
    c.beginPath();
    c.arc(0, 0, RING, middle - each / 2 + gap, middle + each / 2 - gap);
    c.stroke();
  });
  c.setLineDash([]);
  c.globalAlpha = 1;
}
