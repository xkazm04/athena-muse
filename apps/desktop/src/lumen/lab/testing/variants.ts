// Simulated labs for tests and their pages: the fixture's five, and the same ones with what the fixture lacks. Nothing here is a person's.

import type { Lab, LabArea, LabPoint } from "../../../lib/contract";
import { LAB_AREA_NAME_MAX, LAB_AREAS_MAX, LAB_POINT_NAME_MAX, LAB_POINTS_MAX } from "../../../lib/contract";
import raw from "./labs.json";

export type LabName = "empty" | "first" | "proposal" | "ordered" | "whole";
const FIXED = raw as unknown as Record<LabName, Lab>;

/** A person's own design stays on their computer: git ignores *.private.json. */
const OWN = Object.fromEntries(Object.entries(import.meta.glob<Lab>("./*.private.json", { eager: true, import: "default" })).map(([k, v]) => [k.slice(2, -".private.json".length), v]));

export const LABS: Record<LabName, Lab> = { ...OWN, ...FIXED };

/** What the fixture has none of: an idea of no area, sources, an area that is a draft, a text as long as it may be. */
export function extra(lab: Lab): Lab {
  const long = "Every word of this one counts, so it says all of it. ";
  return {
    ...lab,
    areas: lab.areas.map((a, i) => (i === 1 ? { ...a, state: "draft" } : a)),
    points: lab.points.map((p, i) =>
      i ? p : { ...p, text: long.repeat(11).trim(), like: "The usual way is shorter.", origin: "page", sources: [{ url: "https://example.org/a", title: "A page about keepers" }, { url: "https://example.org/b", title: "Another page" }] },
    ),
    ideas: [...lab.ideas, { id: "i_lone", name: "A second design from the same sea", text: "The same creatures in a small game of cards.", state: "open", changes: [], touches: [] }],
  };
}

/** As much as a lab may hold, every name as long as it may be. */
export function full(lab: Lab): Lab {
  const name = (n: number, most: number) => `${n + 1} of these names is as long as it may ever become`.slice(0, most).trimEnd();
  const areas = Array.from({ length: LAB_AREAS_MAX }, (_, i): LabArea => ({ id: `a_${i}`, name: name(i, LAB_AREA_NAME_MAX), about: "Simulated", state: "kept", hue: (i * 47) % 360 }));
  const points = Array.from({ length: LAB_POINTS_MAX }, (_, i): LabPoint => ({ id: `p_${i}`, area: `a_${i % LAB_AREAS_MAX}`, name: name(i, LAB_POINT_NAME_MAX), text: "Simulated.", state: i % 9 ? "kept" : "draft", origin: "athena", at_rev: 1 }));
  return { ...lab, areas, points, links: [], clashes: [], ideas: [], asks: lab.asks.map((a) => ({ ...a, touches: [] })), last: undefined, order: undefined };
}
