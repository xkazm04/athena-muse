// The one quiet card over whatever page is open while a device asks to be let in: who, from where, what it may do, yes or
// no. It takes no focus and covers no dialog; Tab reaches it after the bar. A page that shows a request itself has it
// alone (asks.ts).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PendingView } from "../../../lib/fleet";
import { t } from "../../locale/t";
import { DeviceGlyph, PendingCard, type DevicesModel } from "./parts";
import { isArmed, useDevices } from "./store";
import { followWaiting, useShown } from "./asks";
import { asksWords } from "./words";
import "./devices.css";

export function Waiting() {
  useEffect(followWaiting, []);
  const pending = useDevices((s) => s.view?.pending);
  const shown = useShown((s) => s.ids);
  if (!pending?.length || pending.some((p) => shown[p.pairing_id])) return null;
  const row = [...pending].sort((a, b) => a.expires_at.localeCompare(b.expires_at) || a.pairing_id.localeCompare(b.pairing_id))[0]!;
  return <Card key={row.pairing_id} row={row} more={pending.length - 1} />;
}

/** The arm delay in steps nobody waits for. */
const BEAT_MS = 200;

function Card({ row, more }: { row: PendingView; more: number }) {
  const id = row.pairing_id;
  const state = useDevices();
  const box = useRef<HTMLElement>(null);
  const [now, setNow] = useState(() => Date.now());

  // it comes before them here and now, and again when they come back to the window: the press that brought them is no yes
  useLayoutEffect(() => {
    const show = () => useDevices.getState().show(id);
    show();
    window.addEventListener("focus", show);
    return () => window.removeEventListener("focus", show);
  }, [id]);
  const armed = isArmed(state.seenAt[id], now);
  useEffect(() => {
    if (armed) return;
    const beat = setInterval(() => setNow(Date.now()), BEAT_MS);
    return () => clearInterval(beat);
  }, [armed]);

  // answered and gone: the keyboard goes back to where it came from
  const from = useRef<HTMLElement | null>(null);
  const inside = useRef(false);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      const at = document.activeElement;
      if (inside.current && (at === document.body || el?.contains(at)) && from.current?.isConnected) from.current.focus({ preventScroll: true });
    };
  }, []);

  const model: DevicesModel = { state, now, actions: state };
  return (
    <aside
      ref={box}
      className="lm-dv-float"
      aria-label={t("settings.devices.float")}
      data-apart=""
      onFocus={(e) => {
        inside.current = true;
        if (e.relatedTarget instanceof HTMLElement && !box.current?.contains(e.relatedTarget)) from.current = e.relatedTarget;
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) inside.current = false;
      }}
      // the page behind it has keys of its own
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.stopPropagation()}
    >
      <p className="lm-dv-float__said" role="status">
        {asksWords(row, state.view?.connect)}
      </p>
      <span className="lm-st-mark" data-warn="">
        <DeviceGlyph kind={row.kind} />
      </span>
      <div>
        <PendingCard model={model} row={row} now={now} floats />
        {more ? <p className="lm-st-hint">{t("settings.devices.float.more", { n: more })}</p> : null}
      </div>
    </aside>
  );
}
