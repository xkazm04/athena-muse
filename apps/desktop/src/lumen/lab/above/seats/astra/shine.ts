import type { Scene } from "./paint";
import type { Light, Review } from "./review";
import { outAt, wayOf, type Point } from "../../round";

const turn = Math.PI * 2;
const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The first t of the tree's cubic, including when traversed inwards. */
function trace(pen: CanvasRenderingContext2D, a: Point, b: Point, c: Point, d: Point, t: number) {
  pen.moveTo(a.x, a.y);
  if (t >= 1) return pen.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
  const x = mix(a, b, t), y = mix(b, c, t), z = mix(c, d, t);
  const u = mix(x, y, t), v = mix(y, z, t), end = mix(u, v, t);
  pen.bezierCurveTo(x.x, x.y, u.x, u.y, end.x, end.y);
}

export function shine(pen: CanvasRenderingContext2D, s: Scene, dots: ReadonlyMap<string, Point>, review: Review, light: Light) {
  const { ring, seats, colors, frame, eye, progress, omitted } = s;
  const time = progress * (light.depth + 1);
  const source = review.source?.id;
  const chosen = s.selected ?? (s.over && review.byId.has(s.over) ? s.over : null);
  const targets = s.preview ? review.items.filter(i => i.how === s.preview).map(i => i.id) : chosen ? [chosen] : [];
  const active = new Set(targets.flatMap(id => wayOf(ring, id)));
  const hue = (id: string) => s.hues[ring.areaOf.get(id) ?? ""] ?? 200;
  const radius = (d: number) => outAt(d, ring.deep) * frame.r * eye.z;
  const circle = (p: Point, r: number) => {
    pen.beginPath();
    pen.arc(p.x, p.y, r, 0, turn);
  };
  pen.save();
  pen.lineCap = "round";
  for (const { id, inward, step } of light.paths) {
    if (time <= step) continue;
    const up = ring.places.get(id)!.up!;
    const start = dots.get(up)!, end = dots.get(id)!;
    const a = seats.get(up)!, b = seats.get(id)!;
    const m = (radius(a.d) + radius(b.d)) / 2;
    const control = (angle: number) => ({ x: frame.cx + eye.x + Math.cos(angle) * m, y: frame.cy + eye.y + Math.sin(angle) * m });
    const kind = review.byId.get(id)?.how;
    const bright = active.has(id) || id === source;
    const strong = bright || kind === "clash";
    const color = kind === "clash" ? colors.bad : colors.line(hue(id));
    const t = Math.min(1, time - step);
    pen.beginPath();
    if (inward) trace(pen, end, control(b.a), control(a.a), start, t);
    else trace(pen, start, control(a.a), control(b.a), end, t);
    const alpha = omitted.has(id) ? 0.13 : bright || t < 1 ? 1 : s.preview ? 0.19 : chosen ? 0.32 : kind === "new" ? 0.98 : 0.8;
    pen.strokeStyle = color;
    pen.globalAlpha = alpha * 0.13;
    pen.lineWidth = strong ? 9 : 5;
    pen.stroke();
    pen.globalAlpha = alpha;
    pen.lineWidth = bright ? 2.8 : kind === "new" || b.d === 1 ? 2.1 : 1.45;
    pen.stroke();
    if (t < 1 || strong || kind === "new") {
      pen.lineWidth = t < 1 ? 2 : 0.8;
      pen.strokeStyle = colors.hot;
      pen.globalAlpha = alpha * (kind === "clash" ? 0.25 : 0.8);
      pen.stroke();
    }
  }

  // Draw collisions and the current focus last. Muted marks can still be picked.
  const rank = (id: string) => id === chosen ? 4 : id === source ? 3 : review.byId.get(id)?.how === "clash" ? 2 : review.byId.get(id)?.how === "new" ? 1 : 0;
  for (const { id, how } of [...review.items].sort((a, b) => rank(a.id) - rank(b.id))) {
    const p = dots.get(id)!;
    const on = Math.min(1, time - light.distance.get(id)!);
    if (on <= 0) continue;
    const isSource = id === source;
    const clash = how === "clash";
    const fresh = how === "new";
    const bud = fresh && review.byId.get(ring.places.get(id)!.up!)?.how === "new";
    const focus = chosen === id;
    const alpha = focus ? 1 : omitted.has(id) ? 0.24 : s.preview ? (s.preview === how ? 1 : .16) : !chosen ? 1 : isSource ? 0.65 : clash ? 0.73 : 0.45;
    const color = clash ? colors.bad : fresh ? (ring.places.get(id)?.state === "open" ? colors.you : colors.hot) : colors.name(hue(id));
    const r = (isSource ? 11 : clash ? 8.5 : bud ? 3 : fresh ? 7 : how === "changes" ? 4.5 : 5) * on;
    if (clash || isSource || focus) {
      const halo = pen.createRadialGradient(p.x, p.y, 0, p.x, p.y, 3.8 * r);
      halo.addColorStop(0, color);
      halo.addColorStop(1, "transparent");
      pen.globalAlpha = alpha * 0.34;
      pen.fillStyle = halo;
      pen.fillRect(p.x - 4 * r, p.y - 4 * r, 8 * r, 8 * r);
    }
    pen.globalAlpha = alpha * on;
    pen.fillStyle = colors.bg;
    circle(p, r + 1.4);
    pen.fill();
    pen.fillStyle = pen.strokeStyle = color;
    if (fresh && !bud) {
      pen.beginPath();
      for (let i = 0; i < 8; i++) {
        const d = i % 2 ? r * 0.4 : r * 1.26;
        pen.lineTo(p.x + d * Math.cos(turn * i / 8), p.y + d * Math.sin(turn * i / 8));
      }
      pen.closePath();
      pen.fill();
    } else if (how === "again") {
      circle(p, r * 0.84);
      pen.lineWidth = 1.7;
      pen.stroke();
    } else {
      circle(p, r);
      pen.fill();
      if (clash || how === "helps") {
        pen.save();
        pen.strokeStyle = colors.bg;
        pen.lineWidth = clash ? 2 : 1.35;
        pen.translate(p.x, p.y);
        if (clash) pen.rotate(turn / 8);
        pen.beginPath();
        pen.moveTo(-r * .57, 0); pen.lineTo(r * .57, 0);
        pen.moveTo(0, -r * .57); pen.lineTo(0, r * .57);
        pen.stroke();
        pen.restore();
      }
    }
    if (focus || isSource) {
      pen.lineWidth = 1.3;
      circle(p, Math.max(r + 5, 12) * on);
      pen.stroke();
    }
    if (omitted.has(id)) {
      pen.globalAlpha = 1;
      pen.strokeStyle = colors.dim;
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(p.x - 7, p.y + 7); pen.lineTo(p.x + 7, p.y - 7);
      pen.stroke();
    }
  }
  pen.restore();
}
