// What draws, sounds and listens in a test of the conversation: nothing is drawn and nothing is heard, but each
// of them remembers what it was told, and takes as long as it takes in the window. Time is the test's own.

import { t } from "../../locale/t";
import type { LineId } from "../talk/meet";
import { lineKey, wordsOf } from "../talk/speak";
import type {
  AthenaForm,
  Expected,
  HeardTurn,
  Light,
  Line,
  LineGoals,
  Live,
  LiveEvents,
  Near,
  Part,
  PictureOf,
  Scene,
  SayEnd,
  SayHow,
  Sheet,
  Sound,
  Stage,
  StageGoals,
  Stroke,
  Twin,
  TwinPiece,
  VoiceId,
  WordHow,
} from "../types";

/** One word of hers. */
const WORD_MS = 180;
/** From the moment she is called until she looks at you. */
const WAKES_MS = 900;

export function quietStage(first: Light) {
  const goals: Partial<StageGoals> = {};
  const parts: Partial<Record<Part, boolean>> = {};
  let form: AthenaForm | null = null;
  let light = first;
  let came = 0;
  const since = () => performance.now() - came;
  const stage = {
    goals,
    parts,
    /** False: nobody can be drawn here. */
    card: true,
    /** Forms whose files cannot be had. */
    missing: new Set<AthenaForm>(),
    /** Who stood there, one after the other. */
    worn: [] as AthenaForm[],
    pictured: null as { of: PictureOf; wish?: string } | null,
    hold: null as Light | null,
    to: (g: Partial<StageGoals>) => void Object.assign(goals, g),
    jump: (g: Partial<StageGoals>) => void Object.assign(goals, g),
    now: (key: keyof StageGoals) => goals[key] ?? 0,
    set: (part: Part, on: boolean) => void (parts[part] = on),
    all(on: boolean) {
      for (const part of ["mind", "eyes", "voice", "tone", "hear", "draw"] as const) parts[part] = on;
    },
    rise() {},
    look() {},
    pointer() {},
    nod() {},
    get form() {
      return form;
    },
    get awake() {
      return form && since() > WAKES_MS ? 1 : 0;
    },
    get turning() {
      return since() < WAKES_MS;
    },
    get turned() {
      return since() / 1000;
    },
    fetch: async () => {},
    async have(who: AthenaForm) {
      if (!stage.card || stage.missing.has(who)) throw new Error(`${who} cannot be had`);
    },
    wear(who: AthenaForm) {
      form = who;
      came = performance.now();
      stage.worn.push(who);
    },
    keep() {},
    sleep: () => ({}),
    get light() {
      return light;
    },
    setLight: (l: Light) => void (light = l),
    windowBox: () => null,
    words() {},
    picture: (of: PictureOf, wish?: string) => void (stage.pictured = { of, wish }),
    engraved: "",
    engrave: (sheet: Sheet) => void (stage.engraved = sheet.key),
    through: false,
    at: () => [640, 300] as const,
    on: () => [640, 300] as const,
    css: (x: number, y: number) => [x, y] as const,
    ring: () => ({ x: 640, y: 260, rx: 120, ry: 170 }),
    unit: 12,
  };
  return stage;
}

export function quietLine() {
  const goals: Partial<LineGoals> = {};
  let y = 0;
  let writing = false;
  const line = {
    goals,
    /** What the pen has left there. */
    strokes: [] as Stroke[],
    /** The letters that stand on it, and how many of them can be seen. */
    letters: "",
    seen: 0,
    onpluck: null,
    to: (g: Partial<LineGoals>) => void Object.assign(goals, g),
    jump: (g: Partial<LineGoals>) => void Object.assign(goals, g),
    now: (key: keyof LineGoals) => goals[key] ?? 0,
    goto: (to: number) => void (y = to),
    get y() {
      return y;
    },
    hit() {},
    run() {},
    bump() {},
    flat() {},
    pointer() {},
    leave() {},
    penDown: () => void (writing = true),
    penMove() {},
    penUp: () => void (writing = false),
    get writing() {
      return writing;
    },
    ink: () => line.strokes,
    clearInk: () => void (line.strokes = []),
    inkTo: () => false,
    approve() {},
    /** They wait there and are not written yet. */
    faint: false,
    word(text: string, how: WordHow = {}) {
      line.letters = text;
      line.faint = how.faint === true;
      line.seen = line.faint ? 0 : [...text].length;
    },
    spell: (n: number) => void (line.seen = n),
    spelled: () => null,
    theta: async () => ({ height: 120, stroke: 3 }),
    drop: () => void (line.letters = ""),
  };
  return line;
}

export function quietTwin() {
  const twin = {
    lines: [] as readonly (readonly TwinPiece[])[],
    lit: {} as Readonly<Record<string, number>>,
    words: (lines: readonly (readonly TwinPiece[])[]) => void (twin.lines = lines),
    to() {},
    jump() {},
    light: (habits: Readonly<Record<string, number>>) => void (twin.lit = habits),
    at: () => [900, 300] as const,
    box: null,
  };
  return twin;
}

export function quietScene(light: Light) {
  const stage = quietStage(light);
  const line = quietLine();
  const twin = quietTwin();
  const scene = {
    stage: stage satisfies Stage,
    line: line satisfies Line,
    twin: twin satisfies Twin,
    dawn(change: () => void, way: () => number) {
      if (way()) change();
    },
    dawning: false,
    resize() {},
    dispose() {},
  };
  return scene satisfies Scene;
}

/** Her recordings: every line there is, or none of them. */
export function quietSound(recorded: boolean) {
  let now: { id: string; words: string[]; heard: number; end: (how: SayEnd) => void } | null = null;

  function play(id: string, text: string, how: SayHow): Promise<SayEnd> {
    now?.end("cut");
    return new Promise((r) => {
      const { words, cues } = wordsOf(text);
      let next: ReturnType<typeof setTimeout>;
      const mine = {
        id,
        words,
        heard: 0,
        end(end: SayEnd) {
          clearTimeout(next);
          if (now === mine) now = null;
          r(end);
        },
      };
      now = mine;
      const word = () => {
        if (mine.heard === words.length) return mine.end("done");
        const i = mine.heard++;
        how.word?.(i);
        if (cues.includes(i)) how.cue?.(cues.indexOf(i));
        next = setTimeout(word, WORD_MS);
      };
      next = setTimeout(word, how.lead ?? 0);
    });
  }

  const sound = {
    play,
    muted: false,
    voice: "af_heart" as VoiceId,
    ready: true,
    start() {},
    load: async () => {},
    has: () => recorded,
    say: (id: string, how: SayHow = {}) => (recorded ? play(id, t(lineKey(id as LineId)), how) : Promise.resolve<SayEnd>("none")),
    flow: () => ({ add() {}, end() {}, on: false }),
    cut: () => now?.end("cut"),
    dip() {},
    get busy() {
      return now !== null;
    },
    progress: () => now && { id: now.id, text: now.words, heard: now.heard },
    lately: [],
    tap: () => null,
    frame: () => ({ t: null, loud: 0, wave: new Float32Array(200), talking: now !== null, track: null }),
    tick() {},
    pluck() {},
    chord() {},
    dispose() {},
  };
  return sound satisfies Sound;
}

type Tells = { [K in keyof LiveEvents]: Set<LiveEvents[K]> };

/** Her ears, and the voice that says what nobody recorded. A test speaks through `emit`. */
export function quietLive(sound: ReturnType<typeof quietSound>, { can = false, speaks = false } = {}) {
  const tells: Tells = {
    state: new Set(), load: new Set(), ready: new Set(), no: new Set(), mic: new Set(), start: new Set(), words: new Set(),
    pause: new Set(), nod: new Set(), lost: new Set(), turn: new Set(), interrupted: new Set(), trouble: new Set(),
  };
  const emit = <K extends keyof LiveEvents>(what: K, ...args: Parameters<LiveEvents[K]>) => {
    for (const tell of [...tells[what]]) (tell as (...a: Parameters<LiveEvents[K]>) => void)(...args);
  };
  let mic = false;
  let hears = false;
  const live = {
    emit,
    can,
    speaks,
    /** The person said no when the browser asked, or there is no microphone. */
    refused: false,
    /** Names that sound like what was heard. */
    near: {} as Readonly<Record<string, readonly Near[]>>,
    expects: null as Expected | null,
    state: "off" as const,
    turn: false,
    telling: false,
    get mic() {
      return mic;
    },
    get hears() {
      return hears;
    },
    on<K extends keyof LiveEvents>(what: K, tell: LiveEvents[K]) {
      tells[what].add(tell);
      return () => void tells[what].delete(tell);
    },
    async load(what: "ears" | "voice") {
      if (what === "ears") {
        hears = true;
        emit("ready", "ears");
        emit("ready", "scribe");
      }
      return true;
    },
    async open() {
      if (live.refused) throw new Error("NotAllowedError");
      mic = true;
      emit("mic", true);
    },
    close(why?: string) {
      mic = false;
      emit("mic", false, why);
    },
    deaf() {},
    expect: (what: Expected) => void (live.expects = what),
    names: async (heard: string) => [...(live.near[heard] ?? [])],
    tell: (text: string, how: SayHow = {}) => (live.speaks ? sound.play("", text, how) : Promise.resolve<SayEnd>("none")),
    hush() {},
    think() {},
    warm() {},
    name() {},
    now: () => ({ on: mic, level: 0, wave: null }),
    dispose() {},
  };
  return live satisfies Live;
}

/** They have finished a sentence. */
export const turn: HeardTurn = { quiet: 300, p: 0.9, raw: "", sure: 0.9, near: null, ms: 900 };
