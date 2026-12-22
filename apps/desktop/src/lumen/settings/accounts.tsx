// Settings · Connected accounts (ADR 0008, 0097): Gmail and Outlook sign in on the provider's own page
// with the person's own client, Notion and Slack take a pasted key, and WhatsApp says why it has nothing
// to connect. A credential is sealed by the daemon and never comes back: a row says whether one is kept,
// for which account, and when it was last checked. Writing (sending) stays off until a twin needs it.

import { useEffect, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { ConnectBody, Connection, ConnectorKind } from "../../lib/contract";
import { comma } from "../locale/format";
import { wordsOf } from "../locale/said";
import { t, wordsDir, type MessageKey } from "../locale/t";
import { Brand, Glyph } from "../setup/marks";
import { Field, Glance, Refused, Section, when } from "./parts";
import { createRead, panelState, reasonOf, useWrites } from "./reads";
import type { ItemDef, Standing } from "./types";

export const useConnections = createRead(async () => {
  const list = await api.connections();
  return Array.isArray(list) ? list : [];
});

/** WhatsApp's reason, in the daemon's words (it answers 501 for a kind with nothing to connect). */
export const useWhatsApp = createRead(async () => {
  try {
    await api.connectFlow("whatsapp");
    return "";
  } catch (e) {
    if (api.isNotBuilt(e)) return reasonOf(e);
    throw e;
  }
});

const NAME: Record<ConnectorKind, MessageKey> = {
  gmail: "settings.accounts.gmail",
  notion: "settings.accounts.notion",
  outlook: "settings.accounts.outlook",
  slack: "settings.accounts.slack",
  whatsapp: "settings.accounts.whatsapp",
};
const HOW: Record<ConnectorKind, MessageKey> = {
  gmail: "settings.accounts.how.gmail",
  notion: "settings.accounts.how.notion",
  outlook: "settings.accounts.how.outlook",
  slack: "settings.accounts.how.slack",
  whatsapp: "settings.accounts.how.whatsapp",
};
const STATUS: Record<Connection["status"], [MessageKey, "good" | "warn" | undefined]> = {
  connected: ["settings.accounts.connected", "good"],
  needs_sign_in: ["settings.accounts.needsSignIn", "warn"],
  disconnected: ["settings.accounts.disconnected", undefined],
};
const KEY_KINDS: readonly ConnectorKind[] = ["notion", "slack"];

function Mark({ kind }: { kind: ConnectorKind }) {
  if (kind === "gmail" || kind === "outlook" || kind === "slack") return <Brand id={kind} />;
  if (kind === "whatsapp") return Glyph.chat;
  return Glyph.layers;
}

export function accountsStanding(list: readonly Connection[] | null): Standing | undefined {
  if (!list) return undefined;
  if (list.some((c) => c.status === "needs_sign_in" || c.problem)) return "missing";
  return list.some((c) => c.status === "connected") ? "done" : "todo";
}

export function useAccountsItem(): ItemDef {
  const r = useConnections();
  const wa = useWhatsApp();
  useEffect(() => {
    if (r.state === "idle") void useConnections.getState().load();
    if (wa.state === "idle") void useWhatsApp.getState().load();
  }, [r.state, wa.state]);
  const list = r.value;
  const on = list?.filter((c) => c.status === "connected").length ?? 0;
  const lapsed = list?.filter((c) => c.status === "needs_sign_in") ?? [];
  return {
    id: "accounts",
    title: t("settings.accounts.title"),
    sub: t("settings.accounts.sub"),
    question: t("settings.accounts.question"),
    span: 3,
    state: panelState(r),
    problem: r.problem,
    retry: () => void useConnections.getState().load(),
    standing: accountsStanding(list),
    glance: list ? (
      <Glance
        figure={
          <span className="lm-st-marks">
            {list.map((c) => (
              <span key={c.kind} className="lm-st-mark" data-on={c.status === "connected" ? "" : undefined} data-warn={c.status === "needs_sign_in" ? "" : undefined} title={t(NAME[c.kind])}>
                <Mark kind={c.kind} />
              </span>
            ))}
          </span>
        }
        line={
          lapsed.length
            ? t("settings.accounts.lapsed", { names: lapsed.map((c) => t(NAME[c.kind])).join(comma()) })
            : on
              ? t("settings.accounts.some", { n: on, of: list.length })
              : t("settings.accounts.none")
        }
      />
    ) : null,
    detail: () => <AccountsDetail />,
    about: () => <AccountsAbout />,
  };
}

function AccountsDetail() {
  const list = useConnections((r) => r.value);
  const why = useWhatsApp((r) => r.value);
  if (!list) return null;
  return (
    <>
      <Section title={t("settings.accounts.list")} hint={t("settings.accounts.list.hint")}>
        <ul className="lm-st-list">
          {list.map((c) => (
            <AccountRow key={c.kind} c={c} />
          ))}
          <li className="lm-st-item" data-blocked="">
            <span className="lm-st-mark">
              <Mark kind="whatsapp" />
            </span>
            <span className="lm-st-item__words">
              <b>
                {t(NAME.whatsapp)}
                <span className="lm-st-state">{t("settings.accounts.nothing")}</span>
              </b>
              <small dir={wordsDir(why)}>{why || t(HOW.whatsapp)}</small>
            </span>
            <span />
          </li>
        </ul>
      </Section>
    </>
  );
}

function AccountRow({ c }: { c: Connection }) {
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [flow, setFlow] = useState<{ state: string; detail: string; url?: string }>({ state: "idle", detail: "" });
  const [word, tone] = STATUS[c.status];
  const reread = () => useConnections.getState().load();
  const connect = (body: ConnectBody) =>
    void writes.run("connect", async () => {
      setFlow({ state: "waiting", detail: "" });
      let f = await api.connect(c.kind, body);
      const until = Date.now() + 180_000;
      while (f && (f.state === "waiting" || f.state === "exchanging") && Date.now() < until) {
        setFlow({ state: f.state, detail: wordsOf(f, "detail") ?? "", url: f.url });
        await new Promise((r) => setTimeout(r, 1000));
        f = await api.connectFlow(c.kind);
      }
      setFlow({ state: f?.state ?? "failed", detail: (f && wordsOf(f, "detail")) ?? "" });
      await reread();
      if (f?.state === "done") setOpen(false);
    });
  const act = (key: string, go: () => Promise<Connection>) =>
    void writes.run(key, async () => {
      await go();
      setAsking(false);
      await reread();
    });
  const connected = c.status === "connected";
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined}>
      <span className="lm-st-mark">
        <Mark kind={c.kind} />
      </span>
      <span className="lm-st-item__words">
        <b>
          {t(NAME[c.kind])}
          <span className="lm-st-state" data-s={tone}>
            {t(word)}
          </span>
          {connected ? <span className="lm-st-state">{c.writes ? t("settings.accounts.writes") : t("settings.accounts.readOnly")}</span> : null}
        </b>
        {c.account ? <small className="lm-st-mono">{c.account}</small> : <small>{t(HOW[c.kind])}</small>}
        {c.last_checked ? <small>{t("settings.accounts.checked", { when: when(c.last_checked) })}</small> : null}
        {c.problem ? <small className="lm-st-warnText">{c.problem}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        {connected ? (
          <button type="button" className="lm-btn lm-st-mini" disabled={writes.busy === "check"} onClick={() => act("check", () => api.probeConnection(c.kind))}>
            {writes.busy === "check" ? t("settings.accounts.checking") : t("settings.accounts.check")}
          </button>
        ) : null}
        <button type="button" className="lm-btn lm-st-mini" data-primary={connected ? undefined : ""} aria-expanded={open} onClick={() => setOpen(!open)}>
          {connected ? t("settings.accounts.reconnect") : c.status === "needs_sign_in" ? t("settings.accounts.signInAgain") : t("settings.accounts.connect")}
        </button>
        {c.status !== "disconnected" ? (
          <button type="button" className="lm-btn lm-st-mini" data-danger="" onClick={() => setAsking(true)}>
            {t("settings.accounts.disconnect")}
          </button>
        ) : null}
      </span>
      {asking ? (
        <div className="lm-st-item__more" role="group" aria-label={t("settings.accounts.disconnectAsk", { name: t(NAME[c.kind]) })}>
          <p className="lm-st-hint">{t("settings.accounts.disconnectWhy", { name: t(NAME[c.kind]) })}</p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={writes.busy === "disconnect"} onClick={() => act("disconnect", () => api.disconnect(c.kind))}>
              {t("settings.accounts.disconnectYes")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(false)}>
              {t("settings.accounts.keep")}
            </button>
          </div>
        </div>
      ) : null}
      {open ? (
        <div className="lm-st-item__more">
          {c.guide ? <pre className="lm-st-code">{c.guide}</pre> : null}
          <ConnectForm kind={c.kind} busy={writes.busy === "connect"} onConnect={connect} />
          {flow.state === "waiting" || flow.state === "exchanging" ? (
            <p className="lm-st-hint" role="status">
              {flow.state === "exchanging" ? t("settings.accounts.exchanging") : t("settings.accounts.waiting")}
              {flow.url ? (
                <>
                  {" "}
                  <a className="lm-link" href={flow.url} target="_blank" rel="noreferrer">
                    {t("settings.accounts.openPage")}
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          {flow.state === "failed" ? <Refused reason={flow.detail || t("settings.accounts.failed")} what={t(NAME[c.kind])} /> : null}
          {flow.state === "done" ? <p className="lm-st-ok">{t("settings.accounts.done")}</p> : null}
        </div>
      ) : null}
      {writes.refused.connect || writes.refused.check || writes.refused.disconnect ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.connect ?? writes.refused.check ?? writes.refused.disconnect} what={t(NAME[c.kind])} />
        </div>
      ) : null}
    </li>
  );
}

/** What each kind asks for: a key, or the person's own app's client (the secret only Google asks for). */
function ConnectForm({ kind, busy, onConnect }: { kind: ConnectorKind; busy: boolean; onConnect: (body: ConnectBody) => void }) {
  const [key, setKey] = useState("");
  const [client, setClient] = useState("");
  const [secret, setSecret] = useState("");
  const secretInput = (value: string, set: (v: string) => void): ((p: { id: string }) => ReactNode) =>
    function SecretInput(p) {
      return <input {...p} className="lm-st-input" data-mono="" type="password" autoComplete="off" spellCheck={false} value={value} disabled={busy} onChange={(e) => set(e.target.value)} />;
    };
  const submit = () => {
    if (KEY_KINDS.includes(kind)) onConnect({ key: key.trim() });
    else if (kind === "outlook") onConnect(client.trim() ? { client_id: client.trim() } : {});
    else onConnect(client.trim() || secret.trim() ? { client_id: client.trim(), client_secret: secret.trim() } : {});
    setKey("");
    setSecret("");
  };
  return (
    <form
      className="lm-st-sec"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {KEY_KINDS.includes(kind) ? (
        <Field label={t("settings.accounts.key", { name: t(NAME[kind]) })} hint={t("settings.accounts.never")}>
          {secretInput(key, setKey)}
        </Field>
      ) : (
        <>
          <Field label={t("settings.accounts.clientId")} hint={t(kind === "outlook" ? "settings.accounts.clientId.outlook" : "settings.accounts.clientId.gmail")}>
            {(p) => <input {...p} className="lm-st-input" data-mono="" autoComplete="off" spellCheck={false} value={client} disabled={busy} onChange={(e) => setClient(e.target.value)} />}
          </Field>
          {kind === "gmail" ? (
            <Field label={t("settings.accounts.clientSecret")} hint={t("settings.accounts.never")}>
              {secretInput(secret, setSecret)}
            </Field>
          ) : null}
        </>
      )}
      <div className="lm-st-acts">
        <button type="submit" className="lm-btn lm-st-mini" data-primary="" disabled={busy || (KEY_KINDS.includes(kind) && !key.trim())}>
          {busy ? t("settings.accounts.connecting") : KEY_KINDS.includes(kind) ? t("settings.accounts.checkKey") : t("settings.accounts.signIn", { name: t(NAME[kind]) })}
        </button>
      </div>
    </form>
  );
}

function AccountsAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.accounts.about.lead")}</p>
      <p>{t("settings.accounts.about.sealed")}</p>
      <p>{t("settings.accounts.about.writes")}</p>
      <p>{t("settings.accounts.about.whatsapp")}</p>
    </>
  );
}
