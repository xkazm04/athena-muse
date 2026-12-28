// A design on the canvas: what stands where, what is drawn at this distance, and what is lit while somebody looks at one
// thing. How it looks is the look's (looks/), where it is seen from the canvas's (../../canvas). It draws from a scene
// and never from the daemon.

import { memo, useCallback, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import type { Lab } from "../../../lib/contract";
import { Canvas, Pinned, inSight, standsAt, type CanvasApi, type Seen } from "../../canvas/Canvas";
import { around, mid, toScreen } from "../../canvas/camera";
import { roomy, type Label } from "../../canvas/labels";
import type { Distance, Insets, Spot } from "../../canvas/types";
import type { Marks } from "../model";
import { measureIn } from "../text";
import type { Reach } from "../views/reach";
import { useCarry, useCarrying, useSpots, type CarryStore } from "./carry";
import { useFrame } from "./Frame";
import { Guides } from "./Guides";
import type { Arrangement, AreaPlace, HeadProps, Lit, Look, Signs } from "./look";
import { measureAll, saysAt } from "./measure";
import { PickBar, type PickActs } from "./PickBar";
import { usePicked } from "./picked";
import { carriedTo, placed, seated, type Spots } from "./place";
import { sceneOf, type Scene } from "./scene";
import type { MapWords } from "./words";
import "./map.css";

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
  /** Where the person put things: over what the look arranges. An area's corner takes along what stands in it. */
  places?: Spots;
  /** Things were put somewhere, told once when they are let go; without it nothing can be moved. */
  onPlace?: (moved: Spots) => void;
  api?: (api: CanvasApi | null) => void;
  calm?: boolean;
}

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

/** An area's name: what one takes hold of to move the area. */
function Head({ look, store, place, ...head }: Omit<HeadProps, "place"> & { look: Look; store: CarryStore; place: AreaPlace }) {
  const { area } = head;
  const by = useSyncExternalStore(store.on, () => {
    const carry = store.get();
    return carry?.area?.id === area.id ? carry.by : null;
  });
  const at: Spot = by ? { x: place.head.x + by.x, y: place.head.y + by.y } : place.head;
  return (
    <Pinned at={at} least={look.head.least} most={look.head.most} className="lm-lm-head" data-hold="" data-area={area.id} data-hue="" style={{ "--lm-hue": area.hue } as CSSProperties}>
      <look.Head {...head} place={place} />
    </Pinned>
  );
}

export function LabMap({ lab, reach, marks, again, ghosts, look, insets, face, turn, label, words, picked: given, onPicked, onMove, onAsk, onOut, onOpen, places, onPlace, api, calm }: LabMapProps) {
  const scene = useMemo(() => sceneOf(lab, reach), [lab, reach]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the letters under the page change
  const sizes = useMemo(() => measureAll(scene.things.values(), look.card, measureIn(face)), [scene, look, face, turn]);
  const arranged = useMemo(() => seated(look.arrange(scene, sizes), scene, sizes), [scene, sizes, look]);
  const [spots, put] = useSpots(places);
  const at = useMemo(() => placed(arranged, scene, spots), [arranged, scene, spots]);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasApi | null>(null);
  const stands = useRef(at);
  stands.current = at;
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
  const { store, grab: carry } = useCarrying({ root, canvas, scene, at: stands, spots, picked, onPlace, put });
  const { grab: draw, frame } = useFrame(root, canvas, stands, useCallback((ids: string[]) => pick([...chosen.current, ...ids]), [pick]));
  const grab = useCallback(
    (e: PointerEvent<HTMLElement>) => carry(e) ?? (e.shiftKey && !(e.target as Element).closest("[data-thing], button, [data-panel]") ? draw(canvas.current!.under(e)) : null),
    [carry, draw],
  );
  const press = (id: string, e: MouseEvent) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle(id) : pick([id]));
  const [over, setOver] = useState<string | null>(null);
  // several picked are a handful to do something with, and nothing is looked at
  const of = over ?? (picked.size === 1 ? [...picked][0]! : null);
  const eye = of && scene.things.has(of) ? of : null;
  const lit = useMemo(() => {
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
  const signs = useMemo(
    () => new Map<string, Signs>([...scene.things.keys()].map((id) => [id, { again: again?.has(id) ?? false, clash: marks.clash.has(id), fresh: marks.lit.has(id), asked: marks.asked.has(id), ghost: ghosts?.get(id) ?? null }])),
    [scene, again, marks, ghosts],
  );
  // drawn again only when something about it changed: a step of the camera changes nothing on most cards
  const Card = useMemo(() => memo(look.Card), [look]);
  // what is carried stays what is looked at, though the pointer belongs to the canvas now
  const enter = useCallback((id: string) => void (!store.get() && setOver(id)), [store]);
  const leave = useCallback((id: string) => void (!store.get() && setOver((o) => (o === id ? null : o))), [store]);
  const waits = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of scene.things.values()) if (t.area && (t.state === "draft" || again?.has(t.id) || marks.clash.has(t.id))) n.set(t.area, (n.get(t.area) ?? 0) + 1);
    return n;
  }, [scene, again, marks]);
  const named = useRef<ReadonlySet<string>>(new Set());

  const world = (see: Seen) => (
    <>
      <Lines look={look} scene={scene} arranged={arranged} spots={spots} at={at} store={store} distance={see.distance} eye={eye} lit={lit} />
      {inSight(see, at.heart) && (
        <div className="lm-lm-heart" style={standsAt(at.heart)}>
          <look.Heart scene={scene} box={at.heart} distance={see.distance} />
        </div>
      )}
      {[...at.boxes].map(([id, stood]) => {
        const carry = store.get();
        const from = carry?.things.get(id);
        const box = from ? { ...from, x: from.x + carry!.by.x, y: from.y + carry!.by.y } : stood;
        const thing = scene.things.get(id);
        const measured = sizes.get(id);
        if (!thing || !measured || (!inSight(see, box) && id !== eye && !from)) return null;
        return (
          <div
            key={id}
            className="lm-lm-thing"
            data-thing={id}
            data-hue={thing.hue === null ? undefined : ""}
            data-put={spots.has(id) ? "" : undefined}
            data-among={picked.size > 1 && picked.has(id) ? "" : undefined}
            role="button"
            tabIndex={-1}
            aria-label={`${thing.name}. ${thing.text}`}
            aria-pressed={picked.has(id)}
            style={{ ...standsAt(box), ...(thing.hue === null ? {} : { "--lm-hue": thing.hue }) }}
            onPointerEnter={() => enter(id)}
            onPointerLeave={() => leave(id)}
            onClick={(e) => press(id, e)}
            onDoubleClick={() => onOpen?.(id)}
          >
            <Card thing={thing} box={stood} measured={measured} says={saysAt(measured, look.card, see.camera.z)} distance={see.distance} lit={lit.get(id) ?? null} picked={picked.has(id)} signs={signs.get(id)!} />
          </div>
        );
      })}
    </>
  );

  const pins = (see: Seen) => {
    const heads = scene.areas.flatMap((area) => {
      const place = at.areas.get(area.id);
      return place ? [{ area, place, size: look.headSize(area) }] : [];
    });
    // what is looked at says its name, and what it is tied to, though their cards are too small for it now
    let names: string[] = [];
    if (eye) {
      const k = Math.min(look.head.most, Math.max(look.head.least, see.camera.z));
      const labels: Label[] = [...lit].flatMap(([id, how]) => {
        const [thing, box, measured] = [scene.things.get(id), at.boxes.get(id), sizes.get(id)];
        if (!thing || !box || !measured || how === "dim" || saysAt(measured, look.card, see.camera.z) !== "nothing") return [];
        return [{ id, at: mid(box), ...look.nameSize(thing), rank: id === eye ? 1e6 : thing.weight }];
      });
      const taken = heads.map(({ place, size }) => {
        const p = toScreen(see.camera, see.view, place.head);
        return { x: p.x + size.dx * k, y: p.y + size.dy * k, w: size.w * k, h: size.h * k };
      });
      named.current = roomy(labels, see.camera, see.view, { was: named.current, taken });
      names = [...named.current];
    }
    return (
      <>
        {heads.map(({ area, place }) => (
          <Head key={area.id} look={look} store={store} area={area} place={place} distance={see.distance} count={area.things.length} waits={waits.get(area.id) ?? 0} quiet={!!eye} />
        ))}
        {names.map((id) => {
          const thing = scene.things.get(id)!;
          const box = at.boxes.get(id)!;
          return (
            <Pinned key={id} at={mid(box)} className="lm-lm-name" data-hue={thing.hue === null ? undefined : ""} data-lit={lit.get(id) ?? undefined} style={thing.hue === null ? {} : ({ "--lm-hue": thing.hue } as CSSProperties)}>
              <look.Name thing={thing} box={box} />
            </Pinned>
          );
        })}
      </>
    );
  };

  const taken = useCallback(
    (a: CanvasApi | null) => {
      canvas.current = a;
      api?.(a);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- given once: a new function each time would let go and take again
    [],
  );
  return (
    <div ref={root} className="lm-lm-all">
      <Canvas ref={taken} label={label} bounds={at.bounds} insets={insets} world={world} pins={pins} calm={calm} onGround={(_at, e) => !e.shiftKey && pick([])} onGrab={grab} className="lm-lm" data-look={look.id}>
        <Guides store={store} canvas={canvas} />
        {frame}
        {picked.size > 1 && (onMove || onAsk || onOut) && <PickBar canvas={canvas} box={around([...picked].flatMap((id) => at.boxes.get(id) ?? []))} ids={[...picked]} words={words} onMove={onMove} onAsk={onAsk} onOut={onOut} />}
      </Canvas>
    </div>
  );
}
