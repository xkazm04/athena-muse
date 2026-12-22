// The working slips of a twin's setup, one for the panel her question needs: an account to connect, the
// sent messages its voice learns from, its style, the Notion pages it may read, its chores, its level per
// channel, and what she noticed about the person. A slip sends the person's choices, then answers her
// question in the slip's own words, so the conversation goes on from what was done.

import { useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Autonomy, AutonomyBody, ChannelKind, ChorePreset, TwinChannel, TwinDetail } from "../../lib/contract";
import { AUTO_HOURS_DEFAULT, AUTO_SENDS_DEFAULT, BAR_DEFAULT, DIAL_MAX, DIAL_MIN, PASTE_MAX } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { openSheet, sign } from "../shell/state";
import { ConnectForm } from "./connect";
import { sayToTwin, useConverse } from "./converse";
import { byHand, channelName, day, isWeb, levelName } from "./format";
import { Chip, Problem } from "./parts";
import { change, keepTwin } from "./store";

const INBOX = "task-inbox";

/** Runs the slip's calls, keeps the twin each answers, then answers her in `words`. */
function useGo(twin: TwinDetail) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (calls: (() => Promise<TwinDetail | undefined>)[], words: string) => {
    setBusy(true);
    setProblem("");
    try {
      for (const call of calls) keepTwin(await call());
      await sayToTwin(twin.id, { text: words }, words);
    } catch (e) {
      setProblem(reasonOf(e, t("twins.problem.unreachable")));
    } finally {
      setBusy(false);
    }
  };
  return { problem, busy, run };
}

function Foot({ children, problem }: { children: ReactNode; problem: string }) {
  return (
    <>
      <div className="lm-tw-acts lm-tw-foot">{children}</div>
      <Problem text={problem} />
    </>
  );
}

function Tick({ on, label, sub, why, onToggle, disabled }: { on: boolean; label: string; sub?: string; why?: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <label className="lm-tw-tick" data-on={on ? "" : undefined} data-off={disabled ? "" : undefined}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={onToggle} />
      <span>
        <b>{label}</b>
        {sub ? <small>{sub}</small> : null}
        {why ? <small data-why="">{why}</small> : null}
      </span>
    </label>
  );
}

function usePicks<T extends { id: string }>(rows: T[], initial: (x: T) => boolean) {
  const [picks, setPicks] = useState<Record<string, boolean>>({});
  const on = (x: T) => picks[x.id] ?? initial(x);
  const toggle = (x: T) => setPicks((p) => ({ ...p, [x.id]: !on(x) }));
  return { on, toggle, ids: rows.filter(on).map((x) => x.id) };
}

export function Slip({ twin }: { twin: TwinDetail }) {
  const panel = twin.ask?.panel;
  if (panel === "connect") return <ConnectSlip twin={twin} />;
  if (panel === "samples") return <SamplesSlip twin={twin} />;
  if (panel === "style") return <StyleSlip twin={twin} />;
  if (panel === "pages") return <PagesSlip twin={twin} />;
  if (panel === "chores") return <ChoresSlip twin={twin} />;
  if (panel === "autonomy") return <AutonomySlip twin={twin} />;
  if (panel === "memory") return <MemorySlip twin={twin} />;
  return <p className="lm-tw-note">{t("twins.slip.none")}</p>;
}

function ConnectSlip({ twin }: { twin: TwinDetail }) {
  const kind = twin.ask?.channel ?? "gmail";
  if (kind === "whatsapp") return <p className="lm-tw-note">{t("twins.slip.whatsapp")}</p>;
  const choice = twin.ask?.suggestions[0] ?? t("twins.connect.done", { name: channelName(kind) });
  return <ConnectForm kind={kind} onDone={() => void sayToTwin(twin.id, { text: "", choice }, choice)} />;
}

/** A web channel has no sent mail: its voice comes from messages the person pastes, one at a time. */
function PasteWeb({ twin }: { twin: TwinDetail }) {
  const web = twin.channels.map((c) => c.kind).filter(isWeb);
  const [channel, setChannel] = useState<ChannelKind>(web[0] ?? "mail_web");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if (!web.length) return null;
  const keep = async () => {
    setBusy(true);
    const why = await change(() => api.twinPaste(twin.id, { text: text.trim(), channel }));
    setProblem(why);
    if (!why) setText("");
    setBusy(false);
  };
  return (
    <form
      className="lm-tw-sec lm-tw-form"
      aria-label={t("twins.paste.title")}
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) void keep();
      }}
    >
      <h4>{t("twins.paste.title")}</h4>
      <p className="lm-tw-note">{t("twins.paste.how")}</p>
      <label>
        <span>{t("twins.paste.channel")}</span>
        <select className="lm-tw-input" value={channel} onChange={(e) => setChannel(e.target.value as ChannelKind)}>
          {web.map((k) => (
            <option key={k} value={k}>
              {channelName(k)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{t("twins.paste.text")}</span>
        <textarea className="lm-tw-input" rows={3} maxLength={PASTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="lm-tw-acts">
        <button type="submit" className="lm-btn" disabled={busy || !text.trim()}>
          {t("twins.paste.keep")}
        </button>
      </div>
      <Problem text={problem} />
    </form>
  );
}

function SamplesSlip({ twin }: { twin: TwinDetail }) {
  const sent = twin.samples;
  const { on, toggle, ids } = usePicks(sent, (x) => x.picked || (!sent.some((s) => s.picked) && x.suggest));
  const { problem, busy, run } = useGo(twin);
  const lines = [...new Set(sent.map((x) => x.channel ?? "gmail"))];
  if (!sent.length)
    return (
      <div className="lm-tw-form">
        <p className="lm-tw-note">{t("twins.slip.samples.none")}</p>
        <PasteWeb twin={twin} />
      </div>
    );
  return (
    <div className="lm-tw-form">
      <p className="lm-tw-note">{t("twins.slip.samples.how")}</p>
      <PasteWeb twin={twin} />
      {lines.map((line) => (
        <section key={line} className="lm-tw-sec" aria-label={channelName(line)}>
          <h4>{channelName(line)}</h4>
          {sent
            .filter((x) => (x.channel ?? "gmail") === line)
            .map((x) => (
              <Tick
                key={x.id}
                on={on(x)}
                disabled={!!x.why_not}
                label={x.excerpt || x.subject}
                sub={t("twins.sample.meta", { to: x.to, date: day(x.date), words: x.words })}
                why={x.why_not}
                onToggle={() => toggle(x)}
              />
            ))}
        </section>
      ))}
      <Foot problem={problem}>
        <span className="lm-tw-note">{t("twins.slip.chosen", { n: ids.length })}</span>
        <button type="button" className="lm-btn" data-primary="" disabled={busy || !ids.length} onClick={() => void run([() => api.twinSamples(twin.id, ids)], t("twins.slip.samples.go", { n: ids.length }))}>
          {t("twins.slip.samples.go", { n: ids.length })}
        </button>
      </Foot>
    </div>
  );
}

function StyleSlip({ twin }: { twin: TwinDetail }) {
  const [preset, setPreset] = useState<string | null>(null);
  const [mine, setMine] = useState<Record<string, number>>({});
  const { problem, busy, run } = useGo(twin);
  const go = () => {
    const dials = { ...Object.fromEntries(twin.dials.filter((d) => d.source === "you").map((d) => [d.id, d.value])), ...mine };
    const calls = Object.keys(dials).length || preset ? [() => api.twinDials(twin.id, preset ? { dials, preset } : { dials })] : [];
    void run(calls, t("twins.slip.style.go"));
  };
  return (
    <div className="lm-tw-form">
      {twin.style_presets.length ? (
        <div className="lm-tw-acts" role="group" aria-label={t("twins.slip.style.presets")}>
          <span className="lm-tw-note">{t("twins.slip.style.presets")}</span>
          {twin.style_presets.map((p) => (
            <button key={p} type="button" className="lm-btn" aria-pressed={preset === p} onClick={() => setPreset(preset === p ? null : p)}>
              {p}
            </button>
          ))}
        </div>
      ) : null}
      {twin.dials.map((d) => {
        const value = mine[d.id] ?? d.value;
        return (
          <div key={d.id} className="lm-tw-dial" role="group" aria-label={d.label}>
            <span>
              <b>{d.label}</b>
              <small>{t("twins.dial.range", { low: d.low, high: d.high })}</small>
            </span>
            <span className="lm-tw-dial__p">
              {Array.from({ length: DIAL_MAX - DIAL_MIN + 1 }, (_, i) => DIAL_MIN + i).map((v) => (
                <button key={v} type="button" aria-label={String(v)} aria-pressed={v === value} data-on={v <= value ? "" : undefined} onClick={() => setMine((m) => ({ ...m, [d.id]: v }))} />
              ))}
            </span>
            <Chip tone="quiet">{t(d.source === "you" || mine[d.id] !== undefined ? "twins.dial.you" : d.source === "preset" ? "twins.dial.preset" : "twins.dial.learned")}</Chip>
          </div>
        );
      })}
      <Foot problem={problem}>
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={go}>
          {t("twins.slip.style.go")}
        </button>
      </Foot>
    </div>
  );
}

function PagesSlip({ twin }: { twin: TwinDetail }) {
  const { on, toggle, ids } = usePicks(twin.pages, (x) => x.picked || x.suggest);
  const { problem, busy, run } = useGo(twin);
  if (!twin.pages.length) return <p className="lm-tw-note">{t("twins.slip.pages.none")}</p>;
  return (
    <div className="lm-tw-form">
      <p className="lm-tw-note">{t("twins.slip.pages.how")}</p>
      {twin.pages.map((x) => (
        <Tick key={x.id} on={on(x)} label={x.title} sub={t(x.kind === "database" ? "twins.page.database" : "twins.page.page")} why={x.why_not} onToggle={() => toggle(x)} />
      ))}
      <Foot problem={problem}>
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => void run([() => api.twinPages(twin.id, ids)], t("twins.slip.pages.go", { n: ids.length }))}>
          {t("twins.slip.pages.go", { n: ids.length })}
        </button>
      </Foot>
    </div>
  );
}

function ChoresSlip({ twin }: { twin: TwinDetail }) {
  const ready = twin.chores.filter((c) => !c.coming);
  const coming = twin.chores.filter((c) => c.coming);
  const { on, toggle, ids } = usePicks<ChorePreset>(ready, (x) => x.picked || x.suggest);
  const readable = twin.pages.filter((p) => p.picked && p.kind === "page");
  const [page, setPage] = useState(twin.chores.find((c) => c.id === INBOX)?.page ?? readable[0]?.id ?? "");
  const { problem, busy, run } = useGo(twin);
  const inbox = ids.includes(INBOX);
  return (
    <div className="lm-tw-form">
      <p className="lm-tw-note">{t("twins.slip.chores.how")}</p>
      {ready.map((c) => (
        <Tick key={c.id} on={on(c)} label={c.name} sub={c.later ? `${c.does} · ${t("twins.chore.later")}` : c.does} onToggle={() => toggle(c)} />
      ))}
      {inbox ? (
        readable.length ? (
          <label>
            <span>{t("twins.slip.chores.inbox")}</span>
            <select className="lm-tw-input" value={page} onChange={(e) => setPage(e.target.value)}>
              {readable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="lm-tw-note">{t("twins.slip.chores.inbox.none")}</p>
        )
      ) : null}
      {coming.map((c) => (
        <Tick key={c.id} on={false} disabled label={c.name} sub={t("twins.chore.coming", { tool: c.tool })} onToggle={() => undefined} />
      ))}
      <Foot problem={problem}>
        <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => void run([() => api.twinChores(twin.id, ids, inbox ? page : undefined)], t("twins.slip.chores.go", { n: ids.length }))}>
          {t("twins.slip.chores.go", { n: ids.length })}
        </button>
      </Foot>
    </div>
  );
}

/** A level per channel: Auto here too is a signed limit, held in the trusted frame. */
function AutonomySlip({ twin }: { twin: TwinDetail }) {
  const set = twin.channels.filter((c) => !isWeb(c.kind));
  const [levels, setLevels] = useState<Record<string, Autonomy>>({});
  const engine = useMain((s) => s.engine);
  const { problem, busy, run } = useGo(twin);
  const levelOf = (c: TwinChannel) => levels[c.kind] ?? c.autonomy;
  const body = (c: TwinChannel): AutonomyBody => {
    const autonomy = levelOf(c);
    const bar = c.bar || BAR_DEFAULT;
    return autonomy === "auto" ? { channel: c.kind, autonomy, bar, hours: AUTO_HOURS_DEFAULT, sends: AUTO_SENDS_DEFAULT } : { channel: c.kind, autonomy, bar };
  };
  const words = t("twins.slip.autonomy.go");
  const go = () => {
    const calls = set.map((c) => () => api.twinAutonomy(twin.id, body(c)));
    const alone = set.filter((c) => levelOf(c) === "auto");
    if (!alone.length) return void run(calls, words);
    const id = `twin-auto:${twin.id}:setup`;
    sign({
      id,
      title: t("twins.auto.title", { name: alone.map((c) => channelName(c.kind)).join(comma()) }),
      meta: twin.name || t("twins.unnamed"),
      fields: set.map((c) => [channelName(c.kind), levelName(levelOf(c))] as [string, string]),
      checks: [{ text: t("twins.auto.rule", { bar: alone[0]!.bar || BAR_DEFAULT }) }, { text: t("twins.auto.ends", { hours: AUTO_HOURS_DEFAULT, sends: AUTO_SENDS_DEFAULT }) }],
      action: t("twins.auto.action"),
      simulated: !!engine?.simulated,
      onSign: async () => {
        await run(calls, words);
        return t("twins.auto.signed", { name: alone.map((c) => channelName(c.kind)).join(comma()) });
      },
    });
    openSheet(id);
  };
  return (
    <div className="lm-tw-form">
      {set.map((c) => (
        <div key={c.kind} className="lm-tw-seg" role="group" aria-label={channelName(c.kind)}>
          <span>{channelName(c.kind)}</span>
          {(byHand(c.kind) ? (["review", "assist"] as Autonomy[]) : (["review", "assist", "auto"] as Autonomy[])).map((l) => (
            <button key={l} type="button" aria-pressed={levelOf(c) === l} onClick={() => setLevels((x) => ({ ...x, [c.kind]: l }))}>
              {levelName(l)}
            </button>
          ))}
        </div>
      ))}
      {twin.channels.some((c) => byHand(c.kind)) ? <p className="lm-tw-note">{t("twins.level.byHand")}</p> : null}
      {twin.channels.some((c) => isWeb(c.kind)) ? <p className="lm-tw-note">{t("twins.level.web.says")}</p> : null}
      <Foot problem={problem}>
        <button type="button" className="lm-btn" data-primary="" disabled={busy || !set.length} onClick={go}>
          {words}
        </button>
      </Foot>
    </div>
  );
}

function MemorySlip({ twin }: { twin: TwinDetail }) {
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const { problem, busy, run } = useGo(twin);
  const on = (id: string, suggest: string, kept?: boolean) => keep[id] ?? kept ?? suggest === "keep";
  const n = twin.memory.filter((f) => on(f.id, f.suggest, f.keep)).length;
  if (!twin.memory.length) return <p className="lm-tw-note">{t("twins.slip.memory.none")}</p>;
  return (
    <div className="lm-tw-form">
      {twin.memory.map((f) => (
        <Tick key={f.id} on={on(f.id, f.suggest, f.keep)} label={f.fact} sub={f.from} why={f.reason ? t("twins.fact.drop", { why: f.reason }) : undefined} onToggle={() => setKeep((k) => ({ ...k, [f.id]: !on(f.id, f.suggest, f.keep) }))} />
      ))}
      <Foot problem={problem}>
        <button
          type="button"
          className="lm-btn"
          data-primary=""
          disabled={busy}
          onClick={() =>
            void run(
              twin.memory.map((f) => () => api.twinMemory(twin.id, { id: f.id, keep: on(f.id, f.suggest, f.keep) })),
              t("twins.slip.memory.go", { kept: n, dropped: twin.memory.length - n }),
            )
          }
        >
          {t("twins.slip.memory.go", { kept: n, dropped: twin.memory.length - n })}
        </button>
      </Foot>
    </div>
  );
}

/** Her question's busy line, for a slip's panel. */
export function useSlipBusy(): boolean {
  return useConverse((s) => s.busy);
}
