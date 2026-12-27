// The app in another light, chosen away from her stage (Settings, the bar). On her page the light breaks at the line;
// here it only gives way. Either way the window is one picture that turns into another: left to the page's own rules,
// every edge and every word on it would fade on a clock of its own, two hundred of them at once in Settings.

import { flushSync } from "react-dom";
import { Daybreak } from "../meeting/stage/dawn";
import { canMove } from "./move";

/** Made with the window and kept: the browser works out the whole page anew when a style sheet joins it. */
const fade = new Daybreak(true);
let turning = false;

/** Makes the change, and answers what it answers. A second one that comes meanwhile is simply made. */
export function inOtherLight<T>(change: () => T): Promise<Awaited<T>> {
  if (turning || !canMove()) return Promise.resolve(change());
  turning = true;
  return new Promise<Awaited<T>>((done, fail) => {
    const put = () => {
      try {
        done(flushSync(change) as Awaited<T>);
      } catch (e) {
        fail(e);
      }
    };
    void fade.turn(put, () => 1, [0, 0]).finally(() => (turning = false));
  });
}
