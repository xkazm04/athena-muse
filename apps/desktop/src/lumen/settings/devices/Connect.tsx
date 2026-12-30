// Settings · Devices, first of all: connect your other computer (ADR 0201). One button; the daemon finds the other
// computer and asks, and what is said here follows it (connecting.ts). Under a connected computer, the check says line by
// line what works between the two. The page Devices says the same in its own look (places/devices/parts.tsx).

import { useEffect, useRef } from "react";
import type { PeerView } from "../../../lib/fleet";
import { t, wordsDir } from "../../locale/t";
import { Refused, Section } from "../parts";
import { CHECK_STATE, checkedWords, connectingOf, reasonWords, type Next } from "./connecting";
import { Chip, type DevicesModel } from "./parts";
import { useSetup, type SetupDoors } from "./SetupSection";

export function ConnectSection({ model, doors }: { model: DevicesModel; doors?: SetupDoors }) {
  const { state, actions } = model;
  const stands = connectingOf(state);
  const setup = useSetup(doors);
  const box = useRef<HTMLDivElement>(null);
  const inside = useRef(false);
  // the button that was pressed goes with the state it belonged to: the keyboard then stands at the words
  useEffect(() => {
    if (inside.current && document.activeElement === document.body) box.current?.focus({ preventScroll: true });
  });
  const busy = Boolean(state.busy.connect);
  const act: Record<Next, () => void> = {
    connect: () => void actions.connect(),
    again: () => void actions.connect(stands.address),
    setup: () => void setup.press(),
    check: () => void actions.check(stands.peerId!),
  };
  const peer = state.view?.peers.find((p) => p.peer_id === stands.peerId);
  const checking = !!peer && Boolean(state.busy[`check.${peer.peer_id}`]);
  return (
    <Section title={t("settings.devices.connect")}>
      <div
        ref={box}
        className="lm-dv-connect"
        tabIndex={-1}
        data-at={stands.at}
        onFocus={() => (inside.current = true)}
        onBlur={(e) => {
          if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) inside.current = false;
        }}
      >
        <div role="status">
          <p className="lm-dv-ask">{stands.title}</p>
          <p className="lm-st-hint">{stands.hint}</p>
        </div>
        {stands.choices.length ? (
          <ul className="lm-dv-picks" aria-label={stands.title}>
            {stands.choices.map((c) => (
              <li key={c.address}>
                <button type="button" className="lm-dv-pick" disabled={busy} onClick={() => void actions.connect(c.address)}>
                  <bdi>{c.name}</bdi>
                  <span>{t(c.online ? "settings.devices.connect.on" : "settings.devices.connect.off")}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {stands.next || stands.live ? (
          <div className="lm-st-acts">
            {stands.next ? (
              <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={busy || setup.busy || checking} onClick={act[stands.next.act]}>
                {busy ? t("settings.devices.connect.looking") : setup.busy ? t("settings.devices.setup.opening") : stands.next.label}
              </button>
            ) : (
              <button type="button" className="lm-btn lm-st-mini" disabled={Boolean(state.busy.stop)} onClick={() => void actions.stopConnecting()}>
                {t("settings.devices.connect.stop")}
              </button>
            )}
          </div>
        ) : null}
        <Refused reason={state.errors.connect ?? state.errors.stop ?? (setup.problem || undefined)} />
        {peer ? <Checked model={model} peer={peer} /> : null}
      </div>
    </Section>
  );
}

/** What the last check found. */
function Checked({ model: { state }, peer }: { model: DevicesModel; peer: PeerView }) {
  const lines = state.checks[peer.peer_id];
  const checking = Boolean(state.busy[`check.${peer.peer_id}`]);
  return (
    <>
      <p className="lm-st-hint" role="status">
        {checking ? t("settings.devices.checking") : lines ? t("settings.devices.checked", { n: lines.filter((l) => l.state === "works").length, all: lines.length }) : null}
      </p>
      {lines ? (
        <ul className="lm-dv-checks" aria-label={t("settings.devices.check.of", { name: peer.name })}>
          {lines.map((line) => {
            const { word, tone } = CHECK_STATE[line.state];
            const why = reasonWords(line);
            return (
              <li key={line.what}>
                <span>
                  {checkedWords(line.what, peer.name)}
                  {why ? (
                    <span className="lm-dv-sub" dir={wordsDir(why)}>
                      {why}
                    </span>
                  ) : null}
                </span>
                <Chip words={t(word)} tone={tone} />
              </li>
            );
          })}
        </ul>
      ) : null}
      <Refused reason={state.errors[`check.${peer.peer_id}`]} />
    </>
  );
}

/** In a computer's details: the button, what it costs, and what was found. */
export function CheckConnection({ model, peer }: { model: DevicesModel; peer: PeerView }) {
  const checking = Boolean(model.state.busy[`check.${peer.peer_id}`]);
  return (
    <div className="lm-dv-connect">
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" disabled={checking} onClick={() => void model.actions.check(peer.peer_id)}>
          {t("settings.devices.check")}
        </button>
        <span className="lm-st-hint">{t("settings.devices.check.hint")}</span>
      </div>
      <Checked model={model} peer={peer} />
    </div>
  );
}
