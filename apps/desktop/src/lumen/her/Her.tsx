// She lives in the frame, not in a page (ADR 0116): one of her for the whole app, made when the first page has a
// seat for her, and told from here what the person chose, what she is doing, and that somebody is there.

import { useEffect, useRef, useState } from "react";
import { useMain } from "../../main/store";
import { motionStilled } from "../../ui/look";
import { useStand } from "../athenas/known";
import { useKept } from "../avatar/now";
import { DEFAULT_FORM } from "../meeting/forms";
import { LIGHT_OF } from "../meeting/lights";
import type { AthenaForm } from "../meeting/types";
import type { Palette } from "../theme/palette";
import { useDoing } from "./doing";
import type { Her as Alive } from "./scene";
import { useHer } from "./store";

/** So long the settings may take until she comes as she is by default. */
const PATIENCE_MS = 3000;

/** Who is to stand here: the form the person chose, from the moment they chose it, or the one who comes when she cannot
 *  be had (ADR 0192). Null while nobody knows it yet: whoever is there stays. */
export function useForm(): AthenaForm | null {
  const known = useMain((s) => s.settings !== null);
  const { who, waits } = useStand(useKept().form);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (known) return;
    const soon = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(soon);
  }, [known]);
  if (waits) return late && !known ? DEFAULT_FORM : null;
  return known || late ? who : null;
}

/** Whether less movement is asked for, in the settings or by the system, as it is right now. */
export function useCalm(): boolean {
  const [calm, setCalm] = useState(motionStilled);
  useEffect(() => {
    const again = () => setCalm(motionStilled());
    const watch = new MutationObserver(again);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    const system = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    system?.addEventListener?.("change", again);
    again();
    return () => {
      watch.disconnect();
      system?.removeEventListener?.("change", again);
    };
  }, []);
  return calm;
}

export function Her({ palette }: { palette: Palette }) {
  const light = LIGHT_OF[palette];
  const worn = useForm();
  const form = useHer((s) => s.guest) ?? worn;
  const calm = useCalm();
  const doing = useDoing();
  const her = useHer((s) => s.her);
  const now = useRef(light);
  now.current = light;

  useEffect(() => {
    // no graphics card to speak of: the page goes on without her
    if (typeof WebGL2RenderingContext === "undefined") return;
    let here = true;
    let made: Alive | null = null;
    void import("./scene").then(({ createHer }) => {
      if (!here) return;
      made = createHer({
        light: now.current,
        calm,
        seen: (seat) => useHer.setState({ seen: seat, missing: null }),
        missing: (who) => useHer.setState({ missing: who }),
      });
      useHer.setState({ her: made });
    });
    return () => {
      here = false;
      useHer.setState({ her: null, seen: null });
      made?.dispose();
    };
  }, [calm]);

  useEffect(() => void (form && her?.wear(form)), [her, form]);
  useEffect(() => her?.light(light), [her, light]);
  useEffect(() => her?.doing(doing), [her, doing]);

  useEffect(() => {
    if (!her) return;
    const hand = (e: PointerEvent) => her.hand(e.clientX, e.clientY, e.buttons > 0);
    const gone = () => her.handGone();
    const key = () => her.wake();
    const options = { passive: true } as const;
    addEventListener("pointermove", hand, options);
    addEventListener("pointerdown", hand, options);
    addEventListener("keydown", key, options);
    document.documentElement.addEventListener("pointerleave", gone);
    return () => {
      removeEventListener("pointermove", hand);
      removeEventListener("pointerdown", hand);
      removeEventListener("keydown", key);
      document.documentElement.removeEventListener("pointerleave", gone);
    };
  }, [her]);

  return null;
}
