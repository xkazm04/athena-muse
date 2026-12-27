// Her portrait where the seal used to stand (ADR 0116): on home, as the mark of the app. She is alive in it; the
// ring around her says what the seal's rings said (she works, something waits on the person). Until she is there,
// and wherever she cannot be drawn, it is the seal itself.

import { useEffect, useRef } from "react";
import type { AthenaForm } from "../meeting/types";
import { LIGHT_OF } from "../meeting/lights";
import { Seal, type SealState } from "../shell/parts";
import { useVoice } from "../shell/words";
import type { Palette } from "../theme/palette";
import { useHear } from "../voice/hold";
import { dress, feel, stand, useKeeper } from "./keeper";
import "./portrait.css";

/** The window's first pictures are not for her: she comes when it has nothing else to do. */
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 1500 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 300);
  return () => clearTimeout(id);
}

export function Portrait({ form, palette, state }: { form: AthenaForm; palette: Palette; state: SealState }) {
  const host = useRef<HTMLSpanElement>(null);
  const here = useKeeper((s) => s.here);
  const speaks = useVoice((s) => s.speaking);
  const hears = useHear((s) => s.phase === "listening");
  const light = LIGHT_OF[palette];
  const now = useRef({ form, light, mood: { thinks: false, speaks: false, hears: false } });
  now.current = { form, light, mood: { thinks: state === "working" && !speaks, speaks, hears } };

  useEffect(() => {
    let leave = () => {};
    const never = whenIdle(() => {
      leave = stand(host.current!);
      dress(now.current.form, now.current.light);
      feel(now.current.mood);
    });
    return () => {
      never();
      leave();
    };
  }, []);
  useEffect(() => dress(form, light), [form, light]);
  useEffect(() => feel(now.current.mood), [state, speaks, hears]);

  return (
    <span className="lm-her" data-state={state} data-here={here ? "" : undefined} aria-hidden="true">
      <i className="lm-her__glow" />
      <span ref={host} className="lm-her__host" />
      <i className="lm-her__ring" />
      <Seal state={state} />
    </span>
  );
}
