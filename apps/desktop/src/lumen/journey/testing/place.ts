// Test and walk fixture, not product data: golden path 5 (sell-flat, the place intake, a map blueprint)
// with its pin question drawn on an offline map and its papers as papers to tick. The streets are a
// simplified, fictional drawing; the listings and papers are ported from the prototype's fictional
// Vinohrady example. The golden options, values and adds are untouched, so the part rules still hold.

import type { BuildUpPlan, MaterialItem, Question } from "../../../lib/contract";
import { GOLDEN } from "./golden";

/** Example listings nearby, metres from the flat (x east, y south). */
const COMPS: [string, string, number, number][] = [
  ["slezska", "Slezská · 66 m²", -179, -105],
  ["kladska", "Kladská · 72 m²", 127, 115],
  ["moravska", "Moravská · 64 m²", -362, 100],
  ["nitranska", "Nitranská · 69 m²", 319, -57],
  ["luzicka", "Lužická · 67 m²", -85, 197],
  ["slovenska", "Slovenská · 70 m²", 313, 307],
  ["francouzska", "Francouzská · 67 m²", -303, 258],
  ["manesova", "Mánesova · 74 m²", -440, -300],
];

const PAPERS: Record<string, MaterialItem> = {
  photos: {
    id: "photos",
    label: "Photos",
    detail: "4 on your phone, 2 rooms",
    fields: { have: "I'll pick the best and tidy the clutter", step: "Photographer", when: "≈ 3 days · est. 3 500 Kč", gate: "Booking shares your address" },
  },
  cert: {
    id: "cert",
    label: "Energy certificate",
    detail: "Every sale ad must show its class",
    fields: { have: "I'll read the class from your PDF", step: "Energy assessor", when: "≈ 7 days · est. 4 500 Kč", gate: "Booking shares your phone number" },
  },
  plan: {
    id: "plan",
    label: "Floor plan",
    detail: "Most buyers skip ads without one",
    fields: { have: "I'll tidy it for the ad", step: "I draw it", when: "today · free" },
  },
};

export function placePlan(): BuildUpPlan {
  const plan = JSON.parse(JSON.stringify(GOLDEN[4])) as BuildUpPlan;
  const pin = plan.questions.find((x) => x.id === "pin") as Question;
  pin.kind = "place";
  pin.short = "The flat";
  pin.ask = "Is this your building, and which floor is the flat on?";
  pin.material = {
    items: [{ id: "you", label: "Your building", group: "you", at: [0, 0] }, ...COMPS.map(([id, label, x, y]) => ({ id, label, group: "comp", at: [x, y] }))],
    extra: {
      view: "pin",
      pin: "you",
      changed: "fix",
      floors: { n: 6, at: 3, lift: true, ground: "Ground floor · shops" },
      map: {
        box: [-470, -340, 940, 680],
        parks: ["M-470 -340L-250 -340L-270 -250L-470 -262Z", "M262 -340L404 -340L400 -252L266 -256Z"],
        streets: [
          { d: "M-470 -226L470 -204", major: true },
          { d: "M-470 -44L470 -14", major: true },
          { d: "M-470 -112L470 -92" },
          { d: "M-470 92L470 104" },
          { d: "M-470 190L470 206" },
          { d: "M-470 262L470 272" },
          { d: "M-372 -340L-360 340" },
          { d: "M-196 -340L-182 340" },
          { d: "M-58 -340L-50 340" },
          { d: "M128 -340L140 340" },
          { d: "M300 -340L316 340" },
        ],
        rings: [250, 500],
        labels: [
          { x: -120, y: -238, text: "Vinohradská", street: true },
          { x: -300, y: -56, text: "Korunní", street: true },
          { x: 333, y: -290, text: "Jiřího z Poděbrad" },
          { x: -380, y: -296, text: "Riegrovy sady" },
        ],
        footprint: "M-26 -17L24 -20L27 13L-23 16Z",
        aria: "Vinohrady, north up. Your building is marked; the dots are example listings nearby.",
        note: "Placed from your notes, on a map that ships with Athena. No map service sees the address.",
        credit: "Simplified streets · example data",
      },
    },
  };
  const docs = plan.questions.find((x) => x.id === "docs") as Question;
  docs.kind = "place";
  docs.short = "Papers";
  docs.ask = "Which of these do you already have?";
  docs.why = "A sale needs a few papers. Anything missing becomes a step in the plan, not a blocker.";
  for (const o of docs.options) if (PAPERS[o.value]?.detail) o.detail = PAPERS[o.value]!.detail;
  docs.material = { items: docs.options.flatMap((o) => (PAPERS[o.value] ? [PAPERS[o.value]!] : [])), extra: { view: "papers" } };
  return plan;
}
