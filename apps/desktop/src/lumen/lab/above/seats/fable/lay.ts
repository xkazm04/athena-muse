// The sheet: every area owns a piece of the window, as large as its share of the design, and inside it the places
// stand as a table of contents does, a name on a line that is as long as what lies under it. What does not fit is
// counted on its parent's line, never left out without a number. Pure: the same design and window give the same sheet.

import type { AboveDesign, AbovePlace, AboveState, Impact, ImpactHit, ImpactHow } from "../../design";

export const STATES: readonly AboveState[] = ["kept", "draft", "open", "empty"];
/** Worst first: the order they are read in, and the order their reasons get room. */
export const HOWS: readonly ImpactHow[] = ["clash", "changes", "again", "helps"];

export interface Spot extends AbovePlace {
  kids: string[];
  depth: number;
  /** The place and all under it, the new ones of an impact not counted: they are not part of the design yet. */
  size: number;
  tally: Record<AboveState, number>;
  /** The area it lies in: the place right under the middle; the middle's own is itself. */
  area: string;
  /** It would be new. */
  added: boolean;
  /** Where it comes when the design is read from its start. */
  nth: number;
  /** How deep the deepest place under it lies. */
  deep: number;
}
export interface Index {
  root: string;
  spots: ReadonlyMap<string, Spot>;
  hits: ReadonlyMap<string, ImpactHit>;
}

export function indexOf(design: AboveDesign, impact: Impact | null): Index {
  const spots = new Map<string, Spot>();
  const put = (p: AbovePlace, added: boolean) => {
    if (spots.has(p.id)) return;
    const up = p.up === null ? null : spots.get(p.up);
    if (p.up !== null && !up) return;
    spots.set(p.id, { ...p, kids: [], depth: up ? up.depth + 1 : 0, size: 0, tally: { kept: 0, draft: 0, open: 0, empty: 0 }, area: !up ? p.id : up.depth === 0 ? p.id : up.area, added, nth: 0, deep: 0 });
    up?.kids.push(p.id);
  };
  for (const p of design.places) put(p, false);
  for (const p of impact?.added ?? []) put(p, true);
  const root = design.places[0]?.id ?? "";
  let nth = 0;
  const count = (id: string): void => {
    const s = spots.get(id)!;
    s.nth = nth++;
    s.deep = s.depth;
    if (!s.added) {
      s.size = 1;
      s.tally[s.state] = 1;
    }
    for (const k of s.kids) {
      count(k);
      const c = spots.get(k)!;
      s.size += c.size;
      s.deep = Math.max(s.deep, c.deep);
      for (const st of STATES) s.tally[st] += c.tally[st];
    }
  };
  if (spots.has(root)) count(root);
  const hits = new Map<string, ImpactHit>();
  for (const h of impact?.hits ?? []) if (spots.has(h.id)) hits.set(h.id, h);
  return { root, spots, hits };
}

/** The places from one up to the middle, itself first. */
export function chain(ix: Index, id: string): string[] {
  const out: string[] = [];
  for (let s = ix.spots.get(id); s; s = s.up === null ? undefined : ix.spots.get(s.up)) out.push(s.id);
  return out;
}
export const within = (ix: Index, id: string, top: string): boolean => chain(ix, id).includes(top);

// ---------- the pieces of the window ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Land extends Rect {
  id: string;
  cols: number;
  colw: number;
}

/** An area's share of the window. A large area gets more, not as much more as it has places: nine places still
 *  want their names read, and nine hundred are counted anyway. No area gets less than its own parts' names need. */
export function shares(sizes: readonly number[], kids: readonly number[] = []): number[] {
  const raw = sizes.map((n) => Math.pow(Math.max(1, n), 0.55));
  const mean = raw.reduce((a, b) => a + b, 0) / Math.max(1, raw.length);
  return raw.map((w, i) => Math.max(w, mean * 0.5, Math.min(mean * 1.2, 0.62 * ((kids[i] ?? 0) + 2))));
}

/** The parts dealt to `columns` columns in their order: which part starts a strip, and how many columns the strip
 *  takes. Each strip is as near as can be to as many columns as its parts' shares come to; a strip of several parts
 *  is one column wide where it can be, so that each part is tall. Returns [first part, columns] of each strip. */
export function strips(w: readonly number[], columns: number): [number, number][] {
  const m = w.length;
  const total = w.reduce((a, b) => a + b, 0);
  const sum = [0];
  for (const x of w) sum.push(sum[sum.length - 1]! + (x / total) * columns);
  const C = Math.max(1, columns);
  const best: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(C + 1).fill(Infinity));
  const from: [number, number][][] = Array.from({ length: m + 1 }, () => new Array<[number, number]>(C + 1).fill([0, 0]));
  best[0]![0] = 0;
  for (let i = 1; i <= m; i++)
    for (let c = 1; c <= C; c++)
      for (let j = 0; j < i; j++)
        for (let n = 1; n <= c; n++) {
          const before = best[j]![c - n]!;
          if (before === Infinity) continue;
          const has = sum[i]! - sum[j]!;
          const cost = before + ((has - n) * (has - n)) / n + 0.08 * (i - j - 1) * (n - 1);
          if (cost < best[i]![c]! - 1e-9) {
            best[i]![c] = cost;
            from[i]![c] = [j, n];
          }
        }
  // fewer parts than columns always fit; more parts than columns stack
  const out: [number, number][] = [];
  for (let i = m, c = C; i > 0; ) {
    const [j, n] = from[i]![c]!;
    out.unshift([j, n]);
    i = j;
    c -= n;
  }
  return out;
}

export const GAP_Y = 14;
export const COL_GAP = 24;
const COL = 192;

/** The window dealt to the parts in their order, as a paper is read: columns from the start, each from the top.
 *  The columns are the same for every part. `need` is the height a part cannot do without (something new touches
 *  it), first for what cannot stay as it is and then for all of it: the columns stay as they are, and in a column the
 *  parts nothing is asked of give way, never to under a third. */
export function deal(ids: readonly string[], sizes: readonly number[], kids: readonly number[], W: number, H: number, k = 1, need?: (part: number, cols: number, colw: number) => readonly [number, number]): Land[] {
  const C = Math.max(1, Math.floor((W + COL_GAP) / (COL * k + COL_GAP)));
  const colw = Math.floor((W - COL_GAP * (C - 1)) / C);
  const w = shares(sizes, kids);
  const cutAt = strips(w, C);
  const lands: Land[] = [];
  let col = 0;
  cutAt.forEach(([start, cols], s) => {
    const end = cutAt[s + 1]?.[0] ?? ids.length;
    const tall = H - GAP_Y * (end - start - 1);
    const row = w.slice(start, end).reduce((a, b) => a + b, 0);
    // a part's own parts want their names read: it is at least as tall as they need, while that is under half the column
    const floor = (i: number) => Math.min(tall * 0.45, (HEAD + 14 + Math.ceil(kids[start + i]! / cols) * (PITCH[1] + AIR)) * k);
    const raw = w.slice(start, end).map((x, i) => Math.max((tall * x) / row, end - start > 1 ? floor(i) : 0));
    const base = raw.map((x) => (x * tall) / raw.reduce((a, b) => a + b, 0));
    const needs = base.map((_, i) => need?.(start + i, cols, colw) ?? ([0, 0] as const));
    let lean = base;
    let fits = false;
    for (let squeeze = 1; !fits && squeeze >= 0.299; squeeze -= 0.05) {
      lean = base.map((b, i) => Math.max(b * squeeze, Math.min(tall, needs[i]![1])));
      fits = lean.reduce((a, b) => a + b, 0) <= tall;
    }
    if (!fits) {
      // not all of it has room: what cannot stay as it is comes first, and the rest shares what is left
      lean = base.map((b, i) => Math.max(b * 0.3, Math.min(tall, needs[i]![0]), Math.min(needs[i]![1], (HEAD + 62) * k)));
      const left = tall - lean.reduce((a, b) => a + b, 0);
      const short = lean.map((h, i) => Math.max(0, needs[i]![1] - h));
      const all = short.reduce((a, b) => a + b, 0);
      if (left > 0 && all > 0) lean = lean.map((h, i) => h + (left * short[i]!) / all);
    }
    // an area never gets less than its own name
    lean = lean.map((h) => Math.max(h, (HEAD + 6) * k));
    const all = lean.reduce((a, b) => a + b, 0);
    let y = 0;
    lean.forEach((h, i) => {
      const hh = (h * tall) / all;
      lands.push({ id: ids[start + i]!, x: col * (colw + COL_GAP), y: Math.round(y), w: cols * colw + (cols - 1) * COL_GAP, h: Math.floor(hh), cols, colw });
      y += hh + GAP_Y;
    });
    col += cols;
  });
  return lands;
}

// ---------- what stands in a piece ----------

export const HEAD = 42;
const PITCH = [0, 24, 20] as const;
const MORE = 18;
const WHY = 21;
const TEXT = 18;
const AIR = 4;

export interface Row extends Rect {
  /** The place, or for "more" the place whose other parts are not named. */
  id: string;
  kind: "head" | "place" | "more";
  /** 0 the piece's own name, 1 right under it, 2 and deeper. */
  rel: number;
  indent: number;
  /** For "more": how many are not named. */
  more: number;
  /** Lines of its reason and of its own text that stand under the name. */
  why: number;
  text: number;
  /** Lines its name takes: one, or two when it is long. */
  lines: number;
  land: number;
}
export interface Sheet {
  lands: Land[];
  rows: Row[];
  /** A place's row, or the row of the nearest place above it that has one. */
  where: (id: string) => Row | undefined;
  /** Whether the place has a row of its own. */
  named: ReadonlySet<string>;
}
export interface Wants {
  /** Places that get a row with every place above them, whatever the room: where one stands, what one picked. */
  must: ReadonlySet<string>;
  /** Places that get a row under their part's name, the places between left out: what something new touches (0 a
   *  clash, 1 a change, 2 the rest), what was found. When a piece is too small the highest numbers go first, and
   *  are still counted in its head. */
  lit: ReadonlyMap<string, number>;
  /** Whether the reasons of an impact may stand under their places. */
  reasons: boolean;
  /** How much larger than usual the person reads: 1, or more with large type. */
  k: number;
}

const pitch = (rel: number, k: number): number => Math.round(PITCH[Math.min(rel, 2)]! * k);
/** How many lines a text takes in a column. An estimate: a letter is about half its size wide. */
export const linesOf = (text: string, wide: number, px: number): number => (text ? Math.max(1, Math.ceil((text.length * px * 0.5) / Math.max(60, wide))) : 0);
const whyLines = (why: string, wide: number, k: number): number => Math.min(6, linesOf(why, (wide - 30) / 1.16, 15 * k));

/** A long name takes a second line before it is cut: how many lines, and how tall the row is with them. */
function nameOf(s: Spot, rel: number, colw: number, k: number): { lines: number; h: number } {
  // a name that is only a little too long is cut at its end; a second line is for what would lose its meaning
  const lines = Math.min(2, linesOf(s.name, (colw - 14 * Math.min(rel - 1, 2) - (s.kids.length ? 22 : 0)) * 1.06, (rel === 1 ? 14.7 : 11.8) * k));
  return { lines, h: pitch(rel, k) + (lines - 1) * (pitch(rel, k) - Math.round(5 * k)) };
}

interface Chosen {
  vis: Set<string>;
  more: Map<string, number>;
  why: Map<string, number>;
  text: Map<string, number>;
}

function choose(ix: Index, top: string, room: number, colw: number, wants: Wants, tight: number): Chosen {
  const k = wants.k;
  const base = ix.spots.get(top)!.depth;
  const rel = (id: string) => ix.spots.get(id)!.depth - base;
  const vis = new Set<string>([top]);
  const more = new Map<string, number>();
  const why = new Map<string, number>();
  const text = new Map<string, number>();
  let used = 0;
  const add = (id: string) => {
    if (vis.has(id)) return;
    vis.add(id);
    used += nameOf(ix.spots.get(id)!, rel(id), colw, k).h + (rel(id) === 1 ? AIR : 0);
  };
  for (const id of wants.must) if (within(ix, id, top)) chain(ix, id).slice(0, rel(id)).forEach(add);
  for (const [id, rank] of wants.lit) {
    if (rank > (tight >= 6 ? 0 : tight >= 4 ? 1 : 2) || !within(ix, id, top) || id === top) continue;
    const up = chain(ix, id);
    add(id);
    // the part of the piece it lies in keeps its name over it
    if (rel(id) > 1) add(up[rel(id) - 1]!);
  }
  const reason = (how: ImpactHow, always: boolean) => {
    if (!wants.reasons || tight >= 8) return;
    for (const id of [...vis].sort((a, b) => ix.spots.get(a)!.nth - ix.spots.get(b)!.nth)) {
      const hit = ix.hits.get(id);
      if (!hit || hit.how !== how || id === top || why.has(id)) continue;
      const n = whyLines(hit.why, colw, k);
      if (!always && used + n * WHY * k + AIR > room) continue;
      why.set(id, n);
      used += n * WHY * k + AIR;
    }
  };
  reason("clash", true);
  const level = (d: number): boolean => {
    const groups = [...vis]
      .filter((id) => rel(id) === d - 1)
      .sort((a, b) => ix.spots.get(a)!.nth - ix.spots.get(b)!.nth)
      .map((id) => {
        const kids = ix.spots.get(id)!.kids.filter((c) => !vis.has(c));
        const upTo = [0];
        for (const c of kids) upTo.push(upTo[upTo.length - 1]! + nameOf(ix.spots.get(c)!, d, colw, k).h + (d === 1 ? AIR : 0));
        return { id, kids, upTo, take: 0 };
      });
    const cost = () => groups.reduce((a, g) => a + g.upTo[g.take]! + (g.take > 0 && g.take < g.kids.length ? MORE * k : 0), 0);
    // every group names as many of its parts as the others, a name at a time in their order: the small ones are
    // whole first, and the large ones are cut at the same count
    for (let more = true; more; ) {
      more = false;
      for (const g of groups) {
        if (g.take >= g.kids.length) continue;
        g.take++;
        if (used + cost() > room) g.take--;
        else more = true;
      }
    }
    used += cost();
    for (const g of groups) {
      for (const c of g.kids.slice(0, g.take)) vis.add(c);
      if (g.take > 0 && g.take < g.kids.length) more.set(g.id, g.kids.length - g.take);
    }
    return groups.every((g) => g.take === g.kids.length);
  };
  const deep = ix.spots.get(top)!.deep - base;
  let whole = level(1);
  for (const how of HOWS.slice(1)) reason(how, false);
  for (let d = 2; whole && d <= deep; d++) whole = level(d);
  if (whole)
    for (const id of [...vis].sort((a, b) => rel(a) - rel(b) || ix.spots.get(a)!.nth - ix.spots.get(b)!.nth)) {
      const s = ix.spots.get(id)!;
      if (id === top || !s.text) continue;
      const n = Math.min(3, linesOf(s.text, colw - 14, 13 * k));
      if (used + n * TEXT * k > room) break;
      text.set(id, n);
      used += n * TEXT * k;
    }
  return { vis, more, why, text };
}

const ROOM = [1, 0.9, 0.8, 0.7, 1, 0.8, 1, 0.8, 1] as const;

function fill(ix: Index, land: Land, at: number, wants: Wants, even = false): Row[] {
  const k = wants.k;
  const top = ix.spots.get(land.id)!;
  const headH = Math.round(HEAD * k);
  const head: Row = { id: land.id, kind: "head", rel: 0, indent: 0, more: 0, why: 0, text: 0, lines: 1, land: at, x: land.x, y: land.y, w: land.w, h: headH };
  const tall = land.h - headH;
  let rows: Row[] = [];
  for (let tight = 0; tight < ROOM.length; tight++) {
    const c = choose(ix, land.id, (land.cols * tall - land.cols * 10) * ROOM[tight]!, land.colw, wants, tight);
    rows = [];
    // `seen`: how many named places stand over it, which is how far in it is set
    const walk = (id: string, seen: number) => {
      const s = ix.spots.get(id)!;
      const rel = s.depth - top.depth;
      const named = rel > 0 && c.vis.has(id);
      const indent = 14 * Math.min(Math.max(0, seen - 1), 4);
      if (named) {
        const why = c.why.get(id) ?? 0;
        const text = c.text.get(id) ?? 0;
        const name = nameOf(s, rel, land.colw, k);
        rows.push({ id, kind: "place", rel, indent, more: 0, why, text, lines: name.lines, land: at, x: 0, y: 0, w: land.colw, h: name.h + Math.round((why ? why * WHY * k + AIR : 0) + text * TEXT * k) });
      }
      for (const c2 of s.kids) walk(c2, seen + (named ? 1 : 0));
      const left = named || rel === 0 ? c.more.get(id) : undefined;
      if (left) rows.push({ id, kind: "more", rel: rel + 1, indent: rel === 0 ? 0 : indent + 14, more: left, why: 0, text: 0, lines: 1, land: at, x: 0, y: 0, w: land.colw, h: Math.round(MORE * k) });
    };
    walk(land.id, 0);
    // one part alone: its columns are filled evenly, across the window, and not the first to its foot
    const all = rows.reduce((a, r) => a + r.h + AIR, 0);
    const foot = even ? Math.min(tall, all / land.cols + 3 * PITCH[1] * k) : tall;
    let col = 0;
    let y = 0;
    let over = false;
    rows.forEach((r, i) => {
      const next = rows[i + 1];
      // a name is not left alone at the foot of a column when its parts follow
      // a new group starts with a little air, never at a column's head
      if (r.kind === "place" && r.rel === 1 && y > 0) y += AIR;
      const lone = next && next.indent > r.indent && y + r.h + next.h > foot;
      if (y > 0 && (y + r.h > foot || lone) && (!even || col < land.cols - 1 || y + r.h > tall)) {
        col++;
        y = 0;
      }
      if (col >= land.cols || y + r.h > tall + 2) over = true;
      r.x = land.x + col * (land.colw + COL_GAP);
      r.y = land.y + headH + y;
      y += r.h;
    });
    if (!over) break;
    // nothing is drawn over its neighbours: what still does not fit is counted in the head and read by opening the piece
    if (tight === ROOM.length - 1) rows = rows.filter((r) => r.x + r.w <= land.x + land.w + 1 && r.y + r.h <= land.y + land.h + 2);
  }
  return [head, ...rows];
}

/** The parts a view of `focus` deals the window to: its parts, or itself alone when they are too many or too slight. */
export function partsOf(ix: Index, focus: string): string[] {
  const s = ix.spots.get(focus);
  if (!s) return [];
  const kids = s.kids.filter((c) => !ix.spots.get(c)!.added);
  const grown = kids.filter((c) => ix.spots.get(c)!.kids.length > 0).length;
  return kids.length >= 2 && kids.length <= 12 && grown >= 2 ? kids : [focus];
}

export function sheet(ix: Index, focus: string, W: number, H: number, wants: Wants): Sheet {
  const k = wants.k;
  const parts = partsOf(ix, focus);
  // the height a part cannot do without: what is lit in it, the names over those, and the reasons of its clashes
  const need = (part: number, cols: number, colw: number): readonly [number, number] => {
    const top = parts[part]!;
    const tall = [0, 0];
    let block = 0;
    const over = [new Set<string>(), new Set<string>()];
    for (const [id, rank] of wants.lit) {
      if (id === top || !within(ix, id, top)) continue;
      const rel = ix.spots.get(id)!.depth - ix.spots.get(top)!.depth;
      const hit = ix.hits.get(id);
      const h = pitch(2, k) + (rank === 0 && hit && wants.reasons ? whyLines(hit.why, colw, k) * WHY * k + AIR : 0);
      if (rank === 0) block = Math.max(block, h + pitch(1, k) + AIR);
      for (const tier of rank === 0 ? [0, 1] : [1]) {
        tall[tier]! += h;
        if (rel > 1) over[tier]!.add(chain(ix, id)[rel - 1]!);
      }
    }
    // a reason is not broken over two columns: the tallest of them has to stand in one
    const whole = (tier: number) => (tall[tier] ? Math.max(block * 1.05, ((tall[tier]! + over[tier]!.size * (pitch(1, k) + AIR)) * 1.12) / cols) + HEAD * k + 14 : 0);
    return [whole(0), whole(1)];
  };
  const lands = deal(
    parts,
    parts.map((id) => ix.spots.get(id)!.size),
    parts.map((id) => ix.spots.get(id)!.kids.length),
    W,
    H,
    k,
    wants.lit.size ? need : undefined,
  );
  let rows = lands.flatMap((l, i) => fill(ix, l, i, wants));
  const one = lands.length === 1 ? lands[0] : undefined;
  if (one && one.cols > 1) {
    // one part alone and little to say: fewer and wider columns, so that the window is used and the texts are read
    const used = new Set(rows.map((r) => r.x)).size;
    const cols = Math.min(one.cols, Math.max(2, used + 1));
    if (cols < one.cols) {
      lands[0] = { ...one, cols, colw: Math.floor((one.w - COL_GAP * (cols - 1)) / cols) };
    }
    rows = fill(ix, lands[0]!, 0, wants, true);
  }
  const own = new Map<string, Row>();
  for (const r of rows) if (r.kind !== "more") own.set(r.id, r);
  const where = (id: string): Row | undefined => {
    for (const c of chain(ix, id)) {
      const r = own.get(c);
      if (r) return r;
    }
    return undefined;
  };
  return { lands, rows, where, named: new Set(own.keys()) };
}

// ---------- what rests on what ----------

export interface Rest {
  from: string;
  to: string;
  why?: string;
  /** 1: one of its ends is the place itself or lies in it. 2: one step further. */
  far: 1 | 2;
}
/** The ties of a place or of all that lies in it, and those one step further on either side. */
export function restsOf(ix: Index, design: AboveDesign, id: string): Rest[] {
  const inside = (x: string) => within(ix, x, id);
  const near = design.ties.filter((t) => ix.spots.has(t.from) && ix.spots.has(t.to) && inside(t.from) !== inside(t.to));
  const own = ix.spots.get(id)?.kids.length ? [] : design.ties.filter((t) => t.from === id && t.to === id);
  const below = new Set(near.filter((t) => inside(t.from)).map((t) => t.to));
  const above = new Set(near.filter((t) => inside(t.to)).map((t) => t.from));
  const far = design.ties.filter((t) => ix.spots.has(t.from) && ix.spots.has(t.to) && !inside(t.from) && !inside(t.to) && (below.has(t.from) || above.has(t.to)));
  return [...[...near, ...own].map((t): Rest => ({ ...t, far: 1 })), ...far.map((t): Rest => ({ ...t, far: 2 }))];
}

/** What an impact comes to, counted. */
export function reach(ix: Index, impact: Impact): { hits: number; places: number; areas: number; of: number; added: number; by: Record<ImpactHow, number> } {
  const by: Record<ImpactHow, number> = { clash: 0, changes: 0, again: 0, helps: 0 };
  const areas = new Set<string>();
  for (const h of ix.hits.values()) {
    by[h.how]++;
    areas.add(ix.spots.get(h.id)!.area);
  }
  const root = ix.spots.get(ix.root);
  return { hits: ix.hits.size, places: root?.size ?? 0, areas: areas.size, of: root?.kids.filter((k) => !ix.spots.get(k)!.added).length ?? 0, added: impact.added.length, by };
}
