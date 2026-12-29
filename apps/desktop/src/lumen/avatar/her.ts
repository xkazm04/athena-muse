// Her on her own page (ADR 0128). She is the one of the whole window (her/scene.ts), who sits here while the page is
// open; what is this page's own is where she stands for each question (the first meeting's places), the light that
// breaks at the line, and what she says: her words are written, word by word, and her lips go with them; nothing is
// heard here. Without her the page asks all the same.

import { flushSync } from "react-dom";
import type { Came, Her as Alive } from "../her/scene";
import { SKY } from "../meeting/lights";
import { Daybreak } from "../meeting/stage/dawn";
import { nearUnder } from "../meeting/stage/places";
import { createPlaces, type PlaceId } from "../meeting/talk/places";
import { wordsOf } from "../meeting/talk/speak";
import type { AthenaForm, Light, Line, Stage, StageGoals } from "../meeting/types";
import type { ViewStore } from "../meeting/view";
import { says } from "./lips";

export interface Hosts {
  root: HTMLElement;
  /** What is drawn behind the words, and the line before them. */
  behind: HTMLElement;
  string: HTMLElement;
}

export interface Her {
  /** What the page may tell her stage and her line; null while she is not there. */
  readonly scene: { stage: Stage; line: Line } | null;
  /** Where she and the line stand for what is asked. */
  go(place: PlaceId): void;
  /** A hand is on her seat (null: on none). Her files are brought, and when it stays she is made ready, so that a click
   *  has nothing left to do but to let her come. */
  near(form: AthenaForm | null): void;
  /** A hand is on the card of this light (null: on none). In most forms she is another body by day than by night, and
   *  that one is made ready when the hand stays, so that the light can break the moment it is chosen. */
  nearLight(light: Light | null): void;
  /** She is made ready for the light she does not stand in too, and `false` gives that body back: it is a second one on
   *  the graphics card (Eclipse 35 MB, Stone 113), so it is there only while a light can be chosen. */
  bothLights(on: boolean): void;
  /** She comes on. `late`: somebody else was called meanwhile. `none`: she cannot be had now. */
  wear(form: AthenaForm): Promise<Came>;
  /** The whole window changes its light, from this place of the line on. `change` puts the page into it. Answers when
   *  the light has passed her words, with whether it is still the one that is wanted: then she can speak of it. */
  light(to: Light, change: () => void, x?: number): Promise<boolean>;
  /** The page stands in this light already (their clock, the other window). */
  follow(light: Light): void;
  say(words: string): void;
  resize(): void;
  dispose(): void;
}

export interface HerHow {
  /** The one of the window; null while she is on her way, or cannot be drawn here. */
  alive: Alive | null;
  light: Light;
  calm: boolean;
  /** What is asked first. */
  place: PlaceId;
}

/** How long a word stands alone before the next one comes, and how much longer after a sentence. */
const WORD_MS = 86;
const PAUSE_MS = 260;
/** A hand that stays on a seat for so long, after her files were asked for, means her. */
const MEANS_MS = 260;
/** A light is one body at most, and there are only two of them: a hand that rests on its card for so long is enough. */
const RESTS_MS = 110;
/** Of the second and a half a light takes, as long as it needs to be where her words stand. */
const BREAKS_MS = 700;

const NOBODY: { stage: Pick<Stage, "to">; line: Pick<Line, "goto"> } = { stage: { to() {} }, line: { goto() {} } };
const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function createHer(hosts: Hosts, view: ViewStore, { alive, light, calm, place }: HerHow): Her {
  const { root } = hosts;
  const { stage = null, line = null } = alive ?? {};
  const daybreak = new Daybreak(calm);
  const size = () => ({ w: root.clientWidth || innerWidth, h: root.clientHeight || innerHeight });
  /** The window's bar lies over her, with words in it, and the birds of the flock reach across the whole page: whoever
   *  stands on the line begins under the bar, wherever the line is. */
  const underBar = (lineY: number) => nearUnder(parseFloat(getComputedStyle(root).getPropertyValue("--lm-bar")) || 0, lineY * size().h);
  const to = (goals: Partial<StageGoals>, speed?: number) =>
    (stage ?? NOBODY.stage).to(goals.lineY === undefined ? goals : { ...goals, near: underBar(goals.lineY) }, speed);
  const places = createPlaces({
    view,
    // she takes her size from the element she sits in
    out: { scene: { stage: { to }, line: line ?? NOBODY.line, resize() {} }, page: { size } },
  });
  let closed = false;
  /** The question of her light stands there. */
  let both = false;
  let wish: AthenaForm | null = null;
  let lit = light;
  let goal = light;
  let said = 0;
  let since: number | null = null;
  let word: ReturnType<typeof setTimeout> | undefined;
  let means: ReturnType<typeof setTimeout> | undefined;

  const { line: share, her } = places.place(place);
  // where she stands sideways is the middle, unless the place says another
  alive?.sit("avatar", hosts.behind, { line: share, her: { eyeX: 0.5, ...her, near: underBar(share) } }, hosts.string);
  alive?.says(() => (since === null ? null : says((performance.now() - since) / 1000)));
  places.go(place);
  places.resize();

  const put = (to: Light) => {
    lit = to;
    stage?.setLight(to, true);
    if (stage) stage.hold = null;
    alive?.moves();
  };

  return {
    scene: stage && line ? { stage, line } : null,
    go(to) {
      if (to === places.at) return;
      places.go(to);
      alive?.moves();
    },
    near(form) {
      clearTimeout(means);
      if (!form || !stage) return;
      void stage.fetch(form).catch(() => undefined);
      // nobody is made ready while somebody else is on her way
      means = setTimeout(() => wish === stage.form && void stage.have(form, goal).catch(() => undefined), MEANS_MS);
    },
    nearLight(light) {
      clearTimeout(means);
      if (!light || !stage) return;
      means = setTimeout(() => {
        const who = stage.form;
        // nobody is made ready while somebody else is on her way
        if (who && wish === who) void stage.have(who, light).catch(() => undefined);
      }, RESTS_MS);
    },
    bothLights(on) {
      both = on;
      if (!stage) return;
      if (!on) return stage.keep();
      const who = stage.form;
      if (!who || wish !== who) return;
      // the question may be left before that body is there
      void stage.have(who, lit === "day" ? "night" : "day").then(() => both || stage.keep(), () => undefined);
    },
    async wear(form) {
      wish = form;
      if (!alive) return "none";
      const came = await alive.wear(form);
      if (closed || wish !== form) return "late";
      if (came === "here") line?.hit(root.clientWidth / 2, 12, 40);
      return came;
    },
    async light(to, change, x) {
      goal = to;
      if (stage) {
        stage.hold = to;
        // whoever stands there by then stands in it from its first moment on
        for (let who = stage.form; who; who = stage.form === who ? null : stage.form) await stage.have(who, to).catch(() => undefined);
      }
      if (closed || goal !== to) return false;
      if (to === lit) {
        if (stage) stage.hold = null;
        flushSync(change);
        return true;
      }
      void daybreak.turn(
        () => {
          flushSync(change);
          put(to);
        },
        () => SKY.indexOf(to) - SKY.indexOf(lit),
        [x ?? root.clientWidth / 2, view.getState().lay.line],
      );
      if (!calm) await after(BREAKS_MS);
      return !closed && goal === to;
    },
    // the window puts her into it (her/Her.tsx)
    follow(to) {
      goal = lit = to;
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
    resize: () => places.resize(),
    dispose() {
      if (closed) return;
      closed = true;
      clearTimeout(word);
      clearTimeout(means);
      daybreak.dispose();
      if (!alive || !stage) return;
      alive.says(null);
      stage.words(null);
      stage.hold = null;
      alive.leave(hosts.behind);
    },
  };
}
