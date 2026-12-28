// A design on the canvas: what stands where, what is drawn at this distance, and what is lit while somebody looks at one
// thing. How it looks is the look's (looks/), where it is seen from the canvas's (../../canvas). It draws from a scene
// and never from the daemon.

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { Lab } from "../../../lib/contract";
import { Canvas, Pinned, inSight, standsAt, type CanvasApi, type Seen } from "../../canvas/Canvas";
import { around, boxToScreen } from "../../canvas/camera";
import type { Box, Distance, Insets, Spot } from "../../canvas/types";
import type { Marks } from "../model";
import { measureIn } from "../text";
import type { Reach } from "../views/reach";
import { useCarry, useCarrying, useSpots, type CarryStore } from "./carry";
import { useKeys } from "./keys";
import { useFrame } from "./Frame";
import { Field, NEW_HIGH } from "./Field";
import { useFinding } from "./find";
import { Finder } from "./Finder";
import { Guides } from "./Guides";
import type { Arrangement, AreaPlace, CardProps, HeadProps, Lit, Look, Signs } from "./look";
import { READABLE, measureAll, saysAt } from "./measure";
import { useGlide } from "./glide";
import { Corner, Edges, type Steps } from "./Over";
import { PickBar, type PickActs } from "./PickBar";
import type { Stands } from "../../canvas/labels";
import { FAR, LEFT, farBoxes, leftOut, namesAt } from "./names";
import { usePicked } from "./picked";
import { carriedTo, placed, type Spots } from "./place";
import { sceneOf, type Scene } from "./scene";
import { shownOnly, useSettled, useStanding } from "./standing";
import { largeIn, type Settled } from "./stand";
import { Twin, type TwinActs } from "./Twin";
import type { MapWords, ThingFacts } from "./words";
import { areaAt, useWriting, type Words } from "./write";
import "./map.css";

/** What others draw on the same ground. `at` is where everything stands now, as it is drawn: in a language written from
 *  the right it is mirrored already, so nobody asks for left or right. */
export type Slot = (see: Seen, at: Arrangement, scene: Scene) => ReactNode;
export interface Slots {
  /** In the world: over the ground and its lines and under the cards, or over the cards. */
  under?: Slot;
  over?: Slot;
  /** With a place in the world and its own size on the screen: `Pinned`, over all cards and names. */
  pins?: Slot;
}
export interface MapApi extends CanvasApi {
  /** Where everything stands now. */
  at(): Arrangement;
  /** Whether one sees all of it now, in what is free of panels. */
  sees(id: string): boolean;
  /** To where one sees all of these, never nearer than one is unless `most` says so. False when one saw them already. */
  to(ids: readonly string[], how?: { most?: number; pad?: number }): boolean;
  /** Puts things there at once and has it kept. It is no step of the person's: Undo knows nothing of it. */
  put(spots: Spots): void;
}

export interface LabMapProps extends PickActs {
  lab: Lab;
  reach: Reach;
  marks: Marks;
  /** What needs another look: ids. */
  again?: ReadonlySet<string>;
  /** What she proposes and nobody has taken yet. */
  ghosts?: ReadonlyMap<string, NonNullable<Signs["ghost"]>>;
  look: Look;
  insets?: Insets;
  /** The font family words are measured in, as the page draws them; changes with a font that came or large text. */
  face: string;
  turn: string;
  label: string;
  words: MapWords;
  /** What is picked from outside: it takes the place of what the person picked whenever it changes. */
  picked?: readonly string[];
  /** What is picked now, whoever picked it on the map; one alone is what is looked at. */
  onPicked?: (ids: readonly string[]) => void;
  onOpen?: (id: string) => void;
  /** Where the person put things: over what the look arranges. An area's name takes along what stands in it. */
  places?: Spots;
  /** Where the rest stood when the map came to rest last; null: the look arranges it now. The map tells it anew when it
   *  has changed, and keeps it by itself where nobody listens. */
  settled?: Settled | null;
  onSettled?: (settled: Settled) => void;
  /** Things were put somewhere, told once when they are let go; without it nothing can be moved. */
  onPlace?: (moved: Spots) => void;
  /** Things were given a place by the page and not by the person (`MapApi.put`): kept, and no step. */
  onPut?: (given: Spots) => void;
  /** A new thought was written: in which area (null when there is none), and where its card should have its corner. What is
   *  answered is the card it became: the keyboard goes there. */
  onAdd?: (area: string | null, words: string, at: Spot) => void | Promise<string | null>;
  /** A decision's words were changed on its card. */
  onReword?: (id: string, words: Words) => void;
  /** Tidying up, and the row of steps; without it the corner has no such buttons. */
  steps?: Steps;
  api?: (api: MapApi | null) => void;
  slots?: Slots;
  calm?: boolean;
}

/** So many cards of an area may wear a sign without a word from far away; more are one number beside its name. */
const TABS = 3;

/** The letters of a name over the design, as they were measured (names.ts). */
const FAR_TYPE = { "--lm-fs-lm-far": `${FAR.size}px`, "--lm-lm-line": `${FAR.line}px`, "--lm-lm-weight": FAR.weight, "--lm-lm-pad": `${FAR.y}px ${FAR.x}px` };

interface LinesProps {
  look: Look;
  scene: Scene;
  arranged: Arrangement;
  spots: Spots;
  at: Arrangement;
  store: CarryStore;
  distance: Distance;
  eye: string | null;
  lit: ReadonlyMap<string, Lit>;
}
/** The ground and the ties: the one thing drawn anew at each step of a drag, so that no line hangs in the air. */
const Lines = memo(function Lines({ look, scene, arranged, spots, at, store, distance, eye, lit }: LinesProps) {
  const carry = useCarry(store);
  const live = useMemo(() => (carry ? placed(arranged, scene, new Map([...spots, ...carriedTo(carry, carry.by, spots)])) : at), [carry, arranged, scene, spots, at]);
  return (
    <>
      <look.Ground scene={scene} at={live} distance={distance} quiet={!!eye} />
      {eye && <look.Ties scene={scene} at={live} distance={distance} quiet of={eye} lit={lit} />}
    </>
  );
});

/** What the pointer does to a thing: the same object, whatever is drawn. */
interface Hand {
  enter: (id: string) => void;
  leave: (id: string) => void;
  press: (id: string, e: MouseEvent) => void;
  twice: (id: string) => void;
}
interface StandingProps extends CardProps {
  Card: ComponentType<CardProps>;
  /** Where it stands now; `box` is where it stood before it was carried. */
  x: number;
  y: number;
  among: boolean;
  put: boolean;
  hit: string | undefined;
  /** The keyboard is here. */
  stop: boolean;
  heard: string;
  hand: Hand;
}
/** A card with what the map knows of it. Of hundreds only those are drawn again about which something changed. */
const Standing = memo(function Standing({ Card, x, y, among, put, hit, stop, heard, hand, ...card }: StandingProps) {
  const { thing, box, picked } = card;
  return (
    <div
      className="lm-lm-thing"
      data-thing={thing.id}
      data-hue={thing.hue === null ? undefined : ""}
      data-put={put ? "" : undefined}
      data-hit={hit}
      data-among={among ? "" : undefined}
      role="button"
      tabIndex={stop ? 0 : -1}
      aria-label={heard}
      aria-pressed={picked}
      style={{ ...standsAt({ ...box, x, y }), ...(thing.hue === null ? {} : { "--lm-hue": thing.hue }) }}
      onPointerEnter={() => hand.enter(thing.id)}
      onPointerLeave={() => hand.leave(thing.id)}
      onClick={(e) => hand.press(thing.id, e)}
      onDoubleClick={() => hand.twice(thing.id)}
    >
      <Card {...card} />
    </div>
  );
});

/** How many there are to be looked at, at an area's name and in letters of the screen's own size. */
function Marked({ words, look, area, place, part }: { words: string; look: Look; area: HeadProps["area"]; place: AreaPlace; part: number }) {
  const { w, h, dx, dy } = look.headSize(area, place.box.w * part);
  const beside = look.brim === "beside";
  const left = place.side < 0 ? (beside ? -w : 0) : beside ? dx + w : dx;
  return (
    <span className="lm-lm-marked" data-to={place.side < 0 ? "left" : "right"} data-beside={beside || undefined} style={{ left, top: beside ? dy + h : dy + Number(look.brim ?? 0) }}>
      {words}
    </span>
  );
}

/** An area's name: what one takes hold of to move the area. */
function Head({ look, store, place, stop, says, marked, onAddTo, ...head }: Omit<HeadProps, "place"> & { look: Look; store: CarryStore; place: AreaPlace; stop: boolean; says: string; marked: string | null; onAddTo: (area: string) => void }) {
  const { area } = head;
  const by = useSyncExternalStore(store.on, () => {
    const carry = store.get();
    return carry?.area?.id === area.id ? carry.by : null;
  });
  const at: Spot = by ? { x: place.head.x + by.x, y: place.head.y + by.y } : place.head;
  return (
    <Pinned at={at} least={look.head.least} most={look.head.most} className="lm-lm-head" data-hold="" data-area={area.id} role="button" tabIndex={stop ? 0 : -1} aria-label={says} data-hue="" style={{ "--lm-hue": area.hue } as CSSProperties} onDoubleClick={() => onAddTo(area.id)}>
      <look.Head {...head} place={place} />
      {marked && <Marked words={marked} look={look} area={area} place={place} part={head.part} />}
    </Pinned>
  );
}

export function LabMap({ lab, reach, marks, again, ghosts, look, insets, face, turn, label, words, picked: given, onPicked, onMove, onAsk, onOut, onOpen, places, settled, onSettled, onPlace, onPut, onAdd, onReword, steps, api, slots, calm }: LabMapProps) {
  const [was, keepSettled] = useSettled(settled);
  const not = useMemo(() => shownOnly(ghosts), [ghosts]);
  const large = useMemo(() => largeIn(was, look, !not.size), [was, look, not]);
  const scene = useMemo(() => sceneOf(lab, reach, large), [lab, reach, large]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the letters under the page change
  const sizes = useMemo(() => measureAll(scene.things.values(), look.card, measureIn(face)), [scene, look, face, turn]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  const farNames = useMemo(() => farBoxes(scene.things.values(), measureIn(face)), [scene, face, turn]);
  const [spots, put] = useSpots(places);
  const arranged = useStanding({ scene, sizes, look, spots, not, was, keep: keepSettled, onSettled });
  const at = useMemo(() => placed(arranged, scene, spots), [arranged, scene, spots]);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasApi | null>(null);
  const stands = useRef(at);
  stands.current = at;
  const { byHand, stop } = useGlide(root, canvas, at, look.id, !!calm);
  const give = useRef<(spots: Spots) => void>(() => undefined);
  give.current = (given) => {
    byHand();
    put(given);
    onPut?.(given);
  };
  const [picked, pick] = usePicked(given, scene, onPicked);
  const chosen = useRef(picked);
  chosen.current = picked;
  /** Shift and a press: one more, or one less. */
  const toggle = useCallback(
    (id: string) => {
      const to = new Set(chosen.current);
      if (!to.delete(id)) to.add(id);
      pick(to);
    },
    [pick],
  );
  /** What was done, for one who hears it. */
  const [said, say] = useState("");
  const told = (moved: Spots) => {
    byHand();
    say(words.moved(moved.size));
    onPlace?.(moved);
  };
  const several = picked.size > 1 ? picked.size : 0;
  useEffect(() => {
    if (several) say(words.picked(several));
  }, [several, words]);
  const carrying = useCarrying({ root, canvas, scene, at: stands, spots, picked, onPlace: onPlace && told, put });
  const { store, grab: carry } = carrying;
  const { grab: draw, frame } = useFrame(root, canvas, stands, useCallback((ids: string[]) => pick([...chosen.current, ...ids]), [pick]));
  const grab = useCallback(
    (e: PointerEvent<HTMLElement>) => carry(e) ?? (e.shiftKey && !(e.target as Element).closest("[data-thing], button, [data-panel]") ? draw(canvas.current!.under(e)) : null),
    [carry, draw],
  );
  const press = (id: string, e: MouseEvent) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle(id) : pick([id]));
  const pen = useWriting();
  const { writing } = pen;
  /** Begins to write there, where one can see it; what is written elsewhere and not kept yet comes first. */
  const begin = (to: Parameters<typeof pen.begin>[0]) => {
    const begun = pen.begin(to);
    if (!begun) root.current?.querySelector<HTMLElement>(".lm-lm-field textarea")?.focus({ preventScroll: true });
    const own = begun ? to : writing!;
    // the field keeps its size on the screen, so far away it takes more of the world than a card
    const k = Math.max(1, canvas.current!.camera().z);
    const [w, h] = own.kind === "new" ? [look.card.width[2], NEW_HIGH] : [own.w, own.h];
    const z = canvas.current!.camera().z;
    canvas.current!.show({ ...own.at, w: (w * k) / z, h: ((h + 48) * k) / z });
  };
  const add = (p: Spot, area = areaAt(at, p)) => onAdd && begin({ kind: "new", at: p, area, was: { name: "", text: "" } });
  /** Under all that stands in an area: where a thought goes that was not pointed at. */
  const addTo = (area: string) => {
    const place = at.areas.get(area);
    if (place) add({ x: place.box.x, y: place.box.y + place.box.h + 24 }, area);
  };
  const reword = (id: string) => {
    const [t, b] = [scene.things.get(id), at.boxes.get(id)];
    if (!onReword || !t || !b || t.kind !== "point") return onOpen?.(id);
    begin({ kind: "words", id, tier: t.tier, at: { x: b.x, y: b.y }, w: b.w, h: b.h, was: { name: t.name, text: t.text } });
  };
  /** The keyboard goes back to the card one wrote on or looked at before; else it only comes back to the canvas. */
  const back = (to = writing?.kind === "words" ? writing.id : (cursor ?? (picked.size === 1 ? [...picked][0]! : null))) => {
    const el = to && [...(root.current?.querySelectorAll<HTMLElement>("[data-thing], [data-area]") ?? [])].find((e) => e.dataset.thing === to || e.dataset.area === to);
    if (el) el.focus({ preventScroll: true });
    else canvas.current?.take();
  };
  const keep = () => {
    if (!writing) return;
    const [name, text] = [pen.typed.current.name.trim(), pen.typed.current.text.trim()];
    if (!name) return;
    const [touched, one] = [pen.touched(), writing];
    pen.end();
    back(one.kind === "new" ? null : one.id);
    if (one.kind === "new")
      void onAdd?.(one.area, name, one.at)?.then((id) => {
        // unless the person went on to something else meanwhile
        if (id && document.activeElement === root.current?.querySelector(".lm-cv")) goTo.current(id);
      });
    else if (touched) onReword?.(one.id, { name, text });
  };
  const next = (step: 1 | -1) => {
    if (writing?.kind !== "new" || !scene.areas.length) return;
    const i = scene.areas.findIndex((a) => a.id === writing.area);
    pen.into(scene.areas[(i + step + scene.areas.length) % scene.areas.length]!.id);
  };
  const keys = useKeys({ root, canvas, scene, reach, look, at, picked, pick, toggle, carrying, movable: !!onPlace, addTo, reword, onOpen });
  const { cursor } = keys;
  const goTo = useRef(keys.go);
  goTo.current = keys.go;
  const finding = useFinding(scene, at, root, canvas);
  const goes = writing?.kind === "new" ? (scene.areas.find((a) => a.id === writing.area) ?? null) : null;

  const [over, setOver] = useState<string | null>(null);
  // several picked are a handful to do something with, and nothing is looked at
  // while one looks for something the pointer lights nothing
  const of = finding.lit || picked.size > 1 ? null : over ?? (picked.size === 1 ? [...picked][0]! : null);
  const eye = of && scene.things.has(of) ? of : null;
  const looked = useMemo(() => {
    const m = new Map<string, Lit>();
    if (!eye) return m;
    for (const id of scene.things.keys()) m.set(id, "dim");
    for (const t of scene.ties) {
      if (t.from === eye) m.set(t.to, "on");
      if (t.to === eye) m.set(t.from, "by");
    }
    for (const c of scene.clashes) if (c.a === eye || c.b === eye) m.set(c.a === eye ? c.b : c.a, "clash");
    m.set(eye, "self");
    return m;
  }, [scene, eye]);
  const lit = finding.lit ?? looked;
  const signs = useMemo(
    () => new Map<string, Signs>([...scene.things.keys()].map((id) => [id, { again: again?.has(id) ?? false, clash: marks.clash.has(id), fresh: marks.lit.has(id), asked: marks.asked.has(id), ghost: ghosts?.get(id) ?? null }])),
    [scene, again, marks, ghosts],
  );
  /** The same without what is counted beside the area's name from far away. */
  const bare = useMemo(() => new Map([...signs].map(([id, s]) => [id, s.again || s.asked || s.fresh ? { ...s, again: false, asked: false, fresh: false } : s])), [signs]);
  const facts = useMemo(() => {
    const name = (id: string) => scene.things.get(id)?.name ?? [];
    return new Map<string, ThingFacts>(
      [...scene.things.values()].map((t) => {
        const of = (ids: readonly string[] | undefined) => [...new Set(ids)].filter((id) => id !== t.id).flatMap(name);
        return [t.id, { kind: t.kind, name: t.name, text: t.text, state: t.state, again: again?.has(t.id) ?? false, sign: ghosts?.get(t.id) ?? (marks.asked.has(t.id) ? "asked" as const : null), clash: of(marks.clash.get(t.id)), on: of(reach.on.get(t.id)), by: of(reach.by.get(t.id)) }];
      }),
    );
  }, [scene, reach, again, marks, ghosts]);
  const heard = useMemo(() => new Map([...facts].map(([id, f]) => [id, words.thing(f)])), [facts, words]);
  const holds = useMemo(() => {
    const ideas = [...scene.things.values()].filter((t) => t.kind === "idea").length;
    return words.canvas(label, { areas: scene.areas.length, decisions: scene.things.size - ideas, ideas, ties: scene.ties.length, asked: [...marks.asked].flatMap((id) => scene.things.get(id)?.name ?? []) });
  }, [scene, words, label, marks]);
  // the list's own acts: the same object, whatever is drawn
  const does = useRef<TwinActs>({ look: () => undefined });
  does.current = {
    look: (id) => {
      pick([id]);
      keys.go(id);
    },
    open: onOpen,
    reword,
    out: (id) => onOut?.([id]),
    add: addTo,
  };
  const acts = useMemo<Required<TwinActs>>(() => ({ look: (id) => does.current.look(id), open: (id) => does.current.open?.(id), reword: (id) => does.current.reword?.(id), out: (id) => does.current.out?.(id), add: (id) => does.current.add?.(id) }), []);
  const can = [onOpen && "open", onReword && "reword", onOut && "out", onAdd && "add"].filter(Boolean).join(" ");
  // drawn again only when something about it changed: a step of the camera changes nothing on most cards
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its words change with the language
  const Card = useMemo(() => memo(look.Card), [look, turn]);
  /** The keys have it: a mouse that only lies there lights nothing, though the ground moves under it. */
  const typing = useRef(false);
  // what is carried stays what is looked at, though the pointer belongs to the canvas now
  const enter = useCallback((id: string) => void (!store.get() && !typing.current && setOver(id)), [store]);
  const leave = useCallback((id: string) => void (!store.get() && setOver((o) => (o === id ? null : o))), [store]);
  const presses = useRef<Hand>({ enter, leave, press: () => undefined, twice: () => undefined });
  presses.current = {
    enter,
    leave,
    press: (id, e) => {
      if (e.detail > 1) return;
      finding.stay();
      press(id, e);
    },
    twice: reword,
  };
  const hand = useMemo<Hand>(() => ({ enter, leave, press: (id, e) => presses.current.press(id, e), twice: (id) => presses.current.twice(id) }), [enter, leave]);
  const waits = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of scene.things.values()) if (t.area && (t.state === "draft" || again?.has(t.id) || marks.clash.has(t.id))) n.set(t.area, (n.get(t.area) ?? 0) + 1);
    return n;
  }, [scene, again, marks]);
  const named = useRef<ReadonlyMap<string, Stands>>(new Map());

  /** The areas with more to be looked at than cards can say from here, and how much. */
  const markedAt = (z: number) =>
    new Map(
      scene.areas.flatMap((a) => {
        const n = a.things.filter((id) => signs.get(id) !== bare.get(id) && !signs.get(id)!.clash && !signs.get(id)!.ghost && saysAt(sizes.get(id)!, z) !== "all").length;
        return n > TABS ? [[a.id, n] as const] : [];
      }),
    );
  const world = (see: Seen) => {
    const marked = markedAt(see.camera.z);
    return (
    <>
      <Lines look={look} scene={scene} arranged={arranged} spots={spots} at={at} store={store} distance={see.distance} eye={eye} lit={lit} />
      {goes && at.areas.has(goes.id) && <div className="lm-lm-goes" data-hue="" aria-hidden style={{ ...standsAt(at.areas.get(goes.id)!.box), "--lm-hue": goes.hue } as CSSProperties} />}
      {inSight(see, at.heart) && (
        <div className="lm-lm-heart" data-heart="" style={standsAt(at.heart)}>
          <look.Heart scene={scene} box={at.heart} distance={see.distance} reads={(size) => size * see.camera.z >= READABLE} />
          {onPlace && (
            <svg className="lm-lm-rim" aria-hidden="true">
              {look.round ? <ellipse data-rim="" cx="50%" cy="50%" rx="50%" ry="50%" /> : <rect data-rim="" width="100%" height="100%" rx={12} />}
            </svg>
          )}
        </div>
      )}
      {slots?.under?.(see, at, scene)}
      {[...at.boxes].map(([id, stood]) => {
        const carry = store.get();
        const from = carry?.things.get(id);
        const box = from ? { ...from, x: from.x + carry!.by.x, y: from.y + carry!.by.y } : stood;
        const thing = scene.things.get(id);
        const measured = sizes.get(id);
        if (!thing || !measured || (!inSight(see, box) && id !== eye && id !== cursor && !from)) return null;
        const says = saysAt(measured, see.camera.z);
        return (
          <Standing
            key={id}
            Card={Card}
            thing={thing}
            x={box.x}
            y={box.y}
            box={stood}
            measured={measured}
            says={says}
            distance={see.distance}
            lit={lit.get(id) ?? null}
            picked={picked.has(id)}
            among={picked.size > 1 && picked.has(id)}
            put={spots.has(id)}
            hit={finding.lit && lit.get(id) !== "dim" ? (id === finding.now ? "now" : "") : undefined}
            stop={id === cursor}
            heard={heard.get(id)!}
            signs={(thing.area && marked.has(thing.area) && says !== "all" ? bare : signs).get(id)!}
            hand={hand}
          />
        );
      })}
      {slots?.over?.(see, at, scene)}
    </>
    );
  };

  const pins = (see: Seen) => {
    const heads = scene.areas.flatMap((area) => {
      const place = at.areas.get(area.id);
      return place ? [{ area, place }] : [];
    });
    const marked = markedAt(see.camera.z);
    const names = namesAt({ see, scene, at, sizes, names: farNames, look, marked, eye, lit, was: named.current });
    named.current = names;
    const left = names.has(LEFT) ? leftOut(names, { lit, sizes, see }) : 0;
    return (
      <>
        {heads.map(({ area, place }) => (
          <Head key={area.id} stop={cursor === area.id} says={words.area(area.name, area.things.length, waits.get(area.id) ?? 0)} onAddTo={addTo} look={look} store={store} area={area} place={place} distance={see.distance} count={area.things.length} waits={waits.get(area.id) ?? 0} marked={marked.has(area.id) ? words.marked(marked.get(area.id)!) : null} part={Math.min(1, see.camera.z / Math.min(look.head.most, Math.max(look.head.least, see.camera.z)))} quiet={!!eye} />
        ))}
        {[...names].map(([id, middle]) => {
          if (id === LEFT)
            return left ? (
              <Pinned key={id} at={middle} className="lm-lm-name">
                <span className="lm-lm-left">{words.more(left)}</span>
              </Pinned>
            ) : null;
          const thing = scene.things.get(id)!;
          return (
            <Pinned key={id} at={middle} className="lm-lm-name" data-name={id} data-hue={thing.hue === null ? undefined : ""} data-lit={lit.get(id) ?? undefined} style={{ ...FAR_TYPE, ...(thing.hue === null ? {} : { "--lm-hue": thing.hue }) } as CSSProperties}>
              <look.Name thing={thing} size={middle} />
            </Pinned>
          );
        })}
        {slots?.pins?.(see, at, scene)}
        <Edges see={see} canvas={canvas} scene={scene} boxes={at.boxes} fresh={marks.lit} words={words} />
        {writing && (
          <Pinned at={writing.at} least={1} most={2} className="lm-lm-write">
            <Field
              key={writing.kind === "new" ? "new" : writing.id}
              writing={writing}
              typed={pen.typed.current}
              asking={pen.asking}
              style={look.card}
              words={words}
              into={goes?.name ?? null}
              onType={pen.type}
              onKeep={keep}
              onLeave={() => pen.leave() && back()}
              onDrop={() => (pen.end(), back())}
              onStay={pen.stay}
              onNext={next}
            />
          </Pinned>
        )}
      </>
    );
  };

  /** What follows the camera can only begin once the canvas is there. */
  const [ready, setReady] = useState(false);
  const taken = useCallback(
    (a: CanvasApi | null) => {
      canvas.current = a;
      setReady(!!a);
      const free = (ids: readonly string[]) => ids.flatMap((id) => stands.current.boxes.get(id) ?? stands.current.areas.get(id)?.box ?? []);
      const seen = (box: Box) => {
        const { size, insets: i } = a!.view();
        const s = boxToScreen(a!.camera(), a!.view(), box);
        return s.x >= i.left && s.y >= i.top && s.x + s.w <= size.w - i.right && s.y + s.h <= size.h - i.bottom;
      };
      api?.(
        a && {
          ...a,
          at: () => stands.current,
          sees: (id) => free([id]).some(seen),
          to: (ids, { most = a.camera().z, pad = 80 } = {}) => {
            const boxes = free(ids);
            if (!boxes.length || seen(around(boxes))) return false;
            a.fly(around(boxes), { most, pad });
            return true;
          },
          put: (spots) => give.current(spots),
        },
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- given once: a new function each time would let go and take again
    [],
  );
  return (
    <div ref={root} className="lm-lm-all">
      <Canvas ref={taken} label={holds} bounds={at.bounds} insets={insets} world={world} pins={pins} calm={calm} stop={!cursor} onKeyDown={(e) => {
          // out on the canvas Escape ends the finding first
          if (finding.open && e.key === "Escape" && !e.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            finding.leave();
          } else {
            typing.current = true;
            setOver(null);
            keys.onKeyDown(e);
          }
        }}
        onPointerDownCapture={stop}
        onPointerMoveCapture={(e) => {
          if (!typing.current || (!e.movementX && !e.movementY)) return;
          typing.current = false;
          const id = (e.target as Element).closest<HTMLElement>("[data-thing]")?.dataset.thing;
          if (id) enter(id);
        }} onKeyUp={keys.onKeyUp} onSpace={keys.onSpace} onFocus={keys.onFocus} onBlur={keys.onBlur} onTwice={(p) => add(p)} onGround={(_at, e) => !e.shiftKey && pick([])} onGrab={grab} className="lm-lm" data-look={look.id}>
        <Guides store={store} canvas={canvas} />
        {frame}
        {ready && <Corner canvas={canvas} insets={insets} words={words} steps={steps} />}
        {finding.open && (
          <Finder
            typed={finding.typed}
            count={finding.hits.length}
            nth={finding.nth}
            insets={insets}
            words={words}
            onType={finding.type}
            onStep={finding.step}
            onLeave={finding.leave}
            onEnter={() => {
              if (finding.now) keys.go(finding.now);
              finding.stay();
            }}
          />
        )}
        {picked.size > 1 && (onMove || onAsk || onOut) && <PickBar canvas={canvas} box={around([...picked].flatMap((id) => at.boxes.get(id) ?? []))} ids={[...picked]} words={words} onMove={onMove} onAsk={onAsk} onOut={onOut} />}
      </Canvas>
      <p className="lm-lm-twin" role="status">
        {said}
      </p>
      <Twin scene={scene} facts={facts} words={words} label={label} acts={acts} can={can} />
    </div>
  );
}
