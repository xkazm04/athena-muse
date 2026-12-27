// Daybreak (ADR 0109). A new light does not switch, it breaks at the line, where the finger is. It waits
// until she is ready for it, so she stands in it from the first moment and the stage is never empty. While it
// waits, the line already glows in the light that is coming. When it takes very long, the light breaks all
// the same, and she keeps the old one around her until her new form is there.
//
// What was asked for last counts, however quickly it changes.

import { PALETTE_OF, SKY } from "../lights";
import type { Light, Point } from "../types";
import type { Meet } from "./meet";

export interface Lights {
  /** The one that holds, whatever is being looked at: there the page goes back to. */
  readonly stands: Light;
  /** They changed it by the button at the top. */
  readonly touched: boolean;
  /** Shows it. */
  go(light: Light): Promise<void>;
  /** Shows it, and it holds. */
  stay(light: Light): Promise<void>;
  /** Night, dusk, day, and round again: the button at the top. */
  next(): void;
  /** Where the hand is: there the light breaks. */
  hand(x: number): void;
  /** While she asks about the light: what they were being shown is not wanted any more. */
  onNext(f: (() => void) | null): void;
}

/** So long it may take unnoticed; then the line begins to glow. */
const UNNOTICED_MS = 160;
/** So long she may keep the light waiting. */
const PATIENCE_MS = 12_000;

const after = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createLights(m: Meet, first: Light): Lights {
  const { scene, sound, page } = m.out;
  /** What was asked for last. The page may still be on its way there. */
  let wanted = first;
  let stands = first;
  let touched = false;
  let x: number | null = null;
  let told: (() => void) | null = null;

  const now = () => m.view.getState().light;
  const fore = (light: Light | null, at?: Point) => m.view.setState({ fore: light && at ? { light, x: at[0], y: at[1] } : null });

  /** Everybody the person can see is ready for this light: whoever she is by then. */
  async function ready(light: Light): Promise<void> {
    const { stage } = scene;
    stage.hold = light;
    for (let who = stage.form; who; who = stage.form === who ? null : stage.form) await stage.have(who, light).catch(() => {});
  }
  function put(light: Light): void {
    page.dress(light);
    m.view.setState({ light, fore: null });
    scene.stage.setLight(light, true);
    scene.stage.hold = null;
  }

  const lights: Lights = {
    get stands() {
      return stands;
    },
    get touched() {
      return touched;
    },
    async go(light) {
      if (light === wanted) return;
      wanted = light;
      sound.tick(0.2, 620);
      const at: Point = [x ?? page.size().w / 2, scene.line.y];
      let set = false;
      const here = ready(light).then(() => {
        set = true;
      });
      if (light === now()) fore(null);
      await Promise.race([here, after(UNNOTICED_MS)]);
      if (!set && wanted === light && light !== now()) {
        fore(light, at);
        await Promise.race([here, after(PATIENCE_MS)]);
      }
      if (wanted !== light) return;
      scene.dawn(
        () => put(wanted),
        () => {
          const way = SKY.indexOf(wanted) - SKY.indexOf(now());
          if (!way) fore(null);
          return way;
        },
        at,
      );
    },
    stay(light) {
      stands = light;
      return lights.go(light);
    },
    next() {
      const light = SKY[(SKY.indexOf(wanted) + 1) % SKY.length]!;
      touched = true;
      told?.();
      // what was decided before changes with it, and never says night while it is day
      if (m.her.picks.light && !m.kept.later.includes("light")) return m.her.set("light", light);
      void lights.stay(light);
      // she has not asked yet, or was told "later": the whole app stands in it all the same
      m.out.daemon.setLook({ light_by: "hand", palette: PALETTE_OF[light] }).catch((e: unknown) => m.note({ text: m.out.daemon.why(e) }, 9000));
    },
    hand(at) {
      x = at;
    },
    onNext(f) {
      told = f;
    },
  };
  return lights;
}
