// The names and numbers the canvas lays over a design in the screen's own size, reckoned as it does (map/names.ts), so that
// nothing she says is put over one of them. Always as they stand at rest: what somebody only looks at moves none of hers.

import type { Seen } from "../../../canvas/Canvas";
import { boxToWorld } from "../../../canvas/camera";
import type { Box } from "../../../canvas/types";
import type { Marks } from "../../model";
import type { Measure } from "../../text";
import type { Arrangement, Look } from "../../map/look";
import { measureAll, readable, saysAt } from "../../map/measure";
import { farBoxes, headsAt, namesAt } from "../../map/names";
import type { Scene } from "../../map/scene";

/** As LabMap counts: more cards of an area than this with something to look at are one number at its name. */
const TABS = 3;
const NOBODY = new Map<string, never>();
type Laid = ReturnType<typeof namesAt>;

/** Where they stand in the world, for a design drawn in a look; asked once for each step of the camera. */
export function farOf(scene: Scene, look: Look, measure: Measure, marks: Marks, again: ReadonlySet<string>, letters = 1) {
  const things = [...scene.things.values()];
  const [sizes, names] = [measureAll(things, look.card, measure), farBoxes(things, measure, letters)];
  const least = readable(letters);
  const waits = (id: string) => !marks.clash.has(id) && (again.has(id) || marks.asked.has(id) || marks.lit.has(id));
  /** The cards whose name can be read on them. */
  const read = (z: number, at: Arrangement): Box[] => [...at.boxes].filter(([id]) => sizes.has(id) && saysAt(sizes.get(id)!, z, least) !== "nothing").map(([, b]) => b);
  const asks = new Set([...again, ...marks.clash.keys(), ...marks.asked]);
  let was: Laid = NOBODY;
  const laid = (see: Seen, at: Arrangement): Box[] => {
    const z = see.camera.z;
    const marked = new Map(scene.areas.flatMap((a) => {
      const n = a.things.filter((id) => waits(id) && sizes.has(id) && saysAt(sizes.get(id)!, z, least) !== "all").length;
      return n > TABS ? [[a.id, n] as const] : [];
    }));
    was = namesAt({ see, scene, at, sizes, names, look, marked, eye: null, lit: NOBODY, was, own: null, fresh: marks.lit.size <= TABS ? marks.lit : undefined, asks, letters });
    const stands = [...was.values()];
    const heads = [...headsAt({ see, scene, at, marked, look, letters })].filter(([id]) => marked.has(id)).map(([, b]) => boxToWorld(see.camera, see.view, b));
    return [...stands.map((s) => ({ x: s.x - s.w / z / 2, y: s.y - s.h / z / 2, w: s.w / z, h: s.h / z })), ...heads];
  };
  return { names: laid, read };
}
