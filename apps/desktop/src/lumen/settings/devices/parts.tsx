// The small pieces the devices page draws with: what it reads (the model), a list of facts, a state chip,
// a device drawn small, and the pending card a person answers.

import { Fragment, type ReactNode } from "react";
import { GRANTS, type DeviceKind, type PendingView } from "../../../lib/fleet";
import { t } from "../../locale/t";
import { Refused } from "../parts";
import { grantsOf, isArmed, type DevicesState } from "./store";
import { useShownHere } from "./asks";
import { GRANT_WORD, KIND_WORD, asksOf, asksWords, clock, type Tone } from "./words";

/** What the page reads: the store's state, the clock, and the acts. */
export interface DevicesModel {
  state: Pick<DevicesState, "view" | "loaded" | "problem" | "busy" | "errors" | "opened" | "seenAt" | "unticked" | "overlay" | "refusal" | "checks"> & {
    /** Each paired computer's message box; absent in a model that draws none. */
    conversations?: DevicesState["conversations"];
  };
  now: number;
  actions: Pick<DevicesState, "load" | "rename" | "setBeacon" | "openPairing" | "join" | "connect" | "stopConnecting" | "check" | "toggleGrant" | "answer" | "revoke"> & {
    send?: DevicesState["send"];
  };
}

/** What a person answered, so the request leaving the list reads as Done. */
export interface Answered {
  pairingId: string;
  name: string;
  choice: "approve" | "decline";
}

/** A list of what is known about a device. */
export function Facts({ children }: { children: ReactNode }) {
  return <dl className="lm-st-facts lm-dv-facts">{children}</dl>;
}

export function Fact({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) {
  return (
    <Fragment>
      <dt>{label}</dt>
      <dd className={mono ? "lm-st-mono" : undefined}>{children}</dd>
    </Fragment>
  );
}

export function Chip({ words, tone }: { words: string; tone?: Tone }) {
  return (
    <span className="lm-st-state" data-s={tone}>
      {words}
    </span>
  );
}

/** A computer or a phone, drawn small. */
export function DeviceGlyph({ kind }: { kind: DeviceKind }) {
  return (
    <svg className="lm-dv-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === "pc" ? (
        <>
          <rect x="3" y="4.5" width="18" height="12" rx="2" />
          <path d="M9 20h6M12 16.5V20" />
        </>
      ) : (
        <>
          <rect x="7.5" y="2.5" width="9" height="19" rx="2.2" />
          <path d="M11 18.5h2" />
        </>
      )}
    </svg>
  );
}

/**
 * One pending request: who asks, what it may do, Approve and Decline. The ticks can only be *un*ticked
 * (what the other device asked for is the most it can get), and Approve is armed ARM_MS after the card
 * first showed, so a request that appears under a moving pointer is not approved by the click already on
 * its way. Decline acts at once: saying no is never the dangerous direction.
 */
export function PendingCard({
  model,
  row,
  now = model.now,
  floats = false,
  onAnswered,
}: {
  model: DevicesModel;
  row: PendingView;
  now?: number;
  /** It stands over a page, not in one. */
  floats?: boolean;
  onAnswered?: (answer: Answered) => void;
}) {
  useShownHere(row.pairing_id, !floats);
  const off = model.state.unticked[row.pairing_id] ?? [];
  const armed = isArmed(model.state.seenAt[row.pairing_id], now);
  const busy = Boolean(model.state.busy[row.pairing_id]);
  const granted = grantsOf(row, off);
  const answer = (choice: "approve" | "decline") => {
    onAnswered?.({ pairingId: row.pairing_id, name: row.name, choice });
    void model.actions.answer(row.pairing_id, choice);
  };
  const blocked = busy
    ? t("settings.devices.pending.answering")
    : !armed
      ? t("settings.devices.pending.wait")
      : granted.length === 0
        ? t("settings.devices.pending.none")
        : undefined;
  return (
    <div className="lm-dv-card" data-armed={armed ? "" : undefined}>
      <p className="lm-dv-ask">
        {asksWords(row, model.state.view?.connect)}
      </p>
      <p className="lm-st-hint">
        {`${t(KIND_WORD[row.kind])} · `}
        {[
          row.address ? t("settings.devices.pending.from", { address: row.address }) : t("settings.devices.pending.fromUnknown"),
          t("settings.devices.pending.lapses", { time: clock(row.expires_at) }),
        ].join(" ")}
      </p>
      {asksOf(row, model.state.view?.connect) === "knocks" ? <p className="lm-st-hint">{t("settings.devices.pending.knocks.next")}</p> : null}
      {row.replaces ? <p className="lm-st-warn">{t("settings.devices.pending.replaces", { name: row.replaces.name })}</p> : null}
      <div className="lm-dv-ticks" role="group" aria-label={t("settings.devices.pending.may", { name: row.name })}>
        {GRANTS.filter((g) => row.requested_grants.includes(g)).map((grant) => (
          <button
            key={grant}
            type="button"
            role="checkbox"
            aria-checked={!off.includes(grant)}
            className="lm-dv-tick"
            onClick={() => model.actions.toggleGrant(row.pairing_id, grant)}
          >
            {t(GRANT_WORD[grant])}
          </button>
        ))}
      </div>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={blocked !== undefined} onClick={() => answer("approve")}>
          {t("settings.devices.pending.approve")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" disabled={busy} onClick={() => answer("decline")}>
          {t("settings.devices.pending.decline")}
        </button>
        {blocked && !busy ? <span className="lm-st-hint">{blocked}</span> : null}
      </div>
      <Refused reason={model.state.errors[row.pairing_id]} />
    </div>
  );
}
