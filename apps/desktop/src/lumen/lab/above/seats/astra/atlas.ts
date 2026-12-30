import type { AboveDesign, AbovePlace, AboveTie, Impact, ImpactHow } from "../../design";

export const kinds = ["clash", "changes", "again", "helps", "new"] as const;
export type Kind = ImpactHow | "new";
export type Change = { id: string; how: Kind; why: string };

export interface Point extends AbovePlace {
  parent?: Point;
  children: Point[];
  area: string;
  depth: number;
  first: number;
  end: number;
  change?: Change;
  rests: AboveTie[];
  supports: AboveTie[];
}

/** Keep the proposal out of the tree. Each new place points at the closest existing anchor. */
export function index(design: AboveDesign, impact: Impact | null) {
  const changes: Change[] = impact
    ? [...impact.hits, ...impact.added.map(({ id, text }) => ({ id, why: text, how: "new" as const }))]
    : [];
  const byId = new Map<string, Point>();
  const order: Point[] = [];
  for (const p of [...design.places, ...(impact?.added ?? [])]) {
    const parent = p.up ? byId.get(p.up) : undefined;
    const point: Point = {
      ...p, parent, children: [], area: parent?.parent ? parent.area : p.id,
      depth: parent ? parent.depth + 1 : 0, first: 0, end: 0, rests: [], supports: [],
    };
    byId.set(p.id, point);
  }
  for (const c of changes) {
    const p = byId.get(c.id);
    if (p) p.change = c;
  }
  for (const p of byId.values()) {
    if (p.change?.how !== "new") p.parent?.children.push(p);
  }
  const root = byId.get(design.places[0]!.id)!;
  // A preorder interval makes counting and sweeping a branch independent of the depth of the map.
  const stack = [root];
  while (stack.length) {
    const p = stack.pop()!;
    p.first = order.length;
    order.push(p);
    for (let i = p.children.length - 1; i >= 0; --i) stack.push(p.children[i]!);
  }
  for (let i = order.length - 1; i >= 0; --i) {
    const p = order[i]!;
    p.end = p.children.at(-1)?.end ?? i + 1;
  }
  for (const added of impact?.added ?? []) {
    const p = byId.get(added.id)!;
    p.first = p.parent?.first ?? 0;
    p.end = p.first + 1;
  }
  for (const tie of design.ties) {
    byId.get(tie.from)?.rests.push(tie);
    byId.get(tie.to)?.supports.push(tie);
  }
  // Give conflicts first reading even when the answer arrived in a different order.
  const touched = changes.slice().sort((a,b) => kinds.indexOf(a.how) - kinds.indexOf(b.how))
    .flatMap(c => byId.get(c.id) ?? []);
  return { root, byId, order, touched, hues: design.hues };
}

export type Atlas = ReturnType<typeof index>;

export function contains(p: Point, q: Point) {
  return p.first <= q.first && q.first < p.end;
}

export function path(p: Point) {
  const out = [p];
  while (p.parent) out.unshift(p = p.parent);
  return out;
}

export function within(atlas: Atlas, p: Point) {
  return atlas.order.slice(p.first, p.end);
}

/** An exact word outranks e.g. the same letters inside a longer word. The trail is searchable too. */
export function find(atlas: Atlas, query: string) {
  const phrase = query.trim().toLowerCase();
  const terms = phrase.split(/\s+/);
  const matches = (text: string) => terms.every(t => text.includes(t));
  const exact: Point[] = [], words: Point[] = [], names: Point[] = [], context: Point[] = [];
  for (const p of atlas.byId.values()) {
    const name = p.name.toLowerCase();
    if (name === phrase) exact.push(p);
    else if (matches(name)) {
      const tokens = name.split(/[^\p{L}\p{N}]+/u);
      if (terms.every(t => tokens.includes(t))) words.push(p);
      else names.push(p);
    } else if (matches([...path(p).map(q => q.name), p.text, p.change?.why].join(" ").toLowerCase())) {
      context.push(p);
    }
  }
  words.sort((a,b) => a.name.length - b.name.length);
  return exact.concat(words, names, context);
}

/** Removing a proposed parent removes its new children. Putting one child back restores only its ancestry. */
export function omit(atlas: Atlas, before: Set<string>, p: Point) {
  const next = new Set(before);
  if (next.has(p.id)) {
    next.delete(p.id);
    if (p.change?.how === "new") {
      for (const q of path(p)) if (q.change?.how === "new") next.delete(q.id);
    }
  } else {
    next.add(p.id);
    if (p.change?.how === "new") {
      for (const q of atlas.touched) if (q.parent && next.has(q.parent.id) && q.parent.change?.how === "new") next.add(q.id);
    }
  }
  return next;
}

export type Way = "rests" | "supports";
export type Route = { point: Point; via: Point; why?: string; hops: number };

/** Multi-source breadth first, so internal links in an area do not inflate distances to the outside. */
export function trace(atlas: Atlas, origin: Point, way: Way, branch: boolean) {
  const queue = (branch ? within(atlas, origin) : [origin]).map(point => ({ point, hops: 0 }));
  const seen = new Set(queue.map(x => x.point));
  const routes = new Map<Point, Route>();
  for (const { point: via, hops } of queue) {
    for (const tie of via[way]) {
      const point = atlas.byId.get(way === "rests" ? tie.to : tie.from);
      if (!point || seen.has(point)) continue;
      seen.add(point);
      const route = { point, via, why: tie.why, hops: hops + 1 };
      routes.set(point, route);
      queue.push(route);
    }
  }
  return routes;
}

/** Read a shortest route back from its end. Intermediate places can have many other incoming links. */
export function chain(routes: Map<Point, Route>, end: Point) {
  const points = [end];
  let step = routes.get(end);
  while (step) {
    points.push(step.via);
    step = routes.get(step.via);
  }
  return points.reverse();
}

/** Positions stay fixed through a proposal, a search, a selection or a change of state.
 * Each fork takes a span in reading order. Spread sparse branches, pack dense ones more tightly. */
export function shape(points: Point[], largest: number) {
  const start = points[0]!;
  const n = points.length;
  const span = 956 * Math.pow(n / largest, 0.39);
  const depth = points.reduce((d, p) => Math.max(d, p.depth - start.depth), 1);
  const x = (i: number) => 12 + span * (i / Math.max(1, n - 1));
  return points.map((p, i) => {
    const level = p.depth - start.depth;
    const mid = (i + p.end - start.first - 1) / 2;
    return {
      point: p, x: i ? x(mid) : 8,
      y: 87 - 73 * level / depth,
      up: i ? p.parent!.first - start.first : 0,
    };
  });
}
