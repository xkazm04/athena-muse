// What Athena says about a design, shown on the ground it is about: where her question belongs, what an answer or an
// offer of hers would do before it is taken, what she did last, what should be looked at again. It draws through the
// map's slots and through ghosts among the design's own cards; it never moves anything that stands.

import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { Lab } from "../../../../lib/contract";
import type { Marks } from "../../model";
import type { Signs } from "../../map/look";
import type { MapApi, Slots } from "../../map/LabMap";
import type { ViewProps } from "../types";
import type { Would } from "../would";

export type Ghost = NonNullable<Signs["ghost"]>;
export interface Says {
  /** The design as it is drawn: what an answer or an offer would bring stands among the rest. */
  lab: Lab;
  ghosts: ReadonlyMap<string, Ghost>;
  slots?: Slots;
  /** What is marked, where it is not what the stage marks. */
  marks?: Marks;
}

function wouldBe(lab: Lab, would: Would | null): Says {
  const ghosts = new Map<string, Ghost>();
  if (!would) return { lab, ghosts };
  for (const id of would.changes.keys()) ghosts.set(id, "changed");
  for (const id of would.outs) ghosts.set(id, "out");
  const here = new Set(lab.areas.map((a) => a.id));
  const adds = would.adds.filter((a) => here.has(a.area));
  if (!adds.length) return { lab, ghosts };
  for (const a of adds) ghosts.set(a.id, "new");
  const like = lab.points[0]!;
  const points = adds.map((a) => ({ ...like, id: a.id, area: a.area, name: a.name, text: a.text, state: "draft" as const, at_rev: lab.rev, group: undefined, like: undefined, sources: undefined }));
  return { ghosts, lab: { ...lab, points: [...lab.points, ...points], links: [...lab.links, ...would.links.map((l) => ({ ...l, why: "" }))] } };
}

export function useSays({ lab, would, fresh }: ViewProps, map: RefObject<MapApi | null>): Says {
  const says = useMemo(() => wouldBe(lab, would), [lab, would]);
  // what her last step made comes into sight
  const heard = useRef(lab.rev);
  useEffect(() => {
    if (heard.current === lab.rev) return;
    heard.current = lab.rev;
    map.current?.to((fresh ?? []).filter((x) => x.what === "new" || x.what === "changed").map((x) => x.id));
  }, [lab.rev, fresh, map]);
  return says;
}
