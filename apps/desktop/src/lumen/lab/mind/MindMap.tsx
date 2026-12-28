// The design as a map that grows outwards as one presses: the middle, its areas on two sides, and on each branch what rests
// on it. Pressing a name reads it where it stands, a number unfolds, a drag moves a branch with all that hangs on it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Lab } from "../../../lib/contract";
import { Canvas, type CanvasApi, type Grab } from "../../canvas/Canvas";
import { boxToScreen, bring, fit } from "../../canvas/camera";
import type { Box, Camera, Insets, Spot, View } from "../../canvas/types";
import { isolated, t } from "../../locale/t";
import type { Offs, Sides } from "../ground";
import { measureIn } from "../text";
import { BADGE, arrange, boundsOf, type Laid } from "./arrange";
import { clearOf } from "./clear";
import { Bars, Small, TAKEN, type Steps } from "./Bars";
import { atDepth, canFold, hidden, openTo, press, shown, worn, type Depth, type Folds } from "./folds";
import { NOTE, Note, Pen, type Act, type Typed } from "./Note";
import { sizesOf } from "./size";
import { useDrawn, type Intent } from "./stage";
import { HEART, sidesIn, treeOf, wayIn, type Tree } from "./tree";
import { Twig, type Hand } from "./Twig";
import "./mind.css";

/** Nothing the map brings about by itself is drawn smaller than this; at it the smallest letters are 13 px. */
export const READABLE = 0.8;
/** How near one stands to read something, and how near one is brought to it. */
const READS = { stays: 0.9, goes: 1 };
/** Px on the screen kept free round what was unfolded, and round what is read. */
const PAD = 14;
/** Px an arrow with Shift moves a branch. */
const NUDGE = 16;

export interface MapApi extends CanvasApi {
  /** Opens the way to it, reads it and goes there. */
  goTo: (id: string) => void;
}
export interface MindMapProps {
  lab: Lab;
  insets: Insets;
  flip: boolean;
  /** How much larger than usual the person has the letters. */
  letters: number;
  /** The font family words are measured in, and what changes with the letters under the page. */
  face: string;
  turn: string;
  calm: boolean;
  offs: Offs;
  sides: Sides;
  folds: Folds;
  steps: Steps;
  onFolds: (folds: Folds) => void;
  onSides: (sides: Sides) => void;
  onMove: (offs: Offs) => void;
  /** A new decision in that area, resting on that one; its id, or null when it was refused. */
  onAdd: (area: string, words: string, on: string | null) => Promise<string | null>;
  onReword: (id: string, words: Typed) => Promise<boolean>;
  onInto: (id: string, area: string) => void;
  onTie: (id: string, on: string) => void;
  onOut: (id: string) => void;
  onKeep: (id: string, keep: boolean) => void;
  onAbout: (id: string) => void;
  /** What is read now. */
  onRead?: (id: string | null) => void;
  api?: (api: MapApi | null) => void;
}

type Open = { id: string; as: "read" | "words" | "new" };
const inside = (c: Camera, v: View, box: Box, pad = PAD): boolean => {
  const s = boxToScreen(c, v, box);
  return s.x >= v.insets.left + pad && s.y >= v.insets.top + pad && s.x + s.w <= v.size.w - v.insets.right - pad && s.y + s.h <= v.size.h - v.insets.bottom - pad;
};
const middleOf = (b: Box, z: number): Camera => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, z });
const under = (tree: Tree, id: string): string[] => [id, ...tree.twigs.get(id)!.kids.flatMap((k) => under(tree, k))];

export function MindMap(props: MindMapProps) {
  const { lab, insets, flip, letters, face, turn, calm, offs, sides, folds, steps, onFolds, onSides, onMove, onAdd, onReword, onInto, onTie, onOut, onKeep, onAbout, onRead, api } = props;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasApi | null>(null);
  const [ready, setReady] = useState(false);

  const free = useMemo(() => ({ ...insets, top: insets.top + TAKEN.top, bottom: insets.bottom + TAKEN.bottom }), [insets]);

  // ---------- what there is, and where ----------
  const tree = useMemo(() => treeOf(lab, null, sides), [lab, sides]);
  useEffect(() => {
    if (tree.areas.some((id) => sides.get(id) !== tree.twigs.get(id)!.side)) onSides(sidesIn(tree));
  }, [tree, sides, onSides]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the letters under the page change
  const words = useMemo(() => sizesOf(tree, measureIn(face), t("lab.is.draft"), letters, !flip), [tree, face, turn, letters, flip]);
  const [opened, setOpen] = useState<Open | null>(null);
  const open = opened && tree.twigs.has(opened.id) ? opened : null;
  /** How large what hangs under the open one is, once it was drawn. */
  const [note, setNote] = useState<{ key: string; h: number } | null>(null);
  const key = open && `${open.id}:${open.as}`;
  const high = note && note.key === key ? note.h : null;
  const read = open?.id ?? null;
  const sizes = useMemo(() => {
    const s = read && words.get(read);
    return s && high !== null ? new Map(words).set(read, { ...s, w: Math.max(NOTE, s.w), h: Math.max(s.h, s.th + 4 + high) }) : words;
  }, [words, read, high]);
  const laid = useMemo(() => arrange(tree, folds, sizes, offs), [tree, folds, sizes, offs]);
  const waits = !!open && high === null;
  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(".lm-mind-note");
    if (!el || !key) return;
    const say = () => setNote((n) => (n?.key === key && Math.abs(n.h - el.offsetHeight) < 1 ? n : { key, h: el.offsetHeight }));
    say();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(say);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [key, ready]);
  const map = useDrawn({ root, canvas, tree, folds, sizes, laid, open: read, flip, still: calm, waits });
  const now = useRef({ tree, folds, laid, open, offs });
  now.current = { tree, folds, laid, open, offs };
  useEffect(() => onRead?.(read), [read, onRead]);

  // ---------- where one stands ----------
  /** Nobody has done anything yet: letters that come late may still change where one begins. */
  const untouched = useRef(true);
  /** The same place, a little aside where words would stand under a bar. */
  const clear = useCallback((c: Camera, at: Laid, box?: Box): Camera => {
    const el = root.current;
    const view = canvas.current!.view();
    if (!el) return c;
    const r = el.getBoundingClientRect();
    const bars = [...el.querySelectorAll(".lm-mind-bar")].map((e) => e.getBoundingClientRect()).filter((b) => b.width).map((b) => ({ x: b.x - r.x, y: b.y - r.y, w: b.width, h: b.height }));
    const { tree } = now.current;
    const words = [...at.at].map(([id, p]) => {
      const twig = tree.twigs.get(id)!;
      return id !== HEART && canFold(tree, id) ? { ...p, x: twig.side < 0 ? p.x - BADGE : p.x, w: p.w + BADGE } : p;
    });
    return clearOf(c, view, words, bars, (to) => !box || !inside(c, view, box, 0) || inside(to, view, box, 0));
  }, []);
  const begins = useCallback((at: Laid, depth: Depth): Camera => {
    const view = canvas.current!.view();
    const all = boundsOf(at.at.values());
    const c = fit(all, view, { most: 1.1, pad: PAD });
    return clear(depth === 1 || c.z >= READABLE ? { ...c, z: Math.max(READABLE, c.z) } : middleOf(at.at.get(HEART)!, READABLE), at, at.at.get(HEART));
  }, [clear]);
  useLayoutEffect(() => {
    if (!ready || !untouched.current) return;
    canvas.current!.fly(begins(laid, folds.depth), { jump: true });
  }, [ready, laid, begins, folds.depth, free]);
  useLayoutEffect(() => {
    if (!ready) return;
    map.looked();
    return canvas.current!.watch(map.looked);
  }, [ready, map]);

  // ---------- reading, and writing where one reads ----------
  const typed = useRef<Typed>({ name: "", text: "" });
  const [asking, setAsking] = useState(false);
  const wasIn = (o: Open): Typed => {
    const twig = now.current.tree.twigs.get(o.id);
    return o.as === "words" && twig ? { name: twig.name, text: twig.text } : { name: "", text: "" };
  };
  const goes = useCallback((id: string): Intent["fly"] => (at, c) => {
    const p = at.at.get(id);
    const view = canvas.current!.view();
    if (!p || (c.z >= READS.stays && inside(c, view, p))) return null;
    // of what is higher than the window its beginning
    return clear(bring(middleOf(p, Math.max(READS.goes, c.z)), view, p, PAD), at, p);
  }, [clear]);
  /** Opens this one and no other; words nobody kept yet are asked for first. */
  const turnTo = useCallback((to: Open | null, sure = false): boolean => {
    const from = now.current.open;
    if (!sure && from && from.as !== "read") {
      const was = wasIn(from);
      if (typed.current.name !== was.name || typed.current.text !== was.text) {
        setAsking(true);
        return false;
      }
    }
    untouched.current = false;
    setAsking(false);
    if (to) typed.current = wasIn(to);
    map.next(to ? { keep: to.id, fly: goes(to.id) } : from ? { keep: from.id } : {});
    setOpen(to);
    return true;
  }, [map, goes]);
  /** The keyboard goes there as soon as it stands there. */
  const wants = useRef<string | null>(null);
  const goTo = useCallback((id: string) => {
    const { tree, folds } = now.current;
    if (!tree.twigs.has(id) || !turnTo({ id, as: "read" })) return;
    map.next({ fly: goes(id) });
    wants.current = id;
    const to = openTo(tree, folds, [id]);
    if (to.opened.length) onFolds(to.folds);
  }, [turnTo, map, goes, onFolds]);
  const unfold = useCallback((id: string) => {
    const { tree, folds } = now.current;
    if (!canFold(tree, id)) return;
    untouched.current = false;
    const comes = hidden(tree, folds, id) > 0;
    const to = press(tree, folds, id);
    map.next({
      keep: id,
      // one goes along only when what came does not stand in the window at a size that can be read
      fly: (at, c) => {
        const view = canvas.current!.view();
        const box = boundsOf(under(tree, id).flatMap((k) => at.at.get(k) ?? []));
        if (!comes || (c.z >= READABLE && inside(c, view, box, 0))) return null;
        const f = fit(box, view, { most: Math.min(1, Math.max(c.z, READABLE)), pad: PAD });
        return clear(f.z >= READABLE ? f : bring({ ...f, z: READABLE }, view, at.at.get(id)!, PAD), at, at.at.get(id));
      },
    });
    onFolds(to);
  }, [map, onFolds, clear]);
  const deep = (d: Depth) => {
    if (!turnTo(null)) return;
    map.next({ fly: (at) => begins(at, d) });
    onFolds(atDepth(d));
  };
  const whole = useCallback(() => {
    untouched.current = false;
    canvas.current?.whole();
  }, []);
  const [came, setCame] = useState<string | null>(null);
  useEffect(() => {
    if (!came || !tree.twigs.has(came)) return;
    setCame(null);
    goTo(came);
  }, [came, tree, goTo]);
  const keep = () => {
    if (!open || open.as === "read") return;
    const words = { name: typed.current.name.trim(), text: typed.current.text.trim() };
    if (!words.name) return;
    const again = open;
    const twig = tree.twigs.get(open.id)!;
    /** Refused: what was typed stands in its field again, so that nothing of it is lost. */
    const back = () => {
      setOpen(again);
      typed.current = words;
    };
    if (open.as === "words") {
      const same = words.name === twig.name && words.text === twig.text;
      turnTo({ id: open.id, as: "read" }, true);
      if (!same) void onReword(open.id, words).then((done) => !done && back());
    } else {
      turnTo(null, true);
      void onAdd(twig.area!, words.name, twig.kind === "area" ? null : twig.id).then((id) => (id ? setCame(id) : back()));
    }
  };

  // ---------- what can be done with what is read ----------
  const areas = tree.areas.map((id) => tree.twigs.get(id)!);
  const actsOf = (id: string): Act[] => {
    const twig = tree.twigs.get(id)!;
    const others = areas.filter((a) => a.id !== twig.area);
    return [
      ...(twig.draft ? [{ word: t("lab.map.keepIt"), first: true, act: () => onKeep(id, true) }, { word: t("lab.map.leaveIt"), act: () => onKeep(id, false) }] : []),
      { word: t("lab.map.about"), act: () => onAbout(id) },
      { word: t("lab.map.rewrite"), act: () => turnTo({ id, as: "words" }) },
      { word: t("lab.mind.addOn"), act: () => turnTo({ id, as: "new" }) },
      ...(others.length ? [{ word: t("lab.map.move"), of: others.map((a) => ({ word: a.name, act: () => onInto(id, a.id) })) }] : []),
      ...(twig.draft ? [] : [{ word: t("lab.map.out"), act: () => onOut(id) }]),
    ];
  };
  const tied = (id: string, way: "from" | "to") => tree.ties.filter((x) => x[way] === id).map((x) => tree.twigs.get(way === "from" ? x.to : x.from)!);
  const noteOf = (id: string) => {
    if (open?.id !== id) return undefined;
    const twig = tree.twigs.get(id)!;
    if (open.as === "read") return <Note key={key} name={twig.name} text={twig.text} on={tied(id, "from")} by={tied(id, "to")} acts={actsOf(id)} onGo={goTo} />;
    return (
      <Pen
        key={key}
        was={open.as === "words" ? wasIn(open) : null}
        label={open.as === "words" ? t("lab.map.reword", { name: isolated(twig.name) }) : t("lab.map.addTo", { area: isolated(tree.twigs.get(twig.area!)!.name) })}
        asking={asking}
        typed={typed}
        onKeep={keep}
        onStay={() => setAsking(false)}
        onDrop={() => leave(true)}
        onLeave={() => leave()}
      />
    );
  };
  const nameOf = (id: string) => [...(root.current?.querySelectorAll<HTMLElement>("[data-twig]") ?? [])].find((e) => e.dataset.twig === id)?.querySelector<HTMLElement>("[role=treeitem]");
  const leave = (sure = false) => {
    const id = open?.id;
    const to: Open | null = open?.as === "words" ? { id: open.id, as: "read" } : null;
    if (turnTo(to, sure) && id) nameOf(id)?.focus({ preventScroll: true });
  };

  // ---------- the hand ----------
  const does = useRef<Hand>({ press: () => undefined, unfold: () => undefined, add: () => undefined });
  does.current = {
    press: (id) => {
      const { kind } = tree.twigs.get(id)!;
      setCursor(id);
      if (kind === "heart") whole();
      else if (kind === "area") unfold(id);
      else turnTo(read === id ? null : { id, as: "read" });
    },
    unfold,
    add: (id) => turnTo({ id, as: "new" }),
  };
  const hand = useMemo<Hand>(() => ({ press: (id) => does.current.press(id), unfold: (id) => does.current.unfold(id), add: (id) => does.current.add(id) }), []);
  const mark = (id: string | null, as = "") => {
    for (const e of root.current?.querySelectorAll<HTMLElement>("[data-drop]") ?? []) e.removeAttribute("data-drop");
    if (id) nameOf(id)?.closest("[data-twig]")?.setAttribute("data-drop", as);
  };
  const grab = (e: PointerEvent<HTMLElement>): Grab | null => {
    map.take();
    untouched.current = false;
    const id = (e.target as Element).closest(".lm-mind-name")?.closest<HTMLElement>("[data-twig]")?.dataset.twig;
    if (!id || id === HEART) return null;
    const taken = canvas.current!.under(e);
    let from: ReadonlyMap<string, Spot> = new Map();
    let by: Spot = { x: 0, y: 0 };
    let drop: { is: "area" | "tie"; id: string } | null = null;
    const twig = tree.twigs.get(id)!;
    return {
      begin: () => {
        const at = map.standing();
        from = new Map(under(tree, id).flatMap((k) => (at.has(k) ? [[k, at.get(k)!] as const] : [])));
      },
      move: (to, { alt }) => {
        by = to;
        map.pull(from, by);
        if (twig.kind === "area") return;
        // on the name of another area it goes there; with Alt on another decision it rests on that one
        const p = { x: taken.x + by.x, y: taken.y + by.y };
        const over = [...map.standing()].find(([k, b]) => !from.has(k) && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.th)?.[0];
        const on = over ? tree.twigs.get(over)! : null;
        drop = !on ? null : alt && (on.kind === "one" || on.kind === "sub") && on.id !== twig.up && !tree.ties.some((x) => x.from === id && x.to === on.id) ? { is: "tie", id: on.id } : !alt && on.kind === "area" && on.id !== twig.area ? { is: "area", id: on.id } : null;
        mark(drop?.id ?? null, drop?.is);
      },
      end: () => {
        mark(null);
        if (drop) {
          map.pull(from, { x: 0, y: 0 });
          return drop.is === "tie" ? onTie(id, drop.id) : onInto(id, drop.id);
        }
        const had = offs.get(id) ?? { x: 0, y: 0 };
        onMove(new Map([[id, { x: had.x + by.x, y: had.y + by.y }]]));
      },
      cancel: () => {
        mark(null);
        map.pull(from, { x: 0, y: 0 });
      },
    };
  };

  // ---------- the keys ----------
  const [cursor, setCursor] = useState<string>(HEART);
  const stop = laid.at.has(cursor) ? cursor : (wayIn(tree, cursor).find((id) => laid.at.has(id)) ?? HEART);
  const go = useCallback((id: string) => {
    setCursor(id);
    wants.current = id;
  }, []);
  // what a key asked for has the keyboard once it stands there
  useLayoutEffect(() => {
    const id = wants.current;
    if (!id || !laid.at.has(id) || waits) return;
    wants.current = null;
    setCursor(id);
    nameOf(id)?.focus({ preventScroll: true });
    if (read === id) return;
    const c = canvas.current;
    if (!c) return;
    const [box, camera] = [laid.at.get(id)!, c.camera()];
    if (camera.z >= READABLE && inside(camera, c.view(), box)) return;
    map.take();
    c.fly(bring(camera.z < READABLE ? middleOf(box, READS.stays) : camera, c.view(), box, 2 * PAD));
  });
  const nudged = useRef<{ id: string; from: ReadonlyMap<string, Spot>; by: Spot } | null>(null);
  const nudgeDone = () => {
    const n = nudged.current;
    nudged.current = null;
    if (!n) return;
    const had = offs.get(n.id) ?? { x: 0, y: 0 };
    onMove(new Map([[n.id, { x: had.x + n.by.x, y: had.y + n.by.y }]]));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    map.take();
    untouched.current = false;
    if (e.nativeEvent.isComposing || (e.target as Element).closest("input, textarea, [contenteditable]")) return;
    const used = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === "Escape" && open) {
      used();
      return leave();
    }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest("[data-panel], button")) return;
    const twig = tree.twigs.get(stop)!;
    const arrow = { ArrowRight: 1, ArrowLeft: -1 }[e.key] as 1 | -1 | undefined;
    const across = arrow && ((flip ? -arrow : arrow) as 1 | -1);
    const down = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.shiftKey && (across || down)) {
      used();
      if (stop === HEART) return;
      const n = nudged.current?.id === stop ? nudged.current : { id: stop, from: map.standing(), by: { x: 0, y: 0 } };
      const mine = new Set(under(tree, stop));
      nudged.current = { ...n, from: new Map([...n.from].filter(([k]) => mine.has(k))), by: { x: n.by.x + (across ?? 0) * NUDGE, y: n.by.y + (down ?? 0) * NUDGE } };
      return map.pull(nudged.current.from, nudged.current.by);
    }
    if (across) {
      used();
      if (stop === HEART) {
        const to = tree.areas.find((id) => tree.twigs.get(id)!.side === across);
        return to && go(to);
      }
      if (across !== twig.side) return twig.up ? go(twig.up) : undefined;
      const kids = shown(tree, folds, stop);
      if (kids.length) return go(kids[0]!);
      if (!twig.kids.length) return;
      wants.current = twig.kids[0]!;
      return unfold(stop);
    }
    if (down) {
      used();
      if (!twig.up) return;
      const row = shown(tree, folds, twig.up).filter((id) => tree.twigs.get(id)!.side === twig.side).sort((a, b) => laid.at.get(a)!.y - laid.at.get(b)!.y);
      const to = row[row.indexOf(stop) + down];
      return to && go(to);
    }
    if (e.key === "Home") {
      used();
      go(HEART);
    } else if (e.key === "Enter") {
      used();
      does.current.press(stop);
    } else if (e.key === " ") {
      used();
      unfold(stop);
    } else if (e.key === "F2" && (twig.kind === "one" || twig.kind === "sub")) {
      used();
      turnTo({ id: stop, as: "words" });
    } else if (e.key === "Insert" && stop !== HEART) {
      used();
      turnTo({ id: stop, as: "new" });
    } else if (e.key === "1") {
      used();
      whole();
    }
  };

  // ---------- drawn ----------
  const lit = useMemo(() => {
    if (!read) return null;
    const on = new Set([read, ...tree.ties.flatMap((x) => (x.from === read ? [x.to] : x.to === read ? [x.from] : []))]);
    for (const id of [...on]) for (const up of wayIn(tree, id)) on.add(up);
    for (const k of tree.twigs.get(read)!.kids) on.add(k);
    return on;
  }, [tree, read]);
  const order = useMemo(() => under(tree, HEART), [tree]);
  const content = (
    <div role="tree" aria-label={t("lab.map.list", { name: isolated(lab.name) })}>
      <svg className="lm-mind-lines" style={{ left: 0 }} aria-hidden="true">
        <path data-ties="" />
        {order.slice(1).map((id) => {
          const twig = tree.twigs.get(id)!;
          return laid.at.has(id) ? (
            <g key={id} data-branch={id} data-kind={twig.kind} data-draft={twig.draft || undefined} data-dim={(lit && !lit.has(id)) || undefined} data-lit={lit?.has(id) || undefined} data-area-hue={twig.kind === "ask" ? undefined : ""} style={{ "--lm-hue": twig.hue } as never}>
              <path data-part="strands" />
              <path data-part="halo" />
              <path data-part="lit" />
            </g>
          ) : null;
        })}
      </svg>
      {order.map((id) => {
        const twig = tree.twigs.get(id)!;
        return (
          <Twig
            key={id}
            twig={twig}
            size={(laid.at.get(id) ?? sizes.get(id))!}
            letters={letters}
            flip={flip}
            there={laid.at.has(id)}
            hidden={canFold(tree, id) ? hidden(tree, folds, id) : null}
            forks={shown(tree, folds, id).length > 0}
            rises={!!laid.roots.get(id)?.rise}
            level={wayIn(tree, id).length}
            stop={id === stop}
            dim={!!lit && !lit.has(id)}
            open={id === read}
            moved={offs.has(id)}
            hand={hand}
            may
            note={noteOf(id)}
          />
        );
      })}
    </div>
  );
  const taken = useCallback((a: CanvasApi | null) => {
    canvas.current = a;
    setReady(!!a);
  }, []);
  useEffect(() => {
    api?.(ready ? { ...canvas.current!, goTo } : null);
    return () => api?.(null);
  }, [api, ready, goTo]);
  return (
    <div ref={root} className="lm-mind" onPointerDownCapture={() => ((untouched.current = false), map.take())} onWheelCapture={() => ((untouched.current = false), map.take())}>
      <Canvas
        ref={taken}
        label={lab.name}
        bounds={boundsOf(laid.at.values())}
        insets={free}
        flip={flip}
        world={() => content}
        calm={calm}
        wheel="zoom"
        stop={false}
        onGrab={grab}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => e.key === "Shift" && nudgeDone()}
        onBlur={nudgeDone}
        onFocus={(e) => {
          const id = (e.target as Element).closest('[role="treeitem"]')?.closest<HTMLElement>("[data-twig]")?.dataset.twig;
          if (id) setCursor(id);
        }}
      >
        {ready && (
          <>
            <Small canvas={canvas} insets={insets} tree={tree} standing={map.standing} watch={map.watch} flip={flip} />
            <Bars
              canvas={canvas}
              insets={insets}
              depth={worn(folds)}
              onDepth={deep}
              onWhole={whole}
              steps={steps}
            />
          </>
        )}
      </Canvas>
    </div>
  );
}
