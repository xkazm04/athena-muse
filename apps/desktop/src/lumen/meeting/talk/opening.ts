// The opening: one line, her name, her face. She sleeps on the line until somebody touches it. Her name
// rises out of it in her own voice, the two letters in its middle close into the mark, and the mark opens
// into the oval of her portrait. Nothing sounds before the first touch, and nothing is asked of anybody.

import { resumeAt } from "../kept";
import type { LineId, Meet } from "./meet";

/** Her words may be this late, then she begins without them: they come up on the page in any case. */
const VOICE_LATE_MS = 1400;
/** How long a being holds the pose of the first touch, where she does not say it herself. */
const HOLD_MS = 760;
/** How a being lies, where it is not the usual way. What else it says is about how she wakes. */
const LYING = ["eyeX", "eyeY", "zoom", "cutA", "cutB"] as const;
/** The mark's oval, in units of her world, at its full size. */
const OVAL = 14.6;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Opening {
  /** The page is here: the line, and she asleep on it. `arrived`: her files are here, or will not come. */
  start(arrived: Promise<unknown>): void;
  /** The first touch, at this place, or a key. */
  begin(x?: number): void;
  readonly begun: boolean;
  /** How she sleeps, once more: the window or the light has changed. */
  lie(): void;
}

/** Good morning, good afternoon, good evening, or "you're up late". */
export function hello(at: Date): LineId {
  const h = at.getHours();
  return h >= 23 || h < 5 ? "hi.n" : h < 12 ? "hi.m" : h < 17 ? "hi.a" : "hi.e";
}

export function createOpening(m: Meet): Opening {
  const { scene, sound, page } = m.out;
  let begun = false;
  let ready: Promise<unknown> = Promise.resolve();
  let lies = false;

  function lie(): void {
    const { stage, line } = scene;
    if (begun || !stage.form) return;
    const { w, h } = page.size();
    const { line: share, her: usual } = m.places.place("sleep");
    const own = stage.sleep();
    const { line: seen = 1, dx = 0, dy } = own;
    const pose = { ...usual };
    for (const k of LYING) if (own[k] !== undefined) pose[k] = own[k];
    const unit = (stage.unit * stage.now("zoom")) / (pose.zoom ?? stage.now("zoom"));
    const y = Math.round(share * h - 0.5) + 0.5;
    stage.jump({
      ...pose,
      hx: 0,
      eyeX: 0.5 + (dx * unit) / w,
      ...(dy === undefined ? {} : { eyeY: (y - (dy + 0.44) * unit) / h }),
      lineY: share,
      show: lies ? stage.now("show") : 0,
      ringA: 0,
      fan: 0,
      field: 0,
      crest: 0,
      prog: 0,
      stir: 0,
      lid: 1,
    });
    stage.all(true, true);
    line.to({ a: seen });
    stage.to({ show: 0.2 }, 1.1);
    lies = true;
  }

  /** Her name, the mark in it, and she out of the mark. */
  async function appear(x: number | undefined, voice: Promise<unknown>): Promise<void> {
    const { stage, line } = scene;
    const calm = m.out.calm();
    const { w, h } = page.size();
    const slept = lies && stage.now("show") > 0.1;
    const nap = stage.sleep();
    const pause = nap.pause ?? HOLD_MS;
    if (slept) {
      stage.to({ stir: nap.stir ?? 0.24 }, 3.4);
      m.run.later(calm ? 0 : pause - 340, () => stage.to({ show: 0 }, 5));
    }
    line.to({ a: 1 });
    line.hit(x ?? w / 2, 22, 18);
    m.run.later(40, () => sound.pluck((x ?? w / 2) / w, 0.9));

    const letters = clamp(h * 0.17, 84, 190);
    m.view.setState({ mode: "intro", big: true });
    m.places.lift(letters * 0.5 + 26);
    await m.run.keep(Promise.race([voice, m.run.real(VOICE_LATE_MS)]));
    await m.run.wait(calm ? 300 : slept ? pause : 300);
    let up = false;
    const name = () => {
      if (up) return;
      up = true;
      line.word("ATHENA", { h: letters, col: "hot", step: 0.055, fit: 0.86 });
      sound.chord([73.42, 146.83, 220], 0.035, 1, 4.2);
    };
    await m.mouth.speak(hello(m.out.now()), { cue: name, once: true });
    name();
    await m.run.wait(760);

    // the two letters in the middle become one: TH is theta, and theta is the mark
    m.mouth.off();
    m.run.later(430, () => sound.pluck(0.12, 0.8));
    const [mark] = await m.run.keep(Promise.all([line.theta(), ready]));
    const theta = m.places.place("theta").her;
    stage.jump({
      ...theta,
      eyeY: line.y / h,
      ringA: 0,
      fan: 0,
      field: 0,
      show: 0,
      lid: 1,
      prog: 0,
      crest: 0,
      ringW: Math.max(1.9, mark.stroke),
      hx: 0,
      stir: stage.form === "flock" ? 0.34 : 0,
    });
    stage.all(true, true);
    await m.run.real(60);
    stage.jump({ ringR: (mark.height * 0.5) / (OVAL * stage.unit), prog: 1, ringA: 1 });
    await m.run.real(calm ? 0 : 170);
    line.drop();
    stage.to({ ringW: mark.height * 0.13 }, 7);
    line.jump({ mw: mark.height * 0.6, mh: mark.height * 0.055 });
    line.to({ mark: 1 });
    sound.chord([146.83, 220, 293.66, 440], 0.03, 0.5, 4.6, 0.1);
    await m.run.wait(620);

    // an oval, and one line for the eyes: that is how every portrait starts
    m.places.lift(0);
    stage.to({ field: 1, fan: 1 }, 1.8);
    stage.to({ ringR: 1, ringW: 2 }, 2.8);
    line.to({ mw: w * 0.2, mh: 2.4 }, 2.6);
    line.to({ mark: 0 }, 2.2);
    await m.run.wait(420);
    stage.to({ show: 1 }, 1.6);
    m.places.go(m.ears.can ? "ask" : "name", 2);
    m.her.attend();
    m.run.later(900, () => stage.to({ prog: 0, crest: 1 }, 1.8));
    await m.run.wait(640);
    // first her eyes, then her first question
    for (let i = 0; i < 30 && stage.form && stage.awake < 0.9; i++) await m.run.real(90);
  }

  return {
    start(arrived) {
      ready = arrived.catch(() => {}).then(() => lie());
      m.view.setState({ mode: "sleep" });
      m.places.line(0.5, true);
      scene.line.jump({ a: 0, her: 1 });
      scene.line.to({ a: 1 });
      m.run.later(m.out.calm() ? 0 : 500, () => m.view.setState({ hint: m.kept.at === "ears" ? "first" : "back" }));
    },
    begin(x) {
      if (begun) return;
      begun = true;
      m.view.setState({ hint: "" });
      sound.start();
      const voice = sound.load(m.voice).catch(() => {});
      m.run.halt();
      // interrupted before: no name and no face twice, they go on where they were
      if (m.kept.at !== "ears") return void m.run.quiet(ready.then(() => m.walk.jump(resumeAt(m.kept, m.engine !== null), "hi.back")));
      void m.run.quiet(
        (async () => {
          await appear(x, voice);
          await m.walk.go("ears");
        })(),
      );
    },
    get begun() {
      return begun;
    },
    lie,
  };
}
