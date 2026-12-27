// The labels on their wires (ADR 0113): what each part of her is, and what fills it. The page writes them and
// says how they stand (`data-at`, `data-lit`, `data-now`); this file places them and draws their wires, and nothing
// else: colours, dashes and fades are the stylesheet's. Where she still stands in a window of another light, the
// wires end at its edge and go on inside it with that light's palette around them.

import type { Anchor, Box, LabelId, Light, Point, Stage, Twin } from "../types";
import { COLOURS } from "./colours";
import { dotOf, ON_TWIN, px, spread, type Standing, TIED, wireOf } from "./spread";
import { clamp } from "./springs";

const IDS: readonly LabelId[] = ["mind", "form", "hear", "twin", "light", "voice", "tone", "habit"];
const SVG = "http://www.w3.org/2000/svg";
const MARKS = ["data-at", "data-lit", "data-now"] as const;

/** Px between the oval and the outer edge of a label, as a share of the window. */
const PAD = { share: 0.165, least: 120, most: 330 };
export const padOf = (width: number): number => clamp(width * PAD.share, PAD.least, PAD.most);
const EDGE = 20;
/** Px between her words and the lowest wire. */
const OVER_WORDS = 5;
/** Until its real height is known. */
const USUAL_HEIGHT = 38;
const DOT = "3.2";
/** Further than any window reaches. A label that belongs to something that is not there waits out here. */
const FAR = 9999;
const AWAY: Point = [-FAR, 0];

interface Label {
  element: HTMLElement;
  high: number;
  wide: number;
  /** Where the page's own layout puts its corner, measured without what is done here. */
  home: Point;
  put: Point;
}
interface Wire {
  group: SVGGElement;
  path: SVGPathElement;
  dot: SVGCircleElement;
}

/** What it needs to know with every picture. */
export interface LabelsNow {
  stage: Stage;
  twin: Twin;
  twinShows: number;
  /** Her words, or null when none lie on the page. */
  words: Box | null;
  /** The light of the window she stands in, or null. */
  pane: { light: Light; x: number; y: number; rx: number; ry: number } | null;
}

let scenes = 0;

export class Labels {
  private readonly known = new Map<LabelId, Label>();
  private readonly wires: Record<LabelId, Wire>;
  private readonly inPane: Record<LabelId, Wire>;
  private readonly page: SVGGElement;
  private readonly pane: SVGGElement;
  /** What may be seen of the wires in the window, and of the ones around it. */
  private readonly inside: SVGClipPathElement;
  private readonly around: SVGClipPathElement;
  private readonly sizes: ResizeObserver | null;
  private readonly written = new Map<Element, Map<string, string>>();
  /** Where the labels may stand: the holder without its padding. */
  private room: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  private floor: number | null = null;

  constructor(
    private readonly holder: HTMLElement,
    svg: SVGSVGElement,
    private readonly calm: boolean,
  ) {
    const make = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => holder.ownerDocument.createElementNS(SVG, name);
    this.page = make("g");
    this.pane = make("g");
    this.inside = make("clipPath");
    this.around = make("clipPath");
    const wires = (into: SVGGElement) =>
      Object.fromEntries(
        IDS.map((id) => {
          const [group, path, dot] = [make("g"), make("path"), make("circle")];
          group.dataset.wire = id;
          group.setAttribute("data-at", "");
          dot.setAttribute("r", DOT);
          group.append(path, dot);
          into.append(group);
          return [id, { group, path, dot }];
        }),
      ) as unknown as Record<LabelId, Wire>;
    this.wires = wires(this.page);
    this.inPane = wires(this.pane);
    scenes += 1;
    for (const [clip, name] of [[this.inside, "inside"], [this.around, "around"]] as const) {
      clip.id = `lm-meeting-${name}-${scenes}`;
      clip.append(make("path"));
      clip.firstElementChild!.setAttribute("clip-rule", "evenodd");
    }
    this.pane.setAttribute("clip-path", `url(#${this.inside.id})`);
    this.pane.setAttribute("data-lumen", "");
    this.pane.setAttribute("display", "none");
    svg.append(this.inside, this.around, this.page, this.pane);
    this.sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.measure());
  }

  /** The window has another size. */
  measure(): void {
    const { holder } = this;
    const box = holder.getBoundingClientRect();
    const style = getComputedStyle(holder);
    const pad = (side: string) => parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
    this.room = { left: box.left + pad("left"), top: box.top + pad("top"), right: box.right - pad("right"), bottom: box.bottom - pad("bottom") };
    for (const l of this.known.values()) {
      const r = l.element.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      l.wide = r.width;
      l.high = r.height;
      l.home = [r.left - l.put[0], r.top - l.put[1]];
    }
  }

  move(dt: number, now: LabelsNow): void {
    this.find();
    const { bottom, top } = this.room;
    const floor = now.words ? Math.min(bottom, now.words.top - OVER_WORDS) : bottom;
    this.floor = this.floor === null || this.calm ? floor : this.floor + (floor - this.floor) * (1 - 0.86 ** (dt * 60));
    const standing: Standing[] = [];
    for (const id of IDS) {
      const l = this.known.get(id);
      const s = l && l.element.dataset.at ? this.stand(id, l, now, this.floor) : null;
      if (s) standing.push(s);
      else this.away(id, l);
    }
    for (const side of ["left", "right"] as const) {
      for (const s of spread(standing.filter((o) => o.side === side), top)) this.put(s, now);
    }
    this.window(now.pane);
  }

  /** The page keeps one element for each, always; it may be drawn after the scene was made. */
  private find(): void {
    for (const id of IDS) {
      const was = this.known.get(id);
      if (was?.element.isConnected) continue;
      const element = this.holder.querySelector<HTMLElement>(`[data-label="${id}"]`);
      if (was) this.sizes?.unobserve(was.element);
      if (!element) {
        this.known.delete(id);
        continue;
      }
      this.known.set(id, { element, high: USUAL_HEIGHT, wide: 0, home: [0, 0], put: [0, 0] });
      this.sizes?.observe(element);
    }
  }

  private stand(id: LabelId, l: Label, { stage, twin, twinShows }: LabelsNow, floor: number): Standing | null {
    const beside = twinShows > 0.3 ? twin.box : null;
    const pad = padOf(this.room.right);
    if (beside && (id === "twin" || id === "habit")) {
      const [u, v] = ON_TWIN[id];
      const end = twin.at(u, v);
      const x = Math.min(this.room.right - EDGE, beside.right + pad);
      return { id, side: "right", x, y: Math.round(end[1]) + 0.5, high: l.high, end, limit: this.room.bottom };
    }
    if (id === "habit") return null;
    const tied = TIED[id];
    const anchor: Anchor = beside ? tied.aside : tied.at;
    const side = beside || tied.left ? "left" : "right";
    const ring = stage.ring();
    const x = side === "left" ? Math.max(this.room.left + EDGE, ring.x - ring.rx - pad) : Math.min(this.room.right - EDGE, ring.x + ring.rx + pad);
    const limit = Math.round(floor) + 0.5;
    const [ex, ey] = stage.at(anchor);
    const y = Math.round(stage.css(0, anchor[1])[1]) + 0.5;
    return { id, side, x, y, high: l.high, end: [ex, Math.min(ey, limit)], limit, loose: !stage.form };
  }

  private put(s: Standing, { pane }: LabelsNow): void {
    const l = this.known.get(s.id)!;
    // it stands on its wire, with its outer edge at the wire's beginning
    this.shift(l, [s.x - l.home[0] - (s.side === "right" ? l.wide : 0), s.y - l.home[1] - l.high]);
    this.write(l.element, "data-side", s.side);
    const like = s.loose ? null : l.element;
    this.wire(this.wires[s.id], s, like);
    if (pane) this.wire(this.inPane[s.id], s, like);
  }

  private away(id: LabelId, l: Label | undefined): void {
    this.write(this.wires[id].group, "data-at", "");
    this.write(this.inPane[id].group, "data-at", "");
    if (l?.element.dataset.at) this.shift(l, AWAY);
  }

  private shift(l: Label, [x, y]: Point): void {
    if (Math.abs(l.put[0] - x) < 0.05 && Math.abs(l.put[1] - y) < 0.05) return;
    l.put = [x, y];
    l.element.style.transform = `translate(${px(x)}px, ${px(y)}px)`;
  }

  /** `like`: the label whose marks the wire carries; null when it has nowhere to go. */
  private wire({ group, path, dot }: Wire, s: Standing, like: HTMLElement | null): void {
    for (const mark of MARKS) {
      const value = like?.getAttribute(mark) ?? (mark === "data-at" ? "" : null);
      this.write(group, mark, value);
    }
    if (!like) return;
    const [x, y] = dotOf(s);
    this.write(path, "d", wireOf(s));
    this.write(dot, "cx", px(x));
    this.write(dot, "cy", px(y));
  }

  private window(pane: LabelsNow["pane"]): void {
    this.write(this.pane, "display", pane ? null : "none");
    this.write(this.page, "clip-path", pane ? `url(#${this.around.id})` : null);
    if (!pane) return;
    this.write(this.pane, "data-palette", COLOURS[pane.light].palette);
    const { x, y, rx, ry } = pane;
    const half = `a${px(rx)} ${px(ry)} 0 0 1`;
    const oval = `M${px(x - rx)} ${px(y)}${half} ${px(2 * rx)} 0${half} ${px(-2 * rx)} 0Z`;
    this.write(this.inside.firstElementChild!, "d", oval);
    this.write(this.around.firstElementChild!, "d", `M0 0H${FAR}V${FAR}H0Z${oval}`);
  }

  /** Touches the page only where something is new. */
  private write(to: Element, name: string, value: string | null): void {
    let had = this.written.get(to);
    if (!had) this.written.set(to, (had = new Map()));
    const next = value ?? "\0";
    if (had.get(name) === next) return;
    had.set(name, next);
    if (value === null) to.removeAttribute(name);
    else to.setAttribute(name, value);
  }

  dispose(): void {
    this.sizes?.disconnect();
    for (const g of [this.inside, this.around, this.page, this.pane]) g.remove();
    for (const { element } of this.known.values()) {
      element.style.transform = "";
      element.removeAttribute("data-side");
    }
    this.known.clear();
    this.written.clear();
  }
}
