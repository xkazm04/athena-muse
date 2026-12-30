// Where she stands on the page.

import type { Meet } from "../talk/meet";

/** Only she, in the middle. */
export function solo(m: Meet): void {
  m.out.scene.stage.to({ eyeX: 0.5, hx: 0, turn: 0 });
}
