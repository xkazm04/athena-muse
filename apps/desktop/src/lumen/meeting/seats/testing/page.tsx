// The page scripts/athenas/row.mjs opens: the row of her forms, hanging from the line of the meeting. No daemon,
// no sound, no words of hers. In the address: `light`, `count` (so many of the forms), `chosen`, `tried`, `near`,
// `at`, `calm`, `lang`, `own` (whoever is on this computer beside the fourteen stands there too: then `daemon` and `token`
// say where), `more` (so many seats at the end that are nobody's), `line` and `foot` (where the row begins, as a share of the height, and where it ends, in
// px from below), and `stage` (she stands there herself, above the row). `window.rowPage` changes the same
// things in place and says what the row told.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../../../main/main.css";
import { applyLook, DEFAULT_LOOK } from "../../../../ui/look";
import { everyone, nameOf, readShelf } from "../../../athenas/known";
import { applyLocale, dirOf, isLocale, type Locale, setLocale, t } from "../../../locale/t";
import "../../../theme/palette";
import { ALL_FORMS, isForm } from "../../forms";
import { PALETTE_OF } from "../../lights";
import { createScene } from "../../stage/scene";
import type { AthenaForm, Light, Scene, Sound, StageGoals, VoiceNow } from "../../types";
import { Seats } from "../../Seats";
import { type RowAt, sagOf } from "../hung";

/** Where the line is while the forms are chosen, and where she stands (talk/places.ts). */
const LINE = 0.58;
const STANDS: Partial<StageGoals> = { eyeX: 0.5, eyeY: 0.25, zoom: 57.5, cutA: 0.52, cutB: 0.405, show: 1, lid: 0 };
/** The ground of lines as the conversation leaves it (talk/walk.ts): the row has to look right on it. */
const GROUND: Partial<StageGoals> = { field: 1, below: 0.35 };
/** The strip at the foot of the page is this high, in a window of this size. */
const FOOT = 62 * Math.min(1.7, Math.max(0.92, Math.min(innerHeight / 790, innerWidth / 1240)));
/** They stand for the two that lead to a page: what they are called there is not decided here. */
const MORE = ["More Athenas", "Make your own"].map((name, i) => ({ id: String(i), name, mark: i ? "+" : "…", onOpen: () => void told.push(`open ${name}`) }));
/** Seconds from the touch until she is on the stage, when there is no stage to say so. */
const TURNS_S = 1.1;

interface Show {
  light: Light;
  forms: readonly AthenaForm[];
  chosen: AthenaForm | null;
  tried: AthenaForm | null;
  near: AthenaForm | null;
  at: RowAt;
  calm: boolean;
  lang: Locale;
  line: number;
  foot: number;
  stage: boolean;
  more: number;
}

const q = new URLSearchParams(window.location.search);
const formOf = (v: string | null) => (isForm(v) ? v : null);
const number = (name: string, usual: number) => Number(q.get(name) ?? usual);
let show: Show = {
  light: (q.get("light") as Light | null) ?? "night",
  forms: ALL_FORMS.slice(0, number("count", ALL_FORMS.length)),
  chosen: formOf(q.get("chosen")),
  tried: formOf(q.get("tried")),
  near: formOf(q.get("near")),
  at: (q.get("at") as RowAt | null) ?? "down",
  calm: q.has("calm"),
  lang: isLocale(q.get("lang")) ? (q.get("lang") as Locale) : "en",
  line: number("line", LINE),
  foot: number("foot", FOOT),
  stage: q.has("stage"),
  more: number("more", 0),
};

let redraw: (s: Show) => void = () => undefined;
const told: string[] = [];
/** When somebody in the row moved last. After so many ms without it everybody is in her seat. */
let moved = 0;
const STILL_MS = 400;

/** Nobody speaks. */
const QUIET: VoiceNow = { t: null, loud: 0, wave: new Float32Array(200), talking: false, track: null };
const sound = { frame: () => QUIET } as unknown as Sound;

/** The line, and the stage behind it when it is asked for. */
function useScene(s: Show) {
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  useLayoutEffect(() => {
    const part = <T extends Element>(name: string) => root.current!.querySelector<T>(`[data-of="${name}"]`)!;
    const made = createScene(
      { root: root.current!, stage: part("stage"), line: part("line"), twin: part("twin"), labels: part("labels"), wires: part("wires") },
      { light: show.light, calm: show.calm, sound, ears: () => ({ on: false, level: 0, wave: null }) },
    );
    scene.current = made;
    window.rowPage.scene = made;
    made.stage.jump({ ...GROUND, lineY: show.line });
    if (show.stage && show.chosen) {
      made.stage.jump({ ...STANDS, fan: 1, ringR: 1, ringA: 1, ringW: 2, crest: 1 });
      made.stage.all(true, true);
      const { chosen } = show;
      void made.stage.have(chosen).then(() => made.stage.wear(chosen));
    }
    return () => made.dispose();
  }, []);
  useEffect(() => scene.current?.stage.setLight(s.light, true), [s.light]);
  useEffect(() => scene.current?.line.goto(Math.round(s.line * innerHeight - 0.5) + 0.5, true), [s.line]);
  return { root, scene };
}

function Page() {
  const [s, set] = useState(show);
  redraw = set;
  const { root, scene } = useScene(s);
  const hung = useRef(new Set<AthenaForm>());
  const change = window.rowPage.set;

  /** As the conversation does it: she is called, and when she is ready the two change places. */
  const call = async (form: AthenaForm) => {
    told.push(`try ${form}`);
    if (form === show.chosen) return;
    change({ tried: form });
    const { stage } = scene.current!;
    if (show.stage) await stage.have(form);
    else await new Promise((done) => setTimeout(done, TURNS_S * 1000));
    if (show.tried !== form) return;
    if (show.stage) stage.wear(form);
    change({ chosen: form, tried: null });
  };

  const layer = { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", pointerEvents: "none" } as const;
  return (
    <div ref={root} data-lumen data-palette={PALETTE_OF[s.light]} data-light={s.light} dir={dirOf(s.lang)} style={{ position: "fixed", inset: 0, overflow: "hidden" }}>
      <canvas data-of="stage" style={layer} />
      <canvas data-of="twin" style={layer} />
      <svg data-of="wires" style={layer} />
      <div data-of="labels" style={layer} />
      <canvas data-of="line" style={layer} />
      <div style={{ position: "absolute", insetInline: 0, insetBlockStart: `${s.line * 100}%`, insetBlockEnd: s.foot }}>
        <Seats
          forms={s.forms.map((id) => ({ id, name: nameOf(id) }))}
          light={s.light}
          chosen={s.chosen}
          tried={s.tried}
          near={s.near}
          at={s.at}
          calm={s.calm}
          label={t("meet.form.group")}
          use={t("meet.form.use")}
          more={MORE.slice(0, s.more)}
          onNear={(form) => void told.push(`near ${form}`)}
          onTry={(form) => void call(form)}
          onHang={(all) => {
            if (all.length) moved = performance.now();
            const line = scene.current?.line;
            for (const id of hung.current) if (!all.some((o) => o.id === id)) line?.bump(id, 0, 1, 0);
            for (const o of all) line?.bump(o.id, o.x, o.w * 0.7, sagOf(o.near));
            hung.current = new Set(all.map((o) => o.id));
          }}
        />
      </div>
    </div>
  );
}

declare global {
  interface Window {
    rowPage: { set(patch: Partial<Show>): void; told: readonly string[]; all: readonly AthenaForm[]; scene: Scene | null; still(): boolean };
  }
}
window.rowPage = {
  set(patch) {
    show = { ...show, ...patch };
    if (patch.lang) speak(patch.lang);
    flushSync(() => redraw(show));
  },
  told,
  all: ALL_FORMS,
  scene: null,
  still() {
    const { scene } = window.rowPage;
    const stands = !show.stage || !show.chosen || (scene?.stage.awake ?? 0) > 0.95;
    return stands && moved > 0 && performance.now() - moved > STILL_MS;
  },
};

function speak(lang: Locale) {
  setLocale(lang);
  applyLocale(lang);
}

applyLook(DEFAULT_LOOK);
speak(show.lang);
const begin = () => createRoot(document.getElementById("root")!).render(<Page />);
if (q.has("own"))
  void readShelf().then(() => {
    show = { ...show, forms: everyone().slice(0, number("count", 30)) };
    begin();
  });
else begin();
