// The front layer: one question at a time, in three blocks. At the top, her words when replies float and
// what the last answer changed in the blueprint (with Show); then the question, why she asks, and the
// answer's own kind; at the foot, her suggestion with its reason, Decide for me, Not sure yet, Details
// and the phase's way out. The greeting and the summary are cards of their own. Details open over the
// stage; B gives the blueprint the whole stage and the pill names the way back.

import { useEffect, useRef, type ReactNode } from "react";
import { typingIn } from "../../ui/keys";
import { useMain } from "../../main/store";
import { comma } from "../locale/format";
import { wordsOf } from "../locale/said";
import { t } from "../locale/t";
import { Icon, Seal, useCutTip } from "../shell/parts";
import { VoiceSlot } from "../shell/Voice";
import { ARABIC } from "./arabic";
import { engineInForce, engineOption, useSetupData } from "./daemon";
import { ApiKeyKind, SignInKind, TestKind, engineSign, inForceName, pickInForce, testFor } from "./engine";
import { ChoiceKind, MatrixKind, SignKind } from "./kinds";
import { Glyph } from "./marks";
import { answer, currentStep, decideOne, goBack, labelOf, stepsOf, useRun } from "./run";
import { ToneAbKind, ToneHearKind, ToneListenKind, ToneStyleKind, ToneVoiceKind, talkLine, toneName } from "./tone";
import { AccountKind, ExamplesKind, LimitsKind, VoiceKind, openTwin, twinLeft, twinLeftWords, twinSign, twinSummary } from "./twin";
import type { KindName, KindProps, PhaseDef, StepDef } from "./types";
import { assumed, setPreview, useWalk, type How, type Json, type SetupPhase } from "./walk";

const KINDS: Record<KindName, (p: KindProps) => ReactNode> = {
  choice: ChoiceKind,
  matrix: MatrixKind,
  signin: SignInKind,
  apikey: ApiKeyKind,
  test: TestKind,
  sign: () => null,
  "tone-ab": ToneAbKind,
  "tone-style": ToneStyleKind,
  "tone-voice": ToneVoiceKind,
  "tone-listen": ToneListenKind,
  "tone-hear": ToneHearKind,
  "tw-account": AccountKind,
  "tw-examples": ExamplesKind,
  "tw-voice": VoiceKind,
  "tw-limits": LimitsKind,
};

export function openLayer(from: string, title: string): void {
  useWalk.setState({ layer: { from, title } });
}

/** After a step the focus is on the next question, so a screen reader says it and Enter has a place to start. */
function useAsked(asked: string) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!typingIn(document.activeElement)) head.current?.focus({ preventScroll: true });
  }, [asked]);
  return head;
}

/** The Blueprint button in the panel's header: B does the same. */
function BlueprintButton() {
  return (
    <button type="button" className="lm-su-bpb" title={t("chip.blueprint.key")} onClick={() => useWalk.setState({ exposed: true })}>
      {Icon.layers}
      <span>{t("chip.blueprint")}</span>
    </button>
  );
}

/** Her words (floating replies stand here) and what the last answer changed, with Show. */
function Top() {
  const landed = useWalk((s) => s.landed);
  return (
    <div className="lm-su-top">
      <VoiceSlot />
      {landed ? (
        <div className="lm-su-landed">
          {Glyph.check}
          <span>
            {t("setup.landed")} <b>{landed.label}</b>
          </span>
          <button
            type="button"
            className="lm-su-show"
            onClick={() => {
              const slot = landed.slot;
              useWalk.setState({ exposed: true });
              setTimeout(() => useWalk.setState({ pulse: { slot, n: (useWalk.getState().pulse?.n ?? 0) + 1 } }), 450);
            }}
          >
            {t("setup.show")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function QuestionCard({ P }: { P: PhaseDef }) {
  const walk = useWalk((s) => s.walk);
  const run = useRun();
  const s = currentStep(P);
  const head = useAsked(`${P.id}.${s?.id ?? ""}`);
  if (!s) return null;
  const list = stepsOf(P);
  const n = list.findIndex((x) => x.id === s.id);
  const a = walk.a[P.id];
  const cur = a[s.id];
  const rec = s.rec;
  const pick = (v: Json, how: How = "you") => void answer(P, s, v, how);
  const preview = (v: Json | undefined) => setPreview(v === undefined ? null : { phase: P.id, id: s.id, v });
  const Kind = KINDS[s.kind];
  const sug = rec !== undefined && s.because ? labelOf(s, rec) : null;
  const more = s.more ?? P.more;
  return (
    <section className="lm-su-card" data-kind={s.kind} data-sent={run.busy ? "" : undefined}>
      <div className="lm-su-cin" key={s.id}>
        <div className="lm-su-ca">
          <Top />
          <header className="lm-su-ch">
            <span className="lm-su-kick">
              <b>{P.label}</b>
              <span>{t("setup.nOf", { n: n + 1, of: list.length })}</span>
              <em>{P.need}</em>
            </span>
            <span className="lm-su-dots" aria-hidden="true">
              {list.map((x, i) => (
                <i key={x.id} data-s={a[x.id] !== undefined && i !== n ? "done" : i === n ? "on" : undefined} />
              ))}
            </span>
            <span className="lm-su-sp" />
            {n > 0 ? (
              <button type="button" className="lm-su-back" title={t("setup.back.title")} onClick={() => goBack(list[n - 1]!)}>
                {t("setup.back")}
              </button>
            ) : null}
            <BlueprintButton />
          </header>
          <h3 ref={head} tabIndex={-1}>
            {s.q}
          </h3>
          {s.why ? <WhyLine why={s.why} /> : null}
        </div>
        <div className="lm-su-body">
          {s.kind === "sign" ? (
            <SignKind
              item={P.id === "engine" ? engineSign() : twinSign()}
              phase={P.id}
              cur={cur}
              show={P.id === "engine" ? 5 : 4}
              already={P.id === "engine" && pickInForce() ? t("setup.engine.sign.inForce") : undefined}
              pick={(v) => pick(v)}
            />
          ) : (
            <Kind s={s} phase={P.id} cur={cur} rec={rec} busy={run.busy} pick={pick} preview={preview} />
          )}
        </div>
        {run.problem ? (
          <p className="lm-su-status" data-s="warn" role="alert">
            {run.problem}
          </p>
        ) : null}
        <div className="lm-su-cc">
          {sug ? (
            <p className="lm-su-sug">
              {t("setup.suggest")} <b>{sug}</b>
              {`. ${s.because}`}
            </p>
          ) : null}
          <footer className="lm-su-cf">
            {s.noDecide ? (
              <span className="lm-su-hint" title={s.noDecide}>
                {s.noDecide}
              </span>
            ) : (
              <button type="button" className="lm-su-mini" title={t("setup.decide.title")} onClick={() => void decideOne(P, s)}>
                {s.decideLabel ?? t("setup.decide")}
              </button>
            )}
            {s.noDecide || s.noUnsure ? null : (
              <button
                type="button"
                className="lm-su-mini"
                title={t("setup.unsure.title")}
                onClick={() => {
                  const v = s.assume ? s.assume() : rec;
                  if (v !== undefined) pick(v, "assumed");
                }}
              >
                {t("setup.unsure")}
              </button>
            )}
            {more ? (
              <button type="button" className="lm-su-mini" data-ghost="" title={t("setup.details.title")} onClick={() => openLayer(s.id, t("setup.details"))}>
                {t("setup.details")}
              </button>
            ) : null}
            <span className="lm-su-sp" />
            {P.skip ? (
              <button type="button" className="lm-su-skip" onClick={() => void P.skip!.run()}>
                {P.skip.label}
              </button>
            ) : null}
          </footer>
          {P.skip?.means ? <p className="lm-su-means">{P.skip.means}</p> : null}
        </div>
      </div>
    </section>
  );
}

/** What Details or a part opens, over the stage. */
export function Layer({ body }: { body: ReactNode }) {
  const layer = useWalk((s) => s.layer);
  if (!layer) return null;
  return (
    <aside className="lm-su-layer" role="dialog" aria-label={layer.title}>
      <header>
        <nav className="lm-su-crumbs">
          <b>{layer.title}</b>
        </nav>
        <button type="button" className="lm-su-x" aria-label={t("pop.close")} title={t("pop.close")} onClick={() => useWalk.setState({ layer: null })}>
          {Icon.x}
        </button>
      </header>
      <div className="lm-su-lbody">{body}</div>
    </aside>
  );
}

/** The way back from the whole blueprint. */
export function Pill({ text }: { text: string }) {
  return (
    <button type="button" className="lm-su-pill" onClick={() => useWalk.setState({ exposed: false })}>
      <span className="lm-su-pi">{Glyph.up}</span>
      <span className="lm-su-pt">{text}</span>
      <kbd>B</kbd>
    </button>
  );
}

// ---------- the greeting ----------

export function Hello({ onBegin, onSkip }: { onBegin: () => void; onSkip: () => void }) {
  const trio: [string, string, string, "engine" | "tone" | "twin"][] = [
    [t("setup.engine"), t("setup.required"), t("setup.hello.engine"), "engine"],
    [t("setup.tone"), t("setup.optional"), t("setup.hello.tone"), "tone"],
    [t("setup.twin"), t("setup.optional"), t("setup.hello.twin"), "twin"],
  ];
  return (
    <section className="lm-su-card" data-hello="">
      <div className="lm-su-cin" data-hello="">
        <div className="lm-su-ca">
          <Top />
          <div className="lm-su-hihead">
            <Seal />
            <span className="lm-su-greet" lang="ar" dir="rtl">
              {ARABIC.greeting}
            </span>
            <div className="lm-su-hi">{t("setup.hello.hi")}</div>
          </div>
          <p className="lm-su-pitch">{t("setup.hello.pitch")}</p>
        </div>
        <ol className="lm-su-trio">
          {trio.map(([title, need, sub, mark], i) => (
            <li key={mark} style={{ ["--lm-su-i" as string]: i }}>
              <span className="lm-su-tn">{i + 1}</span>
              <span className="lm-su-ti">{Glyph[mark]}</span>
              <b>{title}</b>
              <em>{need}</em>
              <small>{sub}</small>
            </li>
          ))}
        </ol>
        <div className="lm-su-cc">
          <p className="lm-su-behind">{t("setup.hello.behind")}</p>
          <div className="lm-su-row">
            <button type="button" className="lm-su-btn" data-primary="" data-enter="" data-big="" onClick={onBegin}>
              {t("setup.hello.begin")}
            </button>
            <span className="lm-su-hint">{t("setup.hello.hint")}</span>
            <span className="lm-su-sp" />
            <button type="button" className="lm-su-skip" onClick={onSkip}>
              {t("setup.skipAll")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- the summary ----------

/** Why she asks, on one line where the window is short (setup.css), whole in its tooltip when cut. */
function WhyLine({ why }: { why: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useCutTip(ref, why);
  return (
    <p ref={ref} className="lm-su-whyl">
      <b>{t("setup.why")}</b>
      {why}
    </p>
  );
}

export function Summary({ onChange, onTwin, onStart, onSkip }: { onChange: (p: SetupPhase) => void; onTwin: () => void; onStart: () => void; onSkip: () => void }) {
  const walk = useWalk((s) => s.walk);
  const view = useMain((s) => s.settings);
  const unread = useMain((s) => s.settingsProblem);
  const ok = !!engineInForce(view);
  const engine = useEngineRow();
  const tone = view?.tone;
  const inForce = engineInForce(view);
  const tested = inForce ? testFor(inForce) : undefined;
  const twinDone = !!walk.done.twin;
  const left = twinLeft(useSetupData((d) => d.twin));
  const done = { ...walk.done, engine: ok, twin: twinDone && left === "nothing" };
  const notSure = assumed(walk);
  const head = useAsked("ready");
  const row = (id: SetupPhase, mark: ReactNode, name: string, need: string, value: string, sub: string, act: ReactNode) => (
    <div key={id} className="lm-su-orow" data-id={id} data-done={done[id] ? "" : undefined}>
      <span className="lm-su-oic">{done[id] ? Glyph.check : mark}</span>
      <span className="lm-su-otx" title={sub ? `${value} · ${sub}` : undefined}>
        <small>{`${name} · ${need}`}</small>
        <b>{value}</b>
        {sub ? <span>{sub}</span> : null}
      </span>
      {act}
    </div>
  );
  return (
    <section className="lm-su-card" data-over="">
      <div className="lm-su-cin" data-over="">
        <div className="lm-su-ca">
          <Top />
          <header className="lm-su-ch">
            <span className="lm-su-kick">
              <b>{t("setup.kicker")}</b>
              <span>{ok ? t("setup.ready.yours") : t("setup.ready.needed")}</span>
            </span>
            <span className="lm-su-sp" />
            <BlueprintButton />
          </header>
          <h3 ref={head} tabIndex={-1}>
            {ok ? (done.twin ? t("setup.ready.all") : t("setup.ready.one")) : t("setup.ready.first")}
          </h3>
        </div>
        <div className="lm-su-orows">
          {row(
            "engine",
            Glyph.engine,
            t("setup.engine"),
            t("setup.required").toLowerCase(),
            engine.value,
            engine.sub,
            <button type="button" className="lm-su-mini" onClick={() => onChange("engine")}>
              {ok ? t("setup.change") : t("setup.setUp")}
            </button>,
          )}
          {row(
            "tone",
            Glyph.tone,
            t("setup.tone"),
            t("setup.optional").toLowerCase(),
            tone?.writing ? toneName(tone.writing) : unread || t("setup.ready.reading"),
            tone?.talking && tone.hearing ? talkLine(tone) : "",
            <button type="button" className="lm-su-mini" onClick={() => onChange("tone")}>
              {walk.done.tone ? t("setup.change") : t("setup.set")}
            </button>,
          )}
          {row(
            "twin",
            Glyph.twin,
            t("setup.twin"),
            t("setup.optional").toLowerCase(),
            twinDone ? twinSummary() : walk.twinSkipped ? t("setup.ready.notNow") : t("setup.ready.notSetTwin"),
            twinDone ? twinLeftWords() : t("setup.ready.twinSub"),
            twinDone ? (
              <>
                <button type="button" className="lm-su-mini" onClick={openTwin}>
                  {left === "nothing" ? t("setup.twin.left.openLive") : t("setup.twin.left.open")}
                </button>
                <button type="button" className="lm-su-mini" onClick={() => onChange("twin")}>
                  {t("setup.change")}
                </button>
              </>
            ) : null,
          )}
        </div>
        <div className="lm-su-cc">
          {(tested && !tested.ok) || notSure.length ? (
            <div className="lm-su-later">
              <b>{t("setup.later.head")}</b>
              {tested && !tested.ok ? <span data-test="">{tested.ran ? t("setup.later.testBad", { why: tested.error ?? "" }) : t("setup.later.testNone")}</span> : null}
              {notSure.length ? <span>{t("setup.later.unsure", { list: notSure.map(([p, id]) => `${t(`setup.${p}` as const)}: ${stepShort(p, id)}`).join(comma()) })}</span> : null}
            </div>
          ) : null}
          <div className="lm-su-row">
            <button type="button" className="lm-su-btn" data-primary="" data-enter="" data-big="" disabled={!ok} onClick={onStart}>
              {t("setup.ready.start")}
            </button>
            {twinDone ? null : (
              <button type="button" className="lm-su-btn" data-big="" disabled={!ok} onClick={onTwin}>
                {Glyph.twin}
                <span>{t("setup.ready.twin")}</span>
              </button>
            )}
            <span className="lm-su-sp" />
            {ok ? null : (
              <button type="button" className="lm-su-skip" onClick={onSkip}>
                {t("setup.skipAll")}
              </button>
            )}
          </div>
          {ok ? null : (
            <p className="lm-su-lockl">
              {Icon.lock}
              {t("setup.ready.locked")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** The engine row, from what the daemon answers: never from the walk. */
function useEngineRow(): { value: string; sub: string } {
  const view = useMain((s) => s.settings);
  const unread = useMain((s) => s.settingsProblem);
  const { spend, spendProblem } = useSetupData();
  if (!view) return { value: unread || t("setup.ready.reading"), sub: "" };
  const id = engineInForce(view);
  if (!id) {
    const chosen = engineOption(view, view.engine);
    const why = view.blocked ?? (chosen?.sign_in === "signed_out" ? wordsOf(chosen, "sign_in_reason") : undefined);
    return { value: t("setup.ready.notSet"), sub: why ?? t("setup.ready.engineNeed") };
  }
  const billing = engineOption(view, id)?.billing;
  const value = inForceName(view);
  if (id === "scripted") return { value, sub: t("setup.ready.simulated") };
  if (billing === "plan") return { value, sub: t("setup.ready.plan") };
  if (billing !== "own_key") return { value, sub: view.model ? t("setup.ready.localModel", { model: view.model }) : t("setup.ready.local") };
  if (!spend) return { value, sub: spendProblem || t("setup.ready.reading") };
  const spent = spend.spent_usd.toFixed(2);
  return { value, sub: spend.month_usd === undefined ? t("setup.ready.capNone", { spent }) : t("setup.ready.cap", { n: spend.month_usd, spent }) };
}

const SHORTS: Record<SetupPhase, Record<string, string>> = { engine: {}, tone: {}, twin: {} };
/** A step's short name for the Revisit later list, registered by the stage from the phases it draws. */
export function rememberShorts(p: SetupPhase, steps: StepDef[]): void {
  for (const s of steps) SHORTS[p][s.id] = s.short;
}
const stepShort = (p: SetupPhase, id: string) => SHORTS[p][id] ?? id;
