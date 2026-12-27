// Who stands on the stage. A new form has to be brought and made ready before she can come on, and while that
// takes a moment the person may already want another one: the last wish counts, not the last to arrive.

import type { AthenaForm } from "../types";
import type { Meet } from "./meet";

export interface Cast {
  /** Who was wished for last. */
  readonly who: AthenaForm;
  /** Is it she who stands there now? */
  readonly there: boolean;
  /** She changes. True when she stands there, false when somebody else was wished for meanwhile. Rejects when
   *  her files cannot be had; then whoever stood there stays. `before`: what to wait for when she is ready. */
  wear(form: AthenaForm, before?: () => Promise<unknown>): Promise<boolean>;
}

export function createCast(m: Meet, first: AthenaForm): Cast {
  const { scene } = m.out;
  let wish = first;
  return {
    get who() {
      return wish;
    },
    get there() {
      return scene.stage.form === wish;
    },
    async wear(form, before) {
      const { stage } = scene;
      wish = form;
      if (stage.form === form) return true;
      try {
        // the light may change while she is on her way
        for (let light = stage.light; ; light = stage.light) {
          await stage.have(form, light);
          if (wish !== form) return false;
          if (light === stage.light) break;
        }
      } catch (e) {
        if (wish !== form) return false;
        wish = stage.form ?? first;
        throw e;
      }
      if (before) {
        await before();
        if (wish !== form) return false;
      }
      stage.wear(form);
      return true;
    },
  };
}
