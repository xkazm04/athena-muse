// The view from above in the real shell, on a design of one's choice, no daemon:
// ?seat=opus|fable|astra &data=made|<name of a *.private.json> &impact=<n> &palette=pearl &lang=ar &calm=1 &large=1
// `window.abovePage` changes it in place and tells what was called.

import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Palette } from "../../../../lib/contract";
import "../../../../main/main.css";
import { useMain } from "../../../../main/store";
import { applyLook, DEFAULT_LOOK } from "../../../../ui/look";
import { applyLocale, isLocale, setLocale, type Locale } from "../../../locale/t";
import { useLocalPrefs } from "../../../prefs";
import { LumenShell } from "../../../shell/LumenShell";
import { registerStage } from "../../../shell/registry";
import { Above as Astra } from "../../above/seats/astra/Above";
import { Above as Fable } from "../../above/seats/fable/Above";
import { Above as Opus } from "../../above/seats/opus/Above";
import { aboveOf, type AboveDesign, type AboveProps, type Impact } from "../../above/design";
import "../../lab.css";
import { full } from "../variants";
import { LABS } from "../variants";

interface Data {
  design: AboveDesign;
  impacts: Impact[];
}
const SEATS = { astra: Astra, fable: Fable, opus: Opus } as const;
/** A person's own design stays on their computer: git ignores *.private.json, and without one the invented ones are left. */
const PRIVATE = import.meta.glob<Data>("./*.private.json", { eager: true, import: "default" });
const DATA: Record<string, Data> = {
  made: { design: aboveOf(LABS.whole), impacts: [] },
  full: { design: aboveOf(full(LABS.whole)), impacts: [] },
  ...Object.fromEntries(Object.entries(PRIVATE).map(([k, v]) => [k.slice(2, -".private.json".length), v])),
};

const q = new URLSearchParams(window.location.search);
interface Show {
  seat: keyof typeof SEATS;
  data: string;
  impact: number | null;
  at: string | null;
  spoken: string[];
}
let show: Show = {
  seat: (q.get("seat") as Show["seat"]) ?? "opus",
  data: q.get("data") ?? "made",
  impact: q.has("impact") ? Number(q.get("impact")) : null,
  at: q.get("at"),
  spoken: q.get("spoken")?.split(",") ?? [],
};
let redraw: (s: Show) => void = () => undefined;
const said: [string, ...unknown[]][] = [];
const set = (over: Partial<Show>) => {
  show = { ...show, ...over };
  redraw(show);
};
const palette = (q.get("palette") as Palette) ?? "lumen";
const lang: Locale = isLocale(q.get("lang")) ? (q.get("lang") as Locale) : "en";

/** She answers as the app would: after a moment, with what the words are nearest to. */
const props: Omit<AboveProps, "design" | "at" | "impact" | "spoken"> = {
  onGo: (id) => void said.push(["go", id]),
  onSay: (words, about) => {
    said.push(["say", words, about]);
    const all = DATA[show.data]?.impacts ?? [];
    setTimeout(() => (all.length && !about.length ? set({ impact: 0 }) : set({ spoken: [...about] })), 900);
  },
  onTake: (without) => {
    said.push(["take", without]);
    set({ impact: null });
  },
  onLeave: () => {
    said.push(["leave"]);
    set({ impact: null });
  },
  onClose: () => void said.push(["close"]),
};

function Stage() {
  const [now, setNow] = useState(show);
  redraw = setNow;
  const Seat = SEATS[now.seat];
  const data = DATA[now.data] ?? DATA["made"]!;
  return <Seat key={now.seat + now.data} design={data.design} at={now.at ?? data.design.places[0]!.id} impact={now.impact === null ? null : (data.impacts[now.impact] ?? null)} spoken={now.spoken} {...props} />;
}

applyLook({ ...DEFAULT_LOOK, theme: palette === "pearl" ? "light" : "dark", type_scale: q.get("large") === "1" ? "large" : "standard", motion: q.get("calm") === "1" ? "calm" : "system", palette });
useLocalPrefs.setState((p) => ({ session: { ...p.session, locale: lang, palette } }));
setLocale(lang);
applyLocale(lang);
registerStage({ key: "use", whole: true, Component: Stage });
useMain.setState({
  spaces: [{ id: "spc_simulated", name: DATA[show.data]?.design.places[0]?.name ?? "", brief: "", apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, kinds: [] }],
  spacesLoad: "ready",
});
// no daemon stands behind this page, and that is nothing to say over a take
document.head.append(Object.assign(document.createElement("style"), { textContent: ".lm-service { display: none !important }" }));
createRoot(document.getElementById("root")!).render(<LumenShell route={{ view: "lumen", id: "spc_simulated", phase: "use" }} />);

declare global {
  interface Window {
    abovePage: { show: (over: Partial<Show>) => void; now: () => Show; said: typeof said };
  }
}
window.abovePage = { show: (over) => flushSync(() => set(over)), now: () => show, said };
