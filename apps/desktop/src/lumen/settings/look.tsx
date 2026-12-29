// Settings · Look and language: the palette Lumen wears (Lumen, Pearl, Dune, or the one of the hour), her form
// (ADR 0109), the person's own colour (ADR 0127), the language (English, and Arabic as a draft that waits for
// a native speaker's review), and, for her window and the classic pages, the theme, the text size and motion
// (ADR 0012, 0082, 0086, 0087). The first four go through prefs.ts's `persistToSettings`, so both windows and
// the next run agree; each is painted at once, and a refusal shows beside its control while the stored choice
// shows again. `#avatar` asks for the first three with her on the stage (lumen/avatar).

import type { CSSProperties } from "react";
import * as api from "../../lib/api";
import type { AthenaForm, Effects, Look, MotionChoice, ThemeChoice, TypeScale } from "../../lib/contract";
import { useMain } from "../../main/store";
import { EFFECTS_CHOICES, MOTION_CHOICES, THEME_CHOICES, TYPE_SCALES, applyLook, motionStilled } from "../../ui/look";
import { readShelf, useEveryone, useStand } from "../athenas/known";
import { WhyNot } from "../athenas/WhyNot";
import { t, type Locale, type MessageKey } from "../locale/t";
import { Hues } from "../avatar/Hues";
import { useByClock, useKept } from "../avatar/now";
import { useMakeSeat } from "../making/seat";
import { LIGHT_OF } from "../meeting/lights";
import { Seats } from "../meeting/Seats";
import { fitting } from "../meeting/seats/row";
import { inOtherLight } from "../motion/light";
import { REPLY_PLACEMENTS, choosePref, letGo, useLocalPrefs, type ReplyPlacement } from "../prefs";
import { PALETTES, PALETTE_INFO, type Palette } from "../theme/palette";
import { Glance, Options, Refused, Section, type Choice } from "./parts";
import { useWrites } from "./reads";
import type { ItemDef } from "./types";

const THEME: Record<ThemeChoice, [MessageKey, MessageKey]> = {
  auto: ["settings.look.theme.auto", "settings.look.theme.auto.hint"],
  dark: ["settings.look.theme.dark", "settings.look.theme.dark.hint"],
  light: ["settings.look.theme.light", "settings.look.theme.light.hint"],
};
const SCALE: Record<TypeScale, [MessageKey, MessageKey]> = {
  standard: ["settings.look.scale.standard", "settings.look.scale.standard.hint"],
  large: ["settings.look.scale.large", "settings.look.scale.large.hint"],
};
const MOTION: Record<MotionChoice, [MessageKey, MessageKey]> = {
  system: ["settings.look.motion.system", "settings.look.motion.system.hint"],
  calm: ["settings.look.motion.calm", "settings.look.motion.calm.hint"],
};
const EFFECTS: Record<Effects, [MessageKey, MessageKey]> = {
  auto: ["settings.look.effects.auto", "settings.look.effects.auto.hint"],
  full: ["settings.look.effects.full", "settings.look.effects.full.hint"],
  light: ["settings.look.effects.light", "settings.look.effects.light.hint"],
};
/** The bar's Replies chip words; the choice is the same local preference the chip sets (prefs.ts). */
const REPLY: Record<ReplyPlacement, [MessageKey, MessageKey]> = {
  float: ["replies.float", "replies.float.sub"],
  header: ["replies.header", "replies.header.sub"],
  corner: ["replies.corner", "replies.corner.sub"],
};
/** Each language named in its own script; Arabic says it is a draft, in the words the bar's Languages group uses (ADR 0089). */
const LANGUAGE: Record<Locale, { name: MessageKey; hint: MessageKey; native: string; lang: string; draft?: MessageKey }> = {
  en: { name: "settings.look.lang.en", hint: "settings.look.lang.en.hint", native: "English", lang: "en" },
  ar: { name: "settings.look.lang.ar", hint: "settings.look.lang.ar.hint", native: "العربية", lang: "ar", draft: "locale.ar.draft" },
};

export function Swatch({ palette }: { palette: Palette }) {
  return (
    <span className="lm-st-sw" data-v={palette} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** What the panel says at L0. It follows the choices by itself, so that they do not draw all of Settings again. */
function LookGlance({ look }: { look: Look }) {
  const prefs = useKept();
  return (
    <Glance
      figure={
        <>
          <Swatch palette={prefs.palette} />
          <b>{t(PALETTE_INFO[prefs.palette].name)}</b>
          <small lang={LANGUAGE[prefs.locale].lang}>{LANGUAGE[prefs.locale].native}</small>
        </>
      }
      line={t("settings.look.line", { replies: t(REPLY[prefs.reply][0]), theme: t(THEME[look.theme][0]), scale: t(SCALE[look.type_scale][0]) })}
    />
  );
}

export function useLookItem(): ItemDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const loadSettings = useMain((s) => s.loadSettings);
  return {
    id: "look",
    title: t("settings.look.title"),
    sub: t("settings.look.sub"),
    question: t("settings.look.question"),
    span: 3,
    state: !view ? (problem ? "error" : "loading") : problem ? "partial" : "ready",
    problem,
    retry: () => void loadSettings(),
    glance: view ? <LookGlance look={view.look} /> : null,
    detail: () => <LookDetail />,
    about: () => <LookAbout />,
  };
}

function LookDetail() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const loadSettings = useMain((s) => s.loadSettings);
  const prefs = useKept();
  const byClock = useByClock();
  const forms = useEveryone();
  const more = useMakeSeat();
  const { who, why } = useStand(prefs.form);
  const writes = useWrites();
  if (!view) return null;
  /** By their clock, or one palette by hand, which then holds. */
  const chooseLight = (value: Palette | "clock") =>
    void writes.run("palette", async () => {
      if (value !== "clock") return inOtherLight(() => choosePref("palette", value));
      const settings = await api.setLook({ light_by: "clock" });
      return inOtherLight(() => {
        putSettings(settings);
        letGo("palette");
      });
    });
  const chooseLocale = (value: Locale) => void writes.run("locale", () => choosePref("locale", value));
  // The look is painted before it is written: the person is looking at the result.
  const setLook = <K extends keyof Look>(key: K, value: Look[K]) => {
    applyLook({ ...view.look, [key]: value });
    void writes.run(
      key,
      async () => {
        putSettings(await api.setLook({ [key]: value }));
      },
      () => void loadSettings(),
    );
  };
  const lights: Choice<Palette | "clock">[] = [
    ...PALETTES.map((p) => ({ value: p, label: t(PALETTE_INFO[p].name), hint: t(PALETTE_INFO[p].sub), mark: <Swatch palette={p} /> })),
    { value: "clock" as const, label: t("settings.look.palette.clock"), hint: t("settings.look.palette.clock.hint"), mark: <Swatch palette={prefs.palette} /> },
  ];
  const { form } = prefs;
  const tryForm = (id: AthenaForm) => {
    // a touch on the one who is missed asks for her again
    if (id === form) return why ? void readShelf() : undefined;
    if (writes.busy !== "form") void writes.run("form", () => choosePref("form", id));
  };
  const languages: Choice<Locale>[] = (Object.keys(LANGUAGE) as Locale[]).map((l) => ({
    value: l,
    label: LANGUAGE[l].native,
    lang: LANGUAGE[l].lang,
    hint: `${t(LANGUAGE[l].name)} · ${t(LANGUAGE[l].hint)}`,
    note: LANGUAGE[l].draft ? t(LANGUAGE[l].draft!) : undefined,
  }));
  return (
    <>
      <Section title={t("settings.look.palette")} hint={t("settings.look.palette.hint")}>
        <Options label={t("settings.look.palette")} value={byClock ? "clock" : prefs.palette} options={lights} cols={2} busy={writes.busy === "palette"} onChoose={chooseLight} />
        <Refused reason={writes.refused.palette} what={t("settings.look.palette")} />
      </Section>
      <Section title={t("settings.look.form")} hint={t("settings.look.form.hint")}>
        <WhyNot form={form} />
        {/* the row of the first meeting: the one who is with you has left her seat */}
        <div className="lm-st-forms" style={{ "--lm-st-forms": fitting(forms.length + more.length) } as CSSProperties}>
          <Seats
            forms={forms}
            light={LIGHT_OF[prefs.palette]}
            chosen={who}
            tried={null}
            calm={motionStilled()}
            label={t("settings.look.form")}
            use={t("settings.look.form.now")}
            more={more}
            onNear={() => undefined}
            onTry={tryForm}
            onHang={() => undefined}
          />
        </div>
        <Refused reason={writes.refused.form} what={t("settings.look.form")} />
        <a className="lm-btn lm-st-hers" href="#avatar">
          {t("settings.look.avatar")}
        </a>
      </Section>
      <Section title={t("settings.look.accent")} hint={t("settings.look.accent.hint")}>
        <Hues accent={prefs.accent} form={prefs.form} label={t("settings.look.accent")} onChoose={(v) => void writes.run("accent", () => choosePref("accent", v))} />
        <Refused reason={writes.refused.accent} what={t("settings.look.accent")} />
      </Section>
      <Section title={t("settings.look.lang")} hint={t("settings.look.lang.hint")}>
        <Options label={t("settings.look.lang")} value={prefs.locale} options={languages} cols={2} busy={writes.busy === "locale"} onChoose={chooseLocale} />
        <Refused reason={writes.refused.locale} what={t("settings.look.lang")} />
      </Section>
      <Section title={t("settings.look.replies")} hint={t("settings.look.replies.hint")}>
        <Options
          label={t("settings.look.replies")}
          value={prefs.reply}
          cols={3}
          options={REPLY_PLACEMENTS.map((v) => ({
            value: v,
            label: t(REPLY[v][0]),
            hint: t(REPLY[v][1]),
            mark: (
              <span className="lm-ri" data-v={v} aria-hidden="true">
                <i />
              </span>
            ),
          }))}
          onChoose={(v) => useLocalPrefs.getState().set("reply", v)}
        />
      </Section>
      <Section title={t("settings.look.theme")} hint={t("settings.look.theme.hint")}>
        <Options
          label={t("settings.look.theme")}
          value={view.look.theme}
          options={THEME_CHOICES.map((v) => ({ value: v, label: t(THEME[v][0]), hint: t(THEME[v][1]) }))}
          cols={3}
          busy={writes.busy === "theme"}
          onChoose={(v) => setLook("theme", v)}
        />
        <Refused reason={writes.refused.theme} what={t("settings.look.theme")} />
      </Section>
      <Section title={t("settings.look.scale")}>
        <Options
          label={t("settings.look.scale")}
          value={view.look.type_scale}
          options={TYPE_SCALES.map((v) => ({ value: v, label: t(SCALE[v][0]), hint: t(SCALE[v][1]) }))}
          cols={2}
          busy={writes.busy === "type_scale"}
          onChoose={(v) => setLook("type_scale", v)}
        />
        <Refused reason={writes.refused.type_scale} what={t("settings.look.scale")} />
      </Section>
      <Section title={t("settings.look.motion")}>
        <Options
          label={t("settings.look.motion")}
          value={view.look.motion}
          options={MOTION_CHOICES.map((v) => ({ value: v, label: t(MOTION[v][0]), hint: t(MOTION[v][1]) }))}
          cols={2}
          busy={writes.busy === "motion"}
          onChoose={(v) => setLook("motion", v)}
        />
        <Refused reason={writes.refused.motion} what={t("settings.look.motion")} />
      </Section>
      <Section title={t("settings.look.effects")} hint={t("settings.look.effects.hint")}>
        <Options
          label={t("settings.look.effects")}
          value={view.look.effects}
          options={EFFECTS_CHOICES.map((v) => ({ value: v, label: t(EFFECTS[v][0]), hint: t(EFFECTS[v][1]) }))}
          cols={3}
          busy={writes.busy === "effects"}
          onChoose={(v) => setLook("effects", v)}
        />
        <Refused reason={writes.refused.effects} what={t("settings.look.effects")} />
      </Section>
    </>
  );
}

function LookAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.look.about.lead")}</p>
      <p>{t("settings.look.about.projects")}</p>
      <p>{t("settings.look.about.both")}</p>
      <p>{t("settings.look.about.arabic")}</p>
    </>
  );
}
