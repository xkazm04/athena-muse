// The way she talks (src/lumen/talk), by itself: every kind of question in the three rooms it has to fit, by night,
// dusk and day, in English and Arabic, with keys, a pointer and a scripted voice. Nothing here asks a model: loose
// wording is answered by a stand-in after a moment, and the potter is made up. Never built into the app.

import { StrictMode, Suspense, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/main/main.css";
import "../src/lumen/theme/fonts.css";
import { applyLocale, setLocale } from "../src/lumen/locale/t";
import { PALETTE_OF } from "../src/lumen/meeting/lights";
import { quietLive, quietSound } from "../src/lumen/meeting/testing/quiet";
import type { Light } from "../src/lumen/meeting/types";
import { Talk, type Reading, type Turn, type Voice } from "../src/lumen/talk";
import { KINDS, STEPS, turnsBefore } from "../src/lumen/talk/testing/steps";
import "./talk.css";

const ROOMS = ["wide", "half", "slim", "all"] as const;
const LIGHTS = ["night", "dusk", "day"] as const;
const LOCALES = ["en", "ar"] as const;
const asked = new URLSearchParams(location.search);
const one = <T extends string>(name: string, of: readonly T[]): T => of.find((x) => x === asked.get(name)) ?? of[0]!;

const locale = one("locale", LOCALES);
const late = Number(asked.get("late") ?? 0);
setLocale(locale);
applyLocale(locale);
document.documentElement.dataset.lumen = "";

/** She speaks without a sound: every word has its time, and the line has a wave to carry. */
function scripted(): Voice {
  const sound = quietSound(false);
  const live = quietLive(sound, { can: true, speaks: true });
  const wave = new Float32Array(200);
  const frame = () => {
    const now = performance.now() / 90;
    for (let i = 0; i < wave.length; i++) wave[i] = Math.sin(i / 6 + now) * Math.sin(i / 23 - now / 3) * 0.5;
    return { ...sound.frame(), wave: sound.busy ? wave : new Float32Array(200), loud: sound.busy ? 0.6 : 0 };
  };
  return { sound: Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(sound), frame: { value: frame } }) as Voice["sound"], live };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Room({ as, light, kind }: { as: "wide" | "half" | "slim"; light: Light; kind: (typeof KINDS)[number] }) {
  const steps = KINDS.map((k) => STEPS[locale][k]);
  const [turns, setTurns] = useState<readonly Turn[]>(() => turnsBefore(locale, kind));
  const voice = useMemo(() => (asked.has("voice") ? scripted() : null), []);
  const talk = (
    <div className="room" data-room={as}>
      <Suspense fallback={null}>
        <Talk
          turns={turnsBefore(locale, kind)}
          light={light}
          voice={voice}
          next={async (now) => {
            if (late && now.length > KINDS.indexOf(kind)) await wait(late);
            return steps[now.length] ?? null;
          }}
          onTurns={setTurns}
          read={async (text, { step }): Promise<Reading> => {
            await wait(1500);
            return text.includes("?") || !step ? { as: "say", text: locale === "ar" ? "سؤال جيد. سأعود إليه." : "Good question. I come back to it (a stand-in said this)." } : null;
          }}
        />
      </Suspense>
    </div>
  );
  if (as === "wide") return talk;
  return (
    <>
      {as === "half" || !asked.has("bare") ? (
        <div className="page">
          <ol>
            {turns.map((t) => (
              <li key={t.step.id}>{`${t.step.id}: ${JSON.stringify(t.given.value)}`}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {talk}
    </>
  );
}

function Bench() {
  const room = one("room", ROOMS);
  const [light, setLight] = useState<Light>(() => one("light", LIGHTS));
  const kind = one("kind", KINDS);
  const to = (name: string, value: string) => {
    const next = new URLSearchParams(asked);
    next.set(name, value);
    return `?${next}`;
  };
  const links = (name: string, of: readonly string[]) => of.map((x) => <a key={x} href={to(name, x)} style={{ color: asked.get(name) === x ? "var(--lm-mt-you)" : "inherit" }}>{x}</a>);
  return (
    <div className="bench" data-lumen="" data-palette={PALETTE_OF[light]} data-light={light}>
      <nav hidden={asked.has("bare")}>
        {links("room", ROOMS)} | {links("kind", KINDS)} | {links("locale", LOCALES)} | {links("late", ["0", "8000"])} |
        {LIGHTS.map((l) => (
          <button key={l} type="button" onClick={() => setLight(l)}>
            {l}
          </button>
        ))}
      </nav>
      <div className="rooms">
        {room === "all" ? <><Room as="half" light={light} kind={kind} /><Room as="slim" light={light} kind={kind} /></> : <Room as={room} light={light} kind={kind} />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Bench />
  </StrictMode>,
);
