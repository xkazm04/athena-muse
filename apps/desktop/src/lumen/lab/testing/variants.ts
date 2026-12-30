// Simulated labs for tests and for scripts/lab_fit.mjs: the fixture's five, and the same ones with what the
// fixture lacks. Nothing here is a person's.

import type { Lab, LabArea, LabPoint, PictureRef } from "../../../lib/contract";
import { LAB_AREA_NAME_MAX, LAB_AREAS_MAX, LAB_POINT_NAME_MAX, LAB_POINTS_MAX } from "../../../lib/contract";
import raw from "./labs.json";

export type LabName = "empty" | "first" | "proposal" | "ordered" | "whole" | "drafts" | "pictures";
const FIXED = raw as unknown as Record<Exclude<LabName, "drafts" | "pictures">, Lab>;

/** A person's own design stays on their computer: git ignores *.private.json. */
const OWN = Object.fromEntries(Object.entries(import.meta.glob<Lab>("./*.private.json", { eager: true, import: "default" })).map(([k, v]) => [k.slice(2, -".private.json".length), v]));

/** Every area with a picture. */
export function drawn(lab: Lab): Lab {
  const picture = (a: LabArea): PictureRef => ({ src: `/simulated/${a.hue}`, alt: "", origin: "generated" });
  return { ...lab, areas: lab.areas.map((a) => ({ ...a, picture: picture(a) })) };
}

/** Twice as many drafts as points the person kept. */
export function drafty(lab: Lab): Lab {
  return { ...lab, points: lab.points.map((p, i) => ({ ...p, state: i % 3 ? "draft" : "kept" })) };
}

/** The fixture's, then a whole design mostly of drafts and a grid, both with their pictures. */
export const LABS: Record<LabName, Lab> = { ...OWN, ...FIXED, drafts: drawn(drafty(FIXED.whole)), pictures: drawn(FIXED.proposal) };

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

// Arabic letters for Latin ones, by sound where there is one: words of the right script and length, no meaning
const LETTER = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const inArabic = (text: string) => text.replace(/[a-z]/gi, (c) => LETTER[c.toLowerCase().charCodeAt(0) - 97] ?? c);
/** The same lab as if it had been written in Arabic: its letters only, so it holds the script, not a text. */
export function arabic(lab: Lab): Lab {
  const words = new Set(["name", "sentence", "about", "text", "group", "like", "why", "words", "ask", "label", "says", "because", "title", "answer"]);
  const walk = (v: unknown, key = ""): unknown =>
    typeof v === "string" ? (words.has(key) ? inArabic(v) : v) : Array.isArray(v) ? v.map((x) => walk(x, key === "names" ? key : "")) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)])) : v;
  return walk(lab) as Lab;
}

export const VARIANTS = { drawn, drafty, extra, full, arabic } as const;
export type Variant = keyof typeof VARIANTS;
