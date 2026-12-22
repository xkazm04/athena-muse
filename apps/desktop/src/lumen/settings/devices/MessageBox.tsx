// The box in a paired computer's details that sends it a message (ADR 0017). The other computer's Athena
// runs the message as a turn, with her own approvals there, and what she says comes back under the box.
// A pure function of the model: the store holds the conversation and does the sending.

import { useId, useState } from "react";
import type { PeerView } from "../../../lib/fleet";
import { t } from "../../locale/t";
import { Refused } from "../parts";
import { IDLE } from "./conversation";
import type { DevicesModel } from "./parts";

export function MessageBox({ model, peer }: { model: DevicesModel; peer: PeerView }) {
  const [draft, setDraft] = useState("");
  const id = useId();
  const send = model.actions.send;
  const conversation = model.state.conversations?.[peer.peer_id] ?? IDLE;
  if (!send) return null;
  const working = conversation.phase === "sending" || conversation.phase === "waiting";
  const go = () => {
    if (!draft.trim() || working) return;
    void send(peer.peer_id, draft);
    setDraft("");
  };
  const label = t("settings.devices.msg.label", { name: peer.name });
  return (
    <div className="lm-dv-talk" role="group" aria-label={label}>
      <div className="lm-st-field">
        <label htmlFor={id}>{label}</label>
        <div className="lm-dv-row">
          <input
            id={id}
            aria-describedby={`${id}-h`}
            className="lm-st-input"
            value={draft}
            maxLength={8000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") go();
            }}
          />
          <button
            type="button"
            className="lm-btn lm-st-mini"
            data-primary={draft.trim() && !working ? "" : undefined}
            disabled={working || !draft.trim()}
            title={working ? t("settings.devices.msg.waiting") : draft.trim() ? undefined : t("settings.devices.msg.typeFirst")}
            onClick={go}
          >
            {t("settings.devices.msg.send")}
          </button>
        </div>
        <small id={`${id}-h`} className="lm-st-hint">
          {t("settings.devices.msg.hint")}
        </small>
      </div>
      {conversation.lines.length > 0 || conversation.problem ? (
        <div className="lm-dv-log" aria-live="polite">
          {conversation.dropped > 0 ? (
            <p className="lm-st-hint">
              {t("settings.devices.msg.showing", { shown: conversation.lines.length, total: conversation.lines.length + conversation.dropped })}
            </p>
          ) : null}
          {conversation.lines.map((line, n) => (
            <p key={n} className="lm-dv-line" data-kind={line.kind}>
              {line.kind === "you" ? t("settings.devices.msg.you", { text: line.text }) : line.text}
            </p>
          ))}
          {conversation.phase === "waiting" ? (
            <p className="lm-st-hint" role="status">
              {t("settings.devices.msg.working", { name: peer.name })}
            </p>
          ) : null}
          <Refused reason={conversation.problem ?? undefined} />
        </div>
      ) : null}
    </div>
  );
}
