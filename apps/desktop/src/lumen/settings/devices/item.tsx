// Settings · Devices (ADR 0017, portable ADR 0140): this computer and the ones it pairs with. Every device
// is a full Athena; paired, they share one memory and one set of approvals. The page is a list (this
// computer first, then the paired devices with their presence and room, then this computer's own asks),
// each row opening into its details; connecting the other computer stands above it (Connect.tsx), the requests waiting on the person sit above it, and pairing opens
// its steps in place below it. Then the apps this computer offers, and "Set up with Athena".
//
// Everything is a mirror of `GET /devices` (store.ts), read now and again on every nudge of
// `/devices/events` while Settings is on screen. Nothing here decides a grant: the approve card's rules
// are the store's. A pairing code shows only while its window is live; a phone's address is never a name.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { JoinView, PeerView } from "../../../lib/fleet";
import { t } from "../../locale/t";
import { useMain } from "../../../main/store";
import { useLayers } from "../../shell/state";
import { Glance, Refused, Section, Switch } from "../parts";
import type { ItemDef, Standing } from "../types";
import { OfferedApps } from "./apps";
import { CheckConnection, ConnectSection } from "./Connect";
import { buildWords } from "./connecting";
import { memoryCaption, memoryWords } from "./memory";
import { MessageBox } from "./MessageBox";
import { AddDevice, type PairingOpening } from "./pairing";
import { Chip, DeviceGlyph, Fact, Facts, PendingCard, type Answered, type DevicesModel } from "./parts";
import { SetupSection } from "./SetupSection";
import { startDevices, useDevices } from "./store";
import { HeldLine, VitalsFacts, roomWord, useVitalsReread, withRoom } from "./vitals";
import { KIND_WORD, STANDING, ago, clock, grantsWords, joinWords, overlayWords, presenceCaption, standingOf } from "./words";
import { MayWorkOn } from "./work";
import "./devices.css";

export { ARM_MS } from "./store";

/** The row whose details are open, when the page opens on one (tests, a preview). */
export const SELF = "self";

/** What a test or a preview opens the page on; a person starts with every row closed. */
export interface DevicesOpening extends PairingOpening {
  selected?: string;
}

const OVERLAY_TONE = { absent: "warn", logged_out: "warn", up: "good" } as const;

/** A peer that needs the person: the other side removed it, or no key came from it. */
const troubled = (peer: PeerView) => {
  const s = standingOf(peer);
  return s === "removed" || s === "keyless";
};

/** Where the devices stand, from the mirror alone. */
export function devicesStanding(model: Pick<DevicesModel, "state">): Standing {
  const view = model.state.view;
  if (!view) return "unknown";
  if (view.pending.length > 0 || view.peers.some(troubled)) return "missing";
  return view.peers.length > 0 ? "done" : "todo";
}

/** The store as the page reads it: the acts, and a clock that beats each second for the arm delay. */
function useDevicesModel(tick: boolean): DevicesModel {
  const state = useDevices();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!tick) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [tick]);
  return useMemo<DevicesModel>(
    () => ({
      state,
      now,
      actions: {
        load: state.load,
        rename: state.rename,
        setBeacon: state.setBeacon,
        openPairing: state.openPairing,
        join: state.join,
        connect: state.connect,
        stopConnecting: state.stopConnecting,
        check: state.check,
        toggleGrant: state.toggleGrant,
        answer: state.answer,
        revoke: state.revoke,
        send: state.send,
      },
    }),
    [state, now],
  );
}

export function useDevicesItem(): ItemDef {
  // Read now and follow the nudges while Settings is on screen; counted, so the page's own hold is one more. Who is
  // near is asked when that page opens: only its join form shows them.
  useEffect(() => startDevices(false), []);
  // the line says who there is and whether one could be read; what is being done on the page is the page's own
  const view = useDevices((s) => s.view);
  const problem = useDevices((s) => s.problem);
  const model = useMemo<DevicesModel>(() => {
    const state = useDevices.getState();
    return { state: { ...state, view, problem }, now: Date.now(), actions: state };
  }, [view, problem]);
  const focused = useLayers((s) => s.focused) === "devices";
  return devicesItem(model, focused);
}

/** The item from a model: pure, so a test draws every state from a fixture. */
export function devicesItem(model: DevicesModel, focused: boolean, opening?: DevicesOpening): ItemDef {
  const { state } = model;
  const view = state.view;
  const alone = !!view && view.peers.length === 0 && view.pending.length === 0 && view.joining.length === 0;
  const panel = !view ? (state.problem ? "error" : "loading") : state.problem ? "partial" : alone && !focused ? "empty" : "ready";
  const waiting = view?.pending.length ?? 0;
  const line = view
    ? [
        view.peers.length ? t("settings.devices.count", { n: view.peers.length }) : t("settings.devices.alone"),
        waiting ? t("settings.devices.waitingN", { n: waiting }) : null,
        view.joining.length ? t("settings.devices.askedN", { n: view.joining.length }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return {
    id: "devices",
    title: t("settings.devices.title"),
    sub: t("settings.devices.sub"),
    question: t("settings.devices.question"),
    span: 3,
    state: panel,
    problem: state.problem ?? undefined,
    retry: () => void model.actions.load(),
    empty: t("settings.devices.emptyShort"),
    standing: devicesStanding(model),
    word: waiting ? t("settings.devices.waitingN", { n: waiting }) : undefined,
    glance: view ? (
      <Glance
        figure={
          <>
            <b>{view.self.name}</b>
            <small>{withRoom(t("settings.devices.thisComputer"), view.self.vitals)}</small>
          </>
        }
        line={alone ? undefined : line}
        extra={
          view.peers.length || waiting ? (
            <span className="lm-st-marks" aria-hidden="true">
              {view.peers.map((p) => (
                <span key={p.peer_id} className="lm-st-mark" data-on={standingOf(p) === "online" ? "" : undefined} data-warn={troubled(p) ? "" : undefined}>
                  <DeviceGlyph kind={p.kind} />
                </span>
              ))}
              {view.pending.map((p) => (
                <span key={p.pairing_id} className="lm-st-mark lm-dv-asks" data-warn="">
                  <DeviceGlyph kind={p.kind} />
                </span>
              ))}
            </span>
          ) : null
        }
      />
    ) : null,
    detail: () => <DevicesDetail model={model} opening={opening} live />,
    about: () => <DevicesAbout />,
  };
}

/**
 * The page. `live` wires it to the store (its own clock, its own hold on the bus); without it, it draws
 * the model it is given, as a test does.
 */
export function DevicesDetail({ model: given, opening = {}, live = false }: { model: DevicesModel; opening?: DevicesOpening; live?: boolean }) {
  const ticking = useDevicesModel(live);
  const model = live ? ticking : given;
  useEffect(() => (live ? startDevices() : undefined), [live]);
  const [selected, setSelected] = useState<string | null>(opening.selected ?? null);
  const [spent, setSpent] = useState<readonly string[]>([]);
  const answered = useCallback((a: Answered) => setSpent((s) => (s.includes(a.pairingId) ? s : [...s, a.pairingId])), []);
  const view = model.state.view;
  if (!view) return null;
  const toggle = (key: string) => setSelected(selected === key ? null : key);
  const peers = [...view.peers].sort((a, b) => a.created.localeCompare(b.created) || a.peer_id.localeCompare(b.peer_id));
  const pending = [...view.pending].sort((a, b) => a.pairing_id.localeCompare(b.pairing_id));
  const alone = peers.length === 0 && view.joining.length === 0;
  return (
    <>
      <ConnectSection model={model} />
      {pending.length ? (
        <Section title={t("settings.devices.sec.waiting")} hint={t("settings.devices.sec.waiting.hint")}>
          <ul className="lm-st-list">
            {pending.map((row) => (
              <li key={row.pairing_id} className="lm-st-item lm-dv-pending" data-key={row.pairing_id}>
                <span className="lm-st-mark" data-warn="">
                  <DeviceGlyph kind={row.kind} />
                </span>
                <PendingCard model={model} row={row} onAnswered={answered} />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <Section title={t("settings.devices.sec.list")} hint={alone ? t("settings.devices.empty") : undefined}>
        <ul className="lm-st-list" aria-label={t("settings.devices.sec.list")}>
          <SelfRow model={model} open={selected === SELF} onToggle={() => toggle(SELF)} />
          {peers.map((peer) => (
            <PeerRow key={peer.peer_id} model={model} peer={peer} open={selected === peer.peer_id} onToggle={() => toggle(peer.peer_id)} />
          ))}
          {view.joining.map((join) => (
            <JoinRow key={join.join_id} join={join} open={selected === join.join_id} onToggle={() => toggle(join.join_id)} />
          ))}
        </ul>
      </Section>
      <AddDevice model={model} spent={spent} onAnswered={answered} opening={opening} />
      <Section title={t("settings.devices.page")} hint={t("settings.devices.page.hint")}>
        <div className="lm-st-acts">
          <button type="button" className="lm-btn lm-st-mini" onClick={() => useMain.getState().navigate({ view: "devices" })}>
            {t("settings.devices.page.open")}
          </button>
        </div>
      </Section>
      <OfferedApps />
      <SetupSection />
    </>
  );
}

function OpenButton({ open, onToggle, name }: { open: boolean; onToggle: () => void; name: string }) {
  return (
    <button type="button" className="lm-btn lm-st-mini" aria-expanded={open} aria-label={t(open ? "settings.devices.hideOf" : "settings.devices.detailsOf", { name })} onClick={onToggle}>
      {t(open ? "settings.devices.hide" : "settings.devices.details")}
    </button>
  );
}

function SelfRow({ model, open, onToggle }: { model: DevicesModel; open: boolean; onToggle: () => void }) {
  const view = model.state.view!;
  useVitalsReread(open, model.actions.load);
  const caption = withRoom(t("settings.devices.self.overlay", { state: overlayWords(view.overlay.state) }), view.self.vitals);
  return (
    <li className="lm-st-item" data-current="" data-open={open ? "" : undefined} data-key={SELF}>
      <span className="lm-st-mark" data-on="">
        <DeviceGlyph kind="pc" />
      </span>
      <span className="lm-st-item__words">
        <b>
          {view.self.name}
          <Chip words={t("settings.devices.thisComputer")} tone="good" />
        </b>
        <small>{caption}</small>
      </span>
      <span className="lm-st-item__acts">
        <OpenButton open={open} onToggle={onToggle} name={view.self.name} />
      </span>
      {open ? (
        <div className="lm-st-item__more">
          <ThisComputer model={model} />
        </div>
      ) : null}
    </li>
  );
}

function ThisComputer({ model }: { model: DevicesModel }) {
  const view = model.state.view!;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? view.self.name;
  const typed = draft?.trim() ?? "";
  const dirty = draft !== null && typed !== "" && typed !== view.self.name;
  const renaming = Boolean(model.state.busy.rename);
  // The draft is kept until the list reads the name it asked for: a refused rename leaves the words in
  // the box, under the daemon's sentence, rather than putting the old name back.
  const name = view.self.name;
  const [named, setNamed] = useState(name);
  if (named !== name) {
    setNamed(name);
    if (draft !== null && draft.trim() === name) setDraft(null);
  }
  const commit = () => {
    if (!dirty || renaming) return;
    void model.actions.rename(typed);
  };
  const on = view.beacon.on;
  return (
    <>
      <Facts>
        <Fact label={t("settings.devices.f.network")}>
          <Chip words={overlayWords(view.overlay.state)} tone={OVERLAY_TONE[view.overlay.state]} />
        </Fact>
        {view.listener.up && view.listener.address ? (
          <Fact label={t("settings.devices.f.listening")} mono>
            {`${view.listener.address}:${view.listener.port}`}
          </Fact>
        ) : null}
        <VitalsFacts vitals={view.self.vitals} presence="online" />
      </Facts>
      {view.listener.error ? <p className="lm-st-hint">{t("settings.devices.self.cannotListen", { error: view.listener.error })}</p> : null}
      <HeldLine vitals={view.self.vitals} />
      <form
        className="lm-dv-rename"
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <div className="lm-st-field">
          <label htmlFor="lm-dv-name">{t("settings.devices.self.name")}</label>
          <div className="lm-dv-row">
            <input
              id="lm-dv-name"
              aria-describedby="lm-dv-name-h"
              className="lm-st-input"
              value={value}
              maxLength={80}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setDraft(null);
              }}
            />
            <button
              type="submit"
              className="lm-btn lm-st-mini"
              data-primary={dirty ? "" : undefined}
              disabled={renaming || !dirty}
              title={renaming ? t("settings.devices.self.renaming") : dirty ? undefined : t("settings.devices.self.typeFirst")}
            >
              {t("settings.devices.self.rename")}
            </button>
          </div>
          <small id="lm-dv-name-h" className="lm-st-hint">
            {t("settings.devices.self.name.hint")}
          </small>
        </div>
        <Refused reason={model.state.errors.rename} />
      </form>
      <Switch
        on={on}
        label={t("settings.devices.beacon.label")}
        hint={t("settings.devices.beacon.hint")}
        busy={Boolean(model.state.busy.beacon)}
        onChange={(next) => void model.actions.setBeacon(next)}
      />
      {on && view.overlay.state !== "up" ? <p className="lm-st-warn">{t("settings.devices.beacon.overlayOff", { state: overlayWords(view.overlay.state) })}</p> : null}
      <Refused reason={model.state.errors.beacon} />
    </>
  );
}

function PeerRow({ model, peer, open, onToggle }: { model: DevicesModel; peer: PeerView; open: boolean; onToggle: () => void }) {
  const standing = STANDING[standingOf(peer)];
  const [asking, setAsking] = useState(false);
  const busy = Boolean(model.state.busy[peer.peer_id]);
  useVitalsReread(open && peer.kind === "pc", model.actions.load);
  const memory = memoryCaption(peer, model.now);
  const build = buildWords(peer);
  const room = peer.kind === "pc" ? roomWord(peer.vitals) : null;
  return (
    <li className="lm-st-item" data-open={open ? "" : undefined} data-key={peer.peer_id} data-presence={standingOf(peer)}>
      <span className="lm-st-mark" data-on={standingOf(peer) === "online" ? "" : undefined} data-warn={troubled(peer) ? "" : undefined}>
        <DeviceGlyph kind={peer.kind} />
      </span>
      <span className="lm-st-item__words">
        <b>
          {peer.name}
          {/* A phone runs no daemon to answer a probe: its line says when it was seen instead. */}
          {peer.kind === "phone" && !peer.presence ? null : <Chip words={t(standing.word)} tone={standing.tone} />}
          {room ? <Chip words={room} tone={peer.vitals?.room === "full" ? "warn" : undefined} /> : null}
        </b>
        <small>{[t(KIND_WORD[peer.kind]), presenceCaption(peer, model.now)].join(" · ")}</small>
        {memory ? <small>{memory}</small> : null}
        {build ? <small className="lm-st-warnText">{build}</small> : null}
      </span>
      <span className="lm-st-item__acts">
        <OpenButton open={open} onToggle={onToggle} name={peer.name} />
        <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={busy} onClick={() => setAsking(true)}>
          {busy ? t("settings.devices.revoking") : t("settings.devices.revoke")}
        </button>
      </span>
      {asking ? (
        <div className="lm-st-item__more" role="group" aria-label={t("settings.devices.revokeAsk", { name: peer.name })}>
          <p className="lm-st-hint">{t("settings.devices.revokeWhy", { name: peer.name })}</p>
          <div className="lm-st-acts">
            <button
              type="button"
              className="lm-btn lm-st-mini"
              data-danger=""
              disabled={busy}
              onClick={() => {
                setAsking(false);
                void model.actions.revoke(peer.peer_id);
              }}
            >
              {t("settings.devices.revokeYes")}
            </button>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setAsking(false)}>
              {t("settings.devices.keep")}
            </button>
          </div>
        </div>
      ) : null}
      {model.state.errors[peer.peer_id] ? (
        <div className="lm-st-item__more">
          <Refused reason={model.state.errors[peer.peer_id]} />
        </div>
      ) : null}
      {open ? (
        <div className="lm-st-item__more">
          <PeerDetails model={model} peer={peer} />
        </div>
      ) : null}
    </li>
  );
}

function PeerDetails({ model, peer }: { model: DevicesModel; peer: PeerView }) {
  const standing = STANDING[standingOf(peer)];
  const memory = memoryWords(peer, model.now);
  return (
    <>
      <Facts>
        <Fact label={t("settings.devices.f.kind")}>{t(KIND_WORD[peer.kind])}</Fact>
        <Fact label={t("settings.devices.f.now")}>
          {peer.kind === "phone" && !peer.presence ? t("settings.devices.st.phone") : t(standing.word)}
          {peer.presence_at ? <span className="lm-dv-sub">{t("settings.devices.f.changed", { when: ago(peer.presence_at, model.now) })}</span> : null}
          {standing.note ? <span className="lm-dv-sub">{t(standing.note)}</span> : null}
        </Fact>
        <Fact label={t("settings.devices.f.lastSeen")}>{ago(peer.last_seen, model.now)}</Fact>
        <Fact label={t("settings.devices.f.may")}>{grantsWords(peer.grants)}</Fact>
        {peer.grants.includes("work") ? <MayWorkOn peer={peer} /> : null}
        {memory ? <Fact label={t("settings.devices.f.memory")}>{memory}</Fact> : null}
        {peer.kind === "pc" ? <VitalsFacts vitals={peer.vitals} presence={peer.presence ?? null} /> : null}
      </Facts>
      {peer.kind === "pc" ? <HeldLine vitals={peer.vitals} /> : null}
      {peer.kind === "pc" ? <CheckConnection model={model} peer={peer} /> : null}
      {peer.kind === "pc" ? <MessageBox model={model} peer={peer} /> : null}
    </>
  );
}

function JoinRow({ join, open, onToggle }: { join: JoinView; open: boolean; onToggle: () => void }) {
  const name = join.name || join.address;
  return (
    <li className="lm-st-item lm-dv-joining" data-open={open ? "" : undefined} data-key={join.join_id} data-state={join.state}>
      <span className="lm-st-mark">
        <DeviceGlyph kind="pc" />
      </span>
      <span className="lm-st-item__words">
        <b>
          {name}
          <Chip words={t("settings.devices.askedJoin")} tone={join.state === "declined" || join.state === "expired" ? "warn" : undefined} />
        </b>
        <small>{joinWords(join.state)}</small>
      </span>
      <span className="lm-st-item__acts">
        <OpenButton open={open} onToggle={onToggle} name={name} />
      </span>
      {open ? (
        <div className="lm-st-item__more">
          <Facts>
            <Fact label={t("settings.devices.f.address")} mono>
              {join.address}
            </Fact>
            <Fact label={t("settings.devices.f.stands")}>{joinWords(join.state)}</Fact>
            <Fact label={t("settings.devices.f.lapses")}>{clock(join.expires_at)}</Fact>
          </Facts>
        </div>
      ) : null}
    </li>
  );
}

function DevicesAbout() {
  return (
    <>
      <p className="lm-lead">{t("settings.devices.about.lead")}</p>
      <p>{t("settings.devices.about.network")}</p>
      <p>{t("settings.devices.about.code")}</p>
      <p>{t("settings.devices.about.revoke")}</p>
    </>
  );
}
