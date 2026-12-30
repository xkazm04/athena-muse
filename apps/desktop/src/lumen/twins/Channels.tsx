// A twin's channels: each line it speaks on, its level and its rules, and the lines it may be given.
// A level is set here: Review or Assist at once; Auto only through the trusted frame, as a signed limit
// (ADR 0036). WhatsApp works at Review or Assist and never alone, since the person sends every message
// there by hand. A web channel has no level. Rules name who (Gmail, Outlook) and what (every line but
// WhatsApp); on Slack the twin writes in the conversation picked, so its rules name topics, never people.

import { useState } from "react";
import * as api from "../../lib/api";
import type { Autonomy, ChannelKind, TwinChannel, TwinDetail, TwinRule } from "../../lib/contract";
import { AUTO_HOURS_DEFAULT, AUTO_SENDS_DEFAULT, BAR_MAX, BAR_MIN } from "../../lib/contract";
import { useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { drill, openSheet, sign } from "../shell/state";
import { ConnectForm, ImportChat } from "./connect";
import { byHand, channelLevel, channelName, isWeb, levelName, levelSays, statusName, when } from "./format";
import { Chip, Problem } from "./parts";
import { change, keepTwin, useTwinsData } from "./store";

const LEVELS: Autonomy[] = ["review", "assist", "auto"];
/** The lines a person adds to a twin themselves. */
const ADDABLE = ["gmail", "outlook", "slack", "whatsapp"] as const;
type Addable = (typeof ADDABLE)[number];
const RULED: ChannelKind[] = ["gmail", "outlook", "slack"];

/** The rows of `panel`: each line with its level; with `adds`, also the lines it may be given. What a row opens stands
 *  beside that panel. */
export function ChannelRows({ twin, panel, adds = false }: { twin: TwinDetail; panel: string; adds?: boolean }) {
  const has = new Set(twin.channels.map((c) => c.kind));
  const more = adds ? ADDABLE.filter((k) => !has.has(k)) : [];
  return (
    <div className="lm-tw-channels">
      <ul className="lm-tw-list">
        {twin.channels.map((c) => (
          <li key={c.kind} className="lm-tw-item">
            <button type="button" className="lm-tw-item__main" onClick={() => drill(channelName(c.kind), <ChannelEditor twinId={twin.id} kind={c.kind} />, panel)}>
              <b>{c.account ? t("twins.channel.as", { name: channelName(c.kind), account: c.account }) : channelName(c.kind)}</b>
              <small>
                {channelLevel(c)}
                {c.grant ? ` · ${t("twins.grant.left", { left: c.grant.left, sends: c.grant.sends, until: when(c.grant.until) })}` : ""}
                {c.rules?.length ? ` · ${t("twins.rules.n", { n: c.rules.length })}` : ""}
              </small>
            </button>
            <span className="lm-tw-item__end">
              <Chip tone={c.status === "connected" ? (c.health === "stale" ? "warn" : "good") : "bad"}>{statusName(c.status)}</Chip>
            </span>
          </li>
        ))}
      </ul>
      {more.length ? (
        <div className="lm-tw-acts" role="group" aria-label={t("twins.add.label")}>
          {more.map((k) => (
            <button key={k} type="button" className="lm-btn" onClick={() => drill(t("twins.add.title", { name: channelName(k) }), <AddLine twinId={twin.id} kind={k} />, panel)}>
              {t("twins.add", { name: channelName(k) })}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A line given to the twin: connected first (or a chat dropped in), then what was sent there is read. */
export function AddLine({ twinId, kind }: { twinId: string; kind: Addable }) {
  const conn = useTwinsData((s) => s.connections.value?.find((c) => c.kind === kind));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState(false);
  if (kind === "whatsapp") return <ImportChat twinId={twinId} />;
  const add = async () => {
    setBusy(true);
    setProblem(await change(() => api.twinChannel(twinId, kind)));
    setAdded(true);
    setBusy(false);
  };
  const connected = conn?.status === "connected";
  return (
    <div className="lm-tw-form">
      {connected ? (
        <>
          <p>{t("twins.add.read", { name: channelName(kind), account: conn?.account ?? channelName(kind) })}</p>
          <div className="lm-tw-acts">
            <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => void add()}>
              {busy ? t("twins.add.reading") : t("twins.add.go", { name: channelName(kind) })}
            </button>
          </div>
          {added && !problem ? <p className="lm-tw-note">{t("twins.add.done", { name: channelName(kind) })}</p> : null}
          <Problem text={problem} />
        </>
      ) : (
        <ConnectForm kind={kind} onDone={() => void add()} />
      )}
    </div>
  );
}

/** One line: its level (Auto through the frame), the bar, its split, its rules and its account. */
export function ChannelEditor({ twinId, kind }: { twinId: string; kind: ChannelKind }) {
  const twin = useTwinsData((s) => s.twins[twinId]?.value ?? null);
  const engine = useMain((s) => s.engine);
  const c = twin?.channels.find((x) => x.kind === kind) ?? null;
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  if (!twin || !c) return <p className="lm-tw-note">{t("twins.channel.gone")}</p>;

  const set = async (picked: Autonomy, bar = c.bar, split = c.split) => {
    // With a split, the line's own level is the one that may send alone, as the setup sets it.
    const level: Autonomy = split ? (split.first_message === "auto" || split.reply === "auto" ? "auto" : split.first_message) : picked;
    if (level === "auto") {
      // Sending alone is a signed limit: the frame holds it with its time and its number of messages.
      const id = `twin-auto:${twinId}:${kind}`;
      sign({
        id,
        title: t("twins.auto.title", { name: channelName(kind) }),
        meta: twin.name || t("twins.unnamed"),
        fields: [
          [t("twins.card.channel"), channelName(kind)],
          [t("twins.auto.level"), split ? t("twins.level.split", { first: levelName(split.first_message), reply: levelName(split.reply) }) : levelName("auto")],
          [t("twins.auto.bar"), String(bar)],
          [t("twins.auto.hours"), t("twins.hours", { n: AUTO_HOURS_DEFAULT })],
          [t("twins.auto.sends"), t("twins.count", { n: AUTO_SENDS_DEFAULT })],
        ],
        checks: [{ text: t("twins.auto.rule", { bar }) }, { text: t("twins.auto.ends", { hours: AUTO_HOURS_DEFAULT, sends: AUTO_SENDS_DEFAULT }) }],
        action: t("twins.auto.action"),
        simulated: !!engine?.simulated,
        onSign: async () => {
          const got = await api.twinAutonomy(twinId, { channel: kind, autonomy: level, bar, ...(split ? { split } : {}), hours: AUTO_HOURS_DEFAULT, sends: AUTO_SENDS_DEFAULT });
          keepTwin(got);
          return t("twins.auto.signed", { name: channelName(kind) });
        },
      });
      openSheet(id);
      return;
    }
    setBusy(true);
    setProblem(await change(() => api.twinAutonomy(twinId, { channel: kind, autonomy: level, bar, ...(split ? { split } : {}) })));
    setBusy(false);
  };

  const levels = byHand(kind) ? LEVELS.filter((l) => l !== "auto") : LEVELS;
  const splitOn = !!c.split;
  return (
    <div className="lm-tw-editor">
      <dl className="lm-fields">
        <div>
          <dt>{t("twins.channel.account")}</dt>
          <dd>{c.account || t("twins.someone")}</dd>
        </div>
        <div>
          <dt>{t("twins.channel.status")}</dt>
          <dd>{statusName(c.status)}</dd>
        </div>
        {c.scope ? (
          <div>
            <dt>{t("twins.channel.scope")}</dt>
            <dd>{c.scope}</dd>
          </div>
        ) : null}
        {c.last_at ? (
          <div>
            <dt>{t("twins.channel.last")}</dt>
            <dd>{when(c.last_at)}</dd>
          </div>
        ) : null}
        {c.grant ? (
          <div>
            <dt>{t("twins.channel.grant")}</dt>
            <dd>{t("twins.grant.left", { left: c.grant.left, sends: c.grant.sends, until: when(c.grant.until) })}</dd>
          </div>
        ) : null}
      </dl>
      {c.status === "needs_sign_in" && (kind === "gmail" || kind === "outlook") ? <ConnectForm kind={kind} /> : null}
      {isWeb(kind) ? (
        <p className="lm-tw-note">{t("twins.level.web.says")}</p>
      ) : (
        <section className="lm-tw-sec" aria-label={t("twins.level.label")}>
          <h4>{t("twins.level.label")}</h4>
          <Seg label={splitOn ? t("twins.split.first") : t("twins.level.label")} value={splitOn ? c.split!.first_message : c.autonomy} levels={levels} disabled={busy} onPick={(v) => void set(splitOn ? c.autonomy : v, c.bar, splitOn ? { first_message: v, reply: c.split!.reply } : undefined)} />
          {splitOn ? <Seg label={t("twins.split.reply")} value={c.split!.reply} levels={levels} disabled={busy} onPick={(v) => void set(c.autonomy, c.bar, { first_message: c.split!.first_message, reply: v })} /> : null}
          {byHand(kind) ? (
            <p className="lm-tw-note">{t("twins.level.byHand")}</p>
          ) : (
            <>
              <label className="lm-tw-check">
                <input type="checkbox" checked={splitOn} disabled={busy} onChange={() => void set(c.autonomy, c.bar, splitOn ? undefined : { first_message: c.autonomy, reply: c.autonomy })} />
                <span>{t("twins.split.toggle")}</span>
              </label>
              <p className="lm-tw-note">{levelSays(splitOn && c.split!.reply === "auto" ? "auto" : c.autonomy, c.bar)}</p>
              <Bar channel={c} busy={busy} onSet={(bar) => void set(c.autonomy, bar, c.split)} />
            </>
          )}
        </section>
      )}
      {RULED.includes(kind) ? <Rules twinId={twinId} channel={c} /> : null}
      {kind === "whatsapp" ? (
        <section className="lm-tw-sec" aria-label={t("twins.wa.again.title")}>
          <h4>{t("twins.wa.again.title")}</h4>
          <ImportChat twinId={twinId} />
        </section>
      ) : null}
      <Problem text={problem} />
    </div>
  );
}

function Seg({ label, value, levels, disabled, onPick }: { label: string; value: Autonomy; levels: Autonomy[]; disabled: boolean; onPick: (v: Autonomy) => void }) {
  return (
    <div className="lm-tw-seg" role="group" aria-label={label}>
      <span>{label}</span>
      {levels.map((l) => (
        <button key={l} type="button" aria-pressed={value === l} disabled={disabled} onClick={() => value !== l && onPick(l)}>
          {levelName(l)}
        </button>
      ))}
    </div>
  );
}

function Bar({ channel, busy, onSet }: { channel: TwinChannel; busy: boolean; onSet: (bar: number) => void }) {
  return (
    <div className="lm-tw-bar" role="group" aria-label={t("twins.auto.bar")}>
      <span>{t("twins.auto.bar")}</span>
      <button type="button" className="lm-btn" aria-label={t("twins.bar.lower")} disabled={busy || channel.bar <= BAR_MIN} onClick={() => onSet(Math.max(BAR_MIN, channel.bar - 5))}>
        −
      </button>
      <b>{channel.bar}</b>
      <button type="button" className="lm-btn" aria-label={t("twins.bar.raise")} disabled={busy || channel.bar >= BAR_MAX} onClick={() => onSet(Math.min(BAR_MAX, channel.bar + 5))}>
        +
      </button>
    </div>
  );
}

const list = (s: string) =>
  s
    .split(/[,،]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** The channel's own rule (every conversation): who it may write to alone, what it may handle, what it asks first. */
function Rules({ twinId, channel }: { twinId: string; channel: TwinChannel }) {
  const own: TwinRule = channel.rules?.find((r) => !r.thread) ?? {};
  const slack = channel.kind === "slack";
  const [to, setTo] = useState((own.to ?? []).join(comma()));
  const [topics, setTopics] = useState((own.topics ?? []).join(comma()));
  const [ask, setAsk] = useState((own.ask ?? []).join(comma()));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const save = async () => {
    setBusy(true);
    setSaved(false);
    const body = { channel: channel.kind, ...(slack ? {} : { to: list(to) }), topics: list(topics), ask: list(ask) };
    const why = await change(() => api.twinRules(twinId, body));
    setProblem(why);
    setSaved(!why);
    setBusy(false);
  };
  const threads = (channel.rules ?? []).filter((r) => r.thread).length;
  return (
    <form
      className="lm-tw-sec lm-tw-form"
      aria-label={t("twins.rules.title")}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h4>{t("twins.rules.title")}</h4>
      <p className="lm-tw-note">{slack ? t("twins.rules.slack") : t("twins.rules.how")}</p>
      {slack ? null : (
        <label>
          <span>{t("twins.rules.to")}</span>
          <input className="lm-tw-input" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      )}
      <label>
        <span>{t("twins.rules.topics")}</span>
        <input className="lm-tw-input" value={topics} onChange={(e) => setTopics(e.target.value)} />
      </label>
      <label>
        <span>{t("twins.rules.ask")}</span>
        <input className="lm-tw-input" value={ask} onChange={(e) => setAsk(e.target.value)} />
      </label>
      <div className="lm-tw-acts">
        <button type="submit" className="lm-btn" disabled={busy}>
          {t("twins.rules.save")}
        </button>
        {saved ? <span className="lm-tw-note">{t("twins.rules.saved")}</span> : null}
        {threads ? <span className="lm-tw-note">{t("twins.rules.threads", { n: threads })}</span> : null}
      </div>
      <Problem text={problem} />
    </form>
  );
}
