// What Athena says about a design, shown on the ground it is about: where her question belongs, and what an answer would
// do before it is given. It draws through the map's slots, on free ground of its own; it never moves anything that stands.

import { createElement as h, Fragment, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Lab } from "../../../../lib/contract";
import type { Seen } from "../../../canvas/Canvas";
import { around, boxToWorld, fit, grow, meet, mid } from "../../../canvas/camera";
import type { Box, Camera } from "../../../canvas/types";
import type { MapApi, Slots } from "../../map/LabMap";
import type { Arrangement, Look, Signs } from "../../map/look";
import { lookOf } from "../../map/looks";
import { readable, saysAt } from "../../map/measure";
import type { Spots } from "../../map/place";
import type { Scene } from "../../map/scene";
import { measureIn, type Measure } from "../../text";
import { settle, settledIn, useGround } from "../../ground";
import type { Marks } from "../../model";
import { useLook } from "../look";
import type { ViewProps } from "../types";
import { andList } from "../../../locale/format";
import { isolated, t } from "../../../locale/t";
import { apart as apartIn, wouldOf } from "../would";
import { askedAt, asksAt, signAt, wordsAt, type Asked, type Put, type Word } from "./asked";
import { becomes, ghostsOf, keptAs, type Ghosts } from "./ghosts";
import { AreaName, AskCard, AskSign, BACK, BELOW, Bottom, Cards, Outside, Stems, Thinks, Ways, Words } from "./Ghostly";
import { useAttention } from "./attention";
import { Grows, Was } from "./grow";
import { flightTo, useNews } from "./news";
import { farOf } from "./far";
import { CORNER, nameOn, namesOn } from "./lines";
import { PartCards } from "./PartCards";
import { idsOf, partsOn, type PartOn } from "./parts";
import { useWalk } from "./Stops";
import { heardOf, wouldSay } from "./words";

export type Ghost = NonNullable<Signs["ghost"]>;
export interface Says {
  /** The design as it is drawn: as it is, whatever is shown beside it. */
  lab: Lab;
  ghosts: ReadonlyMap<string, Ghost>;
  slots?: Slots;
  /** The design's marks, with what nobody saw yet as what is new. */
  marks: Marks;
}

/** The last of what it was asked for: the slots of one picture ask for the same. */
function kept<A extends readonly unknown[], R>(make: (...of: A) => R): (...of: A) => R {
  let had: { of: A; is: R } | null = null;
  return (...of) => {
    if (!had || had.of.length !== of.length || had.of.some((x, i) => !Object.is(x, of[i]))) had = { of, is: make(...of) };
    return had.is;
  };
}

/** How near one goes to read her question, and the px kept around it with what it touches. */
const ASK_MOST = 0.8;
const ASK_PAD = 60;

/** Px kept free along the window's edge. */
const EDGE = 12;

/** What is free of panels, and what the buttons in its corner and the sentence beside them take, in the world. */
function freeOf({ camera, view }: Seen): { seen: Box; corner: Box; below: Box; back: Box } {
  const z = camera.z;
  const { size, insets: at, flip } = view;
  const [free, foot] = [size.w - at.left - at.right, size.h - at.bottom];
  // the buttons stand where one begins to read
  const first = flip ? size.w - at.right - CORNER.w : at.left;
  const middle = at.left + (free + (flip ? -CORNER.w : CORNER.w)) / 2;
  const world = (x: number, y: number, w: number, h: number) => boxToWorld(camera, view, { x, y, w, h });
  return {
    back: world(middle - BACK.w / 2, foot - 14 - BACK.h, BACK.w, BACK.h),
    below: world(middle - BELOW.w / 2, foot - 14 - BELOW.h, BELOW.w, BELOW.h),
    seen: grow(world(at.left, at.top, free, foot - at.top), -EDGE / z),
    corner: world(first, foot - CORNER.h, CORNER.w, CORNER.h),
  };
}
const NOTHING: ReadonlySet<string> = new Set();

/** What is too small to be read now, and what has no words on the ground. */
function wordsOf(ghosts: Ghosts, look: Look, scene: Scene, at: Arrangement, z: number, least: number): Word[] {
  const unread = ghosts.cards.filter((c) => saysAt(c.measured, z, least) === "nothing").map((c): Word => ({ id: c.id, how: c.how, words: c.thing.name, near: c.box }));
  const outs = ghosts.outs.flatMap((id): Word[] => {
    const [thing, box] = [scene.things.get(id), at.boxes.get(id)];
    // a design's own card, as large as it was measured there
    return thing && box && look.card.alone[thing.tier][0]! * z < least ? [{ id, how: "out", words: thing.name, near: box }] : [];
  });
  const clashes = ghosts.clashes.flatMap((c): Word[] => {
    const [a, b] = [c.a, c.b].map((id) => ghosts.boxes.get(id) ?? at.boxes.get(id));
    if (!a || !b || !c.why) return [];
    const [p, q] = [mid(a), mid(b)];
    return [{ id: `${c.a}x${c.b}`, how: "clash", words: c.why, near: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, w: 0, h: 0 } }];
  });
  return [...unread, ...outs, ...clashes];
}

const BARE: Spots = new Map();
const NO_PARTS: readonly PartOn[] = [];

/** The words' own face, as the canvas has it. */
function useMeasure(turn: string): Measure | null {
  const [measure, setMeasure] = useState<Measure | null>(null);
  useEffect(() => {
    const el = document.querySelector(".lm-lab-cv") ?? document.body;
    setMeasure(() => measureIn(getComputedStyle(el).fontFamily || "sans-serif"));
  }, [turn]);
  return measure;
}

export function useSays(props: ViewProps, map: RefObject<MapApi | null>): Says {
  const { lab: given, ask, reach, would: pointed, marks, turn } = props;
  const lab = useMemo<Lab>(() => {
    if (!given.offer?.parts.length) return given;
    const own = apartIn(given, given.offer.parts.map((p) => p.changes));
    return { ...given, offer: { ...given.offer, parts: given.offer.parts.map((p, i) => ({ ...p, changes: own[i]! })) } };
  }, [given]);
  // what she would change stands there too, all of it at once, until an answer is pointed at
  const offered = useMemo(() => (lab.offer?.parts.length ? wouldOf(lab, reach, lab.offer.parts.flatMap((p) => p.changes)) : null), [lab, reach]);
  const would = pointed ?? offered;
  const offers = !pointed && !!offered;
  const letters = props.floor / 12;
  const look = lookOf(useLook((s) => s.look));
  const measure = useMeasure(turn);
  const stood = useRef<{ id: string; room: Box; card: Box } | null>(null);

  // ---------- what is shown, reckoned once for all slots of a picture ----------
  const askedOn = useMemo(
    () =>
      kept((at: Arrangement, scene: Scene): Asked | null => {
        if (!ask || !measure) return null;
        const asked = askedAt(ask, look, scene, at, measure, stood.current?.id === ask.id ? stood.current.room : undefined);
        stood.current = { id: ask.id, room: asked.room, card: asked.card };
        return asked;
      }),
    [ask, look, measure],
  );
  /** The ghosts as they stand, and as they stood before the design last changed. */
  const shown = useRef<{ rev: number; is: Ghosts } | null>(null);
  const had = useRef<Ghosts | null>(null);
  const ghostsOn = useMemo(
    () => kept((at: Arrangement, scene: Scene, asked: Asked | null): Ghosts | null => (would && measure ? ghostsOf(lab, would, look, measure, at, scene, [...(asked ? [asked.room] : []), ...names.current], shown.current?.is) : null)),
    [lab, would, look, measure],
  );
  const partsNow = useMemo(
    () => kept((at: Arrangement, ghosts: Ghosts | null): readonly PartOn[] => (offers && ghosts && measure ? partsOn(lab, ghosts, at, measure, (names) => t("lab.offer.with", { names: andList(names.map(isolated)) })) : NO_PARTS)),
    [lab, offers, measure],
  );
  /** The view one came from, while there is a way back to it. */
  const from = useAttention((s) => s.from);
  const away = !!from;
  /** The names the canvas lays there at this zoom, and what they are reckoned from. */
  const signs = useRef<{ marks: Marks; again: ReadonlySet<string> }>({ marks, again: NOTHING });
  const names = useRef<readonly Box[]>([]);
  const farIn = useMemo(() => kept((scene: Scene, is: typeof signs.current) => (measure ? farOf(scene, look, measure, is.marks, is.again, letters) : null)), [look, measure, letters]);
  const farOn = useMemo(() => kept((see: Seen, at: Arrangement, far: ReturnType<typeof farOf> | null): readonly Box[] => far?.names(see, at) ?? []), []);
  const sign = useRef<{ id: string; box: Box } | null>(null);
  const signOn = useMemo(
    () =>
      kept((at: Arrangement, scene: Scene, asked: Asked | null, far: readonly Box[], see: Seen): Box | null => {
        if (!asked || !ask) return null;
        const { corner, seen } = freeOf(see);
        const box = signAt(asked, ask, { look, scene, at, more: [...far, corner] }, see.camera.z, seen, sign.current?.id === ask.id ? sign.current.box : null, letters);
        sign.current = { id: ask.id, box };
        return box;
      }),
    [ask, look, letters],
  );
  /** What no line of hers may run over at this zoom. */
  const barsOn = useMemo(
    () => kept((at: Arrangement, scene: Scene, ghosts: Ghosts | null, far: readonly Box[], z: number): readonly Box[] => [...namesOn(look, scene, at, z), at.heart, ...far, ...(ghosts?.areas.map(({ area, place }) => nameOn(look, area, place, z)) ?? [])]),
    [look],
  );
  const last = useRef<readonly Put[]>([]);
  const wordsOn = useMemo(
    () =>
      kept((at: Arrangement, scene: Scene, ghosts: Ghosts | null, asked: Asked | null, parts: readonly PartOn[], far: readonly Box[], signed: Box | null, see: Seen): { words: readonly Put[]; hint: string } => {
        if (!ghosts || !would || !measure) return { words: (last.current = []), hint: "" };
        const z = see.camera.z;
        const own = new Set(ghosts.cards.flatMap((c) => c.thing.area ?? []));
        const { corner, seen, below, back } = freeOf(see);
        const taken = [...ghosts.cards.map((c) => c.box), ...ghosts.areas.map((a) => a.whole), ...(asked ? [asked.room] : []), ...(signed && !asksAt(z) ? [signed] : []), ...far, corner, ...(away ? [back] : [])];
        const on = { look, scene, at, own };
        const unread = wordsOf(ghosts, look, scene, at, z, readable(letters));
        const wants: Word[] = [...(asked && !offers ? [{ id: "sum", how: "sum" as const, words: wouldSay(would), near: signed && !asksAt(z) ? signed : asked.room }] : []), ...(parts.length ? [...parts, ...unread.filter((w) => w.how === "clash")] : unread)];
        const homeless: Word[] = [];
        const all = wordsAt(wants, { ...on, more: taken }, z, measure, seen, last.current, homeless, letters);
        const ground = all.filter((p) => p.how === "part").length;
        // what found no room at its ghost, or has no place there at all, is said and stands in the list
        const lost = offers ? parts.filter((p) => meet(p.near, seen)).length - ground + lab.offer!.parts.length - parts.length : 0;
        const says = lost && asked ? wordsAt([{ id: "lost", how: "sum", words: t(ground ? "lab.says.lost" : "lab.says.list", { n: lost }), near: signed && !asksAt(z) ? signed : asked.room }], { ...on, more: [...taken, ...all.map((p) => p.box)] }, z, measure, seen, last.current, homeless, letters) : [];
        const words = [...all, ...says];
        // a sentence without room beside her question stands at the bottom, unless it would lie on something there too: the
        // answers and the list beside the ground say the same
        const full = homeless.length > 0 && [...at.boxes.values(), ...taken, ...words.map((p) => p.box), ...namesOn(look, scene, at, z), at.heart].some((b) => b !== corner && b !== back && meet(b, below));
        const out = { words, hint: full ? "" : (homeless[0]?.words ?? "") };
        last.current = out.words;
        return out;
      }),
    [look, measure, would, offers, away, lab.offer, letters],
  );
  const all = useCallback(
    (see: Seen, at: Arrangement, scene: Scene) => {
      const asked = askedOn(at, scene);
      const lies = farIn(scene, signs.current);
      const far = farOn(see, at, lies);
      const signed = signOn(at, scene, asked, far, see);
      names.current = signed && !asksAt(see.camera.z) ? [...far, signed] : far;
      const ghosts = ghostsOn(at, scene, asked);
      if (ghosts) {
        if (shown.current && shown.current.rev !== lab.rev) had.current = shown.current.is;
        shown.current = { rev: lab.rev, is: ghosts };
      }
      const parts = partsNow(at, ghosts);
      return { asked, signed, ghosts, parts, read: () => lies?.read(see.camera.z, at) ?? [], bars: barsOn(at, scene, ghosts, far, see.camera.z), ...wordsOn(at, scene, ghosts, asked, parts, far, signed, see) };
    },
    [lab.rev, askedOn, farIn, farOn, signOn, ghostsOn, partsNow, barsOn, wordsOn],
  );

  // ---------- there and back ----------
  const flyFrom = useCallback(
    (box: Box, how: { most?: number; pad?: number }) => {
      const api = map.current;
      if (!api) return;
      const was: Camera = useAttention.getState().from ?? api.camera();
      api.fly(box, how);
      useAttention.setState({ from: was });
    },
    [map],
  );
  const back = useCallback(() => {
    const to = useAttention.getState().from;
    if (to) map.current?.fly(to);
    useAttention.setState({ from: null });
  }, [map]);
  const askId = ask?.id;
  useEffect(() => {
    if (!askId) return;
    useAttention.setState({
      where: () => {
        const at = map.current?.at();
        const card = stood.current?.id === askId ? stood.current.card : null;
        if (!at || !card || !ask) return;
        const to = ask.touches.flatMap((id) => at.boxes.get(id) ?? at.areas.get(id)?.box ?? []);
        const near = [...to].sort((a, b) => apart(a, card) - apart(b, card)).slice(0, 1);
        // all of it together where it can be read so, else her question with the nearest of what it touches, else alone
        const reads = (box: Box) => asksAt(fit(box, map.current!.view(), { most: ASK_MOST, pad: ASK_PAD }).z);
        const box = [[card, ...to], [card, ...near], [card]].map(around).find(reads) ?? card;
        flyFrom(box, { most: ASK_MOST, pad: ASK_PAD });
      },
    });
    return () => useAttention.setState({ where: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- another question, not another copy of it
  }, [askId, flyFrom, map]);
  useEffect(() => {
    if (!from) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target instanceof Element && e.target.closest("input, textarea, [contenteditable]"))) return;
      e.preventDefault();
      e.stopPropagation();
      back();
    };
    // a hand on the ground means they stay here
    const hand = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".lm-cv") && !e.target.closest(".lm-say-below")) useAttention.setState({ from: null });
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", hand, true);
    window.addEventListener("wheel", hand, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", hand, true);
      window.removeEventListener("wheel", hand, true);
    };
  }, [from, back]);

  // ---------- what was a ghost becomes real where it stands, and what is new is gone to ----------
  const came = (added: readonly string[]) => {
    const stale = shown.current?.rev !== lab.rev;
    const before = stale ? shown.current?.is : had.current;
    const put = before && becomes(before, lab, added);
    had.current = null;
    if (stale) shown.current = null;
    const ground = useGround.getState();
    const settled = settledIn(ground);
    if (!put?.size || !settled) return;
    // nothing glides to where it stands already
    map.current?.put(BARE);
    settle(keptAs(put, settled, ground.spots));
  };
  const { unseen, made } = useNews(props, map, came, (ids) => {
    const to = map.current && flightTo(map.current, ids);
    if (to) flyFrom(to.box, to);
  });
  const lights = useMemo<Marks>(() => ({ ...marks, lit: unseen }), [marks, unseen]);

  const looksAgain = useMemo(() => new Set(props.again.keys()), [props.again]);
  const is = useMemo(() => ({ marks: lights, again: looksAgain }), [lights, looksAgain]);
  signs.current = is;

  const beside = useRef<readonly Box[]>([]);
  const walked = useWalk(props, map, look, beside);
  // whoever goes through a list has a way back of their own
  const walks = walked.which;
  useEffect(() => void (walks && useAttention.setState({ from: null })), [walks]);

  // ---------- heard ----------
  const heard = useMemo(() => heardOf(lab, { offered, ask, made }), [lab, offered, ask, made]);
  // apart from the rest, so that this is not told again when nothing is pointed at any more
  const does = pointed ? wouldSay(pointed) : "";

  // ---------- from nothing ----------
  const grows = useRef(useAttention.getState().begun === lab.space_id);
  const [grew] = useState(grows.current);
  useEffect(() => useAttention.setState({ begun: null }), []);

  const outs = useMemo(() => new Map<string, Ghost>([...(would?.outs ?? [])].map((id) => [id, "out"])), [would]);
  const name = useCallback((id: string) => would?.changes.get(id) ?? [...(would?.adds ?? []), ...(would?.areas ?? []), ...lab.points, ...lab.areas].find((x) => x.id === id)?.name ?? "", [lab, would]);
  const lit = useAttention((s) => s.part);
  const litIds = useMemo(() => new Set(offers && lit ? (lab.offer?.parts.find((p) => p.id === lit) ? idsOf(lab.offer.parts.find((p) => p.id === lit)!) : []) : []), [offers, lit, lab]);
  useEffect(() => () => useAttention.setState({ part: null, from: null }), []);
  const slots = useMemo<Slots>(
    () => ({
      under: (see, at, scene) => {
        const { asked, ghosts, bars } = all(see, at, scene);
        return h(Fragment, null, h(Thinks, { lab, at }), h(Ways, { at, z: see.camera.z, asked, ghosts, names: bars }));
      },
      over: (see, at, scene) => {
        const { asked, signed, ghosts, words, bars, read } = all(see, at, scene);
        beside.current = [...(asked ? [asked.card] : []), ...(ghosts?.cards.map((c) => c.box) ?? [])];
        return h(Fragment, null, h(Stems, { words, names: [...bars, ...(words.length ? read() : []), ...(asked ? [asked.room] : []), ...(signed && !asksAt(see.camera.z) ? [signed] : [])] }), asked && ask && h(AskCard, { see, asked, words: ask.ask }), ghosts && h(Cards, { see, look, scene, at, ghosts, lit: litIds, least: readable(letters) }), h(Grows, { on: grows, at }), walked.over(at, scene, see.camera.z));
      },
      pins: (see, at, scene) => {
        const { asked, signed, ghosts, parts, words, hint, bars } = all(see, at, scene);
        const one = parts.length ? lab.offer?.parts.find((p) => p.id === lit) : undefined;
        return h(
          Fragment,
          null,
          h("p", { className: "lm-lab-sr", role: "status", "data-heard": "stands" }, heard),
          h("p", { className: "lm-lab-sr", role: "status", "data-heard": "does" }, does),
          grew && h(Was, { words: lab.sentence, see, heart: mid(at.heart) }),
          signed && h(AskSign, { see, at: signed }),
          ghosts?.areas.map(({ area, place }) => h(AreaName, { key: area.id, look, area, place, see })),
          h(Words, { words: words.filter((w) => w.how !== "part"), see }),
          parts.length > 0 && h(PartCards, { see, parts, words: words.filter((w) => w.how === "part") }),
          ghosts && h(Outside, { see, boxes: one ? new Map(idsOf(one).flatMap((id) => (ghosts.boxes.has(id) ? [[id, ghosts.boxes.get(id)!] as const] : []))) : ghosts.boxes, name, letters, names: [...bars, ...words.map((w) => w.box), ...(signed && !asksAt(see.camera.z) ? [signed] : []), ...(asked && asksAt(see.camera.z) ? [asked.card] : []), freeOf(see).corner, ...(from ? [freeOf(see).back] : hint || walked.which ? [freeOf(see).below] : [])], things: [...at.boxes.values(), ...ghosts.cards.map((c) => c.box)] }),
          h(Bottom, { see, bar: walked.bar(see, at), said: walked.said, back: from ? back : null, hint }),
          walked.pins(see, at),
        );
      },
    }),
    [all, ask, lab, look, name, from, back, lit, litIds, walked, grew, heard, does, letters],
  );
  return { lab: given, ghosts: outs, slots, marks: lights };
}
const apart = (a: Box, b: Box): number => Math.hypot(mid(a).x - mid(b).x, mid(a).y - mid(b).y);
