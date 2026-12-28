// What letting go would do, shown while something is carried: the area it would go to, or with Alt the decision it would
// rest on, with the line it would have.

import type { CSSProperties } from "react";
import { Pinned, standsAt } from "../../canvas/Canvas";
import { mid } from "../../canvas/camera";
import { useCarry, type CarryStore } from "./carry";
import type { Arrangement } from "./look";
import type { Scene } from "./scene";
import type { MapWords } from "./words";

/** In the world: what it goes to is outlined, and the line runs there. */
export function DropMark({ store, scene, at }: { store: CarryStore; scene: Scene; at: Arrangement }) {
  const carry = useCarry(store);
  const drop = carry?.drop;
  if (!carry || !drop) return null;
  const box = drop.is === "area" ? at.areas.get(drop.id)?.box : at.boxes.get(drop.id);
  const hue = drop.is === "area" ? scene.areas.find((a) => a.id === drop.id)?.hue : scene.things.get(drop.id)?.hue;
  const own = carry.things.get(carry.id);
  if (!box || !own) return null;
  const [from, to] = [mid({ ...own, x: own.x + carry.by.x, y: own.y + carry.by.y }), mid(box)];
  return (
    <div data-hue="" style={{ "--lm-hue": hue ?? 0 } as CSSProperties}>
      <div className="lm-lm-goes" aria-hidden style={standsAt(box)} />
      {drop.is === "tie" && (
        <svg className="lm-lm-line" style={{ left: 0 }} aria-hidden>
          <path d={`M${from.x} ${from.y}L${to.x} ${to.y}`} />
        </svg>
      )}
    </div>
  );
}

/** Over all of it: the same in words. */
export function DropWords({ store, scene, words }: { store: CarryStore; scene: Scene; words: MapWords }) {
  const carry = useCarry(store);
  const drop = carry?.drop;
  const own = carry?.things.get(carry.id);
  if (!carry || !drop || !own) return null;
  const name = drop.is === "area" ? scene.areas.find((a) => a.id === drop.id)?.name : scene.things.get(drop.id)?.name;
  return name ? (
    <Pinned at={{ x: own.x + own.w / 2 + carry.by.x, y: own.y + carry.by.y }} className="lm-lm-own">
      <span className="lm-lm-drop" style={{ left: 0 }}>{drop.is === "area" ? words.into(name) : words.on(name)}</span>
    </Pinned>
  ) : null;
}
