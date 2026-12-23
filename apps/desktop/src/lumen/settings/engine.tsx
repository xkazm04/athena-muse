// Settings · Engine: which engine runs her turns, each provider's key, the models, local-only, and a try
// before choosing (ADR 0012, 0032, 0033, 0034, 0067, 0083, 0095). An engine that cannot run here is shown
// with the daemon's reason and cannot be chosen; Athena never switches on her own. A try is shown first as
// what would leave this computer (a preview sends nothing) and says what a real one costs before it is sent:
// on a key it is a real call, billed to that key. A key is never shown back, only where it rests.

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { CandidateProbe, EngineId, EngineModels, EngineOption, KeyProvider, KeySource, SettingsView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { useMain } from "../../main/store";
import { comma } from "../locale/format";
import { wordsOf } from "../locale/said";
import { t, wordsDir, type MessageKey } from "../locale/t";
import { Brand, Glyph } from "../setup/marks";
import { Field, Glance, Refused, Section, Switch, usd } from "./parts";
import { reasonOf, useWrites, type Writes } from "./reads";
import type { ItemDef, Standing } from "./types";

/** The engines in the order a person weighs them: the two plans, the two keys, then the rest. */
export const ENGINE_ORDER: readonly EngineId[] = ["claude_code", "codex", "claude_api", "openai_api", "muse", "muse_code", "local", "scripted"];

export const ENGINE_NAME: Record<EngineId, MessageKey> = {
  claude_code: "settings.engine.name.claude_code",
  codex: "settings.engine.name.codex",
  claude_api: "settings.engine.name.claude_api",
  openai_api: "settings.engine.name.openai_api",
  muse: "settings.engine.name.muse",
  muse_code: "settings.engine.name.muse_code",
  local: "settings.engine.name.local",
  scripted: "settings.engine.name.scripted",
};

const ENGINE_HINT: Record<EngineId, MessageKey> = {
  claude_code: "settings.engine.hint.claude_code",
  codex: "settings.engine.hint.codex",
  claude_api: "settings.engine.hint.claude_api",
  openai_api: "settings.engine.hint.openai_api",
  muse: "settings.engine.hint.muse",
  muse_code: "settings.engine.hint.muse_code",
  local: "settings.engine.hint.local",
  scripted: "settings.engine.hint.scripted",
};

const READINESS: Record<EngineOption["readiness"], [MessageKey, "good" | "warn" | "bad" | undefined]> = {
  ready: ["settings.engine.ready.ready", "good"],
  no_key: ["settings.engine.ready.no_key", "warn"],
  not_installed: ["settings.engine.ready.not_installed", "warn"],
  refused: ["settings.engine.ready.refused", "bad"],
  simulated: ["settings.engine.ready.simulated", undefined],
  planned: ["settings.engine.ready.planned", undefined],
};

const SIGN_IN: Record<NonNullable<EngineOption["sign_in"]>, [MessageKey, "good" | "warn" | undefined]> = {
  signed_in: ["settings.engine.signin.in", "good"],
  signed_out: ["settings.engine.signin.out", "warn"],
  unknown: ["settings.engine.signin.unknown", undefined],
};

const PROVIDERS: readonly KeyProvider[] = ["anthropic", "openai", "meta"];
const PROVIDER_NAME: Record<KeyProvider, MessageKey> = {
  anthropic: "settings.key.provider.anthropic",
  openai: "settings.key.provider.openai",
  meta: "settings.key.provider.meta",
};
/** The provider whose key an engine bills, for the engines that take a key. */
const KEY_OF: Partial<Record<EngineId, KeyProvider>> = { claude_api: "anthropic", openai_api: "openai", muse: "meta" };

const KEY_WORDS: Record<KeySource, MessageKey> = {
  sealed: "settings.key.sealed",
  env: "settings.key.env",
  file: "settings.key.file",
  memory: "settings.key.memory",
  absent: "settings.key.absent",
  locked: "settings.key.locked",
};

export const hasKey = (src: KeySource | undefined) => src === "sealed" || src === "env" || src === "file" || src === "memory";
/** A key this computer keeps (not the environment's), so it can be removed here. */
const keptHere = (src: KeySource | undefined) => src === "sealed" || src === "file" || src === "memory";

export const engineName = (id: EngineId) => t(ENGINE_NAME[id]);

export function optionOf(view: SettingsView | null, id: EngineId): EngineOption | undefined {
  return view?.engines?.find((o) => o.id === id);
}

/** Why an engine cannot be chosen here, in the daemon's words; undefined when it can. */
export function engineBlocked(view: SettingsView | null, id: EngineId): string | undefined {
  const o = optionOf(view, id);
  if (o && ["no_key", "not_installed", "refused", "planned"].includes(o.readiness)) return wordsOf(o, "reason") ?? t(READINESS[o.readiness][0]);
  return undefined;
}

/** The daemon's reason as a sentence of its own, verbatim. */
function said(text: string | undefined): string {
  if (!text) return t("settings.engine.cannot");
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

/** Where the engine stands and its line, from the settings view alone (ADR 0012: no verdict is stored). */
export function engineFact(view: SettingsView | null): { standing: Standing; line: string } {
  if (!view) return { standing: "unknown", line: t("settings.engine.fact.unknown") };
  const label = engineName(view.engine);
  const option = optionOf(view, view.engine);
  if (view.blocked) return { standing: "missing", line: view.source === "env" ? t("settings.engine.fact.envBlocked", { name: label, why: said(view.blocked) }) : said(view.blocked) };
  if (view.engine === "scripted")
    return { standing: "todo", line: view.source === "setting" ? t("settings.engine.fact.simulatedChosen") : t("settings.engine.fact.simulated") };
  if (option && option.readiness !== "ready" && option.readiness !== "simulated")
    return { standing: "missing", line: t("settings.engine.fact.cannot", { name: label, why: said(wordsOf(option, "reason")) }) };
  if (view.source === "env") return { standing: "done", line: t("settings.engine.fact.env", { name: label }) };
  if (view.source === "default") return { standing: "done", line: t("settings.engine.fact.default", { name: label }) };
  if (option?.sign_in === "signed_out") return { standing: "missing", line: wordsOf(option, "sign_in_reason") ?? t("settings.engine.signin.out") };
  return { standing: "done", line: t("settings.engine.fact.chosen", { name: label }) };
}

function Mark({ id }: { id: EngineId }) {
  if (id === "claude_code" || id === "claude_api") return <Brand id="anthropic" />;
  if (id === "codex" || id === "openai_api") return <Brand id="openai" />;
  if (id === "local") return Glyph.chip;
  if (id === "scripted") return Glyph.layers;
  return Glyph.engine;
}

export function useEngineItem(): ItemDef {
  const view = useMain((s) => s.settings);
  const problem = useMain((s) => s.settingsProblem);
  const status = useMain((s) => s.engine);
  const loadSettings = useMain((s) => s.loadSettings);
  const fact = engineFact(view);
  const state = !view ? (problem ? "error" : "loading") : problem ? "partial" : "ready";
  return {
    id: "engine",
    title: t("settings.engine.title"),
    sub: t("settings.engine.sub"),
    question: t("settings.engine.question"),
    span: 3,
    state,
    problem,
    retry: () => void loadSettings(),
    standing: fact.standing,
    glance: view ? (
      <Glance
        figure={
          <>
            <b>{engineName(view.engine)}</b>
            {status?.model && status.engine === view.engine && view.engine !== "scripted" ? <small className="lm-st-mono">{status.model}</small> : null}
          </>
        }
        line={fact.line}
      />
    ) : null,
    detail: () => <EngineDetail />,
    about: () => <EngineAbout />,
  };
}

function EngineDetail() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  const [open, setOpen] = useState<EngineId | null>(null);
  if (!view) return null;
  const fact = engineFact(view);
  const choose = (id: EngineId, model?: string, override = false) =>
    void writes.run(`choose.${id}`, async () => {
      putSettings(await api.chooseEngine(id, override || undefined, model));
    });
  const options = ENGINE_ORDER.map((id) => optionOf(view, id)).filter((o): o is EngineOption => !!o);
  return (
    <>
      <Section title={t("settings.engine.now")}>
        <p className="lm-st-now">
          <b>{engineName(view.engine)}</b>
          {view.model && view.engine !== "scripted" ? <bdi className="lm-st-mono">{view.model}</bdi> : null}
          <span>{fact.line}</span>
        </p>
        {view.blocked ? <p className="lm-st-warn">{t("settings.engine.blockedNote")}</p> : null}
      </Section>
      <Section title={t("settings.engine.list")} hint={t("settings.engine.list.hint")}>
        <ul className="lm-st-list">
          {options.map((o) => (
            <EngineRow
              key={o.id}
              option={o}
              current={view.engine === o.id}
              open={open === o.id}
              onOpen={() => setOpen(open === o.id ? null : o.id)}
              onChoose={(model, override) => choose(o.id, model, override)}
              using={view.engine === o.id ? view.model : undefined}
              kept={view.choice === o.id ? view.choice_model : undefined}
              writes={writes}
              keys={view.keys}
            />
          ))}
        </ul>
      </Section>
      <Keys />
      <LocalOnly />
    </>
  );
}

function Chip({ words, tone }: { words: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <span className="lm-st-state" data-s={tone}>
      {words}
    </span>
  );
}

function EngineRow({
  option,
  current,
  open,
  onOpen,
  onChoose,
  using,
  kept,
  writes,
  keys,
}: {
  option: EngineOption;
  current: boolean;
  open: boolean;
  onOpen: () => void;
  onChoose: (model?: string, override?: boolean) => void;
  /** The model the next turn runs on, for the engine in use. */
  using?: string;
  /** The model chosen with this engine; undefined for its default. */
  kept?: string;
  writes: Writes;
  keys: SettingsView["keys"];
}) {
  const id = option.id;
  const [rw, tone] = READINESS[option.readiness];
  const blocked = ["no_key", "not_installed", "refused", "planned"].includes(option.readiness);
  const refusal = writes.refused[`choose.${id}`];
  // The model picked under Try is the one Choose takes; the engine's own default is chosen as no model.
  const [pick, setPick] = useState<ModelPick | null>(null);
  const asked = open && pick && !pick.standard ? pick.id : undefined;
  const named = open && pick && (current || !pick.standard) ? pick.id : undefined;
  const other = !current || (open && pick !== null && using !== undefined && pick.id !== using);
  // ADR 0055: a project that replays before switching holds the switch; the person may switch anyway.
  const held = refusal !== undefined && writes.codes[`choose.${id}`] === "switch_held";
  return (
    <li className="lm-st-item" data-current={current ? "" : undefined} data-open={open ? "" : undefined}>
      <span className="lm-st-mark">
        <Mark id={id} />
      </span>
      <span className="lm-st-item__words">
        <b>
          {engineName(id)}
          <Chip words={t(rw)} tone={tone} />
          {option.sign_in ? <Chip words={t(SIGN_IN[option.sign_in][0])} tone={SIGN_IN[option.sign_in][1]} /> : null}
          {current ? <Chip words={t("settings.engine.inUse")} tone="good" /> : null}
        </b>
        <small>{t(ENGINE_HINT[id])}</small>
        {blocked && option.reason ? <small dir={wordsDir(wordsOf(option, "reason"))}>{wordsOf(option, "reason")}</small> : null}
        {option.sign_in && option.sign_in !== "signed_in" && option.sign_in_reason ? <small dir={wordsDir(wordsOf(option, "sign_in_reason"))}>{wordsOf(option, "sign_in_reason")}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        <button type="button" className="lm-btn lm-st-mini" aria-expanded={open} onClick={onOpen}>
          {t("settings.engine.try")}
        </button>
        {other ? (
          <button
            type="button"
            className="lm-btn lm-st-mini"
            data-primary=""
            disabled={blocked || writes.busy === `choose.${id}`}
            title={blocked ? wordsOf(option, "reason") : undefined}
            onClick={() => onChoose(asked)}
          >
            {writes.busy === `choose.${id}` ? t("settings.engine.choosing") : named ? t("settings.engine.chooseModel", { model: named }) : t("settings.engine.choose")}
          </button>
        ) : null}
      </span>
      {refusal ? (
        <div className="lm-st-item__more">
          <Refused reason={refusal} what={t("settings.engine.choice")} />
          {held ? (
            <div className="lm-st-acts">
              <button type="button" className="lm-btn lm-st-mini" onClick={() => onChoose(asked, true)}>
                {t("settings.engine.override")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {open ? (
        <div className="lm-st-item__more">
          <Try id={id} kept={kept} model={pick?.id ?? ""} onModel={setPick} option={option} keyKept={KEY_OF[id] ? hasKey(keys?.[KEY_OF[id]!]) : true} />
        </div>
      ) : null}
    </li>
  );
}

/** A model picked for an engine; `standard` is the one the engine runs when none is chosen. */
export interface ModelPick {
  id: string;
  standard: boolean;
}

/** The models an engine offers, one picked: the one kept, else its default, as soon as they are read. A kept
 *  model it offers no more stays in the list, named so, until another is picked. */
export function ModelField({ id, kept, value, onPick }: { id: EngineId; kept?: string; value: string; onPick: (pick: ModelPick) => void }) {
  const [models, setModels] = useState<EngineModels | null>(null);
  const [problem, setProblem] = useState("");
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    let live = true;
    setModels(null);
    setProblem("");
    api
      .engineModels(id)
      .then((m) => {
        if (!live) return;
        setModels(m ?? null);
        const first = m?.models.find((x) => x.default) ?? m?.models[0];
        if (kept) pick.current({ id: kept, standard: false });
        else if (first) pick.current({ id: first.id, standard: !!first.default });
      })
      .catch((e) => live && setProblem(reasonOf(e)));
    return () => {
      live = false;
    };
  }, [id, kept]);
  if (!models?.models.length)
    return (
      <p className="lm-st-hint" role="status">
        {problem || models?.reason || (models ? t("settings.try.model.none") : t("settings.reading"))}
      </p>
    );
  const gone = kept && !models.models.some((m) => m.id === kept);
  return (
    <Field label={t("settings.try.model")} hint={models.reason}>
      {(p) => (
        <select
          {...p}
          className="lm-st-select"
          value={value}
          onChange={(e) => onPick({ id: e.target.value, standard: !!models.models.find((m) => m.id === e.target.value)?.default })}
        >
          {gone ? <option value={kept}>{t("settings.try.model.gone", { name: kept })}</option> : null}
          {models.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.default ? t("settings.try.model.default", { name: m.label }) : m.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

type TryState =
  | { s: "idle" }
  | { s: "previewing" }
  | { s: "previewed"; probe: CandidateProbe }
  | { s: "sending"; probe: CandidateProbe }
  | { s: "sent"; probe: CandidateProbe }
  | { s: "refused"; why: string };

/** What a real try costs, in words, before it is sent. */
function costWords(option: EngineOption, probe: CandidateProbe): string {
  if (option.billing === "own_key")
    return probe.sent.cost_usd !== undefined ? t("settings.try.cost.key", { cost: usd(probe.sent.cost_usd, true) }) : t("settings.try.cost.keyWords", { cost: probe.sent.cost });
  if (option.billing === "plan") return t("settings.try.cost.plan");
  return option.destination === "device" ? t("settings.try.cost.device") : t("settings.try.cost.none");
}

/** Try an engine before choosing it: the models it offers, what a try would send, then the try itself. */
function Try({ id, kept, model, onModel, option, keyKept }: { id: EngineId; kept?: string; model: string; onModel: (pick: ModelPick) => void; option: EngineOption; keyKept: boolean }) {
  const [st, setSt] = useState<TryState>({ s: "idle" });
  const pickModel = (pick: ModelPick) => {
    onModel(pick);
    setSt({ s: "idle" }); // what was shown or sent was for the other model
  };

  const probe = async (preview: boolean) => {
    const before = st.s === "previewed" ? st.probe : null;
    setSt(preview ? { s: "previewing" } : { s: "sending", probe: before! });
    try {
      const p = await api.probeCandidate(id, { ...(model ? { model } : {}), ...(preview ? { preview: true } : {}) });
      setSt(preview ? { s: "previewed", probe: p } : { s: "sent", probe: p });
    } catch (e) {
      setSt({ s: "refused", why: e instanceof DaemonError ? e.reason : reasonOf(e) });
    }
  };

  const shown = st.s === "previewed" || st.s === "sending" || st.s === "sent" ? st.probe : null;
  return (
    <>
      <div className="lm-st-field">
        <span className="lm-st-hint">{t("settings.try.models")}</span>
        <ModelField id={id} kept={kept} value={model} onPick={pickModel} />
      </div>
      {!keyKept ? <p className="lm-st-warn">{t("settings.try.noKey")}</p> : null}
      {shown ? <Sent probe={shown} after={st.s === "sent"} /> : null}
      {st.s === "refused" ? <Refused reason={st.why} what={t("settings.try.what")} /> : null}
      <div className="lm-st-acts">
        {st.s === "previewed" || st.s === "sending" ? (
          <>
            <p className="lm-st-hint">{st.probe.ok ? costWords(option, st.probe) : (st.probe.error ?? t("settings.try.wouldFail"))}</p>
            <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={!st.probe.ok || st.s === "sending"} onClick={() => void probe(false)}>
              {st.s === "sending" ? t("settings.try.sending") : t("settings.try.send")}
            </button>
          </>
        ) : (
          <button type="button" className="lm-btn lm-st-mini" disabled={st.s === "previewing"} onClick={() => void probe(true)}>
            {st.s === "previewing" ? t("settings.try.previewing") : st.s === "sent" ? t("settings.try.again") : t("settings.try.preview")}
          </button>
        )}
      </div>
    </>
  );
}

/** What a try sends, or would: who receives it, how it signs in, the exact words, and its size and cost (est.). */
function Sent({ probe, after }: { probe: CandidateProbe; after: boolean }) {
  const s = probe.sent;
  return (
    <div className="lm-st-sec">
      <h3>{after ? t("settings.try.sentHead") : t("settings.try.previewHead")}</h3>
      <dl className="lm-st-facts">
        <dt>{t("settings.try.to")}</dt>
        <dd>{s.to}</dd>
        <dt>{t("settings.try.credential")}</dt>
        <dd>{s.credential}</dd>
        {s.framing ? (
          <>
            <dt>{t("settings.try.framing")}</dt>
            <dd>{s.framing}</dd>
          </>
        ) : null}
        <dt>{t("settings.try.size")}</dt>
        <dd>{t("settings.try.sizeWords", { n: s.tokens, chars: s.characters, tokens: s.tokens })}</dd>
        <dt>{t("settings.try.cost")}</dt>
        <dd>{s.cost_usd !== undefined ? usd(s.cost_usd, true) : s.cost}</dd>
        {s.not_sent ? (
          <>
            <dt>{t("settings.try.notSent")}</dt>
            <dd>{s.not_sent}</dd>
          </>
        ) : null}
      </dl>
      <pre className="lm-st-code">{s.text}</pre>
      {after ? (
        probe.ok ? (
          <p className="lm-st-ok" role="status">
            {t("settings.try.ok", { model: probe.model ?? "", ms: probe.latency_ms ?? 0 })}
            {probe.reply ? ` ${t("settings.try.reply", { text: probe.reply })}` : ""}
          </p>
        ) : (
          <Refused reason={probe.error ?? probe.sign_in_reason ?? t("settings.try.failed")} what={t("settings.try.what")} />
        )
      ) : null}
      {after && !s.left ? <p className="lm-st-hint">{t("settings.try.stayed")}</p> : null}
    </div>
  );
}

/** Each provider's key: where it rests, and add, replace or remove. The key itself is never shown. */
function Keys() {
  const view = useMain((s) => s.settings);
  const loadSettings = useMain((s) => s.loadSettings);
  const writes = useWrites();
  const [editing, setEditing] = useState<KeyProvider | null>(null);
  const [asking, setAsking] = useState<KeyProvider | null>(null);
  const [key, setKey] = useState("");
  if (!view) return null;
  const save = (p: KeyProvider) =>
    void writes.run(`key.${p}`, async () => {
      await api.saveKey(key.trim(), p);
      setKey("");
      setEditing(null);
      await loadSettings();
    });
  const remove = (p: KeyProvider) =>
    void writes.run(`key.${p}`, async () => {
      setAsking(null);
      await api.deleteKey(p);
      await loadSettings();
    });
  return (
    <Section title={t("settings.key.title")} hint={t("settings.key.hint")}>
      <ul className="lm-st-list">
        {PROVIDERS.map((p) => {
          const src = view.keys?.[p] ?? "absent";
          return (
            <li key={p} className="lm-st-item">
              <span className="lm-st-mark">{p === "anthropic" ? <Brand id="anthropic" /> : p === "openai" ? <Brand id="openai" /> : Glyph.key}</span>
              <span className="lm-st-item__words">
                <b>
                  {t(PROVIDER_NAME[p])}
                  <Chip words={hasKey(src) ? t("settings.key.kept") : src === "locked" ? t("settings.key.lockedShort") : t("settings.key.none")} tone={hasKey(src) ? "good" : src === "locked" ? "warn" : undefined} />
                </b>
                <small>{t(KEY_WORDS[src])}</small>
              </span>
              <span className="lm-st-item__acts">
                {src !== "env" ? (
                  <button type="button" className="lm-btn lm-st-mini" aria-expanded={editing === p} onClick={() => setEditing(editing === p ? null : p)}>
                    {hasKey(src) ? t("settings.key.replace") : t("settings.key.add")}
                  </button>
                ) : null}
                {keptHere(src) ? (
                  <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(p)}>
                    {t("settings.key.remove")}
                  </button>
                ) : null}
              </span>
              {asking === p ? (
                <div className="lm-st-item__more" role="group" aria-label={t("settings.key.removeAsk", { provider: t(PROVIDER_NAME[p]) })}>
                  <p className="lm-st-hint">{t("settings.key.removeWhy", { provider: t(PROVIDER_NAME[p]) })}</p>
                  <div className="lm-st-acts">
                    <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => remove(p)}>
                      {t("settings.key.removeYes")}
                    </button>
                    <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(null)}>
                      {t("settings.key.keep")}
                    </button>
                  </div>
                </div>
              ) : null}
              {editing === p ? (
                <form
                  className="lm-st-item__more"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (key.trim()) save(p);
                  }}
                >
                  <Field label={t("settings.key.paste", { provider: t(PROVIDER_NAME[p]) })} hint={t("settings.key.never")}>
                    {(props) => (
                      <input
                        {...props}
                        className="lm-st-input"
                        data-mono=""
                        type="password"
                        autoComplete="off"
                        spellCheck={false}
                        value={key}
                        disabled={writes.busy === `key.${p}`}
                        onChange={(e) => setKey(e.target.value)}
                      />
                    )}
                  </Field>
                  <div className="lm-st-acts">
                    <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={!key.trim() || writes.busy === `key.${p}`}>
                      {writes.busy === `key.${p}` ? t("settings.key.saving") : t("settings.key.save")}
                    </button>
                    <button
                      type="button"
                      className="lm-btn lm-st-mini"
                      onClick={() => {
                        setKey("");
                        setEditing(null);
                      }}
                    >
                      {t("settings.cancel")}
                    </button>
                  </div>
                </form>
              ) : null}
              {writes.refused[`key.${p}`] ? (
                <div className="lm-st-item__more">
                  <Refused reason={writes.refused[`key.${p}`]} what={t("settings.key.what")} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function LocalOnly() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const writes = useWrites();
  if (!view) return null;
  return (
    <Section title={t("settings.local.title")}>
      <Switch
        on={view.local_only}
        label={t("settings.local.label")}
        hint={t("settings.local.hint")}
        busy={writes.busy === "local"}
        onChange={(on) =>
          void writes.run("local", async () => {
            putSettings(await api.setLocalOnly(on));
          })
        }
      />
      <Refused reason={writes.refused.local} what={t("settings.local.what")} />
    </Section>
  );
}

const CAPABILITY: Record<string, MessageKey> = {
  tools: "settings.engine.cap.tools",
  streaming: "settings.engine.cap.streaming",
  usage: "settings.engine.cap.usage",
  cancellation: "settings.engine.cap.cancellation",
  structured_output: "settings.engine.cap.structured_output",
};

function EngineAbout() {
  const view = useMain((s) => s.settings);
  const o = view ? optionOf(view, view.engine) : undefined;
  const rows: [string, ReactNode][] = o
    ? [
        [t("settings.engine.m.provider"), o.provider],
        [t("settings.engine.m.where"), t(o.destination === "device" ? "settings.engine.m.device" : "settings.engine.m.cloud")],
        [t("settings.engine.m.billing"), t(o.billing === "own_key" ? "settings.engine.m.ownKey" : o.billing === "plan" ? "settings.engine.m.plan" : "settings.engine.m.none")],
        [t("settings.engine.m.capabilities"), o.capabilities.map((c) => (CAPABILITY[c] ? t(CAPABILITY[c]!) : c)).join(comma()) || t("settings.none")],
        [t("settings.engine.m.hosts"), o.hosts.length ? o.hosts.join(comma()) : t("settings.engine.m.noHosts")],
      ]
    : [];
  return (
    <>
      <p className="lm-lead">{t("settings.engine.about.lead")}</p>
      <p>{t("settings.engine.about.never")}</p>
      {o && view ? (
        <div>
          <h5>{t("settings.engine.about.manifest", { name: engineName(view.engine) })}</h5>
          <dl className="lm-st-facts">
            {rows.map(([k, v]) => (
              <div key={k} style={{ display: "contents" }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      <p>{t("settings.engine.about.try")}</p>
    </>
  );
}
