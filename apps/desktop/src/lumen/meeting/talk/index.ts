// The first meeting, put together (ADR 0113). Its parts know each other through `Meet`; what draws, sounds,
// listens and stores comes from outside; and the page gets what stands here: something to show, and the
// hands, keys and buttons it hands on.

import type { EngineId } from "../../../lib/contract";
import type { Kept } from "../kept";
import { steps } from "../steps";
import type { AthenaForm, LabelId, Light } from "../types";
import { createView, type ViewStore } from "../view";
import { isVoice, FIRST_VOICE } from "../voices";
import { createAsks } from "./ask";
import { createCast } from "./cast";
import { createEars } from "./ears";
import { createFirst } from "./first";
import { createHands, type Hands } from "./hands";
import { createHearing, type FootAct } from "./hear";
import { createHer } from "./her";
import { createKeys, type Keys } from "./keys";
import { createLights } from "./lights";
import type { DeckAct, Meet, Outside } from "./meet";
import { createMind } from "./mind";
import { createOpening } from "./opening";
import { createPlaces } from "./places";
import { createRun } from "./run";
import { createPen } from "./signature";
import { createMouth } from "./speak";
import { createWalk } from "./walk";
import { createWork, wordsFor } from "./work";

/** What is known when the page opens. */
export interface Start {
  light: Light;
  form: AthenaForm;
  /** The engine that is in force and can think; null when there is none. */
  engine: EngineId | null;
  kept: Kept;
}

export interface Meeting {
  readonly view: ViewStore;
  readonly hands: Hands;
  readonly keys: Keys;
  readonly pen: Meet["pen"];
  /** The page stands: the line appears, and she lies on it. */
  start(): void;
  /** A card: touched, or the hand is over it (null: it has left); with `keys` the keyboard is. */
  press(card: string): void;
  over(card: string | null, keys?: boolean): void;
  /** The next one in the row, or the one before. */
  step(by: 1 | -1): void;
  /** The buttons at the foot. */
  act(what: FootAct): void;
  /** What a hand does inside a deck. */
  deck(act: DeckAct): void;
  sound(on: boolean): void;
  light(): void;
  blueprint(): void;
  label(id: LabelId): void;
  /** The way out at the top. With a mind that works the app can be used as it is; without one they set it up on the
   *  plain pages. */
  leave(): void;
  /** A touch has ended: on a touch screen the window may sound from here on, not from its beginning. */
  touched(): void;
  resize(): void;
  dispose(): void;
}

type Making = { -readonly [K in keyof Meet]: Meet[K] };

export function createMeeting(out: Outside, first: Start, write: (kept: Kept) => void): Meeting {
  const { scene, sound, daemon } = out;
  const view = createView({ light: first.light, soundOn: !sound.muted, works: first.engine !== null });
  const spoken = daemon.settings()?.tone.talking.voice;
  let { kept } = first;
  let noted: ReturnType<typeof setTimeout> | undefined;

  const m = {
    out,
    view,
    run: createRun(out.calm),
    get kept() {
      return kept;
    },
    keep(patch) {
      kept = { ...kept, ...patch };
      write(kept);
    },
    engine: first.engine,
    model: "",
    voice: kept.voice ?? (isVoice(spoken) ? spoken : FIRST_VOICE),
    cap: null,
    sending: null,
    wants: {},
    sound(on) {
      sound.muted = !on;
      view.setState({ soundOn: on });
    },
    note(note, ms) {
      clearTimeout(noted);
      view.setState({ note: note ?? null });
      if (note && ms) noted = setTimeout(() => view.setState({ note: null }), ms);
    },
  } as Partial<Making> as Making;
  m.places = createPlaces(m);
  m.mouth = createMouth(m);
  m.asks = createAsks(m);
  m.lights = createLights(m, first.light);
  m.cast = createCast(m, first.form);
  m.her = createHer(m);
  m.hear = createHearing(m);
  m.ears = createEars(m);
  m.mind = createMind(m);
  m.pen = createPen(m);
  m.first = createFirst(m);
  m.work = createWork(m);
  m.walk = createWalk(m, steps(m));

  const opening = createOpening(m);
  const hands = createHands(m, opening);
  const keys = createKeys(m, opening);
  sound.voice = m.voice;

  return {
    view,
    hands,
    keys,
    pen: m.pen,
    start() {
      out.page.dress(first.light);
      m.places.resize();
      m.work.resume();
      void m.ears.look();
      void daemon.cap().then(
        (usd) => (m.cap ??= usd),
        () => {},
      );
      scene.line.onpluck = (share, strength) => {
        if (opening.begun) sound.pluck(share, strength * 0.5);
      };
      // when she cannot be had, the line is there without her, and the conversation goes on
      opening.start(m.cast.wear(first.form));
    },
    press: (card) => m.asks.press(card),
    over: (card, keys) => m.asks.over(card, keys),
    step(by) {
      if (m.asks.waiting) m.asks.now?.step_?.(by);
    },
    act: (what) => m.hear.act(what),
    deck: (act) => {
      m.mind.stir();
      if (m.asks.waiting) m.asks.now?.on?.(act);
    },
    sound: (on) => m.sound(on),
    light: () => m.lights.next(),
    blueprint: () => m.walk.blueprint(!view.getState().blueprint),
    label: (id) => m.walk.touch(id),
    leave() {
      const { wish, made } = kept;
      const page = m.work.page ?? (made && wish && made.words === wordsFor(wish) ? made : null);
      if (!view.getState().works) {
        m.keep({ left: true });
        return out.page.plain(view.getState().met);
      }
      m.keep({ done: true });
      if (page) out.page.open(page);
      else out.page.leave(wish?.text);
    },
    touched() {
      if (opening.begun && !sound.ready) sound.start();
    },
    resize() {
      m.places.resize();
      opening.lie();
    },
    dispose() {
      m.run.halt();
      m.first.callBack();
      m.work.dispose();
      clearTimeout(noted);
      m.mind.dispose();
      m.ears.dispose();
      m.her.dispose();
      out.live.dispose();
      sound.dispose();
      scene.dispose();
    },
  };
}
