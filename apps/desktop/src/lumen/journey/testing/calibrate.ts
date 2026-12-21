// Test and walk fixture, not product data: golden path 3 (vat-expenses, the calibrate intake, a pipeline
// blueprint) with its samples and threshold questions drawn by the calibrate kinds. The three scans, what
// the reader made of them and the trade-off curve are ported from the prototype's fictional expenses
// example (Papertrail); the curve is simulated and says so. The golden options, values and adds are
// untouched, so the part rules still hold.

import type { BuildUpPlan, MaterialItem, Question } from "../../../lib/contract";
import type { CurveExtra, CurvePoint, SamplesExtra } from "../kinds/calibrate";
import { GOLDEN } from "./golden";

const FIELDS = [
  { id: "issuer", label: "Issuer" },
  { id: "date", label: "Date" },
  { id: "ref", label: "Reference" },
  { id: "currency", label: "Currency" },
  { id: "net", label: "Net" },
  { id: "vat", label: "VAT" },
  { id: "total", label: "Total" },
  { id: "place", label: "Place" },
];

/** What the reader on this computer made of each scan: two fields are misread. */
const SCANS: MaterialItem[] = [
  {
    id: "s0",
    label: "Orbital",
    detail: "Coffee slip",
    fields: { issuer: "Orbital", date: "08 Nov 26", ref: "R-0836", currency: "EUR", net: "42.00", vat: "8.40", total: "50.40", place: "Dublin" },
  },
  {
    id: "s3",
    label: "Fern Ltd",
    detail: "Credit note",
    fields: { issuer: "Fern Ltd", date: "17 Nov 26", ref: "CN-621", currency: "GBP", net: "−90.00", vat: "−18.00", total: "108.00", place: "Bristol" },
  },
  {
    id: "s4",
    label: "Taxi Bleu",
    detail: "Taxi receipt",
    fields: { issuer: "Taxi Bleu", date: "28 Nov 26", ref: "TX-7012", currency: "EUR", net: "65.00", vat: "6.50", total: "71.50", place: "Lyon" },
  },
];

const sure = (over: Record<string, number> = {}): Record<string, number> => ({
  issuer: 0.98,
  date: 0.96,
  ref: 0.95,
  currency: 0.99,
  net: 0.97,
  vat: 0.96,
  total: 0.97,
  place: 0.95,
  ...over,
});

const SAMPLES: SamplesExtra = {
  view: "samples",
  fields: FIELDS,
  conf: { s0: sure({ ref: 0.93 }), s3: sure({ total: 0.38 }), s4: sure({ date: 0.58, place: 0.92 }) },
  likely: { s3: { total: "−108.00" }, s4: { date: "23 Nov 26" } },
  hints: {
    s3: { total: "−90 − 18 makes −108. Did I lose a minus sign?" },
    s4: { date: "The date is handwritten. Is the second digit a 3 or an 8?" },
  },
  says: { s3: "A credit note from Fern Ltd. I'm unsure of one field.", s4: "A taxi receipt with a handwritten date. One field again." },
  print: {
    s0: {
      head: "ORBITAL",
      sub: "Coffee roasters · Dublin",
      lines: [
        ["2 × Flat white", "7.00"],
        ["House beans 1 kg", "30.00"],
        ["Oat milk", "5.00"],
      ],
      foot: "VISA •••• 4417",
    },
    s3: { head: "FERN LTD", sub: "Credit note · Bristol", lines: [["Returned: desk lamp", "−90.00"]], foot: "Credited to your account" },
    s4: { head: "TAXI BLEU", sub: "Lyon", lines: [["Part-Dieu → Croix-Rousse", "65.00"]], foot: "Date written by the driver" },
  },
  doubt: 0.9,
  floor: 0.9,
  ceil: 0.97,
  axis: 0.3,
  noun: { one: "scan", other: "scans" },
  reliability: [
    { label: "Issuer", v: 0.97 },
    { label: "Date", v: 0.91, note: "Handwritten dates are the weak spot (estimated)" },
    { label: "Total", v: 0.93, note: "Minus signs on credit notes (estimated)" },
    { label: "VAT", v: 0.96 },
  ],
};

const SCANS_A_YEAR = 1184;
const SECONDS_A_CHECK = 40;

/** One point of a simulated curve: share of scans that come to you, and wrong amounts that slip past. */
function point(t: number, toYou: number, wrong: number): CurvePoint {
  const scans = Math.round(SCANS_A_YEAR * toYou);
  const hours = Math.round((scans * SECONDS_A_CHECK) / 360) / 10;
  const w = Math.round(wrong * 10) / 10;
  return {
    t,
    x: hours,
    y: w,
    big: String(scans),
    unit: "scans come to you",
    lines: [`About ${hours} h of checking a year`, `≈${w} wrong amounts in the return, est.`],
  };
}

function series(share: (u: number) => number, wrong: (u: number) => number): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (let k = 0; k <= 17; k++) {
    const t = Math.round((0.8 + k * 0.01) * 100) / 100;
    const u = k / 17;
    out.push(point(t, share(u), wrong(u)));
  }
  return out;
}

const CURVE: CurveExtra = {
  view: "curve",
  at: { t80: 0.8, t90: 0.9, t97: 0.97 },
  series: [
    { id: "route", label: "With masked cloud help, simulated", pts: series((u) => 0.12 + 0.79 * u ** 1.6, (u) => 0.4 + 9 * (1 - u) ** 2.2) },
    { id: "local", label: "On this computer only, simulated", ghost: true, pts: series((u) => 0.25 + 0.75 * u ** 1.3, (u) => 0.9 + 10.1 * (1 - u) ** 1.9) },
  ],
  x: { label: "Your checking time, hours a year", max: 14, ticks: [0, 2, 4, 6, 8, 10, 12, 14], unit: " h" },
  y: { label: "Wrong amounts in the return, est.", max: 12, ticks: [0, 4, 8, 12] },
  stops: [
    { t: 0.8, label: "Light" },
    { t: 0.9, label: "Balanced" },
    { t: 0.94, label: "Careful" },
    { t: 0.96, label: "Strict" },
  ],
  suggest: 0.9,
  digits: 2,
};

function set(plan: BuildUpPlan, id: string, material: Question["material"]): void {
  const q = plan.questions.find((x) => x.id === id) as Question;
  q.kind = "calibrate";
  q.material = material;
}

export function calibratePlan(): BuildUpPlan {
  const plan = JSON.parse(JSON.stringify(GOLDEN[2])) as BuildUpPlan;
  set(plan, "samples", { items: SCANS, extra: { ...SAMPLES } });
  set(plan, "threshold", { items: [], extra: { ...CURVE } });
  return plan;
}
