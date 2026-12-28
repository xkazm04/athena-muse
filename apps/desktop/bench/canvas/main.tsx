// The lab's canvas by itself: no daemon, no shell. For drawing its looks, comparing them on the same designs and
// measuring them. The four designs were made by simulated people in December 2026 (invented; nobody real said them).
// In the address: `design` (clinic, bakery, train, school, big), `look`, `light` (night, dusk, day), `bare` (no buttons), `at` (x,y,zoom),
// `picked` (ids), `panel` (her question beside it), `signs` (gives some decisions a sign, to see them). Everything else hangs on `window.bench`.

import "../../src/theme/base.css";
import "../../src/lumen/theme/palette";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Lab } from "../../src/lib/contract";
import type { CanvasApi } from "../../src/lumen/canvas/Canvas";
import type { Spot } from "../../src/lumen/canvas/types";
import { LabMap } from "../../src/lumen/lab/map/LabMap";
import type { Look } from "../../src/lumen/lab/map/look";
import { sceneOf } from "../../src/lumen/lab/map/scene";
import { marksOf } from "../../src/lumen/lab/model";
import { big } from "./big";
import { WORDS } from "./words";
import { reachOf } from "../../src/lumen/lab/views/reach";

const designs = import.meta.glob<{ default: Lab }>("./designs/*.json");
/** `big`: 500 decisions, or as many as `n` in the address says. */
const read = async (design: string): Promise<Lab> =>
  design === "big" ? big(await Promise.all(Object.values(designs).map((get) => get().then((m) => m.default))), Number(asked.get("n") ?? 500)) : (await designs[`./designs/${design}.json`]!()).default;
// each look is a file of its own: another one appears here by being there
const looks = import.meta.glob<Record<string, Look>>("../../src/lumen/lab/map/looks/*.tsx");
const nameOf = (path: string) => /([^/]+)\.\w+$/.exec(path)![1]!;
const PALETTE = { night: "lumen", dusk: "dune", day: "pearl" } as const;
type Light = keyof typeof PALETTE;

/** What the map told its owner and the bench does nothing with. */
const heard: unknown[] = [];
const told = (what: string) => (ids: readonly string[]) => void heard.push([what, ids]);

const asked = new URLSearchParams(location.search);
/** `panel`: her question lies over the right side, as in the lab, and the line under the design below. */
const insets = { top: 0, left: 0, bottom: 44, right: asked.has("panel") ? 392 : 0 };
/** `rtl`: the page reads from right to left; `letters=1.3`: at 130 %. */
const [rtl, letters] = [asked.has("rtl"), Number(asked.get("letters") ?? 1)];
if (rtl) document.documentElement.dir = "rtl";

function Bench() {
  const [design, setDesign] = useState(asked.get("design") ?? "clinic");
  const [name, setName] = useState(asked.get("look") ?? nameOf(Object.keys(looks)[0]!));
  const [light, setLight] = useState<Light>((asked.get("light") as Light | null) ?? "night");
  const [picked, setPicked] = useState<readonly string[]>(() => asked.get("picked")?.split(",") ?? []);
  const [places, setPlaces] = useState<ReadonlyMap<string, Spot>>(new Map());
  const [lab, setLab] = useState<Lab | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [fonts, setFonts] = useState(0);
  const api = useRef<CanvasApi | null>(null);
  useEffect(() => void read(design).then((lab) => (setLab(lab), setPlaces(new Map()))), [design]);
  useEffect(() => void looks[Object.keys(looks).find((p) => nameOf(p) === name)!]!().then((m) => setLook(Object.values(m).find((v) => v && typeof v === "object" && "arrange" in v)!)), [name]);
  useEffect(() => {
    const came = () => setFonts((n) => n + 1);
    document.fonts.addEventListener("loadingdone", came);
    return () => document.fonts.removeEventListener("loadingdone", came);
  }, []);
  const reach = useMemo(() => (lab ? reachOf(lab) : null), [lab]);
  const signs = asked.has("signs") && lab ? lab.points.filter((p) => p.state === "kept") : [];
  const marks = useMemo(
    () => (lab ? marksOf(lab, { asking: signs.slice(3, 6).map((p) => p.id), fresh: signs.slice(8, 11).concat(signs.slice(-1)).map((p) => ({ what: "changed" as const, id: p.id, name: p.name })) }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- they come from the design
    [lab],
  );
  const ghosts = useMemo(() => new Map(signs.slice(16, 19).map((p, i) => [p.id, (["new", "changed", "out"] as const)[i]!])), [lab]); // eslint-disable-line react-hooks/exhaustive-deps
  const again = useMemo(() => new Set(signs.slice(12, 15).map((p) => p.id)), [lab]); // eslint-disable-line react-hooks/exhaustive-deps
  const face = useMemo(() => getComputedStyle(document.documentElement).getPropertyValue("--lm-sans") || '"Geist", "Noto Kufi Arabic", system-ui, sans-serif', []);
  useEffect(() => {
    const at = asked.get("at")?.split(",").map(Number);
    if (at && look && lab) requestAnimationFrame(() => api.current?.fly({ x: at[0]!, y: at[1]!, z: at[2]! }, { jump: true }));
  }, [look, lab]);
  Object.assign(window, { bench: { heard, scene: lab && reach ? sceneOf(lab, reach) : null, api: () => api.current, lab, look, places, picked, pick: (id: string | null) => setPicked(id ? [id] : []), design: setDesign, show: setName, light: setLight } });
  const all = Object.keys(looks).map(nameOf);
  return (
    <div data-lumen="" data-palette={PALETTE[light]} style={{ position: "fixed", inset: 0, background: "var(--lm-bg)" }}>
      {lab && reach && marks && look && (
        <LabMap key={`${design}:${look.id}`} lab={lab} reach={reach} marks={marks} again={again} ghosts={ghosts} look={look} insets={insets} flip={rtl} letters={letters} face={face} turn={String(fonts)} label={lab.name} words={WORDS} onAdd={(area, name, at) => {
            const id = `new_${lab.points.length}`;
            setLab({ ...lab, points: [...lab.points, { id, area: area ?? lab.areas[0]!.id, name, text: "", state: "kept", origin: "person", at_rev: lab.rev }] });
            setPlaces((p) => new Map([...p, [id, at]]));
          }} onReword={(id, words) => setLab({ ...lab, points: lab.points.map((p) => (p.id === id ? { ...p, ...words } : p)) })} onOpen={(id) => told("open")([id])} onInto={(ids, area, moved) => {
            setLab({ ...lab, points: lab.points.map((p) => (ids.includes(p.id) ? { ...p, area } : p)) });
            setPlaces((p) => new Map([...p, ...moved]));
          }} onTie={(point, on) => setLab({ ...lab, links: [...lab.links, { point, on, why: "" }] })} onKeep={told("keep")} onIdea={told("idea")} onHolds={told("holds")} onAsk={told("ask")} onOut={(ids) => setLab({ ...lab, points: lab.points.filter((p) => !ids.includes(p.id)) })} picked={picked} onPicked={setPicked} places={places} onPlace={(moved) => setPlaces((p) => new Map([...p, ...moved]))} api={(a) => (api.current = a)} />
      )}
      {!asked.has("bare") && (
        <div data-panel style={{ position: "absolute", insetBlockEnd: 12, insetInlineEnd: 12, display: "flex", gap: 6, padding: 6, borderRadius: 10, background: "var(--lm-pop)", border: "1px solid var(--lm-line2)", font: "500 13px var(--lm-sans)", color: "var(--lm-ink)" }}>
          {[
            [["clinic", "bakery", "train", "school", "big"], design, setDesign] as const,
            [all, name, setName] as const,
            [["night", "dusk", "day"], light, setLight as (v: string) => void] as const,
          ].map(([row, on, set], i) => (
            <span key={i} style={{ display: "flex", gap: 2, paddingInlineEnd: 10 }}>
              {row.map((v) => (
                <button key={v} type="button" onClick={() => set(v)} style={{ padding: "4px 8px", borderRadius: 6, font: "inherit", border: 0, color: "inherit", background: v === on ? "color-mix(in oklab, var(--lm-a1) 28%, transparent)" : "transparent" }}>
                  {v}
                </button>
              ))}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

createRoot(document.querySelector("#root")!).render(<Bench />);
