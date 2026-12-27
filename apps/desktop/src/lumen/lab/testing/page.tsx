// The page scripts/lab_fit.mjs opens: the real shell on a simulated lab, no daemon. `?lab=whole&panel=open
// &lang=ar&large=1&calm=1&palette=pearl&with=drawn,extra` sets it; `window.labPage` changes it in place.

import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Lab, Palette, ShapeAsk } from "../../../lib/contract";
import "../../../main/main.css";
import { lumenRoute } from "../../../main/route";
import { useMain } from "../../../main/store";
import { applyLook, DEFAULT_LOOK } from "../../../ui/look";
import { applyLocale, isLocale, setLocale, type Locale } from "../../locale/t";
import { Decision, DecisionPill } from "../../needs/Decision";
import "../../needs/needs.css";
import { useLocalPrefs } from "../../prefs";
import { LumenShell } from "../../shell/LumenShell";
import { registerStage } from "../../shell/registry";
import { LabStage } from "../LabStage";
import { Reading, WORTH, type Fit, type Room } from "../fit";
import { cardHeight, measuresOf, stepsFor } from "../plan";
import type { PictureLoader } from "../Picture";
import { LABS, VARIANTS, type LabName, type Variant } from "./variants";

interface Show {
  lab: LabName;
  panel: "auto" | "open" | "small" | "none";
  lang: Locale;
  large: boolean;
  calm: boolean;
  palette: Palette;
  with: Variant[];
}

const q = new URLSearchParams(window.location.search);
const FIRST: Show = {
  lab: (q.get("lab") as LabName) ?? "whole",
  panel: (q.get("panel") as Show["panel"]) ?? "auto",
  lang: isLocale(q.get("lang")) ? (q.get("lang") as Locale) : "en",
  large: q.get("large") === "1",
  calm: q.get("calm") === "1",
  palette: (q.get("palette") as Palette) ?? "lumen",
  with: (q.get("with")?.split(",").filter(Boolean) as Variant[]) ?? [],
};
const SPACE = "spc_simulated";
let show = FIRST;
let redraw: (s: Show) => void = () => undefined;

/** A field in the hue the address names, as an image tool would hand it over. */
const picture: PictureLoader = async (ref) => {
  const hue = Number(ref.src.split("/").pop());
  const c = new OffscreenCanvas(640, 400);
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 640, 400);
  sky.addColorStop(0, `hsl(${hue} 60% 62%)`);
  sky.addColorStop(1, `hsl(${(hue + 40) % 360} 55% 22%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, 640, 400);
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `hsl(${(hue + i * 9) % 360} 50% ${20 + i * 5}% / 0.55)`;
    g.beginPath();
    g.ellipse(80 + i * 66, 300 - (i % 3) * 60, 90, 46 + i * 7, i, 0, 7);
    g.fill();
  }
  return c.convertToBlob();
};

const asShape = (lab: Lab): ShapeAsk[] => lab.asks.slice(0, 1).map((a) => ({ id: a.id, ask: a.ask, why: a.why, options: a.options.map((o) => ({ id: o.id, label: o.label, note: o.says })) }));
const nothing = () => undefined;
const labOf = (s: Show): Lab => s.with.reduce((l, v) => VARIANTS[v](l), LABS[s.lab]);

function Stage() {
  const [now, setNow] = useState(show);
  redraw = setNow;
  const [offer, setOffer] = useState<readonly string[] | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a lab is its name and its variants
  const lab = useMemo(() => labOf(now), [now.lab, now.with]);
  const asks = useMemo(() => asShape(lab), [lab]);
  const has = asks.length > 0 && now.panel !== "none";
  return (
    <LabStage
      key={now.panel}
      start={now.panel === "open" ? true : now.panel === "small" ? false : null}
      lab={lab}
      offer={offer}
      picture={picture}
      onKeep={nothing}
      onIdea={nothing}
      onAbout={nothing}
      panel={
        has
          ? (fold) => (
              <div
                className="lm-lab-panel"
                onPointerLeave={() => setOffer(null)}
                onPointerOver={(e) => {
                  const all = [...e.currentTarget.querySelectorAll(".lm-dc-opt")];
                  const i = all.indexOf((e.target as Element).closest(".lm-dc-opt")!);
                  setOffer(i < 0 ? null : (lab.asks[0]!.options[i]?.touches ?? null));
                }}
              >
                <Decision spaceId={SPACE} asks={asks} disabled={false} onPick={nothing} onSend={nothing} onSay={nothing} onClose={fold} words={null} place="dock" />
              </div>
            )
          : undefined
      }
      pill={(open) => <DecisionPill asks={asks} onOpen={open} />}
    />
  );
}

function put(s: Show): void {
  applyLook({ ...DEFAULT_LOOK, theme: s.palette === "pearl" ? "light" : "dark", type_scale: s.large ? "large" : "standard", motion: s.calm ? "calm" : "system", palette: s.palette });
  // no settings are read here, so the shell takes the language and the palette from what this browser keeps
  useLocalPrefs.setState((p) => ({ session: { ...p.session, locale: s.lang, palette: s.palette } }));
  setLocale(s.lang);
  applyLocale(s.lang);
}

registerStage({ key: "use", whole: true, Component: Stage });
useMain.setState({
  spaces: [{ id: SPACE, name: LABS.whole.name, brief: LABS.whole.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, kinds: [] }],
  spacesLoad: "ready",
});
put(FIRST);
createRoot(document.getElementById("root")!).render(<LumenShell route={{ view: "lumen", id: SPACE, phase: "use" }} />);

// the canvas as it was last set, to hold plan.ts's arithmetic to what the browser then drew
let drawn: { read: Reading; fit: Fit; room: Room } | null = null;
const set = Reading.prototype.set;
Reading.prototype.set = function (room, keep, was, drafts) {
  const fit = set.call(this, room, keep, was, drafts);
  drawn = { read: this, fit, room };
  return fit;
};
/** Each card with the height the arithmetic gave it and the one it takes. */
function heights(): { id: string; counted: number; stands: number }[] {
  if (!drawn) return [];
  const { read, fit, room } = drawn;
  const m = measuresOf(stepsFor(room.height, read["floor"])[fit.step]!, read["floor"]);
  return read["cards"]().map((card) => {
    const el = read["el"](card);
    // without what a card was given beyond its own: height in the grid, air in a short column
    const [kept, air] = [el.style.blockSize, el.style.getPropertyValue("--lm-lab-air")];
    el.style.blockSize = "";
    el.style.removeProperty("--lm-lab-air");
    const stands = el.getBoundingClientRect().height;
    el.style.blockSize = kept;
    if (air) el.style.setProperty("--lm-lab-air", air);
    return { id: card.id, counted: cardHeight(card, parseFloat(el.style.inlineSize), m, fit.hidden), stands };
  });
}

// what stood there, in px, before what was left went into the cards
let height = 0;
const lay = Reading.prototype["lay"];
Reading.prototype["lay"] = function (...how) {
  height = lay.apply(this, how);
  return height;
};
/** What the canvas left unused: px of its height at the step it stands at, and whether clearly richer steps
 *  than that would have stood there too. */
function left(): { px: number; richer: boolean; air: number; least: boolean } | null {
  if (!drawn) return null;
  const { read, fit, room } = drawn;
  const steps = stepsFor(room.height, read["floor"]);
  const m = measuresOf(steps[fit.step]!, read["floor"]);
  const richer = fit.step - WORTH - 1;
  return { px: Math.round(room.height - height), richer: richer >= 0 && read["fits"](room, steps[richer]!, fit.hidden), air: m.air, least: fit.k === 1 };
}

declare global {
  interface Window {
    labPage: { show: (over: Partial<Show>) => void; now: () => Show; lab: () => Lab; heights: typeof heights; left: typeof left; fit: () => Fit | undefined; route: typeof lumenRoute };
  }
}
window.labPage = {
  show: (over) => {
    show = { ...show, ...over };
    flushSync(() => {
      put(show);
      redraw(show);
    });
  },
  now: () => show,
  lab: () => labOf(show),
  heights,
  left,
  fit: () => drawn?.fit,
  route: lumenRoute,
};
