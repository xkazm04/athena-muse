// Her on her own page (ADR 0116): the stage of the first meeting, with its line, its places and its daybreak
// (meeting/stage, meeting/talk/places.ts), and none of its conversation. Her words are written, word by word, and
// her lips go with them; nothing is heard here.

import { flushSync } from "react-dom";
import { SKY } from "../meeting/lights";
import { createScene } from "../meeting/stage/scene";
import { createPlaces, type PlaceId } from "../meeting/talk/places";
import { wordsOf } from "../meeting/talk/speak";
import type { AthenaForm, Light, Scene } from "../meeting/types";
import type { ViewStore } from "../meeting/view";
import { SILENT, says } from "./lips";

export interface Hosts {
  root: HTMLElement;
  /** What is drawn behind the words, and the line before them. */
  behind: HTMLElement;
  string: HTMLElement;
  labels: HTMLElement;
  wires: SVGSVGElement;
}

export interface Her {
  readonly scene: Scene;
  /** Where she and the line stand for what is asked. */
  go(place: PlaceId): void;
  /** A hand is on her seat (null: on none). Her files are brought, and when it stays she is made ready, so that a click
   *  has nothing left to do but to let her come. */
  near(form: AthenaForm | null): void;
  /** She comes on. `late`: somebody else was called meanwhile. `none`: she cannot be had now. */
  wear(form: AthenaForm): Promise<"here" | "late" | "none">;
  /** The whole window changes its light, from this place of the line on. `change` puts the page into it. Answers when
   *  the light has passed her words, with whether it is still the one that is wanted: then she can speak of it. */
  light(to: Light, change: () => void, x?: number): Promise<boolean>;
  /** The page stands in this light already (their clock, the other window). */
  follow(light: Light): void;
  say(words: string): void;
  resize(): void;
  dispose(): void;
}

const DEAF = { on: false, level: 0, wave: null };
/** How long a word stands alone before the next one comes, and how much longer after a sentence. */
const WORD_MS = 86;
const PAUSE_MS = 260;
/** A hand that stays on a seat for so long, after her files were asked for, means her. */
const MEANS_MS = 260;
/** Of the second and a half a light takes, as long as it needs to be where her words stand. */
const BREAKS_MS = 700;

const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function canvasIn(host: HTMLElement): HTMLCanvasElement {
  const canvas = host.ownerDocument.createElement("canvas");
  host.append(canvas);
  return canvas;
}

export function createHer(hosts: Hosts, view: ViewStore, { light, calm }: { light: Light; calm: boolean }): Her {
  const { root } = hosts;
  const canvases = [canvasIn(hosts.behind), canvasIn(hosts.behind), canvasIn(hosts.string)] as const;
  let since: number | null = null;
  const scene = createScene(
    { root, stage: canvases[0], twin: canvases[1], line: canvases[2], labels: hosts.labels, wires: hosts.wires },
    { light, calm, sound: { frame: () => (since === null ? SILENT : says((performance.now() - since) / 1000)) }, ears: () => DEAF },
  );
  const { stage, line } = scene;
  const places = createPlaces({ view, out: { scene, page: { size: () => ({ w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight }) } } });
  let closed = false;
  let wish: AthenaForm | null = null;
  let lit = light;
  let goal = light;
  let said = 0;
  let word: ReturnType<typeof setTimeout> | undefined;
  let means: ReturnType<typeof setTimeout> | undefined;

  places.resize();
  line.jump({ a: 0, her: 1 });
  line.to({ a: 1 });

  const put = (to: Light) => {
    lit = to;
    stage.setLight(to, true);
    stage.hold = null;
  };

  return {
    scene,
    go(place) {
      places.go(place);
    },
    near(form) {
      clearTimeout(means);
      if (!form) return;
      void stage.fetch(form).catch(() => undefined);
      // nobody is made ready while somebody else is on her way
      means = setTimeout(() => wish === stage.form && void stage.have(form, goal).catch(() => undefined), MEANS_MS);
    },
    async wear(form) {
      wish = form;
      try {
        await stage.have(form, goal);
      } catch {
        return wish === form ? "none" : "late";
      }
      if (closed || wish !== form) return "late";
      const first = stage.form === null;
      if (first) stage.jump({ ...places.place(places.at).her, hx: 0, show: 0, lid: 1, ringA: 0, ringR: 1, ringW: 2, fan: 0, field: 0, crest: 0, prog: 1 });
      stage.wear(form);
      stage.all(true, first);
      // the oval of the first meeting is not drawn here: there it fills as she is decided, here it would only frame her
      stage.to({ show: 1, field: 1, fan: 1, smile: 0.14 }, first ? 1.6 : undefined);
      stage.to({ lid: 0 });
      line.hit(root.clientWidth / 2, 12, 40);
      stage.keep(form);
      return "here";
    },
    async light(to, change, x) {
      goal = to;
      stage.hold = to;
      // whoever stands there by then stands in it from its first moment on
      for (let who = stage.form; who; who = stage.form === who ? null : stage.form) await stage.have(who, to).catch(() => undefined);
      if (closed || goal !== to) return false;
      if (to === lit) {
        stage.hold = null;
        flushSync(change);
        return true;
      }
      scene.dawn(
        () => {
          flushSync(change);
          put(to);
        },
        () => SKY.indexOf(to) - SKY.indexOf(lit),
        [x ?? root.clientWidth / 2, line.y],
      );
      if (!calm) await after(BREAKS_MS);
      return !closed && goal === to;
    },
    follow(to) {
      if (to === goal) return;
      goal = to;
      const who = stage.form;
      void (who ? stage.have(who, to).catch(() => undefined) : Promise.resolve()).then(() => {
        if (!closed && goal === to) put(to);
      });
    },
    say(text) {
      clearTimeout(word);
      const { words } = wordsOf(text);
      const n = ++said;
      const show = (count: number) => {
        view.setState({ caption: { n, words, lit: count, off: false } });
        since = calm || count >= words.length ? null : (since ?? performance.now());
        if (count >= words.length) return;
        word = setTimeout(() => show(count + 1), count && /[.?!؟]$/.test(words[count - 1]!) ? WORD_MS + PAUSE_MS : WORD_MS);
      };
      show(calm ? words.length : 0);
    },
    resize: () => places.resize(),
    dispose() {
      if (closed) return;
      closed = true;
      clearTimeout(word);
      clearTimeout(means);
      scene.dispose();
      for (const canvas of canvases) canvas.remove();
    },
  };
}
