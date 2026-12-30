// A design from above. Its middle is a band across the window and its areas hang on it over the whole page: names where there
// is room, short lines for the rest, as print looks from a height. When something new comes in it comes in at the middle, and
// its light runs along the branches to every place it touches; those stand out where they are and the rest sinks into lines.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motionStilled } from "../../../../../ui/look";
import type { AboveProps, AboveState, Impact, ImpactHow } from "../../design";
import "./above.css";
import { Band } from "./Band";
import { paint, seenAt, veinPaths, type Beam } from "./draw";
import { lay } from "./lay";
import { useLook } from "./look";
import { MarkOf, type Mark } from "./marks";
import { finder, gather, HOWS, linksOf, tiesOf } from "./reach";
import { sceneOf, type Asked, type Fresh, type Lit, type Out, type Scene } from "./settle";
import { shapeOf, wayTo, within } from "./shape";
import { columnsOf, endOf, endOfOut, longOf, veinsOf, wayAlong } from "./veins";
import { W } from "./words";

const REST = 84;
const MORPH = 380;
/** The light's way to the farthest place takes this long. */
const RUN = 900;
const RANK: Record<ImpactHow, number> = { clash: 9, changes: 6, helps: 4, again: 3 };
/** What the kind one reads right now is worth more than the others. */
const READ = 8;
/** As many as can stand as words of their own; more than that are bright lines. */
const MOST = 90;
const NONE: ReadonlySet<string> = new Set();
/** What is read first: the worst there is. */
const worst = (impact: Impact | null): Mark | null => HOWS.find((how) => impact?.hits.some((h) => h.how === how)) ?? (impact?.added.length ? "new" : null);

export function Above({ design, at, impact, spoken, onGo, onSay, onTake, onLeave, onClose }: AboveProps) {
  const shape = useMemo(() => shapeOf(design), [design]);
  const links = useMemo(() => linksOf(shape, design.ties), [shape, design]);
  const find = useMemo(() => finder(shape), [shape]);
  const areas = useMemo(() => shape.nodes[0]!.kids.map((i) => [i, design.hues[shape.nodes[i]!.id] ?? 220] as const), [shape, design]);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bandEl = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const { look, size } = useLook(stage, areas);
  const [root, setRoot] = useState<string | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [filter, setFilter] = useState<AboveState | null>(null);
  const [typed, setTyped] = useState("");
  const [kind, setKind] = useState<Mark | null>(() => worst(impact));
  const [without, setWithout] = useState<ReadonlySet<string>>(NONE);
  const [answer, setAnswer] = useState<{ to: string; words: string } | null>(null);
  const [band, setBand] = useState(REST);
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState(-1);
  const [box, setBox] = useState<readonly [number, number, number, number] | null>(null);
  const here = shape.at.get(at) ?? 0;

  // another thing on the table: whatever was looked at before is put away
  const [table, setTable] = useState(impact?.id ?? null);
  if (table !== (impact?.id ?? null)) {
    setTable(impact?.id ?? null);
    setKind(worst(impact));
    setPicked([]);
    setFilter(null);
    setWithout(NONE);
    setTyped("");
    if (impact) setRoot(null);
  }
  const top = shape.at.get(root ?? "") ?? 0;

  // ---------- where everything stands ----------
  const k = look?.letters.scale ?? 1;
  const laid = useMemo(() => (look && size.w > 0 ? lay(shape, top, size.w, size.h, REST * look.letters.scale, look.letters) : null), [look, shape, top, size]);

  const found = useMemo(() => (impact?.ask && !picked.length && !(answer?.to === impact.id) ? null : typed.trim().length < 2 ? null : find(typed)), [typed, find, impact, answer, picked]);
  const ties = useMemo(() => {
    const i = !impact && !found && picked.length === 1 ? shape.at.get(picked[0]!) : undefined;
    return i === undefined || i === 0 ? null : tiesOf(shape, links, i);
  }, [picked, impact, found, shape, links]);

  const asked = useMemo(() => {
    const lit = new Map<number, Lit>();
    const marks = new Map<string, Mark>();
    const fresh: Fresh[] = [];
    const put = (i: number, mark: Mark, l: Lit): void => {
      if (i === undefined || lit.has(i) || !within(shape, top, i) || i === top) return;
      if (lit.size < MOST) {
        lit.set(i, l);
        marks.set(shape.nodes[i]!.id, mark);
      }
    };
    let sink = false;
    let quiet = false;
    if (found?.length) {
      sink = true;
      const text = (i: number): string => shape.nodes[i]!.place.text;
      for (const id of picked.length === 1 ? picked : []) {
        const i = shape.at.get(id);
        if (i !== undefined) put(i, "found", { rank: 30, says: text(i), open: true, acts: true });
      }
      found.forEach((i, n) => put(i, "found", { rank: 9 - n * 0.05, says: text(i) }));
    } else if (impact) {
      sink = true;
      for (const h of impact.hits) {
        const i = shape.at.get(h.id);
        if (i !== undefined) put(i, h.how, { rank: RANK[h.how] + (h.how === kind ? READ : 0) + (picked.includes(h.id) ? 20 : 0), says: h.why, open: h.how === kind || picked.includes(h.id), acts: picked.includes(h.id) });
      }
      const deep = new Map<string, [number, number]>();
      for (const a of impact.added) {
        const up = deep.get(a.up ?? "");
        const on = up ? up[0] : shape.at.get(a.up ?? "");
        if (on === undefined) continue;
        const d = up ? up[1] + 1 : 1;
        deep.set(a.id, [on, d]);
        marks.set(a.id, "new");
        fresh.push({ id: a.id, name: a.name, on, deep: d, lit: { rank: 5 + (kind === "new" ? READ : 0) + (picked.includes(a.id) ? 20 : 0), says: a.text, open: kind === "new" || picked.includes(a.id), acts: picked.includes(a.id) } });
      }
    }
    if (ties) {
      quiet = true;
      const i = shape.at.get(picked[0]!)!;
      put(i, "pick", { rank: 30, says: [shape.nodes[i]!.place.text, W.ties(ties.on.size, ties.by.size, ties.farOn.size + ties.farBy.size)].filter(Boolean).join("\n"), open: true, acts: true });
      for (const [j, why] of ties.on) put(j, "on", { rank: 8, says: why, open: ties.on.size + ties.by.size <= 6 });
      for (const [j, why] of ties.by) put(j, "by", { rank: 7, says: why, open: ties.on.size + ties.by.size <= 6 });
    } else if (!found?.length && picked.length === 1) {
      const i = shape.at.get(picked[0]!);
      if (i !== undefined) put(i, "pick", { rank: 30, says: shape.nodes[i]!.place.text, open: true, acts: true });
    }
    if (!found?.length && picked.length > 1) quiet = true;
    if (!found?.length && spoken.length) {
      quiet = true;
      spoken.forEach((id) => {
        const i = shape.at.get(id);
        if (i !== undefined) put(i, "said", { rank: 12 });
      });
    } else if (!found?.length && !impact && !ties && filter) {
      sink = true;
      for (const i of shape.order) if (shape.nodes[i]!.place.state === filter) put(i, "found", { rank: 5 - shape.nodes[i]!.depth * 0.1 });
    }
    if (!lit.size && !impact) put(here, "here", { rank: 20 });
    return { lit, fresh, marks, sink, quiet };
  }, [found, impact, kind, picked, ties, spoken, filter, shape, top, here]);

  const twice = useMemo(() => {
    // a name many places have, as "Voice" or "Looks", says nothing without the one over it
    const count = new Map<string, number>();
    for (const n of shape.nodes) if (!n.kids.length) count.set(n.place.name, (count.get(n.place.name) ?? 0) + 1);
    return new Set([...count].filter(([, n]) => n > 3).map(([name]) => name));
  }, [shape]);
  const bandH = Math.max(REST * k, band);
  const scene = useMemo<Scene | null>(() => {
    if (!laid) return null;
    const names = new Map<string, number>();
    for (const i of asked.lit.keys()) names.set(shape.nodes[i]!.place.name, (names.get(shape.nodes[i]!.place.name) ?? 0) + 1);
    const named = new Set([...asked.lit.keys()].filter((i) => {
      const { place, kids } = shape.nodes[i]!;
      return asked.marks.get(place.id) !== "here" && (names.get(place.name)! > 1 || (!kids.length && twice.has(place.name)));
    }));
    const a: Asked = { lit: asked.lit, fresh: asked.fresh, sink: asked.sink, band: bandH, called: (i) => (named.has(i) ? `${shape.nodes[i]!.place.name}, ${shape.nodes[shape.nodes[i]!.up]!.place.name}` : shape.nodes[i]!.place.name) };
    const s = sceneOf(shape, laid, a);
    return asked.quiet ? { ...s, sunk: true } : s;
  }, [laid, asked, shape, bandH, twice]);

  const colOf = useMemo(() => (scene ? columnsOf(scene) : new Map<number, number>()), [scene]);
  const veins = useMemo(() => {
    if (!scene) return null;
    return veinPaths(veinsOf(scene, bandH, (i) => shape.nodes[i]?.area ?? -1, (i) => shape.nodes[i]!.up, colOf, (i) => shape.nodes[i]!.size));
  }, [scene, bandH, shape, colOf]);

  /** The ways of the light, and when it comes to each. */
  const lights = useMemo(() => {
    const beams: (Beam & { key: string; long: number })[] = [];
    if (!scene || !look) return { beams, most: 0 };
    const c = look.colors;
    const color = (m: Mark | undefined): string => (m === "clash" ? c.bad : m === "again" ? c.cool : m === "helps" || m === "new" || m === "said" ? c.her : m === "on" ? c.her : c.hot);
    const from = ties ? shape.at.get(picked[0]!) : undefined;
    const start = from === undefined ? null : (scene.outs.filter((o) => o.i === from && !o.fresh).map((o) => endOfOut(scene, o))[0] ?? endOf(scene, from, colOf));
    if (!impact && !start && !spoken.length) return { beams, most: 0 };
    const groups = new Map<string, Out[]>();
    for (const o of scene.outs) {
      if (o.i === from && !o.fresh) continue;
      const r = String(scene.laid.cols[o.col]!.region);
      groups.set(r, [...(groups.get(r) ?? []), o]);
    }
    for (const outs of groups.values())
      outs.forEach((o, n) => {
        const mark = asked.marks.get(o.key);
        if (o.fresh && o.fresh.deep > 1) return;
        const off = Math.max(-8, Math.min(8, (n - (outs.length - 1) / 2) * Math.min(1.8, (ties ? 7 : 14) / outs.length)));
        const lines = wayAlong(scene, bandH, start, endOfOut(scene, o), off);
        beams.push({ key: o.key, lines, long: lines.reduce((s, l) => s + longOf(l), 0), color: color(mark), wide: mark === "clash" ? 1.9 : 1.2, alpha: without.has(o.key) ? 0.12 : mark === "clash" ? 0.95 : mark === "again" ? 0.36 : ties ? 0.42 : 0.5, dash: mark === "new" ? [2, 5] : undefined });
      });
    return { beams, most: Math.max(0, ...beams.map((b) => b.long)) };
  }, [scene, look, asked, impact, ties, spoken, picked, bandH, shape, colOf, without]);

  const bright = useMemo(() => {
    const m = new Map<number, string>();
    if (!look) return m;
    const c = look.colors;
    if (found) for (const i of found) m.set(i, c.hot);
    if (picked.length > 1)
      for (const id of picked) {
        const n = shape.nodes[shape.at.get(id) ?? -1];
        if (n) for (let o = n.nth; o < n.end; o++) m.set(shape.order[o]!, c.hot);
      }
    if (filter && !impact && !found) for (const n of shape.nodes) if (n.place.state === filter) m.set(n.i, filter === "open" ? c.you : c.hot);
    if (ties) for (const i of [...ties.farOn, ...ties.farBy]) m.set(i, c.cool);
    if (impact) for (const h of impact.hits) if (shape.at.has(h.id)) m.set(shape.at.get(h.id)!, h.how === "clash" ? c.bad : h.how === "helps" ? c.her : h.how === "again" ? c.dim : c.hot);
    return m;
  }, [look, found, picked, filter, impact, ties, shape]);

  const counts = useMemo(() => {
    const m = new Map<number, { words: string; short: string; hot: boolean }>();
    const touched = new Map<number, number>();
    const add = (i: number | undefined): void => {
      const a = i === undefined ? -1 : shape.nodes[i]!.area;
      touched.set(a, (touched.get(a) ?? 0) + 1);
    };
    const some = found ?? (impact ? impact.hits.map((h) => shape.at.get(h.id)) : null);
    some?.forEach(add);
    for (const i of top ? [top] : shape.nodes[0]!.kids) {
      const n = shape.nodes[i]!;
      if (n.size > 1) m.set(i, some && !top ? { words: W.of(touched.get(i) ?? 0, n.size), short: String(touched.get(i) ?? 0), hot: touched.has(i) } : { words: n.size.toLocaleString("en"), short: "", hot: false });
    }
    return m;
  }, [shape, found, impact, top]);

  // ---------- drawing ----------
  const drawn = useRef<{ from: Scene | null; to: Scene; since: number; run: string; ran: number } | null>(null);
  const frame = useRef(0);
  const over = useMemo(() => {
    const long = new Map(lights.beams.map((b) => [b.key, b.long * 0.92]));
    return new Map(scene?.outs.filter((o) => !o.fresh).map((o) => [o.i, long.get(o.key) ?? 0]));
  }, [scene, lights]);
  const draw = useCallback(
    (now: number): boolean => {
      const el = canvas.current;
      const d = drawn.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx || !d || !look || !veins || !laid) return false;
      const t = Math.min(1, (now - d.since) / MORPH);
      const ran = Math.min(1, (now - d.ran) / RUN);
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(ctx, { shape, letters: look.letters, colors: look.colors, wide: laid.wide, high: laid.high, flip: look.flip, from: d.from, to: d.to, t, veins: veins.paths, veinAreas: veins.of, run: ran >= 1 ? Infinity : ran * lights.most, beams: lights.beams, bright, over, counts, hover: hover?.i ?? -1, cursor, at: here });
      return t < 1 || ran < 1;
    },
    [look, veins, laid, shape, lights, bright, over, counts, hover, cursor, here],
  );
  // what the light goes to: it runs again only when that is another thing
  const runKey = impact ? `impact ${impact.id}` : ties ? `ties ${picked[0]}` : spoken.length ? `said ${spoken.join()}` : "";
  useLayoutEffect(() => {
    if (!scene) return;
    const still = motionStilled();
    const now = performance.now();
    const d = drawn.current;
    if (d?.to !== scene) {
      let from: Scene | null = null;
      if (d && !still && d.to.laid.wide === scene.laid.wide && d.to.laid.high === scene.laid.high && d.to.spots.length === scene.spots.length) {
        const t = Math.min(1, (now - d.since) / MORPH);
        // from where everything is right now, also in the middle of a change
        from = t >= 1 ? d.to : { ...d.to, spots: d.to.spots.map((_, i) => {
          const s = seenAt(d.from, d.to, i, t);
          return s ? { ...s.spot, x: s.x, y: s.y, w: s.w } : undefined;
        }) };
      }
      drawn.current = { from, to: scene, since: from ? now : -1e9, run: runKey, ran: still ? -1e9 : d?.run === runKey && runKey ? d.ran : now };
    }
    cancelAnimationFrame(frame.current);
    const go = (): void => {
      if (draw(performance.now())) frame.current = requestAnimationFrame(go);
    };
    go();
    return () => cancelAnimationFrame(frame.current);
  }, [scene, draw, runKey]);
  useLayoutEffect(() => {
    const el = bandEl.current;
    if (!el) return;
    const seen = new ResizeObserver(() => setBand(Math.min(size.h * 0.5, Math.ceil(el.offsetHeight / 2) * 2)));
    seen.observe(el);
    return () => seen.disconnect();
  }, [size.h]);

  // ---------- by hand ----------
  const placeAt = useCallback(
    (cx: number, cy: number, near: boolean): number => {
      const el = canvas.current;
      const to = drawn.current?.to;
      if (!el || !to || !look) return -1;
      const r = el.getBoundingClientRect();
      const x = look.flip ? r.right - cx : cx - r.left;
      const y = cy - r.top;
      let [best, far] = [-1, near ? 1e9 : 26];
      to.spots.forEach((s, i) => {
        if (!s) return;
        const high = s.level === 0 ? 4 : s.words.length * (s.level === 3 ? 30 : s.level === 2 ? 22 : 19) * k;
        const dx = Math.max(s.x - 3 - x, 0, x - s.x - s.w - 3);
        const dy = Math.max(s.y - 1 - y, 0, y - s.y - high - 1);
        if (dx * dx + dy * dy < far) [best, far] = [i, dx * dx + dy * dy];
      });
      return best;
    },
    [look, k],
  );
  /** Twice on the same place goes into it, or there: its words may stand elsewhere by the second time. */
  const last = useRef({ id: "", at: 0 });
  const twiceOn = useCallback((id: string): boolean => {
    const now = performance.now();
    const same = last.current.id === id && now - last.current.at < 420;
    last.current = same ? { id: "", at: 0 } : { id, at: now };
    return same;
  }, []);
  const into = useCallback(
    (i: number) => {
      const n = shape.nodes[i];
      if (!n || !n.kids.length) return;
      setHover(null);
      setPicked([]);
      setCursor(-1);
      setRoot(n.id);
    },
    [shape],
  );
  const pick = useCallback(
    (i: number, more: boolean) => {
      const n = shape.nodes[i];
      if (!n) return;
      if (more) return setPicked((p) => (p.includes(n.id) ? p.filter((x) => x !== n.id) : [...p, n.id]));
      if (i === top) return;
      if (n.depth === 1 && top === 0) return into(i);
      if (twiceOn(n.id)) return n.kids.length && !impact ? into(i) : onGo(n.id);
      setPicked((p) => (p.length === 1 && p[0] === n.id ? [] : [n.id]));
    },
    [shape, into, top, twiceOn, impact, onGo],
  );
  const out = useCallback(() => {
    if (top === 0) return;
    const was = top;
    into(shape.nodes[top]!.up);
    setCursor(was);
  }, [top, into, shape]);

  const pressed = useRef<{ x: number; y: number; more: boolean; box: boolean } | null>(null);
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onMove = (e: React.PointerEvent): void => {
    const p = pressed.current;
    if (p) {
      if (p.box || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) {
        p.box = true;
        const [a, b] = [local({ clientX: p.x, clientY: p.y }), local(e)];
        setBox([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]);
        if (hover) setHover(null);
      }
      return;
    }
    const i = placeAt(e.clientX, e.clientY, false);
    if (i < 0 || i === top) return setHover((h) => (h ? null : h));
    const [x, y] = local(e);
    setHover((h) => (h?.i === i ? h : { i, x, y }));
  };
  const onUp = (e: React.PointerEvent): void => {
    const p = pressed.current;
    pressed.current = null;
    if (!p) return;
    if (p.box && box && scene && laid) {
      const [bx, by, bw, bh] = box;
      const x0 = look?.flip ? laid.wide - bx - bw : bx;
      const got = new Set<number>();
      scene.spots.forEach((s, i) => {
        if (!s || i === top || s.level === 3) return;
        const [x, y] = [s.x + Math.min(s.w, 40) / 2, s.y + (s.level ? 10 : 2)];
        if (x >= x0 && x <= x0 + bw && y >= by && y <= by + bh) got.add(i);
      });
      const ids = gather(shape, got).map((i) => shape.nodes[i]!.id);
      setPicked((had) => (p.more ? [...new Set([...had, ...ids])] : ids));
      setBox(null);
      if (ids.length) field.current?.focus();
      return;
    }
    setBox(null);
    const i = placeAt(e.clientX, e.clientY, false);
    if (i < 0) return setPicked([]);
    pick(i, p.more);
  };
  const turned = useRef({ sum: 0, at: 0 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent): void => {
      if ((e.target as Element).closest(".lm-ab-band")) return;
      e.preventDefault();
      const w = turned.current;
      const now = e.timeStamp;
      if (now - w.at > 260 || Math.sign(e.deltaY) !== Math.sign(w.sum)) w.sum = 0;
      w.at = now;
      if (w.sum === Infinity || w.sum === -Infinity) return;
      w.sum += e.deltaY;
      if (Math.abs(w.sum) < 50) return;
      const inward = w.sum < 0;
      w.sum = inward ? -Infinity : Infinity;
      if (!inward) return out();
      let i = placeAt(e.clientX, e.clientY, true);
      while (i > 0 && shape.nodes[i]!.up !== top) i = shape.nodes[i]!.up;
      into(i);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [placeAt, into, out, shape, top]);

  // ---------- by keys ----------
  const step = (key: string): void => {
    if (!scene) return;
    const all = asked.sink ? [...asked.lit.keys()].filter((i) => scene.spots[i]) : scene.spots.flatMap((s, i) => (s && s.level > 0 && i !== top ? [i] : []));
    if (!all.length) return;
    const now = scene.spots[cursor];
    if (!now) return setCursor(here && scene.spots[here]?.level ? here : all.reduce((a, b) => (shape.nodes[b]!.nth < shape.nodes[a]!.nth ? b : a)));
    const flip = look?.flip ? -1 : 1;
    const dir = key === "ArrowUp" ? [0, -1] : key === "ArrowDown" ? [0, 1] : [key === "ArrowRight" ? flip : -flip, 0];
    let [best, far] = [cursor, Infinity];
    for (const i of all) {
      const s = scene.spots[i]!;
      const [dx, dy] = [s.x - now.x, s.y - now.y];
      const along = dx * dir[0]! + dy * dir[1]!;
      const off = Math.abs(dir[0] ? dy : dx);
      if (i === cursor || along <= (dir[0] ? 60 : 2)) continue;
      const d = along + off * (dir[0] ? 2.5 : 6);
      if (d < far) [best, far] = [i, d];
    }
    setCursor(best);
  };
  const esc = (): void => {
    if (typed) setTyped("");
    else if (picked.length) setPicked([]);
    else if (filter) setFilter(null);
    else if (top !== 0) out();
    else onClose();
  };
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      return esc();
    }
    if (e.target !== canvas.current) return;
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      step(e.key);
    } else if (e.key === "Enter" && cursor > 0) {
      e.preventDefault();
      const id = shape.nodes[cursor]!.id;
      if (e.ctrlKey || e.metaKey) onGo(id);
      else if (picked[0] === id && shape.nodes[cursor]!.kids.length) into(cursor);
      else pick(cursor, e.shiftKey);
    } else if (e.key === "Backspace") out();
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) field.current?.focus();
  };

  const names = useMemo(() => {
    const fresh = new Map(impact?.added.map((a) => [a.id, a.name]));
    return picked.map((id) => shape.nodes[shape.at.get(id) ?? -1]?.place.name ?? fresh.get(id) ?? "").filter(Boolean);
  }, [picked, shape, impact]);
  const about = picked.length ? picked.filter((id) => shape.at.has(id)) : top ? [shape.nodes[top]!.id] : [];
  const send = (): void => {
    const words = typed.trim();
    if (!words) return;
    if (impact && !picked.length) setAnswer({ to: impact.id, words });
    setTyped("");
    onSay(words, about);
  };
  const leaveOut = (id: string): void => {
    const next = new Set(without);
    const off = !next.has(id);
    const go = (one: string): void => {
      if (off) next.add(one);
      else next.delete(one);
      impact?.added.forEach((a) => a.up === one && go(a.id));
    };
    go(id);
    // one that comes back brings along what it hangs on
    if (!off) for (let up = impact?.added.find((a) => a.id === id)?.up; up && next.has(up); up = impact?.added.find((a) => a.id === up)?.up) next.delete(up);
    setWithout(next);
  };

  const heard = cursor > 0 && shape.nodes[cursor] ? shape.nodes[cursor] : null;
  const showing = hover ?? (cursor > 0 && scene?.spots[cursor] ? { i: cursor, x: scene.spots[cursor]!.x, y: scene.spots[cursor]!.y } : null);
  const tip = showing && scene ? shape.nodes[showing.i] : null;
  const tipHit = tip ? impact?.hits.find((h) => h.id === tip.id) : undefined;
  const spot = tip ? scene?.spots[tip.i] : undefined;
  const delay = useMemo(() => new Map(lights.beams.map((b) => [b.key, lights.most ? (b.long / lights.most) * RUN * 0.92 : 0])), [lights]);
  const waits = useMemo(() => new Set<string>(impact ? impact.added.filter((a) => a.state === "open").map((a) => a.id) : filter === "open" ? asked.marks.keys() : []), [impact, filter, asked]);
  // what comes to stand out after the light has passed is there at once
  const [passed, setPassed] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setPassed(runKey), RUN);
    return () => clearTimeout(t);
  }, [runKey]);
  const said = useMemo(() => new Set(spoken), [spoken]);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;

  return (
    <div ref={stage} className="lm-ab" data-impact={impact ? "" : undefined} style={{ "--lm-ab-k": k } as React.CSSProperties}
      onKeyDown={onKeyDown}
      onDoubleClick={() => {
        // the first press moved its words away from under the hand
        const n = shape.nodes[shape.at.get(last.current.id) ?? -1];
        if (!n || performance.now() - last.current.at > 700) return;
        last.current = { id: "", at: 0 };
        if (n.kids.length && !impact) into(n.i);
        else onGo(n.id);
      }}
    >
      <canvas
        ref={canvas}
        width={Math.round(size.w * dpr)}
        height={Math.round(size.h * dpr)}
        tabIndex={0}
        role="application"
        aria-label={W.stage}
        data-over={hover ? "" : undefined}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          setCursor(-1);
          pressed.current = { x: e.clientX, y: e.clientY, more: e.ctrlKey || e.metaKey || e.shiftKey, box: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          pressed.current = null;
          setBox(null);
        }}
        onPointerLeave={() => setHover(null)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setCursor((c) => (c > 0 ? c : here > 0 && scene?.spots[here] ? here : (shape.nodes[top]!.kids[0] ?? -1)))}
        onBlur={() => setCursor(-1)}
      />
      <div className="lm-ab-band" style={{ minBlockSize: REST * k }}>
        <div ref={bandEl}>
          <Band
            shape={shape}
            root={top}
            way={wayTo(shape, top)}
            onRoot={(i) => (i === 0 ? (setRoot(null), setPicked([])) : into(i))}
            filter={filter}
            onFilter={(s) => {
              setPicked([]);
              setFilter(s);
            }}
            typed={typed}
            onType={setTyped}
            found={found ? found.length : null}
            field={field}
            about={names}
            inside={top ? shape.nodes[top]!.place.name : null}
            onAbout={() => setPicked([])}
            onSend={send}
            onKey={(e) => {
              if (e.key === "ArrowDown" && found?.length) {
                e.preventDefault();
                canvas.current?.focus();
                setCursor(found.find((i) => scene?.spots[i]) ?? -1);
              }
            }}
            onClose={onClose}
            impact={impact}
            answered={impact && answer?.to === impact.id ? answer.words : null}
            kind={kind}
            onKind={(m) => {
              setPicked([]);
              setKind(m);
            }}
            without={without.size}
            onTake={() => onTake([...without])}
            onLeave={onLeave}
          />
        </div>
      </div>
      <ul className="lm-ab-outs" key={runKey} data-passed={passed === runKey ? "" : undefined}>
        {scene?.outs.map((o) => {
          const mark = asked.marks.get(o.key) ?? "found";
          const n = o.fresh ? undefined : shape.nodes[o.i];
          const own = picked.length === 1 && picked[0] === o.key;
          const hit = impact?.hits.find((h) => h.id === o.key);
          const why = o.fresh ? o.fresh.lit.says : asked.lit.get(o.i)?.says;
          const area = shape.nodes[n ? n.area : shape.nodes[o.fresh!.on]!.area]?.place.name ?? "";
          const word = mark === "here" ? W.you : hit ? W.hit[hit.how] : o.fresh ? W.freshOne : mark === "on" ? W.on : mark === "by" ? W.by : "";
          return (
            <li key={o.key} className="lm-ab-out" data-mark={mark} data-level={o.level} data-open={o.says.length ? "" : undefined} data-own={own ? "" : undefined} data-said={said.has(o.key) ? "" : undefined} data-out={without.has(o.key) ? "" : undefined} data-waits={waits.has(o.key) ? "" : undefined} style={{ insetInlineStart: o.x, inlineSize: o.w, transform: `translateY(${o.y}px)`, animationDelay: `${Math.round(delay.get(o.key) ?? (o.fresh ? RUN * 0.8 : 0))}ms` }}>
              <MarkOf kind={mark} />
              <button type="button" className="lm-ab-out__name" dir="auto" aria-expanded={own} aria-label={[word, W.inArea(o.fresh?.name ?? n!.place.name, area), why].filter(Boolean).join(". ")} onClick={(e) => (n ? pick(n.i, e.ctrlKey || e.metaKey || e.shiftKey) : setPicked(own ? [] : [o.key]))}>
                {o.words.map((w, i) => (
                  <span key={i}>
                    {w} {o.more > 0 && i === o.words.length - 1 && <small aria-label={W.more(o.more)}>{`+${o.more}`}</small>}
                  </span>
                ))}
              </button>
              {o.says.length > 0 && (
                <p dir="auto">
                  {o.says.map((w, i) => (
                    <span key={i}>{w} </span>
                  ))}
                </p>
              )}
              {why && (o.cut || !o.says.length) && (
                <p className="lm-ab-peek" aria-hidden="true" dir="auto">
                  {why}
                </p>
              )}
              {o.acts && (
                <div className="lm-ab-acts">
                  {impact && (hit || o.fresh) && (
                    <button type="button" aria-pressed={without.has(o.key)} onClick={() => leaveOut(o.key)}>
                      {without.has(o.key) ? W.in : W.out}
                    </button>
                  )}
                  {n && !impact && n.kids.length > 0 && (
                    <button type="button" onClick={() => into(n.i)}>
                      {W.inside}
                    </button>
                  )}
                  {n && (
                    <button type="button" onClick={() => onGo(n.id)}>
                      {W.go}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {tip && spot && showing && (spot.level === 0 || (tip.place.text && !spot.about && spot.level < 3)) && (picked[0] !== tip.id || picked.length > 1) && (
        <div key={tip.id} className="lm-ab-tip" data-name={spot.level > 0 ? "" : undefined} style={{ insetInlineStart: Math.max(8, Math.min(size.w - 320 * k, look?.flip && hover ? size.w - showing.x - 20 : showing.x + (hover ? 14 : 0))), insetBlockStart: showing.y > size.h - 120 ? undefined : showing.y + (spot.level ? 26 * k : 14), insetBlockEnd: showing.y > size.h - 120 ? size.h - showing.y + 14 : undefined }}>
          {spot.level === 0 && (
            <>
              <b dir="auto">{tip.place.name}</b>
              <small dir="auto">{wayTo(shape, tip.i).map((i) => shape.nodes[i]!.place.name).slice(-2).join(look?.flip ? " ‹ " : " › ")}</small>
            </>
          )}
          {tip.place.text && !tipHit && <p dir="auto">{tip.place.text}</p>}
          {tipHit && <small data-why="">{`${W.hit[tipHit.how]}: ${tipHit.why}`}</small>}
          {tip.place.state !== "kept" && <small data-state={tip.place.state}>{W.one[tip.place.state]}</small>}
        </div>
      )}
      {box && <div className="lm-ab-box" style={{ left: box[0], top: box[1], width: box[2], height: box[3] }} />}
      <p className="lm-ab-hear" aria-live="polite">
        {heard && [heard.place.name, ...wayTo(shape, heard.i).map((i) => shape.nodes[i]!.place.name).reverse(), tipHit ? `${W.hit[tipHit.how]}: ${tipHit.why}` : "", W.one[heard.place.state], heard.place.text].filter(Boolean).join(". ")}
      </p>
    </div>
  );
}
