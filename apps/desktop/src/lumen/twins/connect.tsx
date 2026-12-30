// Connecting an account a twin speaks on, and dropping in a WhatsApp chat (ADR 0008, ADR 0097). Gmail is
// the person's own Google client and Outlook their own Microsoft app registration (its client id, then the
// provider's own sign-in page); Slack is their app's user token and Notion its key, each pasted once,
// sealed by the daemon and never shown back. WhatsApp has no door: the person exports a chat on their
// phone and drops the .txt here, then says which name is theirs. Every WhatsApp draft is theirs to send.

import { useState } from "react";
import * as api from "../../lib/api";
import type { ChatImport, ConnectBody, ConnectFlow, ConnectorKind } from "../../lib/contract";
import { IMPORT_MAX } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { wordsOf } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { channelName } from "./format";
import { Problem } from "./parts";
import { loadConnections, loadTwin, useTwinsData } from "./store";

/** The redirect the person's own Microsoft app registration names (ADR 0097). */
const OUTLOOK_REDIRECT = "http://localhost/callback";

/** How long a sign-in in the browser is waited for (ms), and how often it is asked about. */
const SIGN_IN_MS = 10 * 60 * 1000;
const POLL_MS = 1000;

type Connectable = Exclude<ConnectorKind, "whatsapp">;

const HOW: Record<Connectable, MessageKey> = {
  gmail: "twins.connect.gmail.how",
  outlook: "twins.connect.outlook.how",
  slack: "twins.connect.slack.how",
  notion: "twins.connect.notion.how",
};

/** Connects one account: the form its provider needs, then the provider's answer. */
export function ConnectForm({ kind, onDone }: { kind: Connectable; onDone?: () => void }) {
  const conn = useTwinsData((s) => s.connections.value?.find((c) => c.kind === kind));
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [flow, setFlow] = useState<ConnectFlow | null>(null);
  const [problem, setProblem] = useState("");
  const waiting = flow?.state === "waiting" || flow?.state === "exchanging";
  const signIn = kind === "gmail" || kind === "outlook";

  const run = async (body: ConnectBody) => {
    setProblem("");
    setFlow({ state: "waiting" });
    try {
      let f = await api.connect(kind, body);
      const until = Date.now() + SIGN_IN_MS;
      while (f && (f.state === "waiting" || f.state === "exchanging") && Date.now() < until) {
        setFlow(f);
        await new Promise((r) => setTimeout(r, POLL_MS));
        f = await api.connectFlow(kind);
      }
      await loadConnections();
      if (f?.state === "done") {
        setFlow(f);
        onDone?.();
      } else {
        setFlow(null);
        setProblem((f && wordsOf(f, "detail")) || t("twins.connect.failed", { name: channelName(kind) }));
      }
    } catch (e) {
      setFlow(null);
      setProblem(reasonOf(e, t("twins.connect.failed", { name: channelName(kind) })));
    }
  };

  const body: ConnectBody | null =
    kind === "gmail" ? (a.trim() ? { client_id: a.trim(), client_secret: b.trim() } : conn?.status === "needs_sign_in" ? {} : null) : kind === "outlook" ? (a.trim() ? { client_id: a.trim() } : null) : a.trim() ? { key: a.trim() } : null;

  return (
    <form
      className="lm-tw-form"
      data-kind={kind}
      onSubmit={(e) => {
        e.preventDefault();
        if (body) void run(body);
      }}
    >
      <p>{t(HOW[kind], { redirect: OUTLOOK_REDIRECT })}</p>
      {conn?.guide ? <p className="lm-tw-note">{conn.guide}</p> : null}
      {conn?.status === "needs_sign_in" ? <p className="lm-tw-note">{t("twins.connect.again", { name: channelName(kind) })}</p> : null}
      {kind === "gmail" || kind === "outlook" ? (
        <label>
          <span>{t("twins.connect.clientId")}</span>
          <input className="lm-tw-input" value={a} autoComplete="off" spellCheck={false} onChange={(e) => setA(e.target.value)} />
        </label>
      ) : (
        <label>
          <span>{t(kind === "slack" ? "twins.connect.token" : "twins.connect.key")}</span>
          <input className="lm-tw-input" type="password" value={a} autoComplete="off" spellCheck={false} placeholder={kind === "slack" ? t("twins.connect.token.placeholder") : undefined} onChange={(e) => setA(e.target.value)} />
        </label>
      )}
      {kind === "gmail" ? (
        <label>
          <span>{t("twins.connect.secret")}</span>
          <input className="lm-tw-input" type="password" value={b} autoComplete="off" spellCheck={false} onChange={(e) => setB(e.target.value)} />
        </label>
      ) : null}
      <div className="lm-tw-acts">
        <button type="submit" className="lm-btn" data-primary="" disabled={waiting || !body}>
          {waiting ? t(signIn ? "twins.connect.waiting" : "twins.connect.checking") : t(signIn ? "twins.connect.signIn" : "twins.connect.go", { name: channelName(kind) })}
        </button>
        {waiting && flow?.url ? (
          <a className="lm-link" href={flow.url} target="_blank" rel="noreferrer">
            {t("twins.connect.page")}
          </a>
        ) : null}
        {flow?.state === "done" ? <span className="lm-tw-note">{t("twins.connect.done", { name: channelName(kind) })}</span> : null}
      </div>
      <p className="lm-tw-note">{t(kind === "slack" || kind === "notion" ? "twins.connect.sealed" : "twins.connect.never")}</p>
      <Problem text={problem} />
    </form>
  );
}

function readText(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result ?? ""));
    r.onerror = () => reject(r.error ?? new Error(t("twins.problem.unreachable")));
    r.readAsText(f);
  });
}

/** WhatsApp, by export: the chat's .txt, then which of its names is the person's, then what was kept. */
export function ImportChat({ twinId }: { twinId: string }) {
  const [text, setText] = useState("");
  const [read, setRead] = useState<ChatImport | null>(null);
  const [kept, setKept] = useState<ChatImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const send = async (body: { text: string; me?: string }) => {
    setBusy(true);
    setProblem("");
    try {
      const got = await api.importChat(twinId, body);
      if (body.me) {
        setKept(got ?? null);
        await loadTwin(twinId);
      } else setRead(got ?? null);
    } catch (e) {
      setProblem(reasonOf(e, t("twins.problem.unreachable")));
    } finally {
      setBusy(false);
    }
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setRead(null);
    setKept(null);
    if (f.size > IMPORT_MAX) {
      setProblem(t("twins.wa.tooBig", { mb: Math.round(IMPORT_MAX / 1_000_000) }));
      return;
    }
    try {
      const body = await readText(f);
      setText(body);
      await send({ text: body });
    } catch (e) {
      setProblem(reasonOf(e, t("twins.problem.unreachable")));
    }
  };

  return (
    <div className="lm-tw-form" data-kind="whatsapp">
      <p>{t("twins.wa.how")}</p>
      <label className="lm-tw-file">
        <span>{busy ? t("twins.wa.reading") : t("twins.wa.file")}</span>
        <input type="file" accept=".txt,text/plain" disabled={busy} onChange={(e) => void choose(e.target.files?.[0])} />
      </label>
      {read && !kept ? (
        <>
          <p className="lm-tw-lead">{t("twins.wa.read", { n: read.messages })}</p>
          <p>{t("twins.wa.who")}</p>
          <div className="lm-tw-acts" role="group" aria-label={t("twins.wa.who")}>
            {read.names.map((name) => (
              <button key={name} type="button" className="lm-btn" disabled={busy} onClick={() => void send({ text, me: name })}>
                {name}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {kept ? (
        <dl className="lm-fields" aria-label={t("twins.wa.kept")}>
          <div>
            <dt>{t("twins.wa.kept.messages")}</dt>
            <dd>{t("twins.count", { n: kept.messages })}</dd>
          </div>
          <div>
            <dt>{t("twins.wa.kept.samples")}</dt>
            <dd>{t("twins.count", { n: kept.samples ?? 0 })}</dd>
          </div>
        </dl>
      ) : null}
      {kept ? <p className="lm-tw-note">{t("twins.wa.again")}</p> : null}
      <p className="lm-tw-note">{t("twins.byHand", { channel: channelName("whatsapp") })}</p>
      <Problem text={problem} />
    </div>
  );
}
