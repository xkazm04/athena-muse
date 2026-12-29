// She while somebody new is being made (ADR 0192). She is the one of the whole window (her/scene.ts) and sits here
// while the page is open: this says where she and the line stand for each place, writes what she says word by word, and
// turns the light of the window at the line. Without her the page asks all the same.

import { flushSync } from "react-dom";
import { says } from "../avatar/lips";
import type { Her as Alive } from "../her/scene";
import { SKY } from "../meeting/lights";
import { Daybreak } from "../meeting/stage/dawn";
import { nearUnder } from "../meeting/stage/places";
import { wordsOf } from "../meeting/talk/speak";
import type { Light } from "../meeting/types";
import type { ViewStore } from "../meeting/view";
import type { Pose } from "./places";

export interface Hosts {
  root: HTMLElement;
  /** What is drawn behind the words, and the line before them. */
  behind: HTMLElement;
  string: HTMLElement;
}

export interface Her {
  readonly alive: Alive | null;
  go(pose: Pose, now?: boolean): void;
  say(words: string): void;
  /** The whole window changes its light at the line. `change` puts the page into it. */
  light(to: Light, from: Light, change: () => void): Promise<void>;
  resize(): void;
  dispose(): void;
}

/** How long a word stands alone before the next one comes, and how much longer after a sentence. */
const WORD_MS = 70;
const PAUSE_MS = 220;
/** One pixel of the design, for this window: as in the first meeting. */
const scaleOf = (w: number, h: number) => Number(Math.max(0.92, Math.min(1.7, Math.min(h / 790, w / 1240))).toFixed(3));

export function createHer(hosts: Hosts, view: ViewStore, { alive, calm, pose }: { alive: Alive | null; calm: boolean; pose: Pose }): Her {
  const { root } = hosts;
  const daybreak = new Daybreak(calm);
  let at = pose;
  let said = 0;
  let since: number | null = null;
  let word: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const size = () => ({ w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight });
  /** Whoever stands on the line begins under the bar; where she stands small, she is small on the line, too. */
  const nearOf = ({ line, her }: Pose): number => {
    const { h } = size();
    const bar = parseFloat(getComputedStyle(root).getPropertyValue("--lm-bar")) || 0;
    return nearUnder(bar, line * h) * Math.min(1, 54 / (her.zoom ?? 54));
  };
  const lay = () => {
    const { w, h } = size();
    view.setState({ lay: { ...view.getState().lay, line: Math.round(h * at.line) + 0.5, z: scaleOf(w, h) } });
  };
  const standing = () => ({ line: at.line, her: { ...at.her, near: nearOf(at) } });

  alive?.sit("making", hosts.behind, standing(), hosts.string);
  alive?.says(() => (since === null ? null : says((performance.now() - since) / 1000)));
  lay();

  return {
    alive,
    go(to, now) {
      at = to;
      lay();
      alive?.stand(standing(), now);
    },
    say(text) {
      clearTimeout(word);
      const { words } = wordsOf(text);
      const n = ++said;
      const show = (count: number) => {
        view.setState({ caption: { n, words, lit: count, off: false } });
        since = calm || count >= words.length ? null : (since ?? performance.now());
        alive?.wake();
        if (count >= words.length) return;
        word = setTimeout(() => show(count + 1), count && /[.?!؟]$/.test(words[count - 1]!) ? WORD_MS + PAUSE_MS : WORD_MS);
      };
      show(calm ? words.length : 0);
    },
    async light(to, from, change) {
      const stage = alive?.stage;
      if (stage?.form) {
        stage.hold = to;
        await stage.have(stage.form, to).catch(() => undefined);
      }
      if (closed) return;
      const put = () => {
        flushSync(change);
        stage?.setLight(to, true);
        if (stage) stage.hold = null;
        alive?.moves();
      };
      await daybreak.turn(put, () => SKY.indexOf(to) - SKY.indexOf(from), [root.clientWidth / 2, view.getState().lay.line]);
    },
    resize() {
      lay();
      alive?.stand(standing(), true);
    },
    dispose() {
      if (closed) return;
      closed = true;
      clearTimeout(word);
      daybreak.dispose();
      if (!alive) return;
      alive.says(null);
      alive.stage.words(null);
      alive.stage.hold = null;
      // whoever was put to sleep here is awake on the next page
      alive.stage.to({ show: 1, lid: 0 });
      alive.leave(hosts.behind);
    },
  };
}
