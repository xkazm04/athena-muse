// Filling a page (src/lumen/pages/Filling.tsx) and the origin of a line (Whence.tsx), by themselves: every state, by
// night and day, in English and Arabic. The tenants are made up, and nothing here asks a model or the daemon.

import { StrictMode, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import "../src/main/main.css";
import "../src/lumen/theme/fonts.css";
import "../src/lumen/theme/palette";
import "../src/lumen/shell/frame.css";
import "../src/lumen/sheets";
import type { Fill, FillSure, OwnSet, PageRecord } from "../src/lib/contract";
import { bringCatalog } from "../src/lumen/locale/catalogs";
import { applyLocale, setLocale } from "../src/lumen/locale/t";
import { PALETTE_OF } from "../src/lumen/meeting/lights";
import { Filling } from "../src/lumen/pages/Filling";
import { Whence } from "../src/lumen/pages/Whence";

const SHOWS = ["running", "sure", "differs", "ask", "done", "stopped", "undone", "whence"] as const;
const LIGHTS = ["night", "dusk", "day"] as const;
const asked = new URLSearchParams(location.search);
const one = <T extends string>(name: string, of: readonly T[]): T => of.find((x) => x === asked.get(name)) ?? of[0]!;
const [show, light, locale] = [one("show", SHOWS), one("light", LIGHTS), one("locale", ["en", "ar"] as const)];
await bringCatalog(locale);
setLocale(locale);
applyLocale(locale);
document.documentElement.dataset.lumen = "";

const ar = locale === "ar";
const w = (en: string, arabic: string) => (ar ? arabic : en);
const own: OwnSet = {
  rev: 1,
  language: locale,
  kinds: [
    {
      key: "flat",
      name: w("flat", "شقة"),
      plural: w("flats", "الشقق"),
      title: "name",
      fields: [
        { key: "name", label: w("flat", "الشقة"), type: "words" },
        { key: "state", label: w("where it stands", "موقفها"), type: "choice", choices: [w("not reached", "لم نصل إليها"), w("joined", "انضمت")], start: w("not reached", "لم نصل إليها") },
        { key: "paid", label: w("paid so far", "دُفع حتى الآن"), type: "money", unit: "EUR" },
        { key: "share", label: w("its share", "حصتها"), type: "money", unit: "EUR" },
        { key: "answered", label: w("day it answered", "يوم ردّها"), type: "day" },
      ],
    },
    {
      key: "step",
      name: w("step", "خطوة"),
      plural: w("steps", "الخطوات"),
      title: "what",
      fields: [
        { key: "what", label: w("what", "ماذا"), type: "words" },
        { key: "due", label: w("by", "حتى"), type: "day" },
      ],
    },
    { key: "letter", name: w("letter", "رسالة"), plural: w("letters from the landlord", "رسائل المالك"), title: "what", fields: [{ key: "what", label: "what", type: "words" }] },
  ],
  values: [{ key: "fee_due", label: w("day the lawyer's fee is due", "يوم استحقاق أتعاب المحامي"), type: "day" }],
  figures: [],
  lists: [],
} as OwnSet;

const said = [
  { at: "t3.1", words: w("Flat 41 has paid her 40 euro, the others I still have to go through.", "الشقة 41 دفعت الأربعين يورو، والباقون لم أراجعهم بعد."), asked: w("Who has paid their share?", "من دفع حصته؟") },
  { at: "t1", words: w("Our association of 60 flats is fighting a rent rise and I keep everything in my head.", "جمعيتنا من 60 شقة تواجه زيادة الإيجار وكل شيء في رأسي.") },
];
const sure: FillSure[] = [
  { record: "flat:41", field: "paid", says: 40, origin: "person", at: "t3.1", why: "relied", name: w("Flat 41", "الشقة 41"), label: w("paid so far", "دُفع حتى الآن") },
  { record: "flat:33", field: "answered", says: "2027-01-30", origin: "file:f1", at: "l3", why: "differs", name: w("Flat 33", "الشقة 33"), label: w("day it answered", "يوم ردّها"), now: "2027-01-29", file: "stairwell-notes.txt" },
];
const base: Fill = {
  space_id: "spc_bench",
  state: "done",
  parts: [
    { kind: "value", state: "filled", lines: 11, assumed: 0, read: 1 },
    { kind: "flat", state: "filled", lines: 3, assumed: 1, read: 2 },
    { kind: "step", state: "filled", lines: 15, assumed: 13, read: 2 },
    { kind: "letter", state: "ask", lines: 0, assumed: 0, reason_code: { code: "fill.part.none", values: {} } },
  ],
  asks: [{ value: "fee_due", label: own.values[0]!.label, by: ["type", "file"] }],
  sure,
  said,
  started: "2027-01-11T10:00:00Z",
};
const fills: Record<Exclude<(typeof SHOWS)[number], "whence">, Fill> = {
  running: { ...base, state: "running", sure: [], parts: base.parts.map((p) => (p.kind === "step" || p.kind === "letter" ? { kind: p.kind, state: "working", lines: 0, assumed: 0 } : p)) },
  sure: base,
  differs: { ...base, sure: [sure[1]!] },
  ask: { ...base, sure: [] },
  done: { ...base, sure: [], asks: [] },
  stopped: { ...base, state: "stopped", sure: [], asks: [], reason_code: { code: "fill.stopped.closed", values: {} } },
  undone: { ...base, state: "undone", sure: [], asks: [], parts: [] },
};
const from = (origin: string, at?: string) => ({ origin, day: "2027-01-11", ...(at ? { at } : {}) });
const record: PageRecord = {
  kind: "flat",
  key: "41",
  fields: { name: w("Flat 41", "الشقة 41"), state: w("not reached", "لم نصل إليها"), paid: 40, share: 40, answered: "2027-01-30" },
  guessed: ["share"],
  usual: { share: w("a fixed sum for each flat, in tenants' associations", "مبلغ ثابت لكل شقة في جمعيات المستأجرين") },
  source: from("person", "t3.1"),
  sources: { state: from("person"), answered: from("file:f1", "l3") },
  changed: "2027-01-11",
  turn: 2,
};

/** A project's own colour. */
const HUE = { "--lm-hue": 205 } as CSSProperties;

function Bench() {
  const [log, setLog] = useState("");
  const did = async (...what: unknown[]) => setLog(what.map((x) => JSON.stringify(x)).join(" "));
  return (
    <div data-lumen="" data-tint="" data-palette={PALETTE_OF[light]} style={{ ...HUE, position: "fixed", inset: 0, overflow: "auto", padding: "48px 32px", background: "var(--lm-bg)", color: "var(--lm-ink)", fontFamily: "var(--lm-sans)" }}>
      {show === "whence" ? (
        <Whence record={record} own={own} said={said} files={{ f1: "stairwell-notes.txt" }} onShow={(f, at) => void did(f, at)} />
      ) : (
        <Filling
          fill={fills[show]}
          own={own}
          onValue={(a, v) => did(a.value, v)}
          onFile={(a) => void did("file", a.value)}
          onStop={() => void did("stop")}
          onGo={() => void did("go")}
          onSure={(s, take) => did(s.record, take)}
          onShow={(f, at) => void did(f, at)}
        />
      )}
      <output hidden={!log}>{log}</output>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Bench />
  </StrictMode>,
);
