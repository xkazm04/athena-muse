// Settings · Connected accounts (ADR 0008, 0097): Gmail and Outlook sign in on the provider's own page
// with the person's own client, Notion and Slack take a pasted key, and WhatsApp says why it has nothing
// to connect. A credential is sealed by the daemon and never comes back: a row says whether one is kept,
// for which account, and when it was last checked. Writing (sending) stays off until a twin needs it.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { Connection, ConnectorKind } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";
import { Brand, Glyph } from "../setup/marks";
import { ACCOUNT, ConnectForm } from "./connect";
import { Refused, when } from "./parts";
import { createRead, panelState, useWrites } from "./reads";
import type { ItemDef } from "./types";

export const useConnections = createRead(async () => {
  const list = await api.connections();
  return Array.isArray(list) ? list : [];
});

export const NAME = ACCOUNT;
const HOW: Record<ConnectorKind, MessageKey> = {
  gmail: "settings.accounts.how.gmail",
  notion: "settings.accounts.how.notion",
  outlook: "settings.accounts.how.outlook",
  slack: "settings.accounts.how.slack",
  whatsapp: "settings.accounts.how.whatsapp",
};
export const STATUS: Record<Connection["status"], [MessageKey, "good" | "warn" | undefined]> = {
  connected: ["settings.accounts.connected", "good"],
  needs_sign_in: ["settings.accounts.needsSignIn", "warn"],
  disconnected: ["settings.accounts.disconnected", undefined],
};

function Mark({ kind }: { kind: ConnectorKind }) {
  if (kind === "gmail" || kind === "outlook" || kind === "slack") return <Brand id={kind} />;
  if (kind === "whatsapp") return Glyph.chat;
  return Glyph.layers;
}

export function useAccountsItem(): ItemDef {
  const r = useConnections();
  useEffect(() => {
    if (r.state === "idle") void useConnections.getState().load();
  }, [r.state]);
  return {
    id: "accounts",
    title: t("settings.accounts.title"),
    state: panelState(r),
    problem: r.problem,
    retry: () => void useConnections.getState().load(),
    about: () => <AccountsAbout />,
  };
}

/** WhatsApp has nothing to connect to, and says why. */
export function WhatsAppRow() {
  return (
    <li className="lm-st-item" data-blocked="">
      <span className="lm-st-mark">
        <Mark kind="whatsapp" />
      </span>
      <span className="lm-st-item__words">
        <b>
          {t(NAME.whatsapp)}
          <span className="lm-st-state">{t("settings.accounts.nothing")}</span>
        </b>
        <small>{t(HOW.whatsapp)}</small>
      </span>
      <span />
    </li>
  );
}

export function AccountRow({ c }: { c: Connection }) {
  const writes = useWrites();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [word, tone] = STATUS[c.status];
  const reread = () => useConnections.getState().load();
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
      {open && c.kind !== "whatsapp" ? (
        <div className="lm-st-item__more">
          <ConnectForm kind={c.kind} conn={c} reread={reread} onDone={() => setOpen(false)} />
        </div>
      ) : null}
      {writes.refused.check || writes.refused.disconnect ? (
        <div className="lm-st-item__more">
          <Refused reason={writes.refused.check ?? writes.refused.disconnect} what={t(NAME[c.kind])} />
        </div>
      ) : null}
    </li>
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
