// Test and walk fixture, not product data: golden path 2 (art-direction, the pick intake, a canvas
// blueprint) with its questions drawn by the pick kinds. The three guardians, their marks, the lenses and
// the read-at-size results are ported from the prototype's fictional art example (Eldervale); the
// portraits are drawn here as small offline pictures. The golden options, values and adds are untouched,
// so the part rules still hold.

import type { BuildUpPlan, MaterialItem, Question } from "../../../lib/contract";
import type { LensExtra, ReactExtra, SizeExtra } from "../kinds/pick";
import { GOLDEN } from "./golden";

interface Look {
  sky: [string, string];
  fig: string;
  trim: string;
  eye: [number, number];
  /** what crowns the head: antlers, a sun disc behind it, an ice crown */
  crown: "antlers" | "disc" | "ice";
}

const LOOKS: Record<string, Look> = {
  grove: { sky: ["#12261d", "#5f7f4c"], fig: "#d9d2bc", trim: "#8fae6a", eye: [0.51, 0.27], crown: "antlers" },
  ember: { sky: ["#240f08", "#c4602a"], fig: "#b9874f", trim: "#f2b45a", eye: [0.5, 0.22], crown: "disc" },
  tide: { sky: ["#0b1f33", "#78b0d2"], fig: "#cfe4f2", trim: "#9fd6f0", eye: [0.55, 0.21], crown: "ice" },
};

/** A guardian's portrait, 200 × 250, drawn without any file or network. */
function portrait(id: string): string {
  const k = LOOKS[id]!;
  const ex = k.eye[0] * 200;
  const ey = k.eye[1] * 250;
  const crown =
    k.crown === "antlers"
      ? `<path d="M88 44 L70 14 M76 28 L60 26 M112 44 L130 14 M124 28 L140 26" stroke="${k.trim}" stroke-width="5" stroke-linecap="round" fill="none"/>` +
        `<path d="M150 0 L200 0 L200 120 Z" fill="#fff6" /><path d="M128 0 L150 0 L200 90 L200 120 Z" fill="#fff3"/>`
      : k.crown === "disc"
        ? `<circle cx="146" cy="50" r="30" fill="${k.trim}" opacity=".9"/>` +
          `<circle cx="36" cy="100" r="3" fill="${k.trim}"/><circle cx="26" cy="86" r="2" fill="${k.trim}"/><circle cx="46" cy="118" r="2" fill="${k.trim}"/>`
        : `<path d="M70 40 L76 12 L86 34 L96 6 L106 34 L118 12 L126 40 Z" fill="${k.trim}"/>` +
          `<circle cx="160" cy="50" r="16" fill="#eef6fb"/><path d="M50 120 L50 250 M58 130 L58 250 M64 124 L64 250" stroke="#d8eef8" stroke-width="3" opacity=".7"/>`;
  const visor = k.crown === "disc" ? `<rect x="78" y="${ey - 6}" width="44" height="12" rx="3" fill="#2a1408"/>` : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 250">` +
    `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.sky[0]}"/><stop offset="1" stop-color="${k.sky[1]}"/></linearGradient></defs>` +
    `<rect width="200" height="250" fill="url(#s)"/>${crown}` +
    `<path d="M36 250 C40 170 62 140 100 138 C138 140 160 170 164 250 Z" fill="${k.fig}"/>` +
    `<ellipse cx="100" cy="66" rx="27" ry="31" fill="${k.fig}"/>${visor}` +
    `<circle cx="${ex}" cy="${ey}" r="4" fill="${k.crown === "antlers" ? "#38d6c4" : k.trim}"/>` +
    `<circle cx="80" cy="210" r="5" fill="${k.trim}" opacity=".8"/>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const GUARDIANS: MaterialItem[] = [
  { id: "grove", label: "Grovekeeper", detail: "Moss & ivory", fields: { key: "A" } },
  { id: "ember", label: "Sunforged", detail: "Bronze & ember", fields: { key: "B" } },
  { id: "tide", label: "Tideborn", detail: "Glacial crystal", fields: { key: "C" } },
].map((g) => ({ ...g, file: portrait(g.id) }));

const REACT: ReactExtra = {
  view: "react",
  spots: {
    grove: [
      { id: "eye", label: "Turquoise eye", x: 0.51, y: 0.27 },
      { id: "shafts", label: "Light shafts", x: 0.78, y: 0.24 },
      { id: "antlers", label: "Antlers", x: 0.3, y: 0.1 },
    ],
    ember: [
      { id: "disc", label: "Sun disc", x: 0.73, y: 0.2 },
      { id: "visor", label: "Visor", x: 0.5, y: 0.22 },
      { id: "embers", label: "Ember sky", x: 0.18, y: 0.4 },
    ],
    tide: [
      { id: "crown", label: "Ice crown", x: 0.42, y: 0.1 },
      { id: "falls", label: "Waterfalls", x: 0.28, y: 0.55 },
      { id: "moon", label: "Moon", x: 0.8, y: 0.2 },
    ],
  },
  suggest: { verdicts: { grove: "keep", ember: "borrow", tide: "elsewhere" }, works: { grove: ["eye"], ember: ["disc"], tide: [] } },
  // one kept: pick it; none kept but something borrowed: combine; otherwise rank them
  resolve: [
    { counts: { keep: 1 }, value: "pick" },
    { counts: { keep: 0 }, min: { borrow: 1 }, value: "combine" },
    { value: "rank" },
  ],
  verdictWords: {},
};

const LENS: LensExtra = {
  view: "lens",
  subjectFrom: "decide",
  subject: "grove",
  lenses: {
    silhouette: { tag: "Silhouette", outline: true, note: "The outline alone, as it reads against the map" },
    bible: {
      tag: "Art bible v4",
      lines: [0.333],
      marks: [
        { x: 0.51, y: 0.27, label: "Eye on the upper third", item: "grove" },
        { x: 0.4, y: 0.84, label: "A traveller for scale", item: "grove" },
        { x: 0.5, y: 0.22, label: "Eye line under the visor", item: "ember" },
        { x: 0.55, y: 0.21, label: "Eye on the upper third", item: "tide" },
      ],
      note: "6 rules from the art bible v4",
    },
    roster: { tag: "Roster", outline: true, note: "Outline against 11 roster guardians" },
    recall: {
      tag: "Recall test",
      simulated: true,
      dots: 24,
      heat: [
        { x: 0.51, y: 0.27, r: 0.16, w: 0.9, label: "Eye", item: "grove" },
        { x: 0.3, y: 0.1, r: 0.12, w: 0.5, label: "Antlers", item: "grove" },
        { x: 0.73, y: 0.2, r: 0.18, w: 0.9, label: "Sun disc", item: "ember" },
        { x: 0.42, y: 0.1, r: 0.14, w: 0.7, label: "Ice crown", item: "tide" },
      ],
      note: "24 players, then a lineup of 12",
    },
  },
};

const SIZE: SizeExtra = {
  view: "size",
  px: { icon: 64, hud: 128, full: 0 },
  places: { icon: "World map", hud: "HUD", full: "Cut-in" },
};

/** How each guardian reads at each size, and why. */
const READ: Record<string, Record<string, string>> = {
  grove: { icon: "fail", "icon.note": "Crown merges with the canopy", hud: "warn", "hud.note": "The eye carries; the antlers blur", full: "pass" },
  ember: { icon: "pass", "icon.note": "Disc frames the helm", hud: "pass", full: "pass" },
  tide: { icon: "warn", "icon.note": "Crown reads, face does not", hud: "pass", full: "pass" },
};

function set(plan: BuildUpPlan, id: string, kind: Question["kind"], material: Question["material"]): void {
  const q = plan.questions.find((x) => x.id === id) as Question;
  q.kind = kind;
  q.material = material;
}

export function pickPlan(): BuildUpPlan {
  const plan = JSON.parse(JSON.stringify(GOLDEN[1])) as BuildUpPlan;
  set(plan, "decide", "pick", { items: GUARDIANS, verdicts: ["keep", "borrow", "elsewhere"], extra: { ...REACT } });
  set(plan, "checks", "pick", { items: GUARDIANS, extra: { ...LENS } });
  set(plan, "size", "pick", { items: GUARDIANS.map((g) => ({ ...g, fields: { ...g.fields, ...READ[g.id] } })), extra: { ...SIZE } });
  return plan;
}
