// The names and numbers the canvas lays over a design in the screen's own size, reckoned as it does (map/names.ts), so that
// nothing she says is put over one of them. Always as they stand at rest: what somebody only looks at moves none of hers.

import type { Seen } from "../../../canvas/Canvas";
import { toScreen, toWorld } from "../../../canvas/camera";
import type { Box } from "../../../canvas/types";
import type { Marks } from "../../model";
import type { Measure } from "../../text";
import type { Arrangement, Look } from "../../map/look";
import { measureAll, saysAt } from "../../map/measure";
import { farBoxes, namesAt } from "../../map/names";
import type { Scene } from "../../map/scene";
import { partAt } from "./lines";

/** As LabMap counts: more cards of an area than this with something to look at are one number at its name. */
const TABS = 3;
/** Px of the screen that number takes at most. */
const NUMBER = { w: 104, h: 20 };
const NOBODY = new Map<string, never>();
type Laid = ReturnType<typeof namesAt>;

/** Where they stand in the world, for a design drawn in a look; asked once for each step of the camera. */
export function farOf(scene: Scene, look: Look, measure: Measure, marks: Marks, again: ReadonlySet<string>) {
  const things = [...scene.things.values()];
  const [sizes, names] = [measureAll(things, look.card, measure), farBoxes(things, measure)];
  const waits = (id: string) => !marks.clash.has(id) && (again.has(id) || marks.asked.has(id) || marks.lit.has(id));
  /** The cards whose name can be read on them. */
  const read = (z: number, at: Arrangement): Box[] => [...at.boxes].filter(([id]) => sizes.has(id) && saysAt(sizes.get(id)!, z) !== "nothing").map(([, b]) => b);
  let was: Laid = NOBODY;
  const laid = (see: Seen, at: Arrangement): Box[] => {
    const z = see.camera.z;
    const marked = new Map(scene.areas.flatMap((a) => {
      const n = a.things.filter((id) => waits(id) && sizes.has(id) && saysAt(sizes.get(id)!, z) !== "all").length;
      return n > TABS ? [[a.id, n] as const] : [];
    }));
    was = namesAt({ see, scene, at, sizes, names, look, marked, eye: null, lit: NOBODY, was, own: null });
    const stands = [...was.values()];
    const k = Math.min(look.head.most, Math.max(look.head.least, z));
    const numbers = scene.areas.flatMap((a) => {
      const place = marked.has(a.id) ? at.areas.get(a.id) : undefined;
      if (!place) return [];
      const p = toScreen(see.camera, see.view, place.head);
      const { w, h, dx, dy } = look.headSize(a, place.box.w * partAt(look, z));
      const beside = look.brim === "beside";
      // its lower edge and the side it begins at, as LabMap sets it
      const [low, side] = [p.y + (beside ? dy + h : dy + Number(look.brim ?? 0)) * k, p.x + (place.side < 0 ? (beside ? -w : 0) : beside ? dx + w : dx) * k];
      return [{ ...toWorld(see.camera, see.view, { x: place.side < 0 ? side - NUMBER.w : side, y: low - NUMBER.h }), w: NUMBER.w / z, h: NUMBER.h / z }];
    });
    return [...stands.map((s) => ({ x: s.x - s.w / z / 2, y: s.y - s.h / z / 2, w: s.w / z, h: s.h / z })), ...numbers];
  };
  return { names: laid, read };
}
