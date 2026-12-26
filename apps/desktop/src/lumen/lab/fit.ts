// The canvas always fits its window. How large the letters are and how much a card says is found by
// measuring: the words of every name are measured once (`Reading`), every size of letter and window follows
// by arithmetic (plan.ts), richest first, and then the page is set for real and held to what stands there.
// It runs before the browser paints and writes only sizes and places: a card is moved, never made again, so
// it stays the same card from the first grid to the ordered page.

import type { AreaView, CanvasView } from "./model";
import { cardHeight, deal, dealt, gridHeight, grouped, leadAt, measuresOf, orderHeight, planGrid, planOrder, rowsAcross, stack, stepsFor, type CardText, type GridPlan, type Hidden, type Measures, type OrderPlan, type Step } from "./plan";
import { measureIn, piecesOf, type Text } from "./text";

export interface Room {
  width: number;
  height: number;
}

/** How the canvas is set: its step, the tracks of each part (or the cards across the grid), and what a card
 *  could not show. */
export interface Fit {
  step: number;
  k: number;
  tracks: readonly number[];
  /** How many points a card does not show, and whether all of those are drafts. */
  more: Record<string, { n: number; drafts: boolean }>;
  hidden: Hidden;
  /** A card says how many ideas touch it, not which. */
  counted: boolean;
}
const NONE: Hidden = new Set();
/** By card, the points that give way before the others, the first to go first. */
type Gives = ReadonlyMap<string, readonly string[]>;
export const UNSET: Fit = { step: 0, k: 1, tracks: [], more: {}, hidden: NONE, counted: false };

/** Room left over goes to the cards, up to this much of their own height: taller, they read as empty. */
const STRETCH = 0.5;
/** A column that stands lower than the others spreads its points, up to this much air between two, in ems:
 *  more, and the page would keep a different time in each column. */
const SPREAD = 0.5;
/** From this many free lines on, an area's picture stands in them instead of in the card's head. */
const ROOMY = 3;
/** Letters this many steps larger are worth a new arrangement; fewer, the cards stay where they are. */
export const WORTH = 4;

/** The weights the sheet sets the names in (lab.css), so they are measured as they are drawn. */
const WEIGHT = { point: 450, draft: 400, group: 450, bang: 750 } as const;

interface Place {
  el: HTMLElement;
  x: number;
  y: number;
  w: number;
  h: number | null;
  /** Px of the card's height its points leave free. */
  spare?: number;
}
type Plan = OrderPlan | GridPlan;

/** The face an element is set in, measured: a heading has its own with some looks, and Arabic is never spaced. */
function faceOf(el: Element | null): (words: string, weight?: number, after?: number) => Text {
  const style = el ? getComputedStyle(el) : null;
  const measure = measureIn(style?.fontFamily ?? "");
  const spacing = style ? (parseFloat(style.letterSpacing) || 0) / (parseFloat(style.fontSize) || 1) : 0;
  const own = style ? parseInt(style.fontWeight) || 400 : 400;
  return (words, weight = own, after = 0) => piecesOf(words, weight, measure, spacing, after);
}
const widthOf = (text: Text) => text.reduce((a, p) => a + p.space + p.width, 0);

const heightOf = (el: HTMLElement) => el.getBoundingClientRect().height;
const px = (v: number) => `${Math.round(v * 100) / 100}px`;

/** One lab on its canvas, its words measured: good for every window until the lab or the letters change. */
export class Reading {
  private readonly els: Map<string, HTMLElement>;
  private readonly parts: Text[];
  /** Whether a part of the sentence is written in Arabic letters. */
  private readonly deep: boolean;
  private readonly columns: CardText[][];
  private readonly under: CardText[];
  private readonly grid: CardText[];
  /** The sentence over a grid, and the name that stands for one too long. */
  private readonly head: { said: Text; name: Text } | null;
  /** The drafts of each card, the oldest first, and the most points any card holds. */
  private readonly drafts: Map<string, string[]>;
  private readonly points: number;
  /** The ideas that stand in a card, by id. */
  private readonly ideas: string[];

  constructor(
    private readonly host: HTMLElement,
    view: CanvasView,
    /** The app's smallest letters, in px. */
    private readonly floor: number,
    /** The points of a clash, whose mark stands on the line of their last word. */
    clash: ReadonlySet<string>,
    /** The word over the ideas of no area. */
    ideas: string,
  ) {
    this.els = new Map([...host.querySelectorAll<HTMLElement>("[data-item]")].map((el) => [el.dataset.item!, el]));
    this.deep = (view.columns ?? []).some((c) => /[\u0600-\u06ff]/.test(c.words));
    // a sheet's `font` is void while a length in it is unset, and a heading would be read in the text's face
    if (!host.style.getPropertyValue("--lm-lab-k")) {
      const plain = stepsFor(0, floor).at(-1)!;
      this.dress(plain, this.measures(plain));
    }
    const text = faceOf(host);
    const title = faceOf(host.querySelector(".lm-lab-card__head"));
    const part = faceOf(host.querySelector(".lm-lab-part"));
    // the sign, and the space before it that never breaks
    const bang = widthOf(text("! !", WEIGHT.bang)) - widthOf(text("!", WEIGHT.bang));
    const card = (a: AreaView, across: boolean): CardText => ({
      id: a.area.id,
      name: title(a.area.name),
      groups: a.groups.map((g) => ({
        name: g.name === null ? null : text(g.name, WEIGHT.group),
        points: g.points.map((p) => ({ id: p.id, text: text(p.name, p.state === "draft" ? WEIGHT.draft : WEIGHT.point, clash.has(p.id) ? bang : 0) })),
      })),
      ideas: a.ideas.map((i) => text(i.name, WEIGHT.point)),
      across,
    });
    const lone: CardText[] = view.ideas.length ? [{ id: "ideas", name: title(ideas), groups: [], ideas: view.ideas.map((i) => text(i.name, WEIGHT.point)), across: !!view.columns, lone: true }] : [];
    this.parts = (view.columns ?? []).map((c) => part(c.words));
    this.columns = (view.columns ?? []).map((c) => c.areas.map((a) => card(a, false)));
    this.under = view.columns ? [...view.under.map((a) => card(a, true)), ...lone] : [];
    this.grid = view.columns ? [] : [...view.areas.map((a) => card(a, false)), ...lone];
    const over = this.els.get("lead");
    const lead = faceOf(over ?? null);
    this.head = over ? { said: lead(over.querySelector(".lm-lab-lead__said")!.textContent ?? ""), name: lead(over.querySelector(".lm-lab-lead__name")!.textContent ?? "") } : null;
    this.drafts = new Map(view.areas.map((a) => [a.area.id, a.points.filter((p) => p.state === "draft").map((p) => p.id)]));
    this.points = Math.max(0, ...view.areas.map((a) => a.points.length));
    this.ideas = view.areas.flatMap((a) => a.ideas.map((i) => i.id));
  }

  /** Whether what the person decided still stands in its named groups in this room: past it the panel gives way.
   *  Drafts give way before it does. */
  namesFit(room: Room, keep: ReadonlySet<string>): boolean {
    const steps = stepsFor(room.height, this.floor);
    return this.fits(room, steps[grouped(steps)]!, NONE) || this.fits(room, steps[grouped(steps)]!, this.hide(Infinity, 0, this.givesWay(keep)));
  }

  /** The points that give way before the others do, by card, the first to go first: the drafts, the oldest first,
   *  but not those in `keep`. With `drafts` the person asked to see those, so what they decided goes for them, the
   *  last ones first and what is in `keep` after the rest. */
  private givesWay(keep: ReadonlySet<string>, drafts = false): Gives {
    return new Map(
      this.cards().map((card) => {
        const own = this.drafts.get(card.id) ?? [];
        if (!drafts) return [card.id, own.filter((id) => !keep.has(id))];
        const theirs = card.groups.flatMap((g) => g.points.map((p) => p.id)).filter((id) => !own.includes(id)).reverse();
        return [card.id, [...theirs.filter((id) => !keep.has(id)), ...theirs.filter((id) => keep.has(id))]];
      }),
    );
  }

  /** The last step that takes nothing from what the person decided. Ideas that just came are not only counted
   *  there while drafts can still give way for them. */
  private whole(room: Room, steps: readonly Step[], keep: ReadonlySet<string>): number {
    const last = grouped(steps);
    const news = this.ideas.some((id) => keep.has(id));
    return news && this.fits(room, steps[last - 1]!, this.hide(Infinity, 0, this.givesWay(keep))) ? last - 1 : last;
  }

  /** Sets the canvas in `room` as rich as it fits, and answers how. Where not all of it does, drafts nobody has
   *  decided on give way first, the oldest first, and only when the rest alone is too much do the groups lose
   *  their names and a card counts points of both kinds; with `drafts` the person asked to see those, and they
   *  stay while the rest gives way. `keep` are the points that stay on their card whatever goes: a clash, what just changed, what
   *  the question is about. `was` is how it stood: its cards keep their arrangement while that fits and no other
   *  gives clearly larger letters. */
  set(room: Room, keep: ReadonlySet<string>, was?: Fit, drafts = false): Fit {
    const steps = stepsFor(room.height, this.floor);
    const last = steps.length - 1;
    let limit = drafts ? last : this.whole(room, steps, keep);
    const stay = drafts ? new Set([...this.drafts.values()].flat()) : keep;
    const gives = this.givesWay(keep, drafts);
    let shown = this.points;
    let waiting = Math.max(0, ...[...gives.values()].map((ids) => ids.length));
    let hidden = NONE;
    if (!this.fits(room, steps[limit]!, NONE)) {
      // as many of those that give way first as leave the rest its place
      let [low, high] = [0, waiting];
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (this.fits(room, steps[limit]!, this.hide(Infinity, mid, gives))) low = mid;
        else high = mid - 1;
      }
      waiting = low;
      hidden = this.hide(Infinity, waiting, gives);
      if (!waiting && !this.fits(room, steps[limit]!, hidden)) limit = last;
      // the names do not fit at the last step either: as many points a card as do, the rest counted
      while (shown > 0 && !this.fits(room, steps[limit]!, hidden)) hidden = this.hide(--shown, waiting, gives, stay);
    }
    const best = this.richest(room, steps, limit, hidden);
    const same = was?.tracks.length ? this.richest(room, steps, limit, hidden, was.tracks) : null;
    const stands = !!same && (!best || same.step <= best.step + WORTH);
    let step = (stands ? same : best)?.step ?? limit;
    let plan = this.plan(room, steps[step]!, hidden, stands ? was!.tracks : undefined, true) ?? { kind: "grid", height: 0, tracks: [1], rows: this.grid.map(() => [room.width]) };
    // what every card leaves out alike, before points are given back where there is room
    let least = hidden;
    if (hidden.size) hidden = this.refill(room, steps[step]!, plan, least, gives);
    // the arithmetic is held to the page: while it stands taller than counted, the next step down
    let short = 0;
    for (let height = this.lay(room, steps[step]!, plan, hidden); height > room.height + 0.5; height = this.lay(room, steps[step]!, plan, hidden)) {
      if (step < limit) step += 1;
      else if (hidden.size < least.size) {
        short += Math.ceil(height - room.height);
        hidden = this.refill({ ...room, height: room.height - short }, steps[step]!, plan, least, gives);
        continue;
      } else if (waiting > 0) hidden = least = this.hide(shown, --waiting, gives, stay);
      else if (limit < last) limit = last;
      else if (shown > 0) hidden = least = this.hide(--shown, waiting, gives, stay);
      else break;
      plan = this.plan(room, steps[step]!, hidden, plan.tracks) ?? plan;
    }
    const more: Fit["more"] = {};
    for (const card of this.cards()) {
      const gone = card.groups.flatMap((g) => g.points.filter((p) => hidden.has(p.id)).map((p) => p.id));
      const own = new Set(this.drafts.get(card.id));
      if (gone.length) more[card.id] = { n: gone.length, drafts: gone.every((id) => own.has(id)) };
    }
    return { step, k: steps[step]!.k, tracks: plan.tracks, more, hidden, counted: this.measures(steps[step]!).counted };
  }

  private measures(step: Step): Measures {
    return measuresOf(step, this.floor, this.deep);
  }

  private cards(): CardText[] {
    return [...this.columns.flat(), ...this.under, ...this.grid];
  }

  /** The points left out when a card shows `most` of them, and of those that give way first the `waiting` last:
   *  the ones in `stay` stand before the others. One point is never left out alone, for "and 1 more" takes the
   *  line the point itself would. */
  private hide(most: number, waiting: number, gives: Gives, stay: ReadonlySet<string> = NONE): Hidden {
    const out = new Set<string>();
    for (const card of this.cards()) {
      const ids = card.groups.flatMap((g) => g.points.map((p) => p.id));
      const first = gives.get(card.id) ?? [];
      const gone = new Set(first.slice(0, Math.max(0, first.length - waiting)));
      if (ids.length - gone.size > most) {
        const left = new Set([...ids.filter((id) => stay.has(id)), ...ids.filter((id) => !stay.has(id) && !gone.has(id))].slice(0, most));
        for (const id of ids) if (!left.has(id)) gone.add(id);
      }
      if (gone.size > 1 || !most) for (const id of gone) out.add(id);
    }
    return out;
  }

  /** Gives points back where they fit, those that went last first: beside the fullest card another one may still
   *  have room. */
  private refill(room: Room, step: Step, plan: Plan, hidden: Hidden, gives: Gives): Hidden {
    const m = this.measures(step);
    const out = new Set(hidden);
    const known = new Map<string, number>();
    const tall = (card: CardText, width: number) => {
      const height = known.get(card.id) ?? cardHeight(card, width, m, out);
      known.set(card.id, height);
      return height;
    };
    const page = { columns: this.columns, parts: this.parts, under: this.under };
    const lead = this.lead(room.width, m);
    const fits = () => (plan.kind === "order" ? orderHeight(page, plan, room.width, m, tall) : gridHeight(this.grid, plan, m, tall) + (lead ? lead + m.gap : 0)) <= room.height;
    for (let gave = true; gave; ) {
      gave = false;
      for (const card of this.cards()) {
        const first = (gives.get(card.id) ?? []).filter((id) => out.has(id)).reverse();
        const gone = [...card.groups.flatMap((g) => g.points.filter((p) => out.has(p.id) && !first.includes(p.id)).map((p) => p.id)), ...first];
        if (!gone.length) continue;
        const back = gone.length === 2 ? gone : gone.slice(0, 1);
        for (const id of back) out.delete(id);
        known.delete(card.id);
        if (fits()) gave = true;
        else {
          for (const id of back) out.add(id);
          known.delete(card.id);
        }
      }
    }
    return out;
  }

  /** How high the head over a grid stands, in px. */
  private lead(width: number, m: Measures): number {
    return this.head ? leadAt(this.head.said, this.head.name, width, m).height : 0;
  }

  /** The plan of one step; `read` sets it for reading within the room, not only as low as it can be. */
  private plan(room: Room, step: Step, hidden: Hidden, tracks?: readonly number[], read = false): Plan | null {
    const m = this.measures(step);
    if (this.parts.length) return planOrder({ columns: this.columns, parts: this.parts, under: this.under }, room.width, m, hidden, tracks, read ? room.height : undefined);
    const lead = this.lead(room.width, m);
    const over = lead ? lead + m.gap : 0;
    const grid = planGrid(this.grid, room.width, room.height - over, m, hidden, tracks);
    return grid && { ...grid, height: grid.height + over };
  }

  /** Whether the canvas stands in the room at a step, in any arrangement. */
  private fits(room: Room, step: Step, hidden: Hidden): boolean {
    const plan = this.plan(room, step, hidden);
    return !!plan && plan.height <= room.height;
  }

  /** The richest step up to `upTo` whose plan stands in the room. */
  private richest(room: Room, steps: readonly Step[], upTo: number, hidden: Hidden, tracks?: readonly number[]): { step: number; plan: Plan } | null {
    const plans = new Map<number, Plan | null>();
    const fits = (i: number) => {
      const plan = this.plan(room, steps[i]!, hidden, tracks);
      plans.set(i, plan);
      return !!plan && plan.height <= room.height;
    };
    if (!fits(upTo)) return null;
    let [low, high] = [0, upTo];
    while (low < high) {
      const mid = (low + high) >> 1;
      if (fits(mid)) high = mid;
      else low = mid + 1;
    }
    return { step: high, plan: plans.get(high)! };
  }

  /** The sheet's lengths for this step: the same ones the arithmetic counted with. */
  private dress(step: Step, m: Measures, width = Infinity): void {
    const set = (name: string, value: string) => this.host.style.setProperty(`--lm-lab-${name}`, value);
    set("k", String(step.k));
    for (const [name, value] of Object.entries({
      line: m.line, air: m.air, "pad-side": m.padSide, "pad-top": m.padTop, "pad-bottom": m.padBottom,
      title: m.title, "title-line": m.titleLine, "title-after": m.titleAfter, group: m.group, "group-line": m.groupLine, before: m.before,
      dot: m.dot, column: m.column, "column-gap": m.columnGap, side: m.side, "side-gap": m.sideGap,
      part: m.part, "part-line": m.partLine, "part-after": m.partAfter, lead: m.lead, "lead-line": m.lead * 1.22,
    })) set(name, px(value));
    const over = this.els.get("lead");
    if (over && this.head) {
      const lead = leadAt(this.head.said, this.head.name, width, m);
      set("lead", px(lead.size));
      set("lead-line", px(lead.line));
      over.style.inlineSize = px(width);
      over.toggleAttribute("data-long", lead.long);
    }
    this.host.toggleAttribute("data-counted", m.counted);
    this.host.toggleAttribute("data-bare", m.bare);
  }

  /** Sets the page by a plan and reads where everything stands; answers its height. */
  private lay(room: Room, step: Step, plan: Plan, hidden: Hidden): number {
    const m = this.measures(step);
    this.dress(step, m, room.width);
    for (const el of this.host.querySelectorAll<HTMLElement>("[data-cut]")) el.hidden = hidden.has(el.dataset.cut!);
    // a group whose points all gave way says nothing
    for (const el of this.host.querySelectorAll<HTMLElement>(".lm-lab-group")) el.hidden = !el.querySelector("[data-cut]:not([hidden])");
    for (const el of this.host.querySelectorAll<HTMLElement>("[data-more]")) el.hidden = !el.parentElement!.querySelector("[data-cut][hidden]");
    const { height, places } = plan.kind === "order" ? this.layOrder(room, m, plan) : this.layGrid(room, m, plan);
    for (const p of places) {
      // on whole pixels, so the letters stay sharp
      p.el.style.insetInlineStart = `${Math.round(p.x)}px`;
      p.el.style.insetBlockStart = `${Math.round(p.y)}px`;
      p.el.style.inlineSize = `${Math.floor(p.w)}px`;
      p.el.style.blockSize = p.h === null ? "" : `${Math.round(p.h)}px`;
      p.el.toggleAttribute("data-roomy", (p.spare ?? 0) >= ROOMY * m.line);
      p.el.style.setProperty("--lm-lab-spare", px(p.spare ?? 0));
    }
    return height;
  }

  /** Gives each element its width and reads the height it then takes. */
  private heights(list: { el: HTMLElement; w: number }[]): number[] {
    for (const { el, w } of list) {
      el.style.blockSize = "";
      el.style.removeProperty("--lm-lab-air");
      el.style.inlineSize = `${Math.floor(w)}px`;
    }
    return list.map(({ el }) => heightOf(el));
  }
  private el(card: CardText): HTMLElement {
    return this.els.get(card.id === "ideas" ? "ideas" : `area:${card.id}`)!;
  }

  private layGrid(room: Room, m: Measures, plan: GridPlan): { height: number; places: Place[] } {
    let from = 0;
    const rows = plan.rows.map((row) => row.map((w) => ({ el: this.el(this.grid[from++]!), w })));
    const lead = this.els.get("lead");
    const top = lead ? heightOf(lead) + m.gap : 0;
    const flat = this.heights(rows.flat());
    from = 0;
    const tall = rows.map((r) => Math.max(...flat.slice(from, (from += r.length))));
    const height = top + stack(tall, m.gap);
    const spare = Math.max(0, Math.min((room.height - height) / rows.length, (tall.reduce((a, b) => a + b, 0) / rows.length) * STRETCH));
    const places: Place[] = lead ? [{ el: lead, x: 0, y: 0, w: room.width, h: null }] : [];
    let y = top;
    let n = 0;
    rows.forEach((r, i) => {
      let x = 0;
      for (const { el, w } of r) {
        places.push({ el, x, y, w, h: tall[i]! + spare, spare: tall[i]! + spare - flat[n++]! });
        x += w + m.gap;
      }
      y += tall[i]! + spare + m.gap;
    });
    return { height, places };
  }

  /** Gives the points of each short track the air it has to spare, and `owns` the heights the cards then take. */
  private spread(m: Measures, deals: number[][], owns: number[][], cols: number): void {
    const cards: { el: HTMLElement; column: number; at: number }[] = [];
    owns.forEach((own, column) => {
      let from = 0;
      for (const n of deals[column]!) {
        const track = Array.from({ length: n }, (_, i) => from + i);
        from += n;
        const els = track.map((at) => this.el(this.columns[column]![at]!));
        const gaps = els.reduce((a, el) => a + Math.max(0, el.querySelectorAll("li:not([hidden])").length - 1), 0);
        const air = Math.min(Math.round(SPREAD * m.em), m.air + Math.floor((cols - stack(track.map((at) => own[at]!), m.gap)) / Math.max(1, gaps)));
        if (air <= m.air) continue;
        els.forEach((el, i) => {
          el.style.setProperty("--lm-lab-air", px(air));
          cards.push({ el, column, at: track[i]! });
        });
      }
    });
    for (const { el, column, at } of cards) owns[column]![at] = heightOf(el);
  }

  private layOrder(room: Room, m: Measures, plan: OrderPlan): { height: number; places: Place[] } {
    const each = plan.widths.map((w, i) => (w - m.gap * (plan.tracks[i]! - 1)) / plan.tracks[i]!);
    let from = 0;
    const rows = rowsAcross(this.under.length, room.width, m).map((n) => this.under.slice(from, (from += n)));
    const across = rows.map((r) => (room.width - m.gap * (r.length - 1)) / r.length);
    const parts = this.parts.map((_, i) => ({ el: this.els.get(`part:${i}`)!, w: plan.widths[i]! }));
    const read = this.heights([...parts, ...this.columns.flatMap((c, i) => c.map((card) => ({ el: this.el(card), w: each[i]! }))), ...rows.flatMap((r, i) => r.map((card) => ({ el: this.el(card), w: across[i]! })))]);
    const heads = read.splice(0, parts.length);
    const top = Math.max(0, ...heads);
    const start = top + m.rule;
    const rule = this.els.get("rule");
    const places: Place[] = rule ? [{ el: rule, x: 0, y: top, w: room.width, h: null }] : [];
    const owns = this.columns.map((c) => read.splice(0, c.length));
    const cols = Math.max(0, ...owns.flatMap((own, i) => dealt(own, plan.tracks[i]!, m.gap)));
    // dealt once: a card given air stays on its track
    const deals = owns.map((own, i) => deal(own, plan.tracks[i]!, m.gap));
    this.spread(m, deals, owns, cols);
    let x = 0;
    parts.forEach(({ el, w }, i) => {
      places.push({ el, x, y: top - heads[i]!, w, h: null });
      const own = owns[i]!;
      let c = 0;
      deals[i]!.forEach((count, t) => {
        let y = start;
        for (const end = c + count; c < end; c++) {
          const el = this.el(this.columns[i]![c]!);
          // the last card of a short column reaches down to the others when it has a picture to fill it
          const left = c === end - 1 && el.hasAttribute("data-drawn") ? start + cols - y - own[c]! : 0;
          const spare = left >= ROOMY * m.line ? left : 0;
          places.push({ el, x: x + t * (each[i]! + m.gap), y, w: each[i]!, h: own[c]! + spare, spare });
          y += own[c]! + m.gap;
        }
      });
      x += w + m.gap;
    });
    const low = rows.map((r) => Math.max(...read.splice(0, r.length)));
    const height = start + cols + (rows.length ? m.gap + stack(low, m.gap) : 0);
    // what runs through everything lies at the foot of the page, near enough to the cards above it
    let y = start + cols + m.gap + Math.min(Math.max(0, room.height - height), cols * STRETCH);
    rows.forEach((r, i) => {
      r.forEach((card, j) => places.push({ el: this.el(card), x: j * (across[i]! + m.gap), y, w: across[i]!, h: low[i]! }));
      y += low[i]! + m.gap;
    });
    return { height, places };
  }
}
