// Pairing, inside the devices page (portable ADR 0140, ADR 0017 here). Two choices, a phone or a
// computer; the one pressed opens its steps in place, and Back, Close or Escape folds them back to the
// choice it came from, where the keyboard focus lands again. Three steps on a small rail:
//
// - Phone: Scan (a large QR of the pairing address, the code beside it, and a ring that runs down to the
//   window's `expires_at`), Approve, Done.
// - Computer: Code (either "show a code on this PC", which the other computer types, or "join another
//   PC" with its code and an address picked from the private network), Approve, Done.
//
// The step is not remembered by a screen: it is read from the devices mirror every render
// (`wizardStep`). A pending request for the window these steps opened *is* the Approve step, so they
// move on by themselves the moment `pair.requested` re-reads the list; the request's row leaving the list
// after an answer *is* Done. The one thing kept here is which branch a computer took and what the person
// answered. Nothing is persisted: the window lives in the daemon, and a reload is a new code.
//
// The phone's address is a claim credential (its fragment is the pairing id and nonce). It is drawn in
// the QR and printed on the one small address line under it, with a Copy button; it is never a title, a
// tooltip, an accessible name or a log line. `view.beacon.url` is the phone page's plain address and
// never the QR. A code is shown only while its window is live.

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { DeviceKind, PairingWindow, PendingView } from "../../../lib/fleet";
import { parseStamp } from "../../../lib/time";
import { t, type MessageKey } from "../../locale/t";
import { useBackHandler } from "../../shell/api";
import { Field, Refused, Section } from "../parts";
import { Fact, Facts, PendingCard, type Answered, type DevicesModel } from "./parts";
import { QrSvg, qrPicture } from "./QrSvg";
import { joinWords } from "./words";

/** How long a pairing window lives (`pairing.py` `WINDOW_TTL_S`): the ring's full turn. */
export const WINDOW_MS = 300_000;

/** Milliseconds left on a window at `now`; 0 once it ran out or when its time cannot be read. */
export function msLeft(window: Pick<PairingWindow, "expires_at">, now: number): number {
  const at = parseStamp(window.expires_at);
  return at === null ? 0 : Math.max(0, at.getTime() - now);
}

/** A six-character code read out in two halves, `7Q4K2P` as `7Q4-K2P`. The daemon ignores the dash. */
export function groupCode(code: string): string {
  return /^[A-Z0-9]{6}$/i.test(code) ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

/** Phones never hold the code a computer types: they are not offered as the first computer. */
const PHONE_OS = new Set(["ios", "android"]);

/**
 * The join form's pick list: the online computers on the private network, as `GET /devices/overlay` named
 * them, with its own footer when the daemon cut the list. Empty when the route was not read: the address
 * is then typed.
 */
export function joinPicks(overlay: DevicesModel["state"]["overlay"]): { rows: Array<{ name: string; ip: string }>; footer: string } {
  if (!overlay || overlay.state !== "up") return { rows: [], footer: "" };
  const rows = overlay.peers.filter((p) => p.online && p.ip && !PHONE_OS.has(p.os.toLowerCase()));
  return { rows: rows.map((p) => ({ name: p.name, ip: p.ip })), footer: overlay.footer };
}

/** Whether an answer let the device in: approved, and the daemon did not refuse it. */
export function letIn(answered: Answered, errors: Readonly<Record<string, string>>): boolean {
  return answered.choice === "approve" && !errors[answered.pairingId];
}

/** Which way a computer pairs: this one shows a code, or this one types the other's. */
export type PcBranch = "show" | "join" | null;

export type Step = "choose" | "code" | "join" | "approve" | "done";

/** The step, read from the mirror. Pure, so a test renders every step from a fixture. */
export function wizardStep(
  kind: DeviceKind,
  branch: PcBranch,
  state: DevicesModel["state"],
  answered: Answered | null,
): { step: Step; pending: PendingView | null } {
  const pending = state.view?.pending ?? [];
  if (answered) {
    const row = pending.find((p) => p.pairing_id === answered.pairingId);
    return row ? { step: "approve", pending: row } : { step: "done", pending: null };
  }
  if (kind === "pc" && branch === null) return { step: "choose", pending: null };
  if (kind === "pc" && branch === "join") {
    // The computer this one joined asks back (`pair_back`): the one named in a join, else any.
    const names = new Set((state.view?.joining ?? []).map((j) => j.name));
    const back = pending.find((p) => p.pair_back && names.has(p.name)) ?? pending.find((p) => p.pair_back);
    return back ? { step: "approve", pending: back } : { step: "join", pending: null };
  }
  const opened = state.opened[kind];
  const row = opened ? pending.find((p) => p.pairing_id === opened.pairing_id) : undefined;
  return row ? { step: "approve", pending: row } : { step: "code", pending: null };
}

/** A window that can still be shown: there, not run out, and not one this person already answered. */
export function isLive(window: PairingWindow | undefined, now: number, spent: readonly string[]): window is PairingWindow {
  return window !== undefined && msLeft(window, now) > 0 && !spent.includes(window.pairing_id);
}

const RAIL: Readonly<Record<DeviceKind, readonly MessageKey[]>> = {
  phone: ["settings.devices.rail.scan", "settings.devices.rail.approve", "settings.devices.rail.done"],
  pc: ["settings.devices.rail.code", "settings.devices.rail.approve", "settings.devices.rail.done"],
};
const RAIL_AT: Readonly<Record<Step, number>> = { choose: 0, code: 0, join: 0, approve: 1, done: 2 };

/** The window's clock: the model's `now`, moved on every second while the steps are open. */
function useClock(base: number): number {
  const [tick, setTick] = useState(base);
  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(base, tick);
}

/** What a test or a preview opens on; a person starts at the two choices. */
export interface PairingOpening {
  wizard?: DeviceKind;
  branch?: PcBranch;
}

/**
 * The "Add a device" section: the two choices, or the steps of the one pressed. `spent` is the pairing
 * ids answered here this visit (their windows are spent and a new code is minted).
 */
export function AddDevice({
  model,
  spent,
  onAnswered,
  opening = {},
}: {
  model: DevicesModel;
  spent: readonly string[];
  onAnswered: (answer: Answered) => void;
  opening?: PairingOpening;
}) {
  const [kind, setKind] = useState<DeviceKind | null>(opening.wizard ?? null);
  const adds = useRef<Record<DeviceKind, HTMLButtonElement | null>>({ phone: null, pc: null });
  const refocus = useRef<DeviceKind | null>(null);

  // Folded: the focus goes back to the choice the steps grew from.
  useEffect(() => {
    if (kind !== null || refocus.current === null) return;
    adds.current[refocus.current]?.focus();
    refocus.current = null;
  }, [kind]);

  const close = () => {
    refocus.current = kind;
    setKind(null);
  };
  // Escape anywhere in the open item folds the steps before it closes the item.
  useBackHandler(
    kind
      ? (panel) => {
          if (panel !== "devices") return false;
          close();
          return true;
        }
      : null,
  );

  const open = (k: DeviceKind) => {
    // A phone's window is opened on the press: the person came to scan. A computer's waits for the choice
    // of which side shows the code.
    if (k === "phone" && !(isLive(model.state.opened.phone, Date.now(), spent) && model.state.opened.phone?.url)) {
      void model.actions.openPairing("phone");
    }
    setKind(k);
  };

  return (
    <Section title={t("settings.devices.sec.add")} hint={t("settings.devices.sec.add.hint")}>
      {kind ? (
        <Steps model={model} kind={kind} spent={spent} onAnswered={onAnswered} onClose={close} initialBranch={opening.branch ?? null} />
      ) : (
        <div className="lm-st-opts" data-cols="2">
          {(["phone", "pc"] as const).map((k) => (
            <button
              key={k}
              ref={(el) => {
                adds.current[k] = el;
              }}
              type="button"
              className="lm-st-opt"
              data-kind={k}
              onClick={() => open(k)}
            >
              <span className="lm-st-opt__mark" aria-hidden="true">
                <PlusGlyph />
              </span>
              <span className="lm-st-opt__words">
                <b>{t(k === "phone" ? "settings.devices.add.phone" : "settings.devices.add.pc")}</b>
                <small>{t(k === "phone" ? "settings.devices.add.phone.hint" : "settings.devices.add.pc.hint")}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

function PlusGlyph() {
  return (
    <svg className="lm-dv-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function Steps({
  model,
  kind,
  spent,
  onAnswered,
  onClose,
  initialBranch,
}: {
  model: DevicesModel;
  kind: DeviceKind;
  spent: readonly string[];
  onAnswered: (answer: Answered) => void;
  onClose: () => void;
  initialBranch: PcBranch;
}) {
  const now = useClock(model.now);
  const [branch, setBranch] = useState<PcBranch>(initialBranch);
  const [answered, setAnswered] = useState<Answered | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const { step, pending } = wizardStep(kind, branch, model.state, answered);

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  const answer = (a: Answered) => {
    setAnswered(a);
    onAnswered(a);
  };
  const mint = () => void model.actions.openPairing(kind);

  const title =
    step === "approve" && pending
      ? t("settings.devices.w.wants", { name: pending.name })
      : step === "done" && answered
        ? letIn(answered, model.state.errors)
          ? t("settings.devices.w.in", { name: answered.name })
          : t("settings.devices.w.notIn", { name: answered.name })
        : step === "choose"
          ? t("settings.devices.w.choose")
          : step === "join"
            ? t("settings.devices.w.join")
            : kind === "phone"
              ? t("settings.devices.w.scan")
              : t("settings.devices.w.code");

  return (
    <div className="lm-dv-steps" role="region" aria-labelledby={titleId} data-kind={kind} data-step={step}>
      <header className="lm-dv-steps__head">
        <div className="lm-dv-steps__titles">
          <small>{t(kind === "phone" ? "settings.devices.add.phone" : "settings.devices.add.pc")}</small>
          <h4 id={titleId} ref={heading} tabIndex={-1}>
            {title}
          </h4>
        </div>
        <button type="button" className="lm-btn lm-st-mini" onClick={onClose}>
          {t("settings.devices.w.close")}
        </button>
      </header>
      <ol className="lm-dv-rail" aria-label={t("settings.devices.rail")}>
        {RAIL[kind].map((label, i) => {
          const at = RAIL_AT[step];
          return (
            <li key={label} data-state={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}>
              <i aria-hidden="true" />
              {t(label)}
            </li>
          );
        })}
      </ol>
      <div className="lm-dv-steps__body">
        {step === "approve" && pending ? (
          <PendingCard model={model} row={pending} now={now} onAnswered={answer} />
        ) : step === "done" && answered ? (
          <Done model={model} kind={kind} answered={answered} onClose={onClose} />
        ) : step === "choose" ? (
          <Choose
            onShow={() => {
              setBranch("show");
              if (!isLive(model.state.opened.pc, now, spent)) mint();
            }}
            onJoin={() => setBranch("join")}
          />
        ) : step === "join" ? (
          <Join model={model} onBack={() => setBranch(null)} />
        ) : kind === "phone" ? (
          <PhoneCode model={model} now={now} spent={spent} onMint={mint} />
        ) : (
          <PcCode model={model} now={now} spent={spent} onMint={mint} onBack={() => setBranch(null)} />
        )}
      </div>
    </div>
  );
}

/**
 * The countdown ring: a lens of paper with the code in it, and around it an arc that runs down from a full
 * turn to nothing as the window's five minutes pass. Under a minute it turns to the warning hue; at nothing
 * the paper greys out and `over` (the "New code" button) sits on it.
 */
export function CountdownLens({ window, now, children, over }: { window: Pick<PairingWindow, "expires_at"> | null; now: number; children?: ReactNode; over?: ReactNode }) {
  const left = window ? msLeft(window, now) : 0;
  const share = Math.min(1, left / WINDOW_MS);
  const expired = window !== null && left <= 0;
  return (
    <div className="lm-dv-lens" data-empty={window ? undefined : ""} data-expired={expired ? "" : undefined} data-low={!expired && window && left < 60_000 ? "" : undefined}>
      <svg className="lm-dv-lens__ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle className="lm-dv-lens__track" cx="50" cy="50" r="48" pathLength={100} />
        {window ? <circle className="lm-dv-lens__left" cx="50" cy="50" r="48" pathLength={100} strokeDasharray={`${(share * 100).toFixed(2)} 100`} /> : null}
      </svg>
      <div className="lm-dv-lens__paper">{children}</div>
      {expired && over ? <div className="lm-dv-lens__over">{over}</div> : null}
    </div>
  );
}

/** "4:32 left", or that it ran out. A timer, so assistive tech reads it when asked, not each second. */
function Remaining({ window, now }: { window: Pick<PairingWindow, "expires_at">; now: number }) {
  const left = msLeft(window, now);
  if (left <= 0) {
    return (
      <p className="lm-st-hint lm-dv-time" role="timer">
        {t("settings.devices.ranOut")}
      </p>
    );
  }
  const seconds = Math.ceil(left / 1000);
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <p className="lm-st-hint lm-dv-time" role="timer">
      {t("settings.devices.left", { time })}
    </p>
  );
}

/** No live window yet: it is being made, it could not be, or the person asks for one. */
function NoWindow({ model, kind, onMint }: { model: DevicesModel; kind: DeviceKind; onMint: () => void }) {
  const busy = Boolean(model.state.busy[`pairing.${kind}`]);
  return (
    <div className="lm-dv-code">
      <CountdownLens window={null} now={model.now} />
      <div className="lm-dv-words">
        <p>{busy ? t("settings.devices.making") : t("settings.devices.once")}</p>
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={busy} onClick={onMint}>
            {t("settings.devices.show")}
          </button>
        </div>
        <Refused reason={model.state.errors[`pairing.${kind}`]} />
      </div>
    </div>
  );
}

function NewCode({ busy, onMint }: { busy: boolean; onMint: () => void }) {
  return (
    <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={busy} onClick={onMint}>
      {t("settings.devices.newCode")}
    </button>
  );
}

function CodeLine({ code }: { code: string }) {
  return (
    <p className="lm-dv-codeline">
      <span className="lm-st-hint">{t("settings.devices.code")}</span>
      <strong className="lm-dv-codetext">{code}</strong>
    </p>
  );
}

function PhoneCode({ model, now, spent, onMint }: { model: DevicesModel; now: number; spent: readonly string[]; onMint: () => void }) {
  const opened = model.state.opened.phone;
  // Drawn once per address, not once per second of the countdown.
  const url = opened?.url ?? null;
  const picture = useMemo(() => (url ? qrPicture(url) : null), [url]);
  if (!opened || spent.includes(opened.pairing_id)) return <NoWindow model={model} kind="phone" onMint={onMint} />;
  const code = groupCode(opened.code);
  const busy = Boolean(model.state.busy["pairing.phone"]);
  // A window that ran out is dead: its address and code are not offered any more, only a new one.
  const over = msLeft(opened, now) <= 0;
  return (
    <div className="lm-dv-code">
      <CountdownLens window={opened} now={now} over={<NewCode busy={busy} onMint={onMint} />}>
        {over ? null : picture ? <QrSvg picture={picture} label={t("settings.devices.qr")} /> : <span className="lm-dv-lens__code">{code}</span>}
      </CountdownLens>
      <div className="lm-dv-words">
        {over ? (
          <p>{t("settings.devices.phone.over")}</p>
        ) : url === null ? (
          <>
            <p>{t("settings.devices.phone.noUrl")}</p>
            <CodeLine code={code} />
          </>
        ) : (
          <>
            <p>{t("settings.devices.phone.point")}</p>
            <p className="lm-st-hint" data-need="overlay">
              {t("settings.devices.phone.overlay")}
            </p>
            <CodeLine code={code} />
            {picture ? null : <p className="lm-st-hint">{t("settings.devices.phone.noPicture")}</p>}
            <AddressLine url={url} />
          </>
        )}
        <Remaining window={opened} now={now} />
        {over ? null : <p className="lm-st-hint">{t("settings.devices.next.phone")}</p>}
        <Refused reason={model.state.errors["pairing.phone"]} />
      </div>
    </div>
  );
}

/** The phone's address on one small line, to copy when no camera is at hand. */
function AddressLine({ url }: { url: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => {
    // No clipboard (an insecure origin) or a refusal is said, never a press that does nothing.
    const write = navigator.clipboard?.writeText(url) ?? Promise.reject(new Error("no clipboard"));
    void write.then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <>
      <div className="lm-dv-address">
        <code className="lm-st-mono">{url}</code>
        <button type="button" className="lm-btn lm-st-mini" onClick={copy}>
          {copied ? t("settings.copied") : t("settings.devices.copy")}
        </button>
      </div>
      <Refused reason={copied === false ? t("settings.devices.copyFailed") : undefined} />
    </>
  );
}

function Choose({ onShow, onJoin }: { onShow: () => void; onJoin: () => void }) {
  return (
    <div className="lm-st-opts" data-cols="2">
      <button type="button" className="lm-st-opt" onClick={onShow}>
        <span className="lm-st-opt__words">
          <b>{t("settings.devices.choose.show")}</b>
          <small>{t("settings.devices.choose.show.hint")}</small>
        </span>
      </button>
      <button type="button" className="lm-st-opt" onClick={onJoin}>
        <span className="lm-st-opt__words">
          <b>{t("settings.devices.choose.join")}</b>
          <small>{t("settings.devices.choose.join.hint")}</small>
        </span>
      </button>
    </div>
  );
}

function PcCode({ model, now, spent, onMint, onBack }: { model: DevicesModel; now: number; spent: readonly string[]; onMint: () => void; onBack: () => void }) {
  const opened = model.state.opened.pc;
  const view = model.state.view!;
  if (!opened || spent.includes(opened.pairing_id)) return <NoWindow model={model} kind="pc" onMint={onMint} />;
  const busy = Boolean(model.state.busy["pairing.pc"]);
  // A window that ran out is dead: its code is not offered any more, only a new one.
  const over = msLeft(opened, now) <= 0;
  return (
    <div className="lm-dv-code">
      <CountdownLens window={opened} now={now} over={<NewCode busy={busy} onMint={onMint} />}>
        {over ? null : <span className="lm-dv-lens__code">{groupCode(opened.code)}</span>}
      </CountdownLens>
      <div className="lm-dv-words">
        {over ? (
          <p>{t("settings.devices.pc.over")}</p>
        ) : (
          <>
            <p>{t("settings.devices.pc.how")}</p>
            <Facts>
              <Fact label={t("settings.devices.pc.address")} mono>
                {view.listener.address ?? t("settings.devices.pc.notListening")}
              </Fact>
              <Fact label={t("settings.devices.pc.code")} mono>
                {groupCode(opened.code)}
              </Fact>
            </Facts>
          </>
        )}
        {view.listener.error ? <p className="lm-st-hint">{t("settings.devices.self.cannotListen", { error: view.listener.error })}</p> : null}
        <Remaining window={opened} now={now} />
        {over ? null : <p className="lm-st-hint">{t("settings.devices.next.pc")}</p>}
        <Refused reason={model.state.errors["pairing.pc"]} />
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" onClick={onBack}>
            {t("settings.devices.back")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Join({ model, onBack }: { model: DevicesModel; onBack: () => void }) {
  const view = model.state.view!;
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const joining = Boolean(model.state.busy.join);
  const ready = address.trim() !== "" && code.trim() !== "" && !joining;
  // A code is spent once sent, but a refusal (a mistyped or expired code) must leave it in the field to
  // correct: it goes when the ask has been through and came back without a refusal.
  const [sent, setSent] = useState<"out" | "seen" | null>(null);
  const refusal = model.state.errors.join;
  if (sent === "out" && (joining || refusal)) setSent(joining ? "seen" : null);
  else if (sent === "seen" && !joining) {
    setSent(null);
    if (!refusal) setCode("");
  }
  const picks = joinPicks(model.state.overlay);
  return (
    <div className="lm-dv-join">
      {picks.rows.length ? (
        <div className="lm-st-field">
          <span className="lm-st-hint">{t("settings.devices.join.picks")}</span>
          <ul className="lm-dv-picks" aria-label={t("settings.devices.join.picksLabel")}>
            {picks.rows.map((p) => (
              <li key={p.ip}>
                <button type="button" className="lm-dv-pick" aria-pressed={address.trim() === p.ip} onClick={() => setAddress(p.ip)}>
                  <span>{p.name}</span>
                  <span className="lm-st-mono">{p.ip}</span>
                </button>
              </li>
            ))}
          </ul>
          {picks.footer ? <p className="lm-st-hint">{picks.footer}</p> : null}
        </div>
      ) : null}
      <Field label={t("settings.devices.join.address")} hint={t("settings.devices.join.address.hint")}>
        {(input) => <input {...input} className="lm-st-input" data-mono="" value={address} onChange={(e) => setAddress(e.target.value)} />}
      </Field>
      <Field label={t("settings.devices.join.code")}>
        {(input) => <input {...input} className="lm-st-input" data-mono="" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />}
      </Field>
      <div className="lm-st-acts">
        <button
          type="button"
          className="lm-btn lm-st-mini"
          data-primary={ready ? "" : undefined}
          disabled={!ready}
          title={joining ? t("settings.devices.join.asking") : ready ? undefined : t("settings.devices.join.typeFirst")}
          onClick={() => {
            setSent("out");
            void model.actions.join(address, code);
          }}
        >
          {t("settings.devices.join.ask")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" onClick={onBack}>
          {t("settings.devices.back")}
        </button>
      </div>
      <Refused reason={refusal} />
      {view.joining.length > 0 ? (
        <ul className="lm-dv-asked" aria-label={t("settings.devices.join.asked")}>
          {view.joining.map((j) => (
            <li key={j.join_id} className="lm-st-hint" data-state={j.state}>
              <i aria-hidden="true" />
              {t("settings.devices.join.askedRow", { name: j.name || j.address, state: joinWords(j.state) })}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="lm-st-hint">{t("settings.devices.join.next")}</p>
    </div>
  );
}

function Done({ model, kind, answered, onClose }: { model: DevicesModel; kind: DeviceKind; answered: Answered; onClose: () => void }) {
  const refused = model.state.errors[answered.pairingId];
  const lettingIn = letIn(answered, model.state.errors);
  const beaconOff = kind === "phone" && !model.state.view?.beacon.on;
  return (
    <div className="lm-dv-done" data-in={lettingIn ? "" : undefined}>
      <svg className="lm-dv-done__mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <circle cx="24" cy="24" r="21" />
        {lettingIn ? <path d="M15 25l6 6 12-13" /> : <path d="M17 17l14 14M31 17L17 31" />}
      </svg>
      <div className="lm-dv-words">
        <p>{lettingIn ? t("settings.devices.done.in") : t("settings.devices.done.out")}</p>
        {lettingIn && beaconOff ? <p className="lm-st-hint">{t("settings.devices.done.beacon")}</p> : null}
        <Refused reason={refused} />
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" data-primary="" onClick={onClose}>
            {t("settings.devices.done.back")}
          </button>
        </div>
      </div>
    </div>
  );
}
