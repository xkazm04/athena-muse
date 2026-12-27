// Her page in the app (ADR 0116): who she is on the screen, in which light, and the person's own colour, asked one
// at a time under her line, exactly as the first meeting asks (docs/features/first-meeting.md). Everything is kept the
// moment it is chosen and the whole window wears it at once, so there is nothing to save here and nothing to lose.
// The page fills the window behind the bar; only the dock makes room for what hangs from the line.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";
import { toHash } from "../../main/route";
import { motionStilled } from "../../ui/look";
import { t } from "../locale/t";
import { FORMS } from "../meeting/forms";
import { LIGHT_OF, lightAt, PALETTE_OF } from "../meeting/lights";
import { Words } from "../meeting/page/Words";
import { useView } from "../meeting/page/part";
import type { AthenaForm } from "../meeting/types";
import type { RowAt } from "../meeting/seats/hung";
import { createView } from "../meeting/view";
import { choosePref, letGo, tryOn, type Accent } from "../prefs";
import { useWrites } from "../settings/reads";
import type { StageProps } from "../shell/types";
import "../meeting/page/meeting.css";
import "../meeting/page/decks.css";
import { ColourDeck, FormDeck, LightDeck, type LightPick } from "./Decks";
import { createHer, type Her } from "./her";
import { useNow } from "./now";
import { STEP, STEPS, stepOf, type AvatarStep } from "./steps";
import { hueName } from "./wheel";
import { worn } from "./worn";
import "./page.css";

/** What hangs there goes back into the line before the next comes out of it. */
const ROLLS_UP_MS = 340;

/** The question whose cards hang there, and how far they are. */
function useHung(step: AvatarStep, ready: boolean): { shown: AvatarStep; hang: RowAt } {
  const [now, setNow] = useState<{ shown: AvatarStep; hang: RowAt }>({ shown: step, hang: "up" });
  useEffect(() => {
    if (!ready) return;
    if (now.shown !== step) {
      setNow((n) => ({ ...n, hang: "gone" }));
      const next = setTimeout(() => setNow({ shown: step, hang: "up" }), motionStilled() ? 0 : ROLLS_UP_MS);
      return () => clearTimeout(next);
    }
    // it is drawn rolled up first, so that it unrolls
    const frame = requestAnimationFrame(() => setNow({ shown: step, hang: "down" }));
    return () => cancelAnimationFrame(frame);
  }, [step, now.shown, ready]);
  return now;
}

export function AvatarPlace({ step: address }: StageProps) {
  const step = stepOf(address);
  const { kept, seen, byClock } = useNow();
  const { form, accent } = kept;
  const light = LIGHT_OF[kept.palette];
  const root = useRef<HTMLElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const string = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const wires = useRef<SVGSVGElement>(null);
  const [view] = useState(() => createView({ light, mode: "talk" }));
  const [her, setHer] = useState<Her | null>(null);
  /** She is on her way: whoever stands there stays until she is ready. */
  const [calls, setCalls] = useState<AthenaForm | null>(null);
  const writes = useWrites();
  const calm = motionStilled();
  const lay = useView(view, (v) => v.lay);
  const { shown, hang } = useHung(step, her !== null);
  const now = useRef({ form, light, step });
  now.current = { form, light, step };

  useEffect(() => {
    let made: Her | null = null;
    // React runs an effect twice while the app is developed: she is made once, for the one that stays
    const soon = setTimeout(() => {
      made = createHer({ root: root.current!, behind: behind.current!, string: string.current!, labels: labels.current!, wires: wires.current! }, view, { light: now.current.light, calm: motionStilled() });
      setHer(made);
    }, 0);
    return () => {
      clearTimeout(soon);
      setHer(null);
      made?.dispose();
      tryOn({});
    };
  }, [view]);

  useEffect(() => {
    if (!her) return;
    const size = () => her.resize();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, [her]);

  // each question has its place, and she asks it
  useLayoutEffect(() => {
    if (!her) return;
    her.go(STEP[step].place);
    her.say(t(STEP[step].asks));
  }, [her, step]);

  // whoever is kept stands there, also when she was chosen in Settings or in the other window
  useEffect(() => {
    if (!her) return;
    let mine = true;
    setCalls((was) => was ?? form);
    void her.wear(form).then((came) => {
      if (!mine || came === "late") return;
      setCalls(null);
      if (came === "none") her.say(t("meet.line.form.no"));
    });
    return () => {
      mine = false;
    };
  }, [her, form]);
  useEffect(() => her?.follow(light), [her, light]);

  const chooseForm = (next: AthenaForm) => {
    if (next === form) return;
    setCalls(next);
    her?.say(t(`meet.line.form.${next}`));
    void writes.run("form", () => choosePref("form", next));
  };

  const chooseLight = (pick: LightPick, x: number) => {
    if (pick === (byClock ? "clock" : light)) return;
    if (pick === "clock") {
      // the settings say when the clock takes over, and then the light of this hour breaks
      void writes.run("light", async () => {
        const settings = await api.setLook({ light_by: "clock" });
        her?.say(t("meet.line.l.sun.a"));
        const put = () => {
          useMain.getState().putSettings(settings);
          letGo("palette");
        };
        await (her ? her.light(lightAt(new Date()), put, x) : put());
      });
      return;
    }
    her?.say(t("meet.line.l.a"));
    const put = () => void writes.run("light", () => choosePref("palette", PALETTE_OF[pick]));
    void (her ? her.light(pick, put, x) : put());
  };

  const chooseColour = (next: Accent) => {
    if (next === accent) return;
    her?.say(t(next === "own" ? "avatar.line.colour.own" : "avatar.line.colour.a"));
    void writes.run("colour", () => choosePref("accent", next));
  };

  const value: Record<AvatarStep, string> = {
    form: t(FORMS[form].name),
    light: t(byClock ? "meet.light.clock" : `meet.light.${light}`),
    colour: seen.accent === "own" ? t("avatar.hue.own") : t(hueName(seen.accent)),
  };
  const refused = writes.refused[step];
  const wears = worn(seen);

  return (
    <section
      ref={root}
      className="lm-mt lm-av"
      aria-label={t("avatar.title")}
      data-lumen=""
      {...wears}
      data-light={light}
      data-step={step}
      data-calm={calm ? "" : undefined}
      style={{ ...wears.style, "--lm-mt-ly": `${lay.line}px`, "--lm-mt-z": lay.z } as CSSProperties}
    >
      <div className="lm-aurora" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div ref={behind} className="lm-mt-behind" aria-hidden="true" />
      {/* the scene draws wires to labels; this page has none */}
      <div hidden>
        <svg ref={wires} />
        <div ref={labels} />
      </div>
      <div ref={string} className="lm-mt-string" aria-hidden="true" />
      <Words view={view} meeting={null} scene={her?.scene ?? null} root={root} />
      {shown === "form" ? <FormDeck her={her} light={light} hang={hang} form={form} calls={calls === form ? null : calls} calm={calm} onChoose={chooseForm} /> : null}
      {shown === "light" ? <LightDeck hang={hang} picked={byClock ? "clock" : light} onChoose={chooseLight} /> : null}
      {shown === "colour" ? <ColourDeck her={her} hang={hang} accent={accent} palette={kept.palette} onChoose={chooseColour} /> : null}
      {refused ? (
        <p className="lm-av-refused" role="alert">
          {t("settings.refused.what", { what: t(STEP[step].name), reason: refused })}
        </p>
      ) : null}
      <footer className="lm-av-foot">
        <nav aria-label={t("avatar.steps")}>
          {STEPS.map((s) => (
            <a key={s} href={toHash({ view: "avatar", step: s })} aria-current={s === step ? "step" : undefined}>
              <span>{t(STEP[s].name)}</span>
              <b>{value[s]}</b>
            </a>
          ))}
        </nav>
        <a className="lm-av-done" href="#home">
          {t("avatar.done")}
        </a>
      </footer>
    </section>
  );
}
