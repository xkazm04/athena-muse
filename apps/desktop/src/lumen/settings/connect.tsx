// Connecting an account (ADR 0008, ADR 0097), the one form for it: Settings and a twin's setup draw this. Gmail is the
// person's own Google client and Outlook their own Microsoft app registration (its client id, then the provider's own
// sign-in page); Slack is their app's user token and Notion its key, each pasted once, sealed by the daemon and never
// shown back.

import { useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { ConnectBody, ConnectFlow, Connection, ConnectorKind } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { wordsOf } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { Field, Refused } from "./parts";

/** The redirect the person's own Microsoft app registration names (ADR 0097). */
const OUTLOOK_REDIRECT = "http://localhost/callback";

/** How long a sign-in in the browser is waited for (ms), and how often it is asked about. */
const SIGN_IN_MS = 10 * 60 * 1000;
const POLL_MS = 1000;

export type Connectable = Exclude<ConnectorKind, "whatsapp">;

const HOW: Record<Connectable, MessageKey> = {
  gmail: "twins.connect.gmail.how",
  outlook: "twins.connect.outlook.how",
  slack: "twins.connect.slack.how",
  notion: "twins.connect.notion.how",
};
export const ACCOUNT: Record<ConnectorKind, MessageKey> = {
  gmail: "settings.accounts.gmail",
  notion: "settings.accounts.notion",
  outlook: "settings.accounts.outlook",
  slack: "settings.accounts.slack",
  whatsapp: "settings.accounts.whatsapp",
};

/** The form its provider needs, then the provider's answer. `reread` reads the accounts again, `onDone` goes on. */
export function ConnectForm({ kind, conn, reread, onDone }: { kind: Connectable; conn: Connection | undefined; reread: () => Promise<unknown>; onDone?: () => void }) {
  const [first, setFirst] = useState("");
  const [secret, setSecret] = useState("");
  const [flow, setFlow] = useState<ConnectFlow | null>(null);
  const [problem, setProblem] = useState("");
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const name = t(ACCOUNT[kind]);
  const waiting = flow?.state === "waiting" || flow?.state === "exchanging";
  const signIn = kind === "gmail" || kind === "outlook";
  /** The client of the last sign-in is still here, so nothing has to be pasted again. */
  const kept = signIn && conn !== undefined && conn.status !== "disconnected";

  const run = async (body: ConnectBody) => {
    setProblem("");
    setFlow({ state: "waiting" });
    try {
      let f = await api.connect(kind, body);
      const until = Date.now() + SIGN_IN_MS;
      while (live.current && f && (f.state === "waiting" || f.state === "exchanging") && Date.now() < until) {
        setFlow(f);
        await new Promise((r) => setTimeout(r, POLL_MS));
        f = await api.connectFlow(kind);
      }
      await reread();
      if (f?.state === "done") {
        setFlow(f);
        setFirst("");
        setSecret("");
        if (live.current) onDone?.();
      } else {
        setFlow(null);
        setProblem((f && wordsOf(f, "detail")) || t("twins.connect.failed", { name }));
      }
    } catch (e) {
      setFlow(null);
      setProblem(reasonOf(e, t("twins.connect.failed", { name })));
    }
  };

  const [a, b] = [first.trim(), secret.trim()];
  const body: ConnectBody | null = !signIn ? (a ? { key: a } : null) : a ? { client_id: a, ...(kind === "gmail" ? { client_secret: b } : {}) } : kept && !b ? {} : null;

  return (
    <form
      className="lm-st-sec"
      onSubmit={(e) => {
        e.preventDefault();
        if (body && !waiting) void run(body);
      }}
    >
      <p className="lm-st-hint">{t(HOW[kind], { redirect: OUTLOOK_REDIRECT })}</p>
      {conn?.guide ? (
        <pre className="lm-st-code" data-wraps="">
          {conn.guide}
        </pre>
      ) : null}
      {conn?.status === "needs_sign_in" ? <p className="lm-st-hint">{t("twins.connect.again", { name })}</p> : null}
      <Field label={t(signIn ? "twins.connect.clientId" : kind === "slack" ? "twins.connect.token" : "twins.connect.key")} hint={kept ? t("twins.connect.kept") : undefined}>
        {(p) => (
          <input
            {...p}
            className="lm-st-input"
            data-mono=""
            type={signIn ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={kind === "slack" ? t("twins.connect.token.placeholder") : undefined}
            value={first}
            disabled={waiting}
            onChange={(e) => setFirst(e.target.value)}
          />
        )}
      </Field>
      {kind === "gmail" ? (
        <Field label={t("twins.connect.secret")}>
          {(p) => <input {...p} className="lm-st-input" data-mono="" type="password" autoComplete="off" spellCheck={false} value={secret} disabled={waiting} onChange={(e) => setSecret(e.target.value)} />}
        </Field>
      ) : null}
      <div className="lm-st-acts">
        <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={waiting || !body}>
          {waiting ? t(signIn ? "twins.connect.waiting" : "twins.connect.checking") : t(signIn ? "twins.connect.signIn" : "twins.connect.go", { name })}
        </button>
        {waiting && flow?.url ? (
          <a className="lm-link" href={flow.url} target="_blank" rel="noreferrer">
            {t("twins.connect.page")}
          </a>
        ) : null}
        {flow?.state === "done" ? (
          <span className="lm-st-ok" role="status">
            {t("twins.connect.done", { name })}
          </span>
        ) : null}
      </div>
      <p className="lm-st-hint">{t(signIn ? "twins.connect.never" : "twins.connect.sealed")}</p>
      <Refused reason={problem} />
    </form>
  );
}
