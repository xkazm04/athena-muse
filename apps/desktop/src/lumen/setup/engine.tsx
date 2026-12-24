// Setup · Engine (required). Which account Athena thinks with: Anthropic or OpenAI, on a plan the person
// signs in to (Claude Code, Codex) or a key they pay per use (the Claude API, OpenAI's API). A cell the
// daemon says is planned shows its reason and cannot be picked. A plan signs in through its own program;
// a key goes to this computer's key vault at once; a key asks for a monthly cap over every project. The
// test call sends exactly what the record shows. One signature chooses the engine and stores the cap.

import { useEffect, useState } from "react";
import { markSkipped } from "../../main/firstRun";
import * as api from "../../lib/api";
import type { CandidateProbe, EngineId, KeyProvider, KeySource, SettingsView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { wordsOf } from "../locale/said";
import { t } from "../locale/t";

/** An engine option's reason in the reader's words, when there is an option. */
const wordsOfOption = (o: { reason?: string } | null | undefined): string | undefined => (o ? wordsOf(o, "reason") : undefined);
import type { SignItem } from "../shell/types";
import {
  accessOf,
  CELL_ENGINE,
  cellClosed,
  cellOf,
  cellOfEngine,
  engineInForce,
  engineOption,
  providerOf,
  putView,
  reasonOf,
  useSetupData,
  type Cell,
  type Provider,
} from "./daemon";
import { Brand, Glyph } from "./marks";
import { answer, currentStep, decideRest, lm, sleep, speak, useRun } from "./run";
import { line } from "../voice/lines";
import { Icon } from "../shell/parts";
import { engineName } from "../settings/engine";
import { costWords, Sent } from "../settings/sent";
import type { KindProps, LinkDef, Opt, PartDef, PhaseDef, StepDef } from "./types";
import { has, isPv, stateOf, useWalk, val, type Json, type Walk } from "./walk";

export const CAPS = [5, 10, 20, 50] as const;
export const CAP_SUGGESTED = 10;

const E = () => useWalk.getState().walk.a.engine;
const X = () => useWalk.getState().walk.x;
/** The account chosen (or previewed). */
export const cellNow = (preview = true): Cell | null => cellOf(preview ? val("engine", "account") : E().account);
export const engineNow = (): EngineId | null => {
  const c = cellOf(E().account);
  return c ? CELL_ENGINE[c] : null;
};
const isKey = () => {
  const c = cellOf(E().account);
  return !!c && accessOf(c) === "key";
};

const PROVIDER_LABEL: Record<Provider, () => string> = {
  anthropic: () => t("setup.engine.anthropic"),
  openai: () => t("setup.engine.openai"),
};
const CELL_LABEL: Record<Cell, () => string> = {
  "anthropic:plan": () => t("setup.engine.cell.claudePlan"),
  "anthropic:key": () => t("setup.engine.cell.anthropicKey"),
  "openai:plan": () => t("setup.engine.cell.chatgptPlan"),
  "openai:key": () => t("setup.engine.cell.openaiKey"),
  local: () => t("setup.engine.cell.local"),
};
const PROGRAM: Partial<Record<EngineId, string>> = { claude_code: "Claude Code", codex: "Codex" };
export const cellLabel = (c: Cell | null) => (c ? CELL_LABEL[c]() : "");

/** The engine in force by the name the setup gives it; "" when none is. */
export function inForceName(view: SettingsView | null = useMain.getState().settings): string {
  const id = engineInForce(view);
  if (!id) return "";
  const c = cellOfEngine(id);
  return c ? cellLabel(c) : engineName(id);
}

/** Whether the account picked in the walk is the engine already in force: nothing there is left to sign. */
export function pickInForce(): boolean {
  const c = cellOf(E().account);
  return !!c && engineInForce(useMain.getState().settings) === CELL_ENGINE[c];
}

/** Writes what is in force over the walk's answers, so a setup opened again starts from it. With nothing in
 *  force the walk keeps its picks: they are how far the person got. */
export function engineFromDaemon(w: Walk): void {
  const id = engineInForce(useMain.getState().settings);
  if (!id) return;
  const spend = useSetupData.getState().spend;
  const c = cellOfEngine(id);
  const a = w.a.engine;
  if (a.account !== (c ?? undefined)) {
    for (const k of Object.keys(a)) delete a[k];
    w.how.engine = {};
    delete w.signed.engine;
  }
  if (!c) return;
  a.account = c;
  if (!testFor(id)) delete a.test;
  a.store = w.signed.engine ?? "in force";
  if (accessOf(c) === "plan") a.signin = "signed";
  else if (accessOf(c) === "key") {
    a.key ??= "kept";
    if (spend?.month_usd !== undefined) a.cap = spend.month_usd;
    else delete a.cap;
  }
}

/** The model on this computer can be run now: Settings would offer it and its server listed a model. */
function localRuns(view: SettingsView | null): boolean {
  const { localModels } = useSetupData.getState();
  return engineOption(view, "local")?.readiness === "ready" && localModels?.source === "provider" && localModels.models.length > 0;
}

/** The account to suggest, among those ready here: a plan, then a key already kept, then the model on this
 *  computer. Undefined when none is ready. */
export function suggested(view: SettingsView | null = useMain.getState().settings): Cell | undefined {
  const ready = (c: Cell) => {
    const o = engineOption(view, CELL_ENGINE[c]);
    return o?.readiness === "ready" && o.sign_in !== "signed_out";
  };
  const order: Cell[] = ["anthropic:plan", "openai:plan", "anthropic:key", "openai:key"];
  return order.find(ready) ?? (localRuns(view) ? "local" : undefined);
}

/** The model the engine on this computer runs, as far as it is known. */
function localModel(): string {
  const view = useMain.getState().settings;
  const named = view?.engine === "local" && view.choice !== "local" ? view.model : willRun("local", view);
  return named || (useSetupData.getState().localModels?.models.find((m) => m.default)?.id ?? "");
}

function keySourceWords(src: KeySource | undefined): string {
  switch (src) {
    case "sealed":
      return t("setup.engine.key.sealed");
    case "env":
      return t("setup.engine.key.env");
    case "file":
      return t("setup.engine.key.file");
    case "memory":
      return t("setup.engine.key.memory");
    case "locked":
      return t("setup.engine.key.locked");
    default:
      return t("setup.engine.key.absent");
  }
}

const hasKey = (src: KeySource | undefined) => src === "sealed" || src === "env" || src === "file" || src === "memory";

// ---------- kinds ----------

/** A command the daemon's reason names, to be copied into a terminal. */
function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | "">("");
  return (
    <div className="lm-su-cmd">
      <code dir="ltr">{text}</code>
      <button
        type="button"
        className="lm-su-mini"
        aria-label={t("setup.engine.signin.copyOf", { command: text })}
        onClick={() =>
          void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
            () => setCopied("yes"),
            () => setCopied("no"),
          )
        }
      >
        {copied === "yes" ? t("setup.engine.signin.copied") : copied === "no" ? t("setup.engine.signin.copyFailed") : t("setup.engine.signin.copy")}
      </button>
    </div>
  );
}

export function SignInKind({ pick }: KindProps) {
  const view = useMain((s) => s.settings);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState("");
  const c = cellNow(false);
  if (!c || c === "local") return null;
  const id = CELL_ENGINE[c];
  const o = engineOption(view, id);
  const program = PROGRAM[id] ?? id;
  const ready = o?.readiness === "ready";
  const state = !o ? "unknown" : o.readiness !== "ready" ? "closed" : o.sign_in === "signed_out" ? "out" : o.sign_in === "signed_in" ? "in" : "unread";
  const why = o && (state === "out" || state === "unread") ? wordsOf(o, "sign_in_reason") : undefined;
  const commands = why ? [...(o!.sign_in_reason ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1]!) : [];
  /** A preview asks the program now, whatever was kept, and the daemon keeps its answer. */
  const check = async () => {
    setChecking(true);
    setFailed("");
    try {
      await api.probeCandidate(id, { preview: true });
    } catch (e) {
      setFailed(reasonOf(e, t("setup.problem.unknown")));
    }
    await useMain.getState().loadSettings();
    setChecking(false);
  };
  const said = checking
    ? t("setup.engine.signin.checking")
    : state === "in"
      ? t("setup.engine.signin.in", { program })
      : state === "unread"
        ? (why ?? t("setup.engine.signin.unread", { program }))
        : state === "out"
          ? (why ?? t("setup.engine.signin.out", { program }))
          : state === "closed"
            ? ((o && wordsOf(o, "reason")) ?? t("setup.engine.signin.closed", { program }))
            : t("setup.engine.signin.unknown");
  return (
    <div className="lm-su-signin">
      <div className="lm-su-frame">
        <span className="lm-su-dotrow" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <Brand id={providerOf(c)} />
        <span>{t("setup.engine.signin.frame", { program })}</span>
        <span className="lm-su-lk">{Icon.lock}</span>
      </div>
      {/* signed out, the program's own line and its command say how */}
      {commands.length && !checking ? null : <p>{t("setup.engine.signin.how", { program, provider: PROVIDER_LABEL[providerOf(c)]() })}</p>}
      <p className="lm-su-status" data-s={!checking && state === "in" ? "ok" : !checking && (state === "closed" || state === "out") ? "warn" : undefined} role="status">
        {said}
      </p>
      {commands.map((x) => (
        <Command key={x} text={x} />
      ))}
      {failed ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {failed}
        </p>
      ) : null}
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter={ready && state !== "out" ? "" : undefined} disabled={!ready || state === "out"} onClick={() => pick("signed")}>
          {Glyph.key}
          <span>{t("setup.engine.signin.go", { program })}</span>
        </button>
        <button type="button" className="lm-su-mini" onClick={() => void check()} disabled={checking}>
          {checking ? t("setup.engine.signin.checking") : t("setup.engine.signin.check")}
        </button>
      </div>
    </div>
  );
}

export function ApiKeyKind({ pick }: KindProps) {
  const view = useMain((s) => s.settings);
  const [key, setKey] = useState("");
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const c = cellNow(false);
  if (!c || c === "local") return null;
  const provider = providerOf(c) as KeyProvider;
  const src = view?.keys?.[provider];
  const save = async () => {
    const v = key.trim();
    if (!v) return;
    setBusy(true);
    setProblem("");
    try {
      await api.saveKey(v, provider);
      setKey("");
      useWalk.getState().set((w) => {
        w.x[`engine.key.${provider}`] = Number(w.x[`engine.key.${provider}`] ?? 0) + 1;
        delete w.a.engine.test;
      });
      await useMain.getState().loadSettings();
      pick("saved");
    } catch (e) {
      setProblem(reasonOf(e, t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  if (hasKey(src) && !replace)
    return (
      <div className="lm-su-apikey">
        <p>{keySourceWords(src)}</p>
        <div className="lm-su-row">
          <button type="button" className="lm-su-btn" data-primary="" data-enter="" onClick={() => pick("kept")}>
            {Glyph.vault}
            <span>{t("setup.engine.key.keep")}</span>
          </button>
          {src !== "env" ? (
            <button type="button" className="lm-su-mini" onClick={() => setReplace(true)}>
              {t("setup.engine.key.replace")}
            </button>
          ) : null}
        </div>
      </div>
    );
  return (
    <div className="lm-su-apikey">
      <label>
        <span className="lm-su-kl">
          <Brand id={provider === "openai" ? "openai" : "anthropic"} />
          {t("setup.engine.key.label", { provider: PROVIDER_LABEL[providerOf(c)]() })}
        </span>
        <input
          className="lm-su-input"
          type="password"
          value={key}
          autoComplete="off"
          spellCheck={false}
          placeholder={provider === "anthropic" ? t("setup.engine.key.placeholder.anthropic") : t("setup.engine.key.placeholder.openai")}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
      </label>
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" disabled={busy || !key.trim()} onClick={() => void save()}>
          {Glyph.vault}
          <span>{busy ? t("setup.engine.key.saving") : t("setup.engine.key.save")}</span>
        </button>
      </div>
      {problem ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {problem}
        </p>
      ) : null}
      <p className="lm-su-note">{t("setup.engine.key.note")}</p>
    </div>
  );
}

/** The model the engine will run once signed: the one kept for it in Settings, "" for its default. On this
 *  computer a default the server does not have gives way to the first it lists. */
function willRun(id: EngineId, view: SettingsView | null = useMain.getState().settings): string {
  if (view?.choice === id) return view.choice_model ?? "";
  if (id !== "local") return "";
  const models = useSetupData.getState().localModels?.models ?? [];
  return models.some((m) => m.default) ? "" : (models[0]?.id ?? "");
}
const KEY_PROVIDER: Partial<Record<EngineId, KeyProvider>> = { claude_api: "anthropic", openai_api: "openai", muse: "meta" };

/** What a test or a held switch was for: the engine, its account, its key and its model. A change to any of
 *  them leaves what was kept behind. */
export function testOf(id: EngineId): string {
  const view = useMain.getState().settings;
  const provider = KEY_PROVIDER[id];
  const key = provider ? `${view?.keys?.[provider] ?? ""}#${Number(X()[`engine.key.${provider}`] ?? 0)}` : "";
  return JSON.stringify([id, willRun(id, view), key]);
}

export interface TestRecord {
  of: string;
  /** A call was made; false when it was left unrun. */
  ran: boolean;
  ok: boolean;
  error?: string;
  /** The daemon's answer: what it sent and the reply. */
  probe?: CandidateProbe;
}

export function testFor(id: EngineId): TestRecord | undefined {
  const kept = X()["engine.test"] as unknown as TestRecord | undefined;
  return kept?.of === testOf(id) ? kept : undefined;
}

export function keepTest(record: TestRecord | null): void {
  useWalk.getState().set((w) => {
    if (record) w.x["engine.test"] = record as unknown as Json;
    else delete w.x["engine.test"];
  });
}

function heldWhy(id: EngineId): string | undefined {
  const held = X()["engine.held"] as { of: string; why: string } | undefined;
  return held?.of === testOf(id) ? held.why : undefined;
}

type Call = { s: "asking" } | { s: "shown"; probe: CandidateProbe } | { s: "sending"; probe: CandidateProbe } | { s: "refused"; why: string };

export function TestKind({ pick }: KindProps) {
  const view = useMain((s) => s.settings);
  useWalk((s) => s.walk.x["engine.test"]);
  const id = engineNow();
  const of = id ? testOf(id) : "";
  const done = id ? testFor(id) : undefined;
  const [st, setSt] = useState<Call>({ s: "asking" });
  const body = id && willRun(id) ? { model: willRun(id) } : {};

  /** The daemon's own preview: nothing is sent. */
  const preview = async () => {
    if (!id) return;
    setSt({ s: "asking" });
    try {
      setSt({ s: "shown", probe: await api.probeCandidate(id, { ...body, preview: true }) });
    } catch (e) {
      setSt({ s: "refused", why: reasonOf(e, t("setup.problem.unknown")) });
    }
  };
  useEffect(() => {
    if (!done) void preview();
    // what it would send changes with what it is for
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, !done]);

  const send = async (shown: CandidateProbe) => {
    if (!id) return;
    setSt({ s: "sending", probe: shown });
    void speak(line("setup.engine.test.saying"));
    useWalk.setState({ pulse: { slot: "test", n: (useWalk.getState().pulse?.n ?? 0) + 1 } });
    try {
      const probe = await api.probeCandidate(id, body);
      keepTest({ of, ran: true, ok: probe.ok, probe, ...(probe.error ? { error: probe.error } : {}) });
    } catch (e) {
      keepTest({ of, ran: true, ok: false, error: reasonOf(e, t("setup.problem.unknown")) });
    }
  };

  const option = id ? engineOption(view, id) : null;
  const shown = st.s === "shown" || st.s === "sending" ? st.probe : null;
  const goOn = (words: string, primary: boolean) => (
    <button
      type="button"
      className={primary ? "lm-su-btn" : "lm-su-mini"}
      data-primary={primary ? "" : undefined}
      data-enter={primary ? "" : undefined}
      onClick={() => {
        if (id && !done) keepTest({ of, ran: false, ok: false, ...(shown?.error ? { error: shown.error } : {}) });
        pick(done?.ok ? "ok" : "failed");
      }}
    >
      {primary ? Glyph.check : null}
      <span>{words}</span>
    </button>
  );
  const again = (words: string) => (
    <button
      type="button"
      className="lm-su-mini"
      onClick={() => {
        keepTest(null);
        void preview();
      }}
    >
      {words}
    </button>
  );
  return (
    <div className="lm-su-test">
      {done ? (
        <>
          <div className="lm-su-row">
            {goOn(done.ok ? t("setup.engine.test.right") : t("setup.engine.test.goOn"), true)}
            {again(t("setup.engine.test.again"))}
          </div>
          {done.probe ? <Sent probe={done.probe} after /> : <p className="lm-su-status" data-s="warn" role="alert">{done.error}</p>}
        </>
      ) : st.s === "refused" ? (
        <>
          <p className="lm-su-status" data-s="warn" role="alert">
            {st.why}
          </p>
          <div className="lm-su-row">
            {again(t("setup.engine.signin.check"))}
            {goOn(t("setup.engine.test.goOn"), false)}
          </div>
        </>
      ) : shown ? (
        <>
          <p className="lm-su-status" data-s={shown.ok ? undefined : "warn"} role="status">
            {shown.ok && option ? costWords(option, shown) : (shown.error ?? t("settings.try.wouldFail"))}
          </p>
          <div className="lm-su-row">
            {shown.ok ? (
              <button type="button" className="lm-su-btn" data-primary="" data-enter="" disabled={st.s === "sending"} onClick={() => void send(shown)}>
                {Glyph.bolt}
                <span>{st.s === "sending" ? t("settings.try.sending") : t("setup.engine.test.run")}</span>
              </button>
            ) : (
              <>
                {again(t("setup.engine.signin.check"))}
                {goOn(t("setup.engine.test.goOn"), false)}
              </>
            )}
          </div>
          <Sent probe={shown} after={false} />
        </>
      ) : (
        <p className="lm-su-status" role="status">
          {t("settings.try.previewing")}
        </p>
      )}
    </div>
  );
}

// ---------- the signature ----------

export function engineSign(): SignItem {
  const view = useMain.getState().settings;
  const c = cellOf(E().account) ?? suggested(view) ?? "anthropic:plan";
  const id = CELL_ENGINE[c];
  const key = accessOf(c) === "key";
  const cap = typeof E().cap === "number" ? (E().cap as number) : CAP_SUGGESTED;
  const held = heldWhy(id);
  const tested = testFor(id);
  const program = PROGRAM[id] ?? id;
  const [engineWords, storedWords, spendWords, keptCheck, spendCheck] =
    c === "local"
      ? [t("setup.engine.sign.v.local", { name: cellLabel(c), model: localModel() }), t("setup.engine.sign.v.localStored"), t("setup.engine.sign.v.localSpend"), t("setup.engine.sign.c.local"), t("setup.engine.sign.c.localSpend")]
      : key
        ? [t("setup.engine.sign.v.key", { name: cellLabel(c) }), keySourceWords(view?.keys?.[providerOf(c) as KeyProvider]), t("setup.engine.sign.v.cap", { n: cap }), t("setup.engine.sign.c.key"), t("setup.engine.sign.c.cap")]
        : [t("setup.engine.sign.v.plan", { name: cellLabel(c), program }), t("setup.engine.sign.v.program", { program }), t("setup.engine.sign.v.plan.spend"), t("setup.engine.sign.c.plan", { program }), t("setup.engine.sign.c.planSpend")];
  const fields: [string, string][] = [
    [t("setup.engine.sign.f.engine"), engineWords],
    [t("setup.engine.sign.f.stored"), storedWords],
    [t("setup.engine.sign.f.spend"), spendWords],
    [t("setup.engine.sign.f.private"), t("setup.engine.sign.v.private")],
    [t("setup.engine.sign.f.test"), testWords(tested)],
  ];
  const checks: SignItem["checks"] = [
    { text: keptCheck },
    { text: spendCheck },
    { text: t("setup.engine.sign.c.change") },
    { text: t("setup.engine.sign.c.private"), warn: true },
    ...(accessOf(c) === "plan" ? [{ text: t("setup.engine.sign.c.terms"), warn: true }] : []),
    ...(tested?.ok ? [] : [{ text: tested?.ran ? t("setup.later.testBad", { why: tested.error ?? "" }) : t("setup.later.testNone"), warn: true }]),
    ...(held ? [{ text: t("setup.engine.sign.c.held", { why: held }), warn: true }] : []),
  ];
  return {
    id: "lm-su-engine",
    title: t("setup.engine.sign.title"),
    meta: t("setup.engine.sign.meta", { name: cellLabel(c) }),
    fields,
    checks,
    action: held ? t("setup.engine.sign.actionHeld") : t("setup.engine.sign.action"),
    simulated: false,
    onSign: async () => {
      // the limit first: a refused one chooses nothing, so no key engine runs without the limit signed for
      if (key && useSetupData.getState().spend?.month_usd !== cap) await storeCap(cap);
      // signing without a test call is remembered until one passes
      if (!testFor(id)) keepTest({ of: testOf(id), ran: false, ok: false });
      try {
        // the same engine signed again keeps the model chosen for it in Settings
        putView(await api.chooseEngine(id, held ? true : undefined, willRun(id, view) || undefined));
      } catch (e) {
        if (e instanceof DaemonError && e.error === "switch_held") {
          useWalk.getState().set((w) => {
            w.x["engine.held"] = { of: testOf(id), why: e.reason };
          });
          lm().sign(engineSign());
        }
        throw e;
      }
      const at = new Date().toISOString();
      useWalk.getState().set((w) => {
        w.signed.engine = at;
        delete w.x["engine.held"];
      });
      setTimeout(() => lm().closeSheet(), lm().stilled() ? 0 : 1500);
      const P = enginePhase();
      const s = P.steps.find((x) => x.id === "store");
      if (s && useRun.getState().phase === "engine") void answer(P, s, at, "you");
      return t("setup.engine.sign.receipt", { name: cellLabel(c) });
    },
  };
}

/** Sets the monthly limit over every project; a refusal throws with the daemon's reason. */
async function storeCap(n: number): Promise<void> {
  const spend = await api.setGlobalSpend(n);
  if (spend) useSetupData.setState({ spend, spendProblem: "" });
}

function testWords(tested: TestRecord | undefined): string {
  if (tested?.ok) return t("setup.engine.sign.v.testOk");
  return tested?.ran ? t("setup.engine.sign.v.testBad") : t("setup.engine.sign.v.testNone");
}

/** The test of the account picked in the walk. */
const testNow = () => {
  const id = engineNow();
  return id ? testFor(id) : undefined;
};

// ---------- the phase ----------

function accountStep(): StepDef {
  const view = useMain.getState().settings;
  const rec = suggested(view);
  /** What stands in the way of an account that can still be picked, in the daemon's words. */
  const note = (c: Cell): string | undefined => {
    const o = engineOption(view, CELL_ENGINE[c]);
    if (!o) return undefined;
    if (accessOf(c) === "key") return o.readiness === "no_key" ? t("setup.engine.cell.noKey") : undefined;
    if (o.readiness === "not_installed") return wordsOf(o, "reason");
    return o.sign_in === "signed_out" ? wordsOf(o, "sign_in_reason") : undefined;
  };
  const cell = (c: Cell, sub: string): Opt => {
    const closed = cellClosed(view, c) ?? undefined;
    const planned = engineOption(view, CELL_ENGINE[c])?.readiness === "planned";
    return { v: c, label: CELL_LABEL[c](), sub, short: CELL_LABEL[c](), ...(closed ? (planned ? { later: closed } : { lock: closed }) : { note: note(c) }) };
  };
  const localNote = () => {
    const listed = useSetupData.getState().localModels;
    if (listed && !localRuns(view)) return listed.reason ?? t("setup.engine.local.noModels");
    const model = localModel();
    return model ? t("setup.engine.local.model", { model }) : undefined;
  };
  const local = cell("local", t("setup.engine.local.sub"));
  return {
    id: "account",
    short: t("setup.engine.s.account"),
    kind: "matrix",
    q: t("setup.engine.account.q"),
    why: t("setup.engine.account.why"),
    slot: "cloud",
    rec,
    because: rec === "local" ? t("setup.engine.account.because.local") : rec && accessOf(rec) === "key" ? t("setup.engine.account.because.key") : t("setup.engine.account.because"),
    ...(rec ? {} : { noDecide: t("setup.engine.account.noneReady") }),
    resets: ["signin", "key", "cap", "test", "store"],
    matrix: {
      rows: [
        { id: "anthropic", label: t("setup.engine.anthropic"), sub: t("setup.engine.anthropic.sub"), mark: "anthropic" },
        { id: "openai", label: t("setup.engine.openai"), sub: t("setup.engine.openai.sub"), mark: "openai" },
      ],
      cols: [
        { id: "plan", label: t("setup.engine.col.plan"), sub: t("setup.engine.col.plan.sub") },
        { id: "key", label: t("setup.engine.col.key"), sub: t("setup.engine.col.key.sub") },
      ],
      cells: {
        "anthropic:plan": cell("anthropic:plan", t("setup.engine.cell.claudePlan.sub")),
        "anthropic:key": cell("anthropic:key", t("setup.engine.cell.key.sub")),
        "openai:plan": cell("openai:plan", t("setup.engine.cell.chatgptPlan.sub")),
        "openai:key": cell("openai:key", t("setup.engine.cell.key.sub")),
      },
      wide: { label: t("setup.engine.local.row"), opt: local.lock || local.later ? local : { ...local, note: localNote() } },
    },
    label: (v) => cellLabel(cellOf(v)),
    said: (v) => {
      const c = cellOf(v);
      if (!c) return null;
      if (c === "local") return line("setup.engine.account.said.local");
      return accessOf(c) === "plan"
        ? line("setup.engine.account.said.plan", { name: cellLabel(c), program: PROGRAM[CELL_ENGINE[c]] ?? "" })
        : line("setup.engine.account.said.key", { provider: PROVIDER_LABEL[providerOf(c)]() });
    },
    more: () => (
      <>
        <p className="lm-su-lead">{t("setup.engine.account.more.lead")}</p>
        <ul>
          <li>{t("setup.engine.account.more.plan")}</li>
          <li>{t("setup.engine.account.more.key")}</li>
          <li>{t("setup.engine.account.more.local")}</li>
        </ul>
        <p className="lm-su-note">{t("setup.engine.account.more.terms")}</p>
      </>
    ),
  };
}

/** Leaving the engine for later: with one in force it stays, else the setup is skipped. */
function leaveForLater(): void {
  lm().unsign("lm-su-engine");
  if (engineInForce(useMain.getState().settings)) return lm().goSetup("ready");
  markSkipped();
  useMain.getState().navigate({ view: "projects" });
}

function capOptions(): number[] {
  const now = useSetupData.getState().spend?.month_usd;
  return [...new Set<number>([...CAPS, ...(now === undefined ? [] : [now])])].sort((a, b) => a - b);
}

export function enginePhase(): PhaseDef {
  const c = cellOf(E().account);
  const program = c ? (PROGRAM[CELL_ENGINE[c]] ?? "") : "";
  const steps: StepDef[] = [
    accountStep(),
    {
      id: "signin",
      short: t("setup.engine.s.signin"),
      kind: "signin",
      when: (a) => cellOf(a.account) !== null && accessOf(cellOf(a.account)!) === "plan",
      slot: "vault",
      noDecide: t("setup.engine.signin.noDecide"),
      q: t("setup.engine.signin.q", { name: cellLabel(c) }),
      why: t("setup.engine.signin.why", { program }),
      label: () => t("setup.engine.signin.label", { program }),
      said: () => line("setup.engine.signin.said"),
    },
    {
      id: "key",
      short: t("setup.engine.s.key"),
      kind: "apikey",
      when: (a) => cellOf(a.account) !== null && accessOf(cellOf(a.account)!) === "key",
      slot: "vault",
      noDecide: t("setup.engine.key.noDecide"),
      q: t("setup.engine.key.q", { provider: c && c !== "local" ? PROVIDER_LABEL[providerOf(c)]() : "" }),
      why: t("setup.engine.key.why"),
      label: () => t("setup.engine.key.label.done"),
      said: () => line("setup.engine.key.said"),
    },
    {
      id: "cap",
      short: t("setup.engine.s.cap"),
      kind: "choice",
      when: (a) => cellOf(a.account) !== null && accessOf(cellOf(a.account)!) === "key",
      slot: "spend",
      cols: true,
      q: t("setup.engine.cap.q"),
      why: t("setup.engine.cap.why"),
      // a limit set elsewhere is one of the options, so it can be kept
      opts: capOptions().map((n) => ({ v: n, label: t("setup.engine.cap.opt", { n }), short: t("setup.engine.cap.short", { n }), sub: t("setup.engine.cap.sub", { n: n * 50 }) })),
      rec: CAP_SUGGESTED,
      because: t("setup.engine.cap.because"),
      label: (v) => t("setup.engine.cap.short", { n: Number(v) }),
      said: (v) => line("setup.engine.cap.said", { n: Number(v) }),
      // with this engine already in force the limit is stored as it is picked; else the signature stores it
      commit: async (v) => {
        if (pickInForce() && useSetupData.getState().spend?.month_usd !== v) await storeCap(Number(v));
      },
    },
    {
      id: "test",
      short: t("setup.engine.s.test"),
      kind: "test",
      slot: "test",
      noUnsure: true,
      noDecide: t("setup.engine.test.noDecide"),
      q: t("setup.engine.test.q"),
      why: t("setup.engine.test.why"),
      label: (v) => (v === "ok" ? t("setup.engine.test.label.ok") : t("setup.engine.test.label.bad")),
      said: () => line("setup.engine.test.said"),
      more: () => (
        <>
          <p className="lm-su-lead">{t("setup.engine.test.more.lead")}</p>
          <ul>
            <li>{t("setup.engine.test.more.private")}</li>
          </ul>
        </>
      ),
    },
    {
      id: "store",
      short: t("setup.engine.s.store"),
      kind: "sign",
      slot: "cloud",
      noDecide: t("setup.sign.noDecide"),
      q: t("setup.engine.store.q"),
      why: t("setup.engine.store.why"),
      label: () => t("setup.engine.store.label"),
    },
  ];
  return {
    id: "engine",
    label: t("setup.engine"),
    need: t("setup.required"),
    head: { kicker: [t("setup.kicker"), t("setup.firstRun"), t("setup.engine.kicker")], title: t("setup.engine.title"), em: t("setup.engine.title.em") },
    steps,
    hi: (first, cur) => (first ? line("setup.engine.hi") : line("setup.resume", { step: (cur?.short ?? "").toLowerCase() })),
    skip: {
      label: t("setup.engine.later"),
      means: inForceName() ? t("setup.engine.later.kept", { name: inForceName() }) : t("setup.engine.later.none"),
      run: leaveForLater,
    },
    more: () => (
      <>
        <p className="lm-su-lead">{t("setup.engine.more.lead")}</p>
        <p>{t("setup.engine.more.body")}</p>
      </>
    ),
    finish: async () => {
      useWalk.getState().set((w) => {
        w.done.engine = true;
      });
      await useMain.getState().loadEngine();
      const done = useWalk.getState().walk.done;
      void speak(line("setup.engine.finish"));
      await sleep(1500);
      if (useRun.getState().phase === "engine") lm().goSetup(done.tone ? (done.twin ? "ready" : "twin") : "tone");
    },
    prompts: [
      { label: t("setup.engine.prompt.rest"), run: () => decideRest(enginePhase()) },
      { label: t("setup.engine.prompt.leave"), run: () => void speak(line("setup.engine.prompt.leave.a"), { you: t("setup.engine.prompt.leave") }) },
      { label: t("setup.engine.prompt.why"), run: () => void speak(line("setup.engine.prompt.why.a"), { you: t("setup.engine.prompt.why") }) },
    ],
  };
}

/** The question on screen in the engine phase, for the summary's "Change" and tests. */
export const engineCurrent = () => currentStep(enginePhase());

// ---------- the blueprint's engine parts: two rows each; the rest opens on click ----------

export function engineParts(): PartDef[] {
  const done = () => !!engineInForce(useMain.getState().settings);
  const c = () => cellNow(true);
  const spendView = () => useSetupData.getState().spend;
  return [
    {
      id: "you",
      size: "big",
      at: { all: [9, 29], engine: [7, 30], tone: [9, 46], "engine@center": [12, 9], "tone@center": [12, 78] },
      title: t("setup.part.you"),
      state: () => "set",
      draw: () => ({ mark: "you", label: t("setup.part.you"), value: t("setup.part.you.value") }),
    },
    {
      id: "athena",
      size: "big",
      core: true,
      ph: "engine",
      also: ["tone", "twin"],
      at: { all: [50, 29], engine: [35, 30], tone: [80, 46], "engine@center": [12, 31], "tone@center": [12, 22] },
      title: t("setup.part.athena"),
      state: () => (done() ? "live" : isPv("engine", "account") ? "ghost" : has("engine", "account") ? "set" : "empty"),
      draw: () => ({ mark: "seal", label: t("setup.part.athena.label"), value: c() ? cellLabel(c()) : inForceName() || t("setup.part.athena.none") }),
      open: () => <p>{done() ? t("setup.part.athena.open.done", { name: inForceName() }) : t("setup.part.athena.open.none")}</p>,
    },
    {
      id: "cloud",
      size: "big",
      ph: "engine",
      at: { all: [88, 29], engine: [84, 30], "engine@center": [88, 34] },
      title: t("setup.part.cloud"),
      state: () => (done() ? "live" : stateOf("engine", "account")),
      draw: () => {
        const cc = c();
        if (cc === "local") return { mark: "cloud", label: t("setup.part.cloud"), value: t("setup.part.cloud.unused") };
        return { mark: cc ? providerOf(cc) : "cloud", label: cc ? PROVIDER_LABEL[providerOf(cc)]() : t("setup.part.cloud"), value: cc ? cellLabel(cc) : t("setup.part.cloud.value") };
      },
      open: () => <p>{c() === "local" ? t("setup.part.cloud.open.unused") : c() ? (done() ? t("setup.part.cloud.open.done", { name: cellLabel(c()) }) : t("setup.part.cloud.open.chosen", { name: cellLabel(c()) })) : t("setup.part.notChosen")}</p>,
    },
    {
      id: "test",
      size: "sm",
      ph: "engine",
      at: { engine: [60, 30], "engine@center": [88, 12] },
      title: t("setup.part.test"),
      state: () => (testNow()?.ok ? "set" : testNow()?.ran ? "warm" : has("engine", "account") ? "empty" : "later"),
      draw: () => ({
        mark: "bolt",
        label: t("setup.part.test"),
        value: testNow()?.ok ? t("setup.part.test.ok") : testNow()?.ran ? t("setup.part.test.bad") : t("setup.part.test.none"),
      }),
      open: () => <p>{testWords(testNow())}</p>,
    },
    {
      id: "vault",
      size: "sm",
      ph: "engine",
      at: { all: [50, 50], engine: [35, 54], "engine@center": [12, 53] },
      title: t("setup.part.vault"),
      state: () => (c() === "local" ? "default" : stateOf("engine", isKey() ? "key" : "signin")),
      draw: () => ({
        mark: "vault",
        label: t("setup.part.vault"),
        value: c() === "local" ? t("setup.part.vault.unused") : has("engine", "signin") ? t("setup.part.vault.program", { program: PROGRAM[engineNow() ?? "claude_code"] ?? "" }) : has("engine", "key") ? t("setup.part.vault.key") : t("setup.part.vault.none"),
      }),
      open: () => {
        const cc = cellOf(E().account);
        if (cc === "local") return <p>{t("setup.engine.sign.v.localStored")}</p>;
        return <p>{cc && accessOf(cc) === "key" ? keySourceWords(useMain.getState().settings?.keys?.[providerOf(cc) as KeyProvider]) : t("setup.part.vault.open.plan")}</p>;
      },
    },
    {
      id: "privacy",
      size: "sm",
      ph: "engine",
      at: { all: [50, 63], engine: [35, 74], "engine@center": [12, 73] },
      title: t("setup.part.privacy"),
      state: () => "default",
      draw: () => ({ mark: "shield", label: t("setup.part.privacy.label"), value: t("setup.part.privacy.value") }),
      open: () => (
        <>
          <p>{t("setup.part.privacy.open")}</p>
          <p className="lm-su-note">{t("setup.part.privacy.planned")}</p>
        </>
      ),
    },
    {
      id: "spend",
      size: "sm",
      ph: "engine",
      at: { all: [88, 50], engine: [84, 54], "engine@center": [88, 57] },
      title: t("setup.part.spend"),
      state: () => {
        const cc = c();
        return cc ? (accessOf(cc) === "key" ? stateOf("engine", "cap") : "set") : "later";
      },
      draw: () => {
        const cc = c();
        const cap = val("engine", "cap");
        const sp = spendView();
        return {
          mark: "coin",
          label: t("setup.part.spend"),
          value: !cc
            ? "?"
            : accessOf(cc) === "local"
              ? t("setup.part.spend.local")
              : accessOf(cc) === "plan"
              ? t("setup.part.spend.plan")
              : typeof cap === "number"
                ? sp?.month_usd !== undefined && done()
                  ? t("setup.part.spend.of", { spent: sp.spent_usd.toFixed(2), cap: sp.month_usd })
                  : t("setup.engine.cap.short", { n: cap })
                : t("setup.part.spend.none"),
        };
      },
      open: () => {
        const sp = spendView();
        const problem = useSetupData.getState().spendProblem;
        return (
          <>
            <p>{c() === "local" ? t("setup.ready.local") : c() && accessOf(c()!) === "plan" ? t("setup.part.spend.open.plan") : t("setup.part.spend.open.key")}</p>
            {sp ? <p className="lm-su-note">{t("setup.part.spend.month", { spent: sp.spent_usd.toFixed(2), held: sp.held_usd.toFixed(2) })}</p> : null}
            {sp?.unmetered.length ? (
              <ul>
                {sp.unmetered.map((u) => (
                  <li key={u.engine}>{u.why}</li>
                ))}
              </ul>
            ) : null}
            {problem ? <p className="lm-su-note">{problem}</p> : null}
          </>
        );
      },
    },
    {
      id: "second",
      size: "sm",
      ph: "engine",
      at: { engine: [84, 74], "engine@center": [88, 79] },
      title: t("setup.part.second"),
      state: () => "later",
      draw: () => ({ mark: "plus", label: t("setup.part.second"), value: t("setup.part.second.value") }),
      open: () => <p>{t("setup.part.second.open")}</p>,
    },
    {
      id: "local",
      size: "sm",
      ph: "engine",
      at: { engine: [60, 90], "engine@center": [12, 92] },
      title: t("setup.part.local"),
      state: () => (c() === "local" ? (done() ? "live" : "set") : "faint"),
      draw: () => ({ mark: "chip", label: t("setup.part.local"), value: c() === "local" ? localModel() || cellLabel("local") : t("setup.part.local.unused") }),
      open: () => <p>{wordsOfOption(engineOption(useMain.getState().settings, "local")) ?? t("setup.engine.local.sub")}</p>,
    },
  ];
}

export function engineLinks(): LinkDef[] {
  const done = () => !!engineInForce(useMain.getState().settings);
  const chosen = () => has("engine", "account");
  return [
    { id: "you-a", from: "you", to: "athena", modes: ["engine"], state: () => "faint" },
    { id: "a-test", from: "athena", to: "test", modes: ["engine"], state: () => (testNow()?.ok ? "set" : chosen() ? "empty" : "faint") },
    { id: "test-cloud", from: "test", to: "cloud", modes: ["engine"], state: () => (done() ? "live" : testNow()?.ok ? "set" : chosen() ? "empty" : "faint") },
    { id: "a-cloud", from: "athena", to: "cloud", modes: ["all"], state: () => (done() ? "live" : chosen() ? "empty" : "faint") },
    { id: "a-vault", from: "athena", to: "vault", modes: ["all", "engine"], state: () => (has("engine", "signin") || has("engine", "key") ? "set" : "empty") },
    { id: "v-priv", from: "vault", to: "privacy", modes: ["all", "engine"], state: () => "faint" },
    { id: "c-spend", from: "cloud", to: "spend", modes: ["all", "engine"], state: () => (chosen() ? "set" : "faint") },
    { id: "s-second", from: "spend", to: "second", modes: ["engine"], state: () => "later" },
    { id: "t-local", from: "test", to: "local", modes: ["engine"], state: () => (cellNow(true) === "local" ? "set" : "faint") },
  ];
}

