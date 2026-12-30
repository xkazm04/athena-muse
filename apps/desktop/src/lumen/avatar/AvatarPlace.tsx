// Her page in the app (ADR 0128): who she is on the screen, in which light, and the person's own colour, asked one
// at a time under her line, exactly as the first meeting asks (docs/features/first-meeting.md). Everything is kept the
// moment it is chosen and the whole window wears it at once, so there is nothing to save here and nothing to lose.
// The page fills the window behind the bar; only the dock makes room for what hangs from the line.
//
// One thing follows the other (docs/features/lumen.md, "One after the other"): what the hand touched answers first,
// then she comes, then she speaks, and the light behind the window goes last (theme/palettes.css).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";
import { toHash } from "../../main/route";
import { motionStilled } from "../../ui/look";
import { lineOf, nameOf, readShelf, useStand } from "../athenas/known";
import { WhyNot } from "../athenas/WhyNot";
import { Material } from "../her/Material";
import { useHer } from "../her/store";
import { t, type MessageKey } from "../locale/t";
import { LIGHT_OF, lightAt, PALETTE_OF } from "../meeting/lights";
import { Words } from "../meeting/page/Words";
import { useView } from "../meeting/page/part";
import type { AthenaForm, Light } from "../meeting/types";
import type { RowAt } from "../meeting/seats/hung";
import { createView } from "../meeting/view";
import { choosePref, letGo, useTrying, type Accent } from "../prefs";
import { afterStanding } from "../motion/turns";
import { useWrites } from "../settings/reads";
import type { StageProps } from "../shell/types";
import "../meeting/page/meeting.css";
import "../meeting/page/decks.css";
import { ColourDeck, FormDeck, LightDeck, type LightPick } from "./Decks";
import { createHer, type Her } from "./her";
import { useByClock, useKept } from "./now";
import { STEP, STEPS, stepOf, type AvatarStep } from "./steps";
import { useTried } from "./tried";
import { BRINGS, hueName, ownName } from "./wheel";
import { worn } from "./worn";
import "./page.css";

/** What hangs there goes back into the line before the next comes out of it. */
const ROLLS_UP_MS = 340;
/** The cards have come out of the line by then. */
const CARDS_MS = 700;
/** The question and what hangs under it wait for her, but no longer than this. */
const PATIENCE_MS = 900;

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

/** The person's colour by its name, also one that is only tried on: nothing else of the page is drawn for that. */
function ColourName({ kept, form }: { kept: Accent; form: AthenaForm }) {
  const accent = useTrying((s) => s.accent) ?? kept;
  return <>{t(accent === "own" ? ownName(form) : hueName(accent))}</>;
}

export function AvatarPlace({ step: address }: StageProps) {
  const step = stepOf(address);
  const kept = useKept();
  const byClock = useByClock();
  const { form, accent } = kept;
  /** The one who stands there: `form`, unless she cannot be had right now. */
  const { who, why, waits } = useStand(form);
  const light = LIGHT_OF[kept.palette];
  const root = useRef<HTMLElement>(null);
  const behind = useRef<HTMLDivElement>(null);
  const string = useRef<HTMLDivElement>(null);
  const [view] = useState(() => createView({ light, mode: "talk" }));
  /** The one of the window: she sits here while this page is open. */
  const alive = useHer((s) => s.her);
  const [her, setHer] = useState<Her | null>(null);
  /** She is on her way: whoever stands there stays until she is ready. */
  const [calls, setCalls] = useState<AthenaForm | null>(null);
  /** She stands there, or she was waited for long enough. */
  const [met, setMet] = useState(false);
  /** What she says once she stands there, if it is still she, and still what the page is about. */
  const line = useRef<{ at: AvatarStep; of: AthenaForm; says: string } | null>(null);
  /** The light that is on its way: the last one that was touched counts, not the one the page still stands in. */
  const wants = useRef<LightPick | null>(null);
  /** The same for what is read: the card that was touched and the foot say so at once, however long the light takes. */
  const [coming, setComing] = useState<LightPick | null>(null);
  const picked = coming ?? (byClock ? "clock" : light);
  const want = (pick: LightPick | null) => {
    wants.current = pick;
    setComing(pick);
  };
  const writes = useWrites();
  const calm = motionStilled();
  const lay = useView(view, (v) => v.lay);
  const { shown, hang } = useHung(step, met);
  useTried(root, kept);
  const now = useRef({ who, light, step, met });
  now.current = { who, light, step, met };
  const lineNow = () => {
    const [said, { who, step }] = [line.current, now.current];
    line.current = null;
    return said?.at === step && said.of === who ? said.says : null;
  };

  // she sits down before the page is drawn, and has left when the next page has a seat for her
  useLayoutEffect(() => {
    const made = createHer({ root: root.current!, behind: behind.current!, string: string.current! }, view, { alive, light: now.current.light, calm: motionStilled(), place: STEP[now.current.step].place });
    setHer(made);
    return () => {
      setHer(null);
      made.dispose();
    };
  }, [view, alive]);

  useEffect(() => {
    const enough = setTimeout(() => setMet(true), PATIENCE_MS);
    return () => clearTimeout(enough);
  }, []);

  useEffect(() => {
    if (!her) return;
    const size = () => her.resize();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, [her]);

  // each question has its place, and she asks it once she is there
  useLayoutEffect(() => her?.go(STEP[step].place), [her, step]);
  useLayoutEffect(() => {
    if (met) her?.say(lineNow() ?? t(STEP[step].asks));
  }, [her, step, met]);

  // whoever is kept stands there, also when she was chosen in Settings or in the other window, and also when it was
  // somebody else who had to stand there for her until now
  useEffect(() => {
    if (!her || waits) return;
    // she cannot be drawn here, or is not there yet: what was chosen is worn all the same
    if (!alive) return setCalls(null);
    let mine = true;
    setCalls((was) => was ?? who);
    void her.wear(who).then((came) => {
      if (!mine || came === "late") return;
      setCalls(null);
      if (came === "none") line.current = { at: now.current.step, of: who, says: t(alive.stage.card ? "meet.line.form.no" : "avatar.line.undrawn") };
      if (!now.current.met) return setMet(true);
      const says = lineNow();
      if (says) her.say(says);
    });
    return () => {
      mine = false;
    };
  }, [her, alive, who, waits]);
  useEffect(() => her?.follow(light), [her, light]);
  // the question of her light stands there: she is made ready for the other one, so that whichever is chosen breaks at once
  const chooses = shown === "light" && hang === "down";
  useEffect(() => {
    if (!her || !chooses) return;
    let off = () => {};
    const soon = setTimeout(() => (off = afterStanding(() => her.bothLights(true))), CARDS_MS);
    return () => {
      clearTimeout(soon);
      off();
      her.bothLights(false);
    };
  }, [her, chooses]);
  useEffect(() => {
    wants.current = null;
    setComing(null);
  }, [light, byClock]);

  const chooseForm = (next: AthenaForm) => {
    // a touch on the one who is missed asks for her again
    if (next === form) return why ? void readShelf() : undefined;
    const says = lineOf(next);
    if (next === who) her?.say(says);
    else {
      setCalls(next);
      line.current = { at: step, of: next, says };
    }
    void writes.run("form", () => choosePref("form", next));
  };

  const chooseLight = (pick: LightPick, x: number) => {
    if (pick === (wants.current ?? (byClock ? "clock" : light))) return;
    want(pick);
    const breaks = async (to: Light, put: () => void, says: MessageKey) => {
      // from here on the card says what is kept, also when that is a refusal
      const change = () => {
        put();
        want(null);
      };
      if (!her) return change();
      if (await her.light(to, change, x)) her.say(t(says));
    };
    if (pick === "clock") {
      // the settings say when the clock takes over, and then the light of this hour breaks
      void writes.run("light", async () => {
        const settings = await api.setLook({ light_by: "clock" }).catch((e) => {
          if (wants.current === "clock") want(null);
          throw e;
        });
        // another light was touched meanwhile: it is the one they want
        if (wants.current !== "clock") return;
        const put = () => {
          useMain.getState().putSettings(settings);
          letGo("palette");
        };
        await breaks(lightAt(new Date()), put, "meet.line.l.sun.a");
      });
      return;
    }
    void breaks(pick, () => void writes.run("light", () => choosePref("palette", PALETTE_OF[pick])), "meet.line.l.a");
  };

  const chooseColour = (next: Accent) => {
    if (next === accent) return;
    her?.say(t(next !== "own" ? "avatar.line.colour.a" : who in BRINGS ? "avatar.line.colour.hers" : "avatar.line.colour.own"));
    void writes.run("colour", () => choosePref("accent", next));
  };

  const value: Record<AvatarStep, ReactNode> = {
    form: nameOf(who),
    light: t(`meet.light.${picked}`),
    colour: <ColourName kept={accent} form={who} />,
  };
  const refused = writes.refused[step];
  const wears = worn(kept);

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
      <Material />
      <div ref={string} className="lm-mt-string" aria-hidden="true" />
      <Words view={view} meeting={null} scene={her?.scene ?? null} root={root} />
      {shown === "form" ? <FormDeck her={her} light={light} hang={hang} form={who} calls={calls === who ? null : calls} calm={calm} onChoose={chooseForm} /> : null}
      {shown === "light" ? <LightDeck her={her} hang={hang} picked={picked} onChoose={chooseLight} /> : null}
      {shown === "colour" ? <ColourDeck her={her} hang={hang} accent={accent} form={who} palette={kept.palette} onChoose={chooseColour} /> : null}
      <WhyNot form={form} />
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
