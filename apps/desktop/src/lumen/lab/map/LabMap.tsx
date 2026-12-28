// A design on the canvas: what stands where, what is drawn at this distance, and what is lit while somebody looks at one
// thing. How it looks is the look's (looks/), where it is seen from the canvas's (../../canvas). It draws from a scene
// and never from the daemon.

import { memo, useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Lab } from "../../../lib/contract";
import { Canvas, Pinned, inSight, standsAt, type CanvasApi, type Seen } from "../../canvas/Canvas";
import { mid, toScreen } from "../../canvas/camera";
import { roomy, type Label } from "../../canvas/labels";
import type { Insets } from "../../canvas/types";
import type { Marks } from "../model";
import { measureIn } from "../text";
import type { Reach } from "../views/reach";
import type { Lit, Look, Signs } from "./look";
import { measureAll, saysAt } from "./measure";
import { sceneOf } from "./scene";
import "./map.css";

export interface LabMapProps {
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
  picked: string | null;
  onPick: (id: string | null) => void;
  onOpen?: (id: string) => void;
  api?: (api: CanvasApi | null) => void;
  calm?: boolean;
}

export function LabMap({ lab, reach, marks, again, ghosts, look, insets, face, turn, label, picked, onPick, onOpen, api, calm }: LabMapProps) {
  const scene = useMemo(() => sceneOf(lab, reach), [lab, reach]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again when the letters under the page change
  const sizes = useMemo(() => measureAll(scene.things.values(), look.card, measureIn(face)), [scene, look, face, turn]);
  const at = useMemo(() => look.arrange(scene, sizes), [scene, sizes, look]);
  const [over, setOver] = useState<string | null>(null);
  const of = over ?? picked;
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
  const enter = useCallback((id: string) => setOver(id), []);
  const leave = useCallback((id: string) => setOver((o) => (o === id ? null : o)), []);
  const waits = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of scene.things.values()) if (t.area && (t.state === "draft" || again?.has(t.id) || marks.clash.has(t.id))) n.set(t.area, (n.get(t.area) ?? 0) + 1);
    return n;
  }, [scene, again, marks]);
  const named = useRef<ReadonlySet<string>>(new Set());

  const world = (see: Seen) => (
    <>
      <look.Ground scene={scene} at={at} distance={see.distance} quiet={!!eye} />
      {eye && <look.Ties scene={scene} at={at} distance={see.distance} quiet of={eye} lit={lit} />}
      {inSight(see, at.heart) && (
        <div className="lm-lm-heart" style={standsAt(at.heart)}>
          <look.Heart scene={scene} box={at.heart} distance={see.distance} />
        </div>
      )}
      {[...at.boxes].map(([id, box]) => {
        const thing = scene.things.get(id);
        const measured = sizes.get(id);
        if (!thing || !measured || (!inSight(see, box) && id !== eye)) return null;
        return (
          <div
            key={id}
            className="lm-lm-thing"
            data-thing={id}
            data-hue={thing.hue === null ? undefined : ""}
            role="button"
            tabIndex={-1}
            aria-label={`${thing.name}. ${thing.text}`}
            aria-pressed={picked === id}
            style={{ ...standsAt(box), ...(thing.hue === null ? {} : { "--lm-hue": thing.hue }) }}
            onPointerEnter={() => enter(id)}
            onPointerLeave={() => leave(id)}
            onClick={() => onPick(picked === id ? null : id)}
            onDoubleClick={() => onOpen?.(id)}
          >
            <Card thing={thing} box={box} measured={measured} says={saysAt(measured, look.card, see.camera.z)} distance={see.distance} lit={lit.get(id) ?? null} picked={picked === id} signs={signs.get(id)!} />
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
          <Pinned key={area.id} at={place.head} least={look.head.least} most={look.head.most} className="lm-lm-head" data-hue="" style={{ "--lm-hue": area.hue } as CSSProperties}>
            <look.Head area={area} place={place} distance={see.distance} count={area.things.length} waits={waits.get(area.id) ?? 0} quiet={!!eye} />
          </Pinned>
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

  return <Canvas ref={api} label={label} bounds={at.bounds} insets={insets} world={world} pins={pins} calm={calm} onGround={() => onPick(null)} className="lm-lm" data-look={look.id} />;
}
