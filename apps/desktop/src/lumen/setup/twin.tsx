// Setup · Twin (optional), after the tone. A twin drafts in the person's voice, set up per channel: email
// learns from the person's own sent Gmail or Outlook, chat from Slack or from a WhatsApp chat the person
// exported (ADR 0097, through channels.ts: the accounts `GET /connectors` lists, a line added to the twin by
// `POST /twins/{id}/channels`). Every WhatsApp draft is the person's to send by hand. The setup's twin is the person's own, in a project of its
// own (ADR 0090, 5). Its voice is what Athena read from the messages picked, each line with the messages
// it came from; its limits are signed in the trusted frame, and no channel is ever set to send alone here.
// Behind the question, the mirror: per channel, a message and the twin's draft for it, its voice in words
// and what it learned from.

import { useEffect, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { ConnectBody, Piece, Sample, TwinDetail } from "../../lib/contract";
import { andList, comma } from "../locale/format";
import { wordsOf } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Icon } from "../shell/parts";
import type { SignItem } from "../shell/types";
import { accountClosed, accountReady, addLine, connectionOf, importChat, IMPORT_MAX, OUTLOOK_REDIRECT, sampleAccount, type Account, type ImportBody } from "./channels";
import { useMain } from "../../main/store";
import { readTwin, reasonOf, useSetupData } from "./daemon";
import { OptButton } from "./kinds";
import { Glyph, Mark, type BrandId, type GlyphId } from "./marks";
import { answer, decideRest, lm, sleep, speak, useRun } from "./run";
import { line } from "../voice/lines";
import type { KindProps, LinkDef, Opt, PartDef, PhaseDef, StepDef } from "./types";
import { isPv, useWalk, val, type Json } from "./walk";

export type Channel = "chat" | "email";
const CHANNELS: Channel[] = ["chat", "email"];
const CH: Record<Channel, { label: MessageKey; mark: GlyphId }> = {
  chat: { label: "setup.twin.ch.chat", mark: "chat" },
  email: { label: "setup.twin.ch.email", mark: "mail" },
};
/** The accounts each channel may learn from (ADR 0097). */
const ACCOUNTS: Record<Channel, { v: Account; label: MessageKey; sub: MessageKey; mark: BrandId | GlyphId }[]> = {
  email: [
    { v: "gmail", label: "setup.twin.acct.gmail", sub: "setup.twin.acct.gmail.sub", mark: "gmail" },
    { v: "outlook", label: "setup.twin.acct.outlook", sub: "setup.twin.acct.outlook.sub", mark: "outlook" },
  ],
  chat: [
    { v: "slack", label: "setup.twin.acct.slack", sub: "setup.twin.acct.slack.sub", mark: "slack" },
    { v: "whatsapp", label: "setup.twin.acct.whatsapp", sub: "setup.twin.acct.whatsapp.sub", mark: "chat" },
  ],
};
type LimitId = "meet" | "money" | "personal";
const LOCKED: { id: string; label: MessageKey; lock: MessageKey }[] = [
  { id: "send", label: "setup.twin.lim.send", lock: "setup.twin.lim.send.lock" },
  { id: "new", label: "setup.twin.lim.new", lock: "setup.twin.lim.new.lock" },
];
const TOPICS: { id: LimitId; label: MessageKey; topic: MessageKey }[] = [
  { id: "meet", label: "setup.twin.lim.meet", topic: "setup.twin.topic.meet" },
  { id: "money", label: "setup.twin.lim.money", topic: "setup.twin.topic.money" },
  { id: "personal", label: "setup.twin.lim.personal", topic: "setup.twin.topic.personal" },
];
type Limits = Partial<Record<Channel, Record<LimitId, "ask" | "draft">>>;
const LIM0: Record<LimitId, "ask" | "draft"> = { meet: "ask", money: "ask", personal: "ask" };
export const EXAMPLES_MIN = 3;
export const EXAMPLES_MAX = 5;

const A = () => useWalk.getState().walk.a.twin;
const X = () => useWalk.getState().walk.x;
const twinNow = () => useSetupData.getState().twin;

/** The channels chosen (or previewed). */
export function chans(preview = true): Channel[] {
  const c = preview ? val("twin", "channels") : A().channels;
  return c === "both" ? ["chat", "email"] : c === "chat" || c === "email" ? [c] : [];
}
const chans0 = (a: Record<string, Json>): Channel[] =>
  a.channels === "both" ? ["chat", "email"] : a.channels === "chat" || a.channels === "email" ? [a.channels] : [];

/** Why chat cannot be set up here yet: neither Slack nor WhatsApp can be chosen. */
export function chatClosed(): string | null {
  return accountClosed("slack") && accountClosed("whatsapp") ? accountClosed("slack") : null;
}
/** The account a channel learns from: the one chosen, else its first. */
const acctOf = (ch: Channel): Account => {
  const v = A()[`${ch}.acct`];
  return ACCOUNTS[ch].some((o) => o.v === v) ? (v as Account) : ch === "email" ? "gmail" : "slack";
};
const ACCT_LABEL: Record<Account, MessageKey> = { gmail: "setup.twin.acct.gmail", outlook: "setup.twin.acct.outlook", slack: "setup.twin.acct.slack", whatsapp: "setup.twin.acct.whatsapp" };
/** The account as the person knows it: its address where connected, else its name. */
const acctName = (a: Account) => connectionOf(a)?.account ?? t(ACCT_LABEL[a]);
const inChannel = (ch: Channel) => (x: Sample) => ACCOUNTS[ch].some((o) => o.v === sampleAccount(x));

export const voicePieces = (tw: TwinDetail | null): Piece[] => (tw?.pieces ?? []).filter((p) => p.place === "voice");
const picked = (tw: TwinDetail | null): Sample[] => (tw?.samples ?? []).filter((s) => s.picked);

function limitsOf(): Limits {
  const v = val("twin", "limits");
  if (v && typeof v === "object" && !Array.isArray(v)) return v as unknown as Limits;
  const x = (X()["twin.lim"] ?? {}) as unknown as Limits;
  return Object.fromEntries(CHANNELS.map((ch) => [ch, { ...LIM0, ...(x[ch] ?? {}) }])) as Limits;
}
const asksOf = (ch: Channel) => [t("setup.twin.ask.new"), ...TOPICS.filter((l) => limitsOf()[ch]?.[l.id] === "ask").map((l) => t(l.label))];

// ---------- kinds ----------

const WORDS = {
  gmail: { how: "setup.twin.gmail.how", connect: "setup.twin.gmail.connect", waiting: "setup.twin.gmail.waiting", failed: "setup.twin.gmail.failed", note: "setup.twin.gmail.readOnly" },
  outlook: { how: "setup.twin.outlook.how", connect: "setup.twin.outlook.connect", waiting: "setup.twin.outlook.waiting", failed: "setup.twin.outlook.failed", note: "setup.twin.outlook.reads" },
  slack: { how: "setup.twin.slack.how", connect: "setup.twin.slack.connect", waiting: "setup.twin.slack.waiting", failed: "setup.twin.slack.failed", note: "setup.twin.slack.sealed" },
} as const satisfies Record<Exclude<Account, "whatsapp">, Record<string, MessageKey>>;

/** A connect in progress: the daemon's flow, polled until it is done or failed (three minutes at most). */
function useConnect(kind: Exclude<Account, "whatsapp">, onDone: () => void) {
  const [flow, setFlow] = useState<{ state: string; detail: string }>({ state: "idle", detail: "" });
  const run = async (body: ConnectBody) => {
    setFlow({ state: "waiting", detail: "" });
    try {
      let f = await api.connect(kind, body);
      const until = Date.now() + 180_000;
      while (f && (f.state === "waiting" || f.state === "exchanging") && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 1000));
        f = await api.connectFlow(kind);
      }
      const list = await api.connections();
      useSetupData.setState({ connections: Array.isArray(list) ? list : [] });
      setFlow({ state: f?.state ?? "failed", detail: (f && wordsOf(f, "detail")) ?? "" });
      if (f?.state === "done") onDone();
    } catch (e) {
      setFlow({ state: "failed", detail: reasonOf(e, t("setup.problem.unknown")) });
    }
  };
  return { flow, run };
}

/** One line on how the account connects, then the daemon's step-by-step, folded until it is needed. */
function Guide({ kind, lead, open }: { kind: "gmail" | "outlook" | "slack"; lead: string; open: boolean }) {
  const steps = connectionOf(kind)?.guide;
  return (
    <>
      <p>{lead}</p>
      {steps ? (
        <details className="lm-su-guide" open={open}>
          <summary>{t("setup.twin.guide")}</summary>
          <p>{steps}</p>
        </details>
      ) : null}
    </>
  );
}

/** Gmail and Outlook: the person's own client, then a sign-in on Google's or Microsoft's page. */
function SignInConnect({ kind, onDone }: { kind: "gmail" | "outlook"; onDone: () => void }) {
  const w = WORDS[kind];
  const { flow, run } = useConnect(kind, onDone);
  const [client, setClient] = useState({ id: "", secret: "" });
  // Outlook asks for its client id up front (unless one is kept); Gmail tries a kept client first.
  const fields = kind === "outlook" || flow.state === "failed";
  return (
    <div className="lm-su-connect" data-kind={kind}>
      <Guide kind={kind} lead={t(w.how, { redirect: OUTLOOK_REDIRECT })} open={fields} />
      {flow.state === "failed" ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {flow.detail || t(w.failed)}
        </p>
      ) : null}
      {fields ? (
        <div className="lm-su-client">
          <input
            className="lm-su-input"
            value={client.id}
            placeholder={t(kind === "gmail" ? "setup.twin.gmail.clientId" : "setup.twin.outlook.clientId")}
            aria-label={t(kind === "gmail" ? "setup.twin.gmail.clientId" : "setup.twin.outlook.clientId")}
            onChange={(e) => setClient({ ...client, id: e.target.value })}
          />
          {kind === "gmail" ? (
            <input
              className="lm-su-input"
              type="password"
              autoComplete="off"
              value={client.secret}
              placeholder={t("setup.twin.gmail.clientSecret")}
              aria-label={t("setup.twin.gmail.clientSecret")}
              onChange={(e) => setClient({ ...client, secret: e.target.value })}
            />
          ) : null}
        </div>
      ) : null}
      <div className="lm-su-row">
        <button
          type="button"
          className="lm-su-btn"
          data-primary=""
          data-enter=""
          disabled={flow.state === "waiting"}
          onClick={() => void run(client.id.trim() ? { client_id: client.id.trim(), ...(kind === "gmail" && client.secret ? { client_secret: client.secret } : {}) } : {})}
        >
          <Mark id={kind} />
          <span>{flow.state === "waiting" ? t(w.waiting) : t(w.connect)}</span>
        </button>
        <span className="lm-su-hint">{t(w.note)}</span>
      </div>
    </div>
  );
}

/** Slack: the user token of the person's own Slack app, pasted once and sealed by the daemon. */
function TokenConnect({ onDone }: { onDone: () => void }) {
  const w = WORDS.slack;
  const { flow, run } = useConnect("slack", onDone);
  const [key, setKey] = useState("");
  return (
    <div className="lm-su-connect" data-kind="slack">
      <Guide kind="slack" lead={t(w.how)} open />
      <label className="lm-su-apikey">
        <span className="lm-su-kl">
          <Mark id="slack" />
          {t("setup.twin.slack.token")}
        </span>
        <input
          className="lm-su-input"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          placeholder={t("setup.twin.slack.placeholder")}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && key.trim()) void run({ key: key.trim() });
          }}
        />
      </label>
      {flow.state === "failed" ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {flow.detail || t(w.failed)}
        </p>
      ) : null}
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter="" disabled={flow.state === "waiting" || !key.trim()} onClick={() => void run({ key: key.trim() })}>
          {Icon.lock}
          <span>{flow.state === "waiting" ? t(w.waiting) : t(w.connect)}</span>
        </button>
        <span className="lm-su-hint">{t(w.note)}</span>
      </div>
    </div>
  );
}

export function AccountKind({ s, cur, rec, pick, preview }: KindProps) {
  const ch = (s.id.split(".")[0] ?? "email") as Channel;
  useSetupData((d) => d.connections);
  useSetupData((d) => d.loaded);
  const [open, setOpen] = useState<Account | null>(null);
  const opts: Opt[] = ACCOUNTS[ch].map((o) => {
    const c = connectionOf(o.v);
    const ready = accountReady(o.v);
    return {
      v: o.v,
      label: c?.account ? t("setup.twin.acct.as", { name: t(o.label), account: c.account }) : t(o.label),
      sub: o.v === "whatsapp" ? t(o.sub) : ready ? t(o.v === "gmail" ? "setup.twin.acct.gmail.connected" : "setup.twin.acct.connected") : t("setup.twin.acct.notYet"),
      mark: o.mark,
      later: accountClosed(o.v) ?? undefined,
    };
  });
  // Email opens on Gmail's connect while Gmail is not connected, as the first run always did.
  const want = open ?? (ch === "email" && !accountReady("gmail") && !accountClosed("gmail") ? "gmail" : null);
  const whatsapp = ch === "chat" && !accountClosed("whatsapp");
  return (
    <div className="lm-su-acct">
      <div className="lm-su-opts" data-n={opts.length}>
        {opts.map((o, i) => (
          <OptButton
            key={String(o.v)}
            o={o}
            n={i}
            on={cur === o.v}
            rec={rec === o.v}
            preview={preview}
            onPick={() => {
              const v = o.v as Account;
              if (accountReady(v)) pick(v);
              else setOpen(v);
            }}
          />
        ))}
      </div>
      {want === "gmail" || want === "outlook" ? <SignInConnect key={want} kind={want} onDone={() => pick(want)} /> : null}
      {want === "slack" ? <TokenConnect onDone={() => pick("slack")} /> : null}
      {whatsapp ? <p className="lm-su-note">{t("setup.twin.wa.byHand")}</p> : null}
    </div>
  );
}

/** The setup's twin, made in a project of its own the first time it is needed (ADR 0090, 5). */
async function ensureTwin(): Promise<TwinDetail | null> {
  let id = useWalk.getState().walk.twinId;
  if (!id) {
    const made = await api.createTwin("");
    if (!made?.id) return null;
    id = made.id;
    useWalk.getState().set((w) => {
      w.twinId = made.id;
    });
    useSetupData.setState({ twin: made });
  }
  return readTwin(id);
}

/** The first say carries the need: with an account connected, her setup lists the sent messages to learn from. */
async function startTwin(): Promise<TwinDetail | null> {
  let tw = await ensureTwin();
  const id = tw?.id;
  if (!id) return null;
  if (tw && !(tw.samples ?? []).length) {
    let problem = "";
    await api.twinSay(id, { text: t("setup.twin.need") }, (e) => {
      if (e.type === "error") problem = e.reason;
    });
    tw = await readTwin(id);
    if (problem && !(tw?.samples ?? []).length) throw new Error(problem);
  }
  return tw;
}

/** Outlook's or Slack's line: added to the setup's twin (`POST /twins/{id}/channels`), which lists what the
 * person sent there beside the other lines' samples. Her setup hears the need first, as Gmail's read does. */
async function startLine(acct: Exclude<Account, "gmail" | "whatsapp">): Promise<TwinDetail | null> {
  const tw = await ensureTwin();
  if (!tw?.id) return null;
  if (!tw.pieces.length) await api.twinSay(tw.id, { text: t("setup.twin.need") }, () => undefined).catch(() => undefined);
  const got = await addLine(tw.id, acct);
  if (got) useSetupData.setState({ twin: got });
  return got ?? readTwin(tw.id);
}

/** The suggested few: Athena's picks, else the newest. */
const suggested = (list: Sample[]) => {
  const sug = list.filter((x) => x.suggest);
  return (sug.length ? sug : list).slice(0, 4).map((x) => x.id);
};

export function ExamplesKind({ s, cur, pick }: KindProps) {
  const ch = (s.id.split(".")[0] ?? "email") as Channel;
  const tw = useSetupData((d) => d.twin);
  useSetupData((d) => d.connections);
  const acct = acctOf(ch);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const samples = (tw?.samples ?? []).filter((x) => sampleAccount(x) === acct);
  const [sel, setSel] = useState<string[]>(Array.isArray(cur) ? (cur as string[]) : suggested(samples.filter((x) => x.picked || x.suggest)));
  useEffect(() => {
    if (!sel.length && samples.length) setSel(suggested(samples));
    // the suggestion arrives with the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples.length]);
  const closed = ch === "chat" ? chatClosed() : null;
  if (closed)
    return (
      <p className="lm-su-status" data-s="warn">
        {closed}
      </p>
    );
  const read = async () => {
    setBusy(true);
    setProblem("");
    try {
      const got = acct === "outlook" || acct === "slack" ? await startLine(acct) : await startTwin();
      if (!got || !(got.samples ?? []).some((x) => sampleAccount(x) === acct)) setProblem(got?.ask?.text ? t("setup.twin.ex.asks", { ask: got.ask.text }) : t("setup.twin.ex.none"));
    } catch (e) {
      setProblem(reasonOf(e, e instanceof Error ? e.message : t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  const learn = async () => {
    if (!tw) return;
    setBusy(true);
    setProblem("");
    try {
      // the other channel's picks stay picked: the daemon keeps the list it is given
      const others = picked(tw)
        .filter((x) => sampleAccount(x) !== acct)
        .map((x) => x.id);
      const got = await api.twinSamples(tw.id, [...others, ...sel]);
      if (got) useSetupData.setState({ twin: got });
      pick(sel.slice());
    } catch (e) {
      setProblem(reasonOf(e, t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  if (acct === "whatsapp" && !samples.length) return <ChatImportPanel />;
  if (!tw || !samples.length) {
    const ready = accountReady(acct);
    return (
      <div className="lm-su-ex">
        <p>{t(ch === "chat" ? "setup.twin.ex.read.why.chat" : "setup.twin.ex.read.why", { name: t(ACCT_LABEL[acct]) })}</p>
        <div className="lm-su-row">
          <button type="button" className="lm-su-btn" data-primary="" data-enter="" disabled={busy || !ready} onClick={() => void read()}>
            {ch === "chat" ? Glyph.chat : Glyph.mail}
            <span>{busy ? t("setup.twin.ex.reading") : t(ch === "chat" ? "setup.twin.ex.read.chat" : "setup.twin.ex.read", { name: t(ACCT_LABEL[acct]) })}</span>
          </button>
          {tw ? (
            <a className="lm-su-mini" href={`#twin/${encodeURIComponent(tw.id)}`}>
              {t("setup.twin.ex.page")}
            </a>
          ) : null}
        </div>
        {problem ? (
          <p className="lm-su-status" data-s="warn" role="alert">
            {problem}
          </p>
        ) : null}
        <p className="lm-su-note">{ready ? t("setup.twin.ex.engine") : t("setup.twin.ex.connectFirst", { name: t(ACCT_LABEL[acct]) })}</p>
      </div>
    );
  }
  const n = sel.length;
  return (
    <div className="lm-su-ex">
      <div className="lm-su-msgs">
        {samples.map((m) => {
          const on = sel.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              className="lm-su-opt"
              data-msg=""
              data-on={on ? "" : undefined}
              aria-pressed={on}
              title={m.why_not ?? m.subject}
              onClick={() => setSel(on ? sel.filter((x) => x !== m.id) : sel.length < EXAMPLES_MAX ? [...sel, m.id] : sel)}
            >
              <span className="lm-su-chk">{Glyph.check}</span>
              <span className="lm-su-ot">
                <small>{m.to ? t("setup.twin.ex.to", { to: m.to, date: m.date.slice(0, 10) }) : m.date.slice(0, 10)}</small>
                <b>{m.excerpt || m.subject}</b>
                {m.why_not ? <small className="lm-su-why">{m.why_not}</small> : null}
              </span>
            </button>
          );
        })}
      </div>
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter="" disabled={busy || n < EXAMPLES_MIN || n > EXAMPLES_MAX} onClick={() => void learn()}>
          {busy ? t("setup.twin.ex.learning") : t("setup.twin.ex.learn")}
        </button>
        <span className="lm-su-hint">{t("setup.twin.ex.count", { n, min: EXAMPLES_MIN, max: EXAMPLES_MAX })}</span>
      </div>
      {problem ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** The file the person chose, as text. */
function readText(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error ?? new Error(t("setup.problem.unknown")));
    r.readAsText(f);
  });
}

/** WhatsApp, by export: the chat's .txt dropped in, then which of its names is the person's (ADR 0097). */
function ChatImportPanel() {
  const [text, setText] = useState("");
  const [read, setRead] = useState<{ names: string[]; messages: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const send = async (body: ImportBody) => {
    setBusy(true);
    setProblem("");
    try {
      const tw = await ensureTwin();
      if (!tw) throw new Error(t("setup.problem.unknown"));
      const got = await importChat(tw.id, body);
      if (!body.me) setRead({ names: got?.names ?? [], messages: got?.messages ?? 0 });
      else {
        const after = await readTwin(tw.id);
        if (!got?.samples || !(after?.samples ?? []).some((x) => sampleAccount(x) === "whatsapp")) setProblem(t("setup.twin.wa.none"));
      }
    } catch (e) {
      setProblem(reasonOf(e, e instanceof Error ? e.message : t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > IMPORT_MAX) {
      setProblem(t("setup.twin.wa.tooBig", { mb: Math.round(IMPORT_MAX / 1_000_000) }));
      return;
    }
    try {
      const body = await readText(f);
      setText(body);
      setRead(null);
      await send({ text: body });
    } catch (e) {
      setProblem(reasonOf(e, t("setup.problem.unknown")));
    }
  };
  return (
    <div className="lm-su-ex" data-kind="whatsapp">
      <p>{t("setup.twin.wa.drop")}</p>
      <label className="lm-su-file">
        <input type="file" accept=".txt,text/plain" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} />
        <span className="lm-su-btn" data-primary={read ? undefined : ""}>
          {Glyph.chat}
          <span>{busy ? t("setup.twin.wa.reading") : t("setup.twin.wa.file")}</span>
        </span>
      </label>
      {read && text ? (
        <>
          <p className="lm-su-lead">{t("setup.twin.wa.read", { n: read.messages })}</p>
          <p>{t("setup.twin.wa.who")}</p>
          <div className="lm-su-opts" data-n={read.names.length}>
            {read.names.map((name, i) => (
              <OptButton key={name} o={{ v: name, label: name }} n={i} on={false} rec={false} preview={() => undefined} onPick={() => void send({ text, me: name })} />
            ))}
          </div>
        </>
      ) : null}
      {problem ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {problem}
        </p>
      ) : null}
      <p className="lm-su-note">{t("setup.twin.wa.byHand")}</p>
    </div>
  );
}

export function VoiceKind({ pick }: KindProps) {
  const tw = useSetupData((d) => d.twin);
  const lines = voicePieces(tw);
  const [drop, setDrop] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const n = picked(tw).length;
  const confirm = async () => {
    if (!tw) return;
    setBusy(true);
    setProblem("");
    try {
      const keep = lines.filter((p) => !drop.includes(p.id) && !p.confirmed).map((p) => p.id);
      const gone = lines.filter((p) => drop.includes(p.id) && !p.confirmed && p.origin === "athena").map((p) => p.id);
      let got: TwinDetail | undefined = tw;
      if (gone.length) got = await api.twinDrop(tw.id, gone);
      if (keep.length) got = await api.twinConfirm(tw.id, keep);
      if (got) useSetupData.setState({ twin: got });
      pick({ kept: lines.length - drop.length });
    } catch (e) {
      setProblem(reasonOf(e, t("setup.problem.unknown")));
    } finally {
      setBusy(false);
    }
  };
  if (!lines.length)
    return (
      <p className="lm-su-status" data-s="warn">
        {t("setup.twin.voice.none")}
      </p>
    );
  const backed = lines.filter((p) => (p.evidence ?? []).length > 0).length;
  return (
    <div className="lm-su-voice">
      {lines.map((p) => {
        const off = drop.includes(p.id);
        return (
          <div key={p.id} className="lm-su-trait" data-off={off ? "" : undefined}>
            <span>
              <b>{p.label}</b>
              <small>{p.evidence?.length ? t("setup.twin.voice.from", { n: p.evidence.length, of: n }) : t("setup.twin.voice.said")}</small>
              {p.quote ? <q>{p.quote}</q> : null}
            </span>
            <span className="lm-su-seg">
              <button type="button" data-on={!off ? "" : undefined} aria-pressed={!off} onClick={() => setDrop(drop.filter((x) => x !== p.id))}>
                {t("setup.twin.voice.keep")}
              </button>
              <button type="button" data-on={off ? "" : undefined} aria-pressed={off} disabled={p.confirmed} onClick={() => setDrop([...drop, p.id])}>
                {t("setup.twin.voice.drop")}
              </button>
            </span>
          </div>
        );
      })}
      <div className="lm-su-row">
        <button type="button" className="lm-su-btn" data-primary="" data-enter="" disabled={busy} onClick={() => void confirm()}>
          {t("setup.twin.voice.right")}
        </button>
        <span className="lm-su-hint">{t("setup.twin.voice.match", { n: backed, of: lines.length })}</span>
      </div>
      {problem ? (
        <p className="lm-su-status" data-s="warn" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

export function LimitsKind({ pick }: KindProps) {
  const cs = chans(false);
  const L = limitsOf();
  const closed = chatClosed();
  const flip = (ch: Channel, id: LimitId) =>
    useWalk.getState().set((w) => {
      const lim = (w.x["twin.lim"] ?? {}) as unknown as Limits;
      const now = { ...LIM0, ...(lim[ch] ?? {}) };
      now[id] = now[id] === "ask" ? "draft" : "ask";
      w.x["twin.lim"] = { ...lim, [ch]: now } as unknown as Json;
    });
  return (
    <div className="lm-su-limits">
      <div className="lm-su-lim" style={{ ["--lm-su-n" as string]: cs.length }}>
        <span />
        {cs.map((ch) => (
          <b key={ch}>{t(CH[ch].label)}</b>
        ))}
        {LOCKED.map((l) => (
          <LimitRow key={l.id} label={t(l.label)} lock={t(l.lock)}>
            {cs.map((ch) => (
              <span key={ch} className="lm-su-c">
                <span className="lm-su-lk" title={t(l.lock)}>
                  {Icon.lock}
                </span>
              </span>
            ))}
          </LimitRow>
        ))}
        {TOPICS.map((l) => (
          <LimitRow key={l.id} label={t(l.label)} lock="">
            {cs.map((ch) => (
              <span key={ch} className="lm-su-c">
                {ch === "chat" && closed ? (
                  <em className="lm-su-tag" title={closed}>
                    {t("setup.tag.later")}
                  </em>
                ) : (
                  <button type="button" className="lm-su-tog" data-ask={L[ch]?.[l.id] === "ask" ? "" : undefined} aria-pressed={L[ch]?.[l.id] === "ask"} onClick={() => flip(ch, l.id)}>
                    {L[ch]?.[l.id] === "ask" ? t("setup.twin.lim.asks") : t("setup.twin.lim.drafts")}
                  </button>
                )}
              </span>
            ))}
          </LimitRow>
        ))}
      </div>
      <div className="lm-su-row">
        <button
          type="button"
          className="lm-su-btn"
          data-primary=""
          data-enter=""
          onClick={() => pick(JSON.parse(JSON.stringify(Object.fromEntries(cs.map((ch) => [ch, L[ch]])))) as Json)}
        >
          {t("setup.twin.lim.set")}
        </button>
        <span className="lm-su-hint">{t("setup.twin.lim.hint")}</span>
      </div>
    </div>
  );
}

function LimitRow({ label, lock, children }: { label: string; lock: string; children: ReactNode }) {
  return (
    <>
      <span title={lock || undefined}>{label}</span>
      {children}
    </>
  );
}

// ---------- the signature ----------

export function twinSign(): SignItem {
  const cs = chans(false);
  const tw = twinNow();
  const email = acctOf("email");
  const chat = acctOf("chat");
  const account = acctName(email);
  const n = (ch: Channel) => picked(tw).filter(inChannel(ch)).length;
  const fields: [string, string][] = [
    [t("setup.twin.sign.f.channels"), cs.map((c) => t(CH[c].label)).join(comma()) || t("setup.twin.sign.none")],
    ...cs.map((ch): [string, string] => [
      t(CH[ch].label),
      ch === "email"
        ? t("setup.twin.sign.v.email", { account, n: n("email") })
        : (chatClosed() ?? (chat === "whatsapp" ? t("setup.twin.sign.v.whatsapp", { n: n("chat") }) : t("setup.twin.sign.v.chat", { account: acctName(chat), n: n("chat") }))),
    ]),
    [t("setup.twin.sign.f.asks"), cs.map((ch) => `${t(CH[ch].label)}: ${asksOf(ch).join(comma()).toLowerCase()}`).join(" · ")],
    [t("setup.twin.sign.f.sends"), t("setup.twin.sign.v.sends")],
  ];
  return {
    id: "lm-su-twin",
    title: t("setup.twin.sign.title"),
    meta: t("setup.twin.sign.meta", { channels: cs.map((c) => t(CH[c].label)).join(" + ") || t("setup.twin.sign.none") }),
    fields,
    checks: [
      { text: t("setup.twin.sign.c.drafts") },
      ...(cs.includes("email") ? [{ text: t(email === "outlook" ? "setup.twin.sign.c.outlook" : "setup.twin.sign.c.read", { account }) }] : []),
      ...(cs.includes("chat") && !chatClosed() && chat === "whatsapp" ? [{ text: t("setup.twin.sign.c.byHand") }] : []),
      { text: t("setup.twin.sign.c.auto") },
      { text: t("setup.twin.sign.c.remove") },
      ...(cs.includes("chat") && chatClosed() ? [{ text: chatClosed() ?? "", warn: true }] : []),
    ],
    action: t("setup.twin.sign.action"),
    simulated: false,
    onSign: async () => {
      const L = limitsOf();
      // A topic that asks first is a rule on the account; on WhatsApp every draft waits for the person anyway.
      for (const ch of cs) {
        const acct = acctOf(ch);
        if (!tw || acct === "whatsapp" || (ch === "chat" && chatClosed())) continue;
        const ask = TOPICS.filter((l) => L[ch]?.[l.id] === "ask").map((l) => t(l.topic));
        const got = await api.twinRules(tw.id, { channel: acct, ask });
        if (got) useSetupData.setState({ twin: got });
      }
      const at = new Date().toISOString();
      useWalk.getState().set((w) => {
        w.signed.twin = at;
      });
      setTimeout(() => lm().closeSheet(), lm().stilled() ? 0 : 1500);
      const P = twinPhase();
      const s = P.steps.find((x) => x.id === "store");
      if (s && useRun.getState().phase === "twin") void answer(P, s, at, "you");
      return t("setup.twin.sign.receipt");
    },
  };
}

// ---------- the phase ----------

function per(ch: Channel): StepDef[] {
  const label = t(CH[ch].label);
  return [
    {
      id: `${ch}.acct`,
      short: t("setup.twin.s.acct", { ch: label }),
      kind: "tw-account",
      slot: `${ch}.acct`,
      when: (a) => chans0(a).includes(ch),
      q: t(ch === "chat" ? "setup.twin.acct.q.chat" : "setup.twin.acct.q.email"),
      why: t(ch === "chat" ? "setup.twin.acct.why.chat" : "setup.twin.acct.why.email"),
      rec: ch === "email" ? "gmail" : accountReady("slack") ? "slack" : "whatsapp",
      noDecide: (ch === "email" ? !accountReady("gmail") : !accountReady("slack") && !!accountClosed("whatsapp")) ? t("setup.twin.acct.noDecide") : undefined,
      because: ch === "email" ? t("setup.twin.acct.because.email") : accountReady("slack") ? t("setup.twin.acct.because.chat") : t("setup.twin.acct.because.whatsapp"),
      label: (v) => t(ACCOUNTS[ch].find((o) => o.v === v)?.label ?? "setup.twin.acct.gmail"),
      said: (v) => (v === "whatsapp" ? line("setup.twin.acct.said.whatsapp") : line("setup.twin.acct.said")),
    },
    {
      id: `${ch}.ex`,
      short: t("setup.twin.s.ex", { ch: label }),
      kind: "tw-examples",
      slot: `${ch}.ex`,
      when: (a) => chans0(a).includes(ch),
      noDecide: t("setup.twin.ex.noDecide"),
      q: t(ch === "chat" ? "setup.twin.ex.q.chat" : "setup.twin.ex.q.email", { min: EXAMPLES_MIN, max: EXAMPLES_MAX }),
      why: t("setup.twin.ex.why"),
      label: (v) => t(ch === "chat" ? "setup.twin.ex.label.chat" : "setup.twin.ex.label", { n: Array.isArray(v) ? v.length : 0 }),
      said: () => line("setup.twin.ex.said"),
    },
    {
      id: `${ch}.voice`,
      short: t("setup.twin.s.voice", { ch: label }),
      kind: "tw-voice",
      slot: `${ch}.voice`,
      when: (a) => chans0(a).includes(ch),
      noUnsure: true,
      noDecide: t("setup.twin.voice.noDecide"),
      q: t(ch === "chat" ? "setup.twin.voice.q.chat" : "setup.twin.voice.q.email"),
      why: t("setup.twin.voice.why"),
      label: () =>
        voicePieces(twinNow())
          .slice(0, 2)
          .map((p) => p.label)
          .join(" · ") || t("setup.twin.voice.label"),
      // her line once a channel's voice is confirmed: email next when chat came first, else the limits
      said: () => (ch === "chat" && chans0(useWalk.getState().walk.a.twin).includes("email") ? line("setup.twin.voice.done.email") : line("setup.twin.voice.done")),
    },
  ];
}

export function twinPhase(): PhaseDef {
  const closed = chatClosed();
  const steps: StepDef[] = [
    {
      id: "channels",
      short: t("setup.twin.s.channels"),
      kind: "choice",
      slot: "tw.channels",
      q: t("setup.twin.channels.q"),
      why: t("setup.twin.channels.why"),
      opts: [
        { v: "email", label: t("setup.twin.ch.email"), sub: t("setup.twin.ch.email.sub"), mark: "mail" },
        { v: "chat", label: t("setup.twin.ch.chat"), sub: t("setup.twin.ch.chat.sub"), mark: "chat", later: closed ?? undefined },
        { v: "both", label: t("setup.twin.ch.both"), sub: t("setup.twin.ch.both.sub"), mark: "twin", later: closed ? t("setup.twin.ch.both.later") : undefined },
      ],
      rec: closed ? "email" : "both",
      because: closed ? t("setup.twin.channels.because.email") : t("setup.twin.channels.because.both"),
      resets: ["limits", "store"],
      label: (v) => (v === "both" ? t("setup.twin.ch.both.short") : v === "chat" ? t("setup.twin.ch.chat") : t("setup.twin.ch.email")),
      said: (v) =>
        v === "both" ? line("setup.twin.channels.said.both") : line("setup.twin.channels.said.one", { ch: v === "chat" ? t("setup.twin.ch.chat") : t("setup.twin.ch.email") }),
    },
    ...per("chat"),
    ...per("email"),
    {
      id: "limits",
      short: t("setup.twin.s.limits"),
      kind: "tw-limits",
      slot: "limits",
      q: t("setup.twin.limits.q"),
      why: t("setup.twin.limits.why"),
      rec: limitsOf() as unknown as Json,
      decide: async () => limitsOf() as unknown as Json,
      assume: () => limitsOf() as unknown as Json,
      label: () => t("setup.twin.limits.label"),
      said: () => line("setup.twin.limits.said"),
    },
    {
      id: "store",
      short: t("setup.twin.s.store"),
      kind: "sign",
      slot: "sign",
      noDecide: t("setup.sign.noDecide"),
      q: t("setup.twin.store.q"),
      why: t("setup.twin.store.why"),
      label: () => t("setup.twin.store.label"),
    },
  ];
  return {
    id: "twin",
    label: t("setup.twin"),
    need: t("setup.optional"),
    head: { kicker: [t("setup.kicker"), t("setup.firstRun"), t("setup.twin.kicker")], title: t("setup.twin.title"), em: t("setup.twin.title.em") },
    steps,
    hi: (first, cur) => (first ? line("setup.twin.hi") : line("setup.resume", { step: (cur?.short ?? "").toLowerCase() })),
    skip: { label: t("setup.twin.skip"), run: () => skipTwin() },
    more: () => (
      <>
        <p className="lm-su-lead">{t("setup.twin.more.lead")}</p>
        <p>{t("setup.twin.more.body")}</p>
        <p className="lm-su-note">{t("setup.twin.more.project")}</p>
      </>
    ),
    finish: async () => {
      useWalk.getState().set((w) => {
        w.done.twin = true;
        w.twinSkipped = false;
      });
      const id = useWalk.getState().walk.twinId;
      if (id) await readTwin(id); // what is left is said from how it stands now
      void speak(twinLeft(twinNow()) === "nothing" ? line("setup.twin.finish") : line("setup.twin.finish.left"));
      await sleep(1500);
      if (useRun.getState().phase === "twin") lm().goSetup("ready");
    },
    prompts: [
      { label: t("setup.twin.prompt.never"), run: () => void speak(line("setup.twin.prompt.never.a"), { you: t("setup.twin.prompt.never") }) },
      { label: t("setup.twin.prompt.rest"), run: () => decideRest(twinPhase()) },
      { label: t("setup.twin.skip"), run: () => skipTwin() },
    ],
  };
}

export function skipTwin(): void {
  useWalk.getState().set((w) => {
    if (!w.done.twin) w.twinSkipped = true;
  });
  lm().goSetup("ready");
}

export const twinSummary = () =>
  t("setup.twin.summary", {
    channels: andList(chans(false).map((c) => t(CH[c].label).toLowerCase())),
  });

/** What is left before the twin drafts: the setup learns its voice and signs its limits, and on its own page it
 *  is finished, rehearsed once and set live (`twins/rehearse.py`, `go_live`). */
export type TwinLeft = "finish" | "rehearse" | "live" | "paused" | "nothing" | "unread";

export function twinLeft(tw: TwinDetail | null): TwinLeft {
  if (!tw) return "unread";
  if (tw.state === "live") return "nothing";
  if (tw.state === "paused") return "paused";
  if (!tw.ready) return "finish";
  return tw.rehearsal?.turns?.some((x) => x.side === "twin") ? "live" : "rehearse";
}

const LEFT: Record<TwinLeft, MessageKey> = {
  finish: "setup.twin.left.finish",
  rehearse: "setup.twin.left.rehearse",
  live: "setup.twin.left.live",
  paused: "setup.twin.left.paused",
  nothing: "setup.ready.twinSigned",
  unread: "setup.twin.left.unread",
};
export const twinLeftWords = () => t(LEFT[twinLeft(twinNow())]);

/** Opens the twin's own page, where what is left is done. */
export function openTwin(): void {
  const id = useWalk.getState().walk.twinId;
  if (id) useMain.getState().navigate({ view: "twin", id });
}

// ---------- the twin in the whole blueprint ----------

export function twinParts(): PartDef[] {
  const done = () => !!useWalk.getState().walk.done.twin;
  return [
    {
      id: "twin",
      size: "big",
      ph: "twin",
      at: { all: [50, 82] },
      title: t("setup.part.twin"),
      state: () => (done() ? "live" : "later"),
      draw: () => ({ mark: "twin", label: done() ? t("setup.part.twin.label.on") : t("setup.part.twin.label"), value: done() ? twinSummary() : t("setup.part.twin.none") }),
      open: () => <p>{done() ? t("setup.part.twin.open.on", { what: twinSummary(), left: twinLeftWords() }) : t("setup.part.twin.open")}</p>,
    },
    ...CHANNELS.map(
      (ch): PartDef => ({
        id: `tw-${ch}`,
        size: "sm",
        ph: "twin",
        at: { all: [76, ch === "chat" ? 75 : 89] },
        title: t(CH[ch].label),
        state: () => (done() && chans(false).includes(ch) ? "set" : "later"),
        draw: () => {
          const on = done() && chans(false).includes(ch);
          const acct = acctOf(ch);
          return {
            mark: on ? (ACCOUNTS[ch].find((o) => o.v === acct)?.mark ?? CH[ch].mark) : CH[ch].mark,
            label: t(CH[ch].label),
            value: on ? (ch === "chat" && chatClosed() ? t("setup.tag.later") : acctName(acct)) : t("setup.part.twin.notSet"),
          };
        },
      }),
    ),
  ];
}

export function twinLinks(): LinkDef[] {
  const done = () => !!useWalk.getState().walk.done.twin;
  return [
    { id: "a-twin", from: "privacy", to: "twin", modes: ["all"], state: () => (done() ? "set" : "later") },
    ...CHANNELS.map(
      (ch): LinkDef => ({ id: `twin-${ch}`, from: "twin", to: `tw-${ch}`, modes: ["all"], state: () => (done() && chans(false).includes(ch) ? "set" : "later") }),
    ),
  ];
}

// ---------- the mirror behind the question ----------

export function Mirror() {
  const tw = useSetupData((d) => d.twin);
  useSetupData((d) => d.connections);
  const walk = useWalk((s) => s.walk);
  useWalk((s) => s.pv);
  const [preview, setPreview] = useState<{ inbound: string; text: string } | null>(null);
  const [previewWhy, setPreviewWhy] = useState("");
  const voiced = walk.a.twin["email.voice"] !== undefined;
  useEffect(() => {
    if (!tw?.id || !voiced) return;
    let live = true;
    api.twinPreview(tw.id).then(
      (p) => live && p && setPreview({ inbound: p.inbound, text: p.text }),
      (e) => live && setPreviewWhy(reasonOf(e, "")),
    );
    return () => {
      live = false;
    };
  }, [tw?.id, voiced]);
  const shown = chans(true).length ? chans(true) : CHANNELS;
  const pv = (...ids: string[]) => (ids.some((id) => isPv("twin", id)) ? "" : undefined);
  const col = (ch: Channel) => {
    const on = chans(true).includes(ch);
    const learned = picked(tw).filter(inChannel(ch));
    const lines = learned.length ? voicePieces(tw) : [];
    const acct = walk.a.twin[`${ch}.acct`];
    const acctDef = ACCOUNTS[ch].find((o) => o.v === acct);
    const closed = ch === "chat" ? chatClosed() : null;
    const held = asksOf(ch).slice(1);
    const draft = ch === "email" ? preview : null;
    return (
      <div key={ch} className="lm-su-mcol" data-ch={ch} data-on={on ? "" : undefined}>
        <div className="lm-su-mh" data-slot={`${ch}.acct`} data-pv={pv(`${ch}.acct`)}>
          <Mark id={acctDef?.mark ?? CH[ch].mark} />
          <b>{t(CH[ch].label)}</b>
          <small>{closed ? t("setup.tag.later") : acctDef ? acctName(acctDef.v) : t("setup.twin.m.account")}</small>
        </div>
        <div className="lm-su-min">
          <small>{t("setup.twin.m.incoming")}</small>
          <p>{draft ? draft.inbound : closed ? closed : t("setup.twin.m.incoming.none")}</p>
        </div>
        <div className="lm-su-mout" data-slot={`${ch}.voice`} data-pv={pv(`${ch}.voice`)} data-set={lines.length ? "" : undefined}>
          <small>{draft ? t("setup.twin.m.draft") : t("setup.twin.m.draft.none")}</small>
          {draft ? <p>{draft.text}</p> : <p className="lm-su-empty">{on ? t("setup.twin.m.draft.after") : t("setup.twin.m.draft.choose")}</p>}
          {previewWhy && ch === "email" ? <p className="lm-su-empty">{previewWhy}</p> : null}
          {acct === "whatsapp" && on ? <p className="lm-su-held">{t("setup.twin.m.byHand")}</p> : null}
          {held.length && on && !closed ? (
            <p className="lm-su-held" title={t("setup.twin.m.held.title")}>
              {t("setup.twin.m.held", { what: held.join(comma()).toLowerCase() })}
            </p>
          ) : null}
        </div>
        <div className="lm-su-mvoice">
          {lines.length ? (
            lines.map((p) => <i key={p.id}>{p.label}</i>)
          ) : (
            <span className="lm-su-empty">{t("setup.twin.m.voice.none", { ch: t(CH[ch].label).toLowerCase() })}</span>
          )}
        </div>
        <div className="lm-su-learn" data-slot={`${ch}.ex`} data-pv={pv(`${ch}.ex`)}>
          <small>{learned.length ? t("setup.twin.m.learned", { n: learned.length }) : t("setup.twin.m.learns", { min: EXAMPLES_MIN, max: EXAMPLES_MAX })}</small>
          <div>
            {learned.map((m) => (
              <q key={m.id}>{m.excerpt || m.subject}</q>
            ))}
          </div>
        </div>
        <div className="lm-su-mf">
          <span className="lm-su-match">
            {lines.map((p) => (
              <i key={p.id} data-on={(p.evidence ?? []).length ? "" : undefined} />
            ))}
            <span>
              {lines.length ? t("setup.twin.voice.match", { n: lines.filter((p) => (p.evidence ?? []).length).length, of: lines.length }) : t("setup.twin.m.noExamples")}
            </span>
          </span>
          <span className="lm-su-send">
            {Icon.lock}
            {t("setup.twin.m.send")}
          </span>
        </div>
      </div>
    );
  };
  const c = walk.a.twin.channels;
  const asks = walk.a.twin.limits ? new Set(chans(false).flatMap((ch) => asksOf(ch))).size : 0;
  return (
    <div className="lm-su-view">
      <div className="lm-su-vhead">
        <small>{t("setup.twin.m.head")}</small>
        <span>{t("setup.twin.m.sub")}</span>
        <span className="lm-su-sp" />
        <div className="lm-su-chips">
          <span className="lm-su-chip" data-slot="tw.channels" data-set={c ? "" : undefined} data-pv={pv("channels")}>
            {Glyph.twin}
            {c === "both" ? t("setup.twin.ch.both.short") : c === "chat" ? t("setup.twin.ch.chat") : c === "email" ? t("setup.twin.ch.email") : t("setup.twin.m.chip.channels")}
          </span>
          <span className="lm-su-chip" data-slot="limits" data-set={walk.a.twin.limits ? "" : undefined}>
            {Icon.lock}
            {walk.a.twin.limits ? t("setup.twin.m.chip.asks", { n: asks }) : t("setup.twin.m.chip.limits")}
          </span>
          <span className="lm-su-chip" data-slot="sign" data-set={walk.signed.twin ? "" : undefined} data-sign="">
            {Glyph.check}
            {walk.signed.twin ? t("setup.twin.m.chip.signed") : t("setup.twin.m.chip.sign")}
          </span>
        </div>
      </div>
      <div className="lm-su-mirror" data-n={shown.length}>
        {shown.map(col)}
      </div>
    </div>
  );
}
