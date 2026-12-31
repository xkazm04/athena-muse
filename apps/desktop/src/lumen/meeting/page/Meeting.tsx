// The first meeting's page (ADR 0113): one line across the window, she above it, the person below it. It makes
// the stage, the sound, the ears and the conversation once, hands them the pointer and the keys, and shows what
// the conversation says there is to show (view.ts). It fills the window: no bar, no dock, nothing else to do.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { standOf } from "../../athenas/known";
import { applyLocale, getLocale, setLocale, t } from "../../locale/t";
import { resolvePrefs, useLocalPrefs } from "../../prefs";
import { firstPicture } from "../../service/first";
import { Notices } from "../../notices/Notices";
import { Waiting } from "../../settings/devices/Waiting";
import { engineInForce } from "../../setup/daemon";
import { WindowControls } from "../../shell/WindowControls";
import "../../theme/palette";
import { DEFAULT_FORM, isForm } from "../forms";
import { keptToGoOn, writeKept } from "../kept";
import { LIGHT_OF, PALETTE_OF } from "../lights";
import { createLive, createSound, spokenText } from "../live";
import { createScene } from "../stage/scene";
import { createMeeting, type Meeting, type Start } from "../talk";
import type { Live, Scene } from "../types";
import { read } from "../understand";
import { createView } from "../view";
import { Corner } from "./Corner";
import { daemon } from "./daemon";
import { cutAhead } from "./engraved";
import { Fore, Hint, PenField, Quiet } from "./Ground";
import { Hanging } from "./Hanging";
import { Labels } from "./Labels";
import { useView } from "./part";
import { createPage, dress } from "./place";
import { Foot, Top } from "./Strips";
import { Words } from "./Words";
import "./meeting.css";
import "./decks.css";

/** What the page is made of, once it stands. */
interface Made {
  meeting: Meeting;
  scene: Scene;
  live: Live;
}

/** What is known when the page opens: the light and the form the person has, the engine that can think, and how
 *  far they got the last time. */
function known(): Start {
  const { settings } = useMain.getState();
  const { local, session } = useLocalPrefs.getState();
  const form: unknown = settings?.look?.form;
  return {
    light: LIGHT_OF[resolvePrefs(settings, local, session).palette],
    form: standOf(isForm(form) ? form : DEFAULT_FORM).who,
    engine: engineInForce(settings),
    kept: keptToGoOn(),
  };
}

function canvasIn(host: HTMLElement): HTMLCanvasElement {
  const canvas = host.ownerDocument.createElement("canvas");
  host.append(canvas);
  return canvas;
}

export function MeetingPage() {
  const root = useRef<HTMLElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const wires = useRef<SVGSVGElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const string = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [first] = useState(() => known().light);
  const [idle] = useState(() => createView({ light: first }));
  const [start, setStart] = useState<Start | null>(null);
  const [made, setMade] = useState<Made | null>(null);

  const locale = useMain((s) => s.settings?.locale?.locale);
  useLayoutEffect(() => {
    if (!locale) return;
    setLocale(locale);
    applyLocale(locale);
  }, [locale]);

  useEffect(() => {
    let here = true;
    // settings that cannot be read do not stop her: she begins with what this window kept
    void useMain
      .getState()
      .loadSettings()
      .catch(() => undefined)
      .then(() => here && setStart(known()));
    return () => {
      here = false;
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!start || !el) return;
    let undo = () => {};
    // React runs an effect twice while the app is developed: she is made once, for the one that stays
    const soon = setTimeout(() => {
      dress(el, start.light);
      const calm = motionStilled();
      const [stage, line] = [canvasIn(behind.current!), canvasIn(string.current!)];
      const sound = createSound();
      const live = createLive(sound);
      const scene = createScene(
        { root: el, stage, line, labels: labels.current!, wires: wires.current! },
        { light: start.light, calm, sound, ears: () => live.now() },
      );
      const meeting = createMeeting(
        {
          scene,
          sound,
          live,
          daemon,
          page: createPage(el, () => field.current),
          read,
          now: () => new Date(),
          calm: motionStilled,
          spoken: () => getLocale() === "en",
          recorded: (id) => spokenText(id, sound.voice),
        },
        start,
        writeKept,
      );
      setMade({ meeting, scene, live });
      meeting.start();
      // the line that waited for her (service/Waking.tsx) goes when this one is drawn
      let drawn = requestAnimationFrame(() => (drawn = requestAnimationFrame(() => firstPicture(true))));
      undo = () => {
        cancelAnimationFrame(drawn);
        firstPicture(false);
        setMade(null);
        meeting.dispose();
        for (const canvas of [stage, line]) canvas.remove();
      };
    }, 0);
    return () => {
      clearTimeout(soon);
      undo();
    };
  }, [start]);

  // the small pictures of the wishes are ready before their cards come down
  useEffect(() => cutAhead(), []);

  const meeting = made?.meeting ?? null;
  useEffect(() => {
    if (!meeting) return;
    const { keys } = meeting;
    const gone = () => keys.gone();
    const size = () => meeting.resize();
    window.addEventListener("keydown", keys.down);
    window.addEventListener("keyup", keys.up);
    window.addEventListener("blur", gone);
    window.addEventListener("resize", size);
    return () => {
      window.removeEventListener("keydown", keys.down);
      window.removeEventListener("keyup", keys.up);
      window.removeEventListener("blur", gone);
      window.removeEventListener("resize", size);
    };
  }, [meeting]);

  const view = meeting?.view ?? idle;
  const mode = useView(view, (v) => v.mode);
  const lay = useView(view, (v) => v.lay);
  const ears = useView(view, (v) => v.ears.at);
  const byKeys = useView(view, (v) => v.keys);
  const blueprint = useView(view, (v) => v.blueprint);

  /** The hand is on something of its own, not on the ground where the line is. */
  const apart = (e: PointerEvent) => (e.target as Element).closest("[data-apart]") !== null;
  const { corner } = lay;
  const heights = {
    "--lm-mt-ly": `${lay.line}px`,
    "--lm-mt-z": lay.z,
    "--lm-mt-lift": `${lay.lift}px`,
    "--lm-mt-drop": `${lay.drop}px`,
    "--lm-mt-cx": `${corner.x}px`,
    "--lm-mt-cy": `${corner.top + corner.high}px`,
    "--lm-mt-ch": `${corner.high}px`,
    "--lm-mt-cw": `${corner.wide}px`,
  } as CSSProperties;

  return (
    <main
      ref={root}
      className="lm-mt"
      aria-label={t("meet.title")}
      data-lumen=""
      // from here on the conversation dresses the page itself (place.ts): a light may break in the middle of it
      data-light={first}
      data-palette={PALETTE_OF[first]}
      data-mode={mode}
      data-ears={ears}
      data-keys={byKeys ? "" : undefined}
      data-blueprint={blueprint ? "" : undefined}
      data-calm={motionStilled() ? "" : undefined}
      style={heights}
      onPointerMove={(e) => meeting?.hands.move(e.clientX, e.clientY, apart(e), e.buttons > 0)}
      onPointerLeave={() => meeting?.hands.leave()}
      onPointerDown={(e) => {
        if (e.button === 0 && !apart(e)) meeting?.hands.down(e.clientX, e.clientY);
      }}
      onPointerUp={() => meeting?.touched()}
    >
      <div ref={behind} className="lm-mt-behind" aria-hidden="true" />
      <Fore view={view} />
      <Labels view={view} meeting={meeting} host={labels} wires={wires} />
      <Corner view={view} meeting={meeting} />
      <div ref={string} className="lm-mt-string" aria-hidden="true" />
      <Words view={view} meeting={meeting} scene={made?.scene ?? null} root={root} />
      <Hanging view={view} meeting={meeting} scene={made?.scene ?? null} calm={motionStilled()} />
      <PenField view={view} meeting={meeting} />
      <Quiet view={view} />
      <Top view={view} meeting={meeting} live={made?.live ?? null} onLeave={() => (meeting ? meeting.leave() : useMain.getState().navigate({ view: "setup", step: "engine" }))} />
      <Foot view={view} meeting={meeting} live={made?.live ?? null} field={field} />
      <Hint view={view} />
      <Waiting />
      <Notices alone />
      <WindowControls />
    </main>
  );
}
