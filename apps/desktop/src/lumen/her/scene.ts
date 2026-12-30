// She in the app (ADR 0116): the stage of the first meeting and its line, on a clock that stops. There is one of
// her and one canvas, and it sits wherever she is: as large as the window at home and on her own page, in a small round
// window in the corner everywhere else. So she never has to be loaded twice, and there are never two of her to be seen. The page
// says where she stands (`stand`) and what she is doing; when she moves at all is decided in rest.ts.

import { useHear } from "../voice/hold";
import { rowPitch } from "../meeting/stage/camera";
import { Detail, SOFT } from "../meeting/stage/detail";
import { createLine, type DrawnLine } from "../meeting/stage/line";
import { createStage, type DrawnStage } from "../meeting/stage/stage";
import type { AthenaForm, Box, EarsNow, Light, LineGoals, Point, Sheet, StageGoals, VoiceNow } from "../meeting/types";
import type { Doing } from "./doing";
import { Heard } from "./heard";
import { type Pace, Rest } from "./rest";

/** `talk`: before a talk of hers, whose own line is drawn there already (interview/Room.tsx). */
export type SeatId = "home" | "corner" | "avatar" | "talk" | "making";

/** She stands there; somebody else was asked for meanwhile; she cannot be had now. */
export type Came = "here" | "late" | "none";

/** Where she stands and where the line lies. `line`: the share of the window's height, from the top. */
export interface Stand {
  line: number;
  her: Partial<StageGoals>;
  string?: Partial<LineGoals>;
}

export interface HerHow {
  light: Light;
  /** Asked for less movement: she shows every state and stands still. */
  calm: boolean;
  /** She is there to be seen, for the first time in this seat. */
  seen(seat: SeatId): void;
  /** She cannot be had: no graphics card, or her files are gone. */
  missing(form: AthenaForm): void;
}

export interface Her {
  readonly stage: DrawnStage;
  readonly line: DrawnLine;
  readonly seat: SeatId | null;
  /** She sits down in an element and fills it. `string`: where the line is drawn, when it lies before what is on the page. */
  sit(seat: SeatId, el: HTMLElement, stand?: Stand, string?: HTMLElement): void;
  /** The element goes: she is nowhere until the next one. */
  leave(el: HTMLElement): void;
  stand(stand: Stand, now?: boolean): void;
  wear(form: AthenaForm): Promise<Came>;
  /** The same for whoever comes for the first time: she is ready and stands there, and nobody sees her until the page
   *  lets her (`show`), because it shows where she comes from. */
  bring(form: AthenaForm): Promise<Came>;
  light(light: Light): void;
  doing(doing: Doing): void;
  /** Somebody is there, or something is about to move. */
  wake(seconds?: number): void;
  /** Something is asked of her that has to be seen, picture by picture, until it is there. */
  moves(seconds?: number): void;
  /** What she says where nothing of hers sounds: asked for with every picture. Null: she is only heard. */
  says(how: (() => VoiceNow | null) | null): void;
  /** Words stand there, in points of the window: what she is made of steps back behind them, or is not there at all. */
  words(box: Box | null, gone?: boolean): void;
  /** The lines beside her rise into a picture, at a place given in shares of the window; null: they lie down. */
  engrave(sheet: Sheet | null, at?: Pick<StageGoals, "rx" | "ry" | "rh">): void;
  /** Whose turn her eyes are: the person's, or a point of the window. */
  look(at: "you" | Point): void;
  /** The hand, in points of the window. */
  hand(x: number, y: number, down: boolean): void;
  handGone(): void;
  dispose(): void;
}

const PACE: Record<SeatId, Pace> = {
  home: { stays: 18, gesture: 2.4, between: [22, 40] },
  corner: { stays: 4.5, gesture: 2, between: [35, 70] },
  avatar: { stays: 18, gesture: 2.4, between: [22, 40] },
  talk: { stays: 18, gesture: 2.4, between: [22, 40] },
  making: { stays: 18, gesture: 2.4, between: [22, 40] },
};
/** On these pages the line carries what is only written there, whatever she does, and the page says how much is drawn. */
const WRITTEN: ReadonlySet<SeatId> = new Set(["avatar", "making"]);
/** Seconds for one picture beyond which time does not run any further: the page was busy, or away. */
const LONGEST = 0.1;
/** While nothing special goes on, so many pictures a second are enough. */
const ENOUGH = 1 / 31;
/** More pixels than two for one of the page nobody sees. In the corner a few more are cheap, and she is small. */
const SHARPEST: Record<SeatId, number> = { home: 2, corner: 3, avatar: 2, talk: 2, making: 2 };
/** Below this it is the room that is heard, not a person. */
const ROOM = 0.03;
/** How long what was asked for takes until it stands, in seconds. */
const MOVES = 2.6;
/** From one page to the next she is there in a third of a second, with the first words of the page: she does not cross
 *  what is read. The speed of a spring (meeting/stage/springs.ts), and how long a page may still correct where she goes. */
const HURRY = 14;
const HURRY_MS = 350;
/** One picture lies down before the next one rises, in ms. */
const LIES_DOWN_MS = 340;
const WAKES_UP = 4.5;
/** Behind words a trace of her is left, so that they are said on her. This much of the veil leaves none (shaders.ts). */
const GONE = 1 / 0.86;

/** In the corner nothing is there but her: no oval, no lines, and no string. */
const ALONE: Partial<StageGoals> = { eyeX: 0.5, eyeY: 0.5, zoom: 24, cutA: 1.6, cutB: 1.4, lineY: 1.4, ringA: 0, crest: 0, prog: 0, fan: 0, field: 0, below: 0, rel: 0, hx: 0, turn: 0, near: 1, veil: 0 };
/** At home she stands on the line, awake. */
const AT_HOME: Partial<StageGoals> = { made: 1, crest: 0, prog: 0, fan: 1, field: 1, below: 0.35, ringR: 1, ringW: 2, hx: 0, veil: 0 };
/** On her own page too, without an oval: in the meeting it fills as she is decided, here it would only frame her. What
 *  the page says there lies on her (`veil`; it is told where the words are). */
const AT_HERS: Partial<StageGoals> = { ...AT_HOME, prog: 1, ringA: 0, near: 1, turn: 0, rel: 0, veil: 1 };

const FACES: Record<Doing, Partial<StageGoals>> = {
  resting: { think: 0, brow: 0, smile: 0.16, lid: 0 },
  listening: { think: 0, brow: 0.2, smile: 0.1, lid: 0 },
  working: { think: 0.8, brow: -0.06, smile: 0.06, lid: 0 },
  speaking: { think: 0, brow: 0.06, smile: 0.2, lid: 0 },
  stuck: { think: 0, brow: 0, smile: 0, lid: 0.72 },
};
const THREADS: Record<Doing, Partial<LineGoals>> = {
  resting: { her: 0, you: 0, think: 0 },
  listening: { her: 0, you: 1, think: 0 },
  working: { her: 0, you: 0, think: 0.7 },
  speaking: { her: 1, you: 0, think: 0 },
  stuck: { her: 0, you: 0, think: 0 },
};
const HERS: Partial<LineGoals> = { her: 1, you: 0, think: 0 };

export function createHer(how: HerHow): Her {
  const { calm } = how;
  const canvas = document.createElement("canvas");
  const thread = document.createElement("canvas");
  canvas.className = "lm-her__stage";
  thread.className = "lm-her__line";
  const line = createLine(thread, { light: how.light, calm });
  const stage = createStage(canvas, { light: how.light, calm, lit: (to) => line.light(to) });
  const detail = new Detail(stage.soft ? SOFT : 0);
  const heard = new Heard();
  let rest = new Rest(PACE.home);
  let seat: { id: SeatId; el: HTMLElement; watch: ResizeObserver } | null = null;
  let [width, height, dpr] = [1, 1, 1];
  let doing: Doing = "resting";
  let asked: AthenaForm | null = null;
  let you = 0;
  let last = 0;
  let owed = 0;
  let quick = 0;
  let lit = how.light;
  let coming: Promise<Came> | null = null;
  /** She got up from a window-wide seat in this moment: the next one is as wide, and she goes there from where she is. */
  let rose = false;
  /** Until then (performance.now()) she is on her way from one page to the next, and hurries. */
  let hurries = 0;
  /** What her canvases were last made for. */
  let made = "";
  let says: (() => VoiceNow | null) | null = null;
  let frame = 0;
  let nap: ReturnType<typeof setTimeout> | undefined;
  let swap: ReturnType<typeof setTimeout> | undefined;
  let drawn = "";
  let untold = true;
  let closed = false;

  const ears = (): EarsNow => {
    const { phase, level } = useHear.getState();
    return { on: phase === "listening", level, wave: null };
  };

  function settle(): void {
    const { detail: less, share, plain } = detail.now;
    const full = Math.min(SHARPEST[seat?.id ?? "home"], dpr);
    const pitch = rowPitch(height, full);
    stage.size(width, height, seat?.id === "corner" ? full : (full * Math.round(pitch * share)) / pitch);
    stage.detail = less;
    line.plain = plain;
    if (seat && WRITTEN.has(seat.id)) seat.el.closest<HTMLElement>("[data-lumen]")?.setAttribute("data-lite", String(less));
  }

  function resize(): void {
    if (!seat) return;
    const { clientWidth: w, clientHeight: h } = seat.el;
    if (!w || !h) return;
    [width, height, dpr] = [w, h, devicePixelRatio || 1];
    detail.forget();
    // a canvas that is given its size again is empty, and she would have to be painted anew
    const now = `${w} ${h} ${dpr} ${seat.id === "corner" || seat.id === "avatar" ? seat.id : ""}`;
    if (now === made) return wake(0.3);
    made = now;
    if (seat.id !== "corner") line.size(width, height, Math.min(2, dpr));
    settle();
    wake(0.3);
  }

  function wake(seconds?: number): void {
    rest.wake(seconds);
    clearTimeout(nap);
    if (!frame && !closed && seat) {
      last = 0;
      frame = requestAnimationFrame(draw);
    }
  }

  /** Something is asked of her that has to be seen until it is there. */
  function moves(seconds = MOVES): void {
    quick = Math.max(quick, seconds);
    wake(seconds);
  }

  function draw(now: number): void {
    // first of all: a mistake in one picture must not stop the ones after it
    frame = requestAnimationFrame(draw);
    if (!seat) return halt();
    const real = last ? Math.max(0, (now - last) / 1000) : 1 / 60;
    last = now;
    if ((devicePixelRatio || 1) !== dpr) resize();
    // while the light breaks the browser draws the whole page twice: that says nothing about her
    if (document.documentElement.dataset.dawn) detail.forget();
    else if (detail.seen(real)) settle();
    const voice = says?.() ?? heard.now();
    const lively = doing === "listening" || doing === "speaking" || (doing === "working" && !calm) || !!voice || stage.drawing;
    quick = Math.max(0, quick - real);
    const dt = Math.min(LONGEST, real) * rest.move(real, lively || quick > 0);
    show(dt, voice, lively || quick > 0);
    if (rest.stands) halt();
  }

  function show(dt: number, voice: VoiceNow | null, all: boolean): void {
    const ear = ears();
    const level = ear.on ? Math.min(1, Math.max(0, ear.level - ROOM) * 1.15) : 0;
    you += (level - you) * (1 - 0.86 ** (dt * 60));
    const lined = seat?.id !== "corner";
    if (lined) line.frame(dt, voice, ear);
    const string = lined ? line.y : height * 1.4;
    const now = { voice, you, string, goal: lined ? line.goal : string };
    stage.move(dt, now);
    owed += dt;
    if (!all && owed < ENOUGH) return;
    stage.paint(Math.min(LONGEST, owed), now);
    owed = 0;
    if (untold && seat && stage.form && stage.now("show") > 0.05) {
      untold = false;
      how.seen(seat.id);
    }
  }

  /** Nothing is drawn any more, until she moves by herself again or somebody comes. */
  function halt(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(nap);
    if (calm || closed || !seat || !stage.form) return;
    nap = setTimeout(() => {
      if (document.hidden) return halt();
      rest.stir();
      wake(0);
    }, rest.pause(Math.random()) * 1000);
  }

  const back = () => {
    if (!document.hidden) wake(1);
  };

  async function come(form: AthenaForm, unseen = false): Promise<Came> {
    try {
      // in the light that is about to come, when one is
      await stage.have(form, stage.hold ?? undefined);
    } catch {
      if (closed || asked !== form) return "late";
      coming = null; // asked for once more, it is tried once more
      how.missing(form);
      return "none";
    }
    if (closed || asked !== form) return "late";
    const first = !stage.form;
    if (first) {
      stage.all(true, true);
      stage.jump({ show: 0, lid: calm ? 0 : 1 });
    }
    if (unseen) stage.jump({ show: 0 });
    stage.wear(form);
    stage.keep();
    if (unseen) return "here";
    stage.to({ show: 1 }, first ? 2 : undefined);
    stage.to(FACES[doing], first ? 2.2 : undefined);
    moves(WAKES_UP);
    return "here";
  }

  const her: Her = {
    stage,
    line,
    get seat() {
      return seat?.id ?? null;
    },

    sit(id, el, stand, string = el) {
      if (seat?.el === el) return;
      seat?.watch.disconnect();
      const watch = new ResizeObserver(resize);
      seat = { id, el, watch };
      rest = new Rest(PACE[id]);
      untold = true;
      el.append(canvas);
      if (id === "corner" || id === "talk") thread.remove();
      else string.append(thread);
      stage.through = id === "corner";
      const goes = rose && id !== "corner" && id !== "avatar";
      // she was there a moment ago: she does not come up again (her.css)
      if (rose && id !== "corner") el.style.transition = "none";
      rose = false;
      hurries = goes ? performance.now() + HURRY_MS : 0;
      if (goes) stage.to(AT_HOME, HURRY);
      else stage.jump(id === "corner" ? ALONE : id === "avatar" ? AT_HERS : AT_HOME);
      // on her own page the line carries what is only written there
      line.jump({ ...THREADS[doing], ...(WRITTEN.has(id) ? HERS : {}) });
      resize();
      if (stand) her.stand(stand, !goes);
      watch.observe(el);
      her.look("you");
      // painted in the same moment, so the seat is never empty: an unpainted canvas is black
      show(0, null, true);
      moves(1);
    },
    leave(el) {
      if (seat?.el !== el) return;
      rose = seat.id !== "corner";
      queueMicrotask(() => (rose = false));
      seat.watch.disconnect();
      seat = null;
      canvas.remove();
      thread.remove();
      halt();
    },
    stand({ line: share, her: goals, string }, now = false) {
      const y = Math.round(height * share) + 0.5;
      const hurry = performance.now() < hurries;
      // the page that comes has its line already: hers is there at once, or there would be two
      line.goto(y, now || hurry);
      if (now) stage.jump({ ...goals, lineY: share });
      else stage.to({ ...goals, lineY: share }, hurry ? HURRY : undefined);
      if (string) {
        if (now) line.jump(string);
        else line.to(string);
      }
      moves();
    },

    wear(form) {
      // the window and her own page both ask for the one who was chosen: she comes once
      if (asked !== form || !coming) {
        asked = form;
        coming = come(form);
      }
      return coming;
    },
    bring(form) {
      asked = form;
      coming = come(form, true);
      return coming;
    },
    light(light) {
      lit = light;
      if (stage.light === light) return;
      const { form } = stage;
      const turn = () => {
        // it may have broken already, at the line of her own page, or another one is wanted by now
        if (closed || lit !== light || stage.light === light) return;
        stage.setLight(light);
        moves(WAKES_UP);
      };
      // in the other light she may be another form of herself: it is brought first
      if (form) void stage.have(form, light).then(turn, turn);
      else turn();
    },
    doing(next) {
      if (next === doing) return;
      doing = next;
      stage.to(FACES[next]);
      if (!seat || !WRITTEN.has(seat.id)) {
        line.to(THREADS[next]);
        if (next === "stuck") line.flat();
      }
      moves(1.6);
    },
    wake,
    moves,
    says(how) {
      says = how;
      if (how) wake();
    },
    words(box, gone = false) {
      if (box) stage.words(box);
      stage.to({ veil: box ? (gone ? GONE : 1) : 0 });
      wake(1);
    },
    engrave(sheet, at) {
      clearTimeout(swap);
      const key = sheet?.key ?? "";
      if (key === drawn) {
        if (at) stage.to(at);
        return wake();
      }
      drawn = key;
      const rise = () => {
        if (closed || !sheet) return;
        stage.engrave(sheet);
        stage.jump({ ...at, rel: calm ? 1 : 0, sun: calm ? 1 : 0 });
        stage.to({ rel: 1 }, 1.7);
        stage.to({ sun: 1 }, 1.1);
        moves(4);
      };
      if (stage.now("rel") < 0.04) return rise();
      stage.to({ rel: 0, sun: 0 }, 8);
      moves(1);
      swap = setTimeout(rise, LIES_DOWN_MS);
    },
    look(at) {
      stage.look(at === "you" ? "you" : [at[0], at[1]]);
      wake(1.4);
    },
    hand(x, y, down) {
      if (calm) return;
      if (seat?.id === "home") {
        line.pointer(x, y, down);
        stage.pointer(x, y, down ? 1 : 0.5);
      }
      wake();
    },
    handGone: () => line.leave(),

    dispose() {
      if (closed) return;
      closed = true;
      document.removeEventListener("visibilitychange", back);
      seat?.watch.disconnect();
      seat = null;
      cancelAnimationFrame(frame);
      clearTimeout(nap);
      clearTimeout(swap);
      heard.dispose();
      stage.dispose();
      line.dispose();
      canvas.remove();
      thread.remove();
    },
  };
  document.addEventListener("visibilitychange", back);
  return her;
}
