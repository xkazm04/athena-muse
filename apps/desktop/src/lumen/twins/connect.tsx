// Connecting an account a twin speaks on (the form is Settings' own, settings/connect.tsx), and dropping in a WhatsApp chat
// (ADR 0097). WhatsApp has no door: the person exports a chat on their phone and drops the .txt here, then says which
// name is theirs. Every WhatsApp draft is theirs to send.

import { useState } from "react";
import * as api from "../../lib/api";
import type { ChatImport } from "../../lib/contract";
import { IMPORT_MAX } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { type Connectable, ConnectForm } from "../settings/connect";
import { channelName } from "./format";
import { Problem } from "./parts";
import { loadConnections, loadTwin, useTwinsData } from "./store";

/** The form an account is connected with, over the accounts a twin's page keeps. */
export function Connect({ kind, onDone }: { kind: Connectable; onDone?: () => void }) {
  const conn = useTwinsData((s) => s.connections.value?.find((c) => c.kind === kind));
  return <ConnectForm kind={kind} conn={conn} reread={loadConnections} onDone={onDone} />;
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
