// Writing to a paired computer (ADR 0017). The other computer's Athena runs the message as a turn, with her own
// approvals there, and what she says comes back under the box. The store holds the conversation and does the sending.

import { type FormEvent, useState } from "react";
import type { PeerView } from "../../../lib/fleet";
import { t } from "../../locale/t";
import { Refused } from "../parts";
import { IDLE } from "./conversation";
import { useDevices } from "./store";

export function MessageBox({ peer }: { peer: PeerView }) {
  const [draft, setDraft] = useState("");
  const { phase, lines, dropped, problem } = useDevices((s) => s.conversations[peer.peer_id]) ?? IDLE;
  const working = phase === "sending" || phase === "waiting";
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || working) return;
    void useDevices.getState().send(peer.peer_id, draft);
    setDraft("");
  };
  return (
    <>
      <form className="lm-dl-form" onSubmit={go}>
        <label>
          <span>{t("settings.devices.msg.label", { name: peer.name })}</span>
          <input value={draft} maxLength={8000} autoFocus dir="auto" onChange={(e) => setDraft(e.target.value)} />
        </label>
        <div className="lm-dl-deeds">
          <button type="submit" className="lm-dl-deed" data-main="" disabled={working || !draft.trim()} title={working ? t("settings.devices.msg.waiting") : undefined}>
            {t("settings.devices.msg.send")}
          </button>
        </div>
      </form>
      <p className="lm-dl-note">{t("settings.devices.msg.hint")}</p>
      {lines.length > 0 || problem ? (
        <div className="lm-dv-log" aria-live="polite">
          {dropped > 0 ? <p className="lm-dl-note">{t("settings.devices.msg.showing", { shown: lines.length, total: lines.length + dropped })}</p> : null}
          {lines.map((line, n) => (
            <p key={n} className="lm-dv-line" data-kind={line.kind} dir="auto">
              {line.kind === "you" ? t("settings.devices.msg.you", { text: line.text }) : line.text}
            </p>
          ))}
          {phase === "waiting" ? (
            <p className="lm-dl-note" role="status">
              {t("settings.devices.msg.working", { name: peer.name })}
            </p>
          ) : null}
          <Refused reason={problem ?? undefined} />
        </div>
      ) : null}
    </>
  );
}
