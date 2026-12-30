// The contract between the parts of the first meeting (ADR 0113). The stage draws, the sound plays, the
// ears listen, the conversation decides; each knows of the others only what stands here. Nothing in this
// file does anything. Lengths are CSS pixels from the window's top left, times are milliseconds unless a
// name says seconds.

/** Who she is on the screen: one of the fourteen, or somebody of the person's own (ADR 0192). What is true of her is
 *  asked of lumen/athenas/known.ts, whoever she is. */
import type { AthenaForm, BuiltInForm } from "../../lib/contract";

export type { AthenaForm, BuiltInForm };

/** The light the window stands in. The app's palettes are lumen, dune and pearl, in this order. */
export type Light = "night" | "dusk" | "day";

export type Point = readonly [x: number, y: number];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// ---------- the stage: her, the oval around her, and the lines she comes out of -----------------------

/** The parts of her that can still be a drawing, or be decided. */
export type Part = "mind" | "eyes" | "voice" | "tone" | "hear" | "draw";

/**
 * What the stage eases to. Every number moves like a spring that never overshoots, so a goal may change at
 * any moment. Shares are shares of the window's width (x) or height (y).
 */
export interface StageGoals {
  /** Where her eyes are, in shares of the window. */
  eyeX: number;
  eyeY: number;
  /** How much of her world the window's height holds: a smaller number is closer. */
  zoom: number;
  /** Between these two heights she fades into the ground: a bust, never a body. Shares of the height. */
  cutA: number;
  cutB: number;
  /** The line's height as the ground knows it (the line itself has its own `goto`). */
  lineY: number;

  /** 0 nobody, about .2 asleep on the line, 1 here. */
  show: number;
  /** While she sleeps: how far a touch has woken her, 0 to 1. */
  stir: number;
  /** Her eyelids: 1 closed, 0 open. */
  lid: number;
  smile: number;
  brow: number;
  /** Her head, in radians. */
  turn: number;
  tilt: number;
  /** She steps aside, in units of her world. */
  hx: number;
  /** A form that stands on the line is as large as the line is high: so many times that. */
  near: number;
  /** She is thinking, 0 to 1. */
  think: number;

  /** The oval, which is also the O of the mark: how visible, how large (1 = around her), how wide its line. */
  ringA: number;
  ringR: number;
  ringW: number;
  /** The rays of her voice on top of the oval. */
  crest: number;
  /** How much of her is decided, drawn as the solid part of the oval, 0 to 1. */
  prog: number;

  /** The lines of the ground: how far they are fanned out, and how visible. */
  fan: number;
  field: number;
  /** The lines under the line, 0 to 1. */
  below: number;

  /** The lines rise into a picture: how far, and how much the sun in it is up. */
  rel: number;
  sun: number;
  /** How much of that picture is worked out, from its left edge: beyond it there are only thin lines, 0 to 1. */
  made: number;
  /** Where that picture stands: its middle and its height, in shares of the window. */
  rx: number;
  ry: number;
  rh: number;

  /** How far whatever is behind her words steps back. */
  veil: number;
}

export type StageKey = keyof StageGoals;

/** An anchor on her in the coordinates of her head: right, up, towards you. */
export type Anchor = readonly [x: number, y: number, z: number];

export interface Stage {
  /** Eases to goals. `speed`: how fast these keys move from now on (their own speed when omitted). */
  to(goals: Partial<StageGoals>, speed?: number): void;
  /** Goes there at once. */
  jump(goals: Partial<StageGoals>): void;
  /** Where a number is right now. */
  now(key: StageKey): number;

  /** A part of her is decided (it is drawn), or open again (it goes back to being lines). */
  set(part: Part, on: boolean, now?: boolean): void;
  all(on: boolean, now?: boolean): void;
  /** The line itself passes through her and leaves her decided, or a drawing. */
  rise(on: boolean): void;

  /** Whose turn her eyes are: yours, the pointer's, or a point of the window. */
  look(at: "you" | "pointer" | Point): void;
  /** Where the pointer is; `strength` 0 to 1 bends the lines under it. */
  pointer(x: number, y: number, strength: number): void;
  nod(strength?: number): void;

  /** Who stands on the stage; null until her files are there. */
  readonly form: AthenaForm | null;
  /** How far she is awake: 0 asleep, 1 awake. */
  readonly awake: number;
  /** One form is giving way to another, and for how many seconds already (99 while none is). */
  readonly turning: boolean;
  readonly turned: number;
  /** Brings a form's files for a light, long before they are needed. */
  fetch(form: AthenaForm, light?: Light): Promise<void>;
  /** Makes a form ready to come on. Rejects when she cannot be had. */
  have(form: AthenaForm, light?: Light): Promise<void>;
  /** She comes on; whoever stands there falls asleep into the line. The form must be ready (`have`). */
  wear(form: AthenaForm): void;
  /** Gives back the memory of every form but the one on the stage and these. */
  keep(...forms: AthenaForm[]): void;
  /** How she lies on the line while she sleeps, where it is not the usual way. */
  sleep(): SleepPose;

  /** The light she stands in. */
  readonly light: Light;
  /** Puts the stage into a light. She must have been made ready for it, or she stands in a window of hers. */
  setLight(light: Light, now?: boolean): void;
  /** The light that is about to come: `keep` leaves what is ready for it alone. */
  hold: Light | null;
  /** She stands in a window of another light, on the page: where it is, or null. */
  windowBox(): { x: number; y: number; rx: number; ry: number } | null;

  /** Where her words are on the page (null = none): what lies behind them steps back. */
  words(box: Box | null): void;
  /** The picture the lines can rise into, chosen from the wish. `wish`: its words, for `own`: the one that
   *  matters stands up out of the lines. */
  picture(of: PictureOf, wish?: string): void;
  /** Any other picture for the lines (stage/reliefs.ts). The same key again changes nothing. */
  engrave(sheet: Sheet): void;
  /** She is seen through a round window that is all there is: her own cut for small sizes fills it. */
  through: boolean;

  /** Where things are on the page. */
  at(anchor: Anchor): Point;
  on(u: number, v: number): Point;
  css(x: number, y: number): Point;
  ring(): { x: number; y: number; rx: number; ry: number };
  /** Pixels of the page for one unit of her world. */
  readonly unit: number;
}

/** How a form sleeps where the usual way does not suit her (`being.js` says it). */
export interface SleepPose {
  eyeX?: number;
  eyeY?: number;
  zoom?: number;
  cutA?: number;
  cutB?: number;
  /** How visible the line is under her. */
  line?: number;
  dx?: number;
  dy?: number;
  /** How far a touch wakes her, and how long it holds before she goes back into the line. */
  stir?: number;
  pause?: number;
}

/** What the lines can rise into. `own` is the picture for a wish that has none of its own. */
export type PictureOf = "japan" | "wedding" | "flat" | "own";

/** One point of a picture: its height, how much of it is there, how bright it is, and 1 where it is yours. */
export type ReliefPoint = [height: number, there: number, bright: number, yours: number];
/** x from -aspect to aspect, y from -1 at the bottom to 1. Nothing is there unless it is said. */
export type DrawPoint = (x: number, y: number, out: ReliefPoint, column: number, row: number) => void;

/** A picture the lines can rise into: how it is drawn, and in how many points. */
export interface Sheet {
  key: string;
  /** Made when its turn comes. */
  draw: () => DrawPoint;
  columns?: number;
  rows?: number;
  /** In the dark, light falls on it from before it, not from above: it is seen from its foot, like a landscape. */
  before?: boolean;
  /** It needs something that may still be on its way: it is drawn again when that is there. */
  when?: (again: () => void) => void;
}

// ---------- the line ----------------------------------------------------------------------------------

export interface LineGoals {
  /** How visible it is. */
  a: number;
  glow: number;
  /** How strongly it carries her voice, yours, and a thought. */
  her: number;
  you: number;
  think: number;
  /** 0 her colour, 1 yours. */
  warm: number;
  /** The middle steps back so that a sentence can lie on it. */
  dimMid: number;
  span: number;
  /** How visible your ink is. */
  sign: number;
  /** She is the mark on the line: how much, how wide, how high. */
  mark: number;
  mw: number;
  mh: number;
  /** Where her voice sits on it and how wide. */
  cx: number;
  cw: number;
  /** Something hangs from it: voices only rise from it, they do not dip. */
  up: number;
}

export interface Stroke {
  /** x, y from the line, seconds since the pen came down. */
  p: [number, number, number][];
  len: number;
}

export interface WordHow {
  /** The letters' height. */
  h?: number;
  col?: "hot" | "warm";
  caret?: boolean;
  /** Seconds between one letter and the next, from the middle outwards. */
  step?: number;
  /** At most this share of the window's width. */
  fit?: number;
  /** Nothing of it is written yet: every letter waits in thin dashes until it is spelled. */
  faint?: boolean;
  now?: boolean;
}

/** A string with real tension: it answers a touch, carries her voice, and it is where you sign. */
export interface Line {
  to(goals: Partial<LineGoals>, speed?: number): void;
  jump(goals: Partial<LineGoals>): void;
  now(key: keyof LineGoals): number;
  /** Its height on the page. */
  goto(y: number, now?: boolean): void;
  readonly y: number;
  /** Strikes it. */
  hit(x: number, strength?: number, width?: number): void;
  /** A light runs along it, from one share of the width to another. */
  run(colour?: "hot" | "warm", seconds?: number, from?: number, to?: number): void;
  /** It bends over whatever hangs under it. Height 0 lets go. */
  bump(id: string, x: number, width: number, height: number): void;
  flat(): void;
  /** The pointer meets it: it hangs on for a moment, then slips. */
  pointer(x: number, y: number, down: boolean): void;
  leave(): void;
  onpluck: ((share: number, strength: number) => void) | null;

  penDown(x: number, y: number): void;
  penMove(x: number, y: number): void;
  penUp(): void;
  readonly writing: boolean;
  ink(): readonly Stroke[];
  clearInk(): void;
  /** The ink again, small, in another canvas (a receipt). False when there is none. */
  inkTo(canvas: HTMLCanvasElement, colour: string): boolean;
  /** A signature without a name: the line warms from left to right, 0 to 1. */
  approve(share: number): void;

  /** Letters that rise out of the line; "" lets them sink. */
  word(text: string, how?: WordHow): void;
  /** Only so many of its letters stand (a name that is written while a key is held). */
  spell(letters: number): void;
  /** Where the letters stand, or null when there are none. */
  spelled(): Box | null;
  /** TH becomes Θ: the two letters in the middle of ATHENA close into the mark. Resolves when it stands there. */
  theta(): Promise<{ height: number; stroke: number }>;
  /** Lets the letters go at once, without a movement. */
  drop(): void;
}

// ---------- the twin: a portrait cut out of your own sentences -----------------------------------------

/** One sentence; `k` marks what it is evidence for (a habit's id), "" for none. */
export interface TwinPiece {
  k: string;
  t: string;
}

export interface Twin {
  words(lines: readonly (readonly TwinPiece[])[]): void;
  /** a: how visible; x: where, in units of her world; k: size; read: how much is filled in; dim: how far
   *  everything but the lit habits steps back; lit: which habits are lit, 0 to 1. */
  to(goals: Partial<TwinGoals>): void;
  jump(goals: Partial<TwinGoals>): void;
  light(habits: Readonly<Record<string, number>>): void;
  at(u: number, v: number): Point;
  readonly box: Box | null;
}

export interface TwinGoals {
  a: number;
  x: number;
  k: number;
  read: number;
  dim: number;
}

// ---------- the labels on their wires ------------------------------------------------------------------

export type LabelId = "mind" | "form" | "hear" | "twin" | "light" | "voice" | "tone" | "habit";

// ---------- all that is drawn, on one clock ------------------------------------------------------------

export interface SceneParts {
  /** The meeting's root: it carries `data-light`, and `data-lite` 0 to 2 for how much is left out. */
  root: HTMLElement;
  stage: HTMLCanvasElement;
  line: HTMLCanvasElement;
  twin: HTMLCanvasElement;
  /** Holds one element per label, `[data-label=<LabelId>]`, which the page fills and the scene places. */
  labels: HTMLElement;
  wires: SVGSVGElement;
}

export interface SceneHow {
  light: Light;
  /** The person asked for less movement. */
  calm: boolean;
  /** What is heard of her, once per picture. */
  sound: Pick<Sound, "frame">;
  /** What the ears hear right now, once per picture. */
  ears: () => EarsNow;
}

export interface Scene {
  readonly stage: Stage;
  readonly line: Line;
  readonly twin: Twin;
  /** Daybreak: `change` puts everything into the new light at once; `way` > 0 when it gets lighter, < 0 when
   *  darker, 0 when there is nothing left to do (asked at the last moment); `from` is the place on the line. */
  dawn(change: () => void, way: () => number, from: Point): void;
  /** A light is on its way right now. */
  readonly dawning: boolean;
  resize(): void;
  /** Gives everything back: the clock, the graphics card's memory, the listeners. */
  dispose(): void;
}

// ---------- her voice ----------------------------------------------------------------------------------

/** The five voices, by the ids the app already uses (`GET /voice`). */
export type VoiceId = "af_heart" | "af_bella" | "bf_emma" | "am_michael" | "bm_george";

/** The words and sounds of one piece of speech, with their times. */
export interface Track {
  /** One character for each sound (IPA as Kokoro writes it, with its stress marks). */
  ph: string;
  /** When each sound begins, and when the last one ends. */
  at: readonly number[];
  /** When each word begins and ends. */
  w: readonly (readonly [number, number])[];
  /** The words on which something appears on the page. */
  c: readonly number[];
}

export type SayEnd = "done" | "cut" | "none";

export interface SayHow {
  /** Quiet before it. */
  lead?: number;
  /** The word that is heard now, counted from the first. */
  word?: (i: number) => void;
  /** A word came on which something appears: 0 for the first of them. */
  cue?: (k: number) => void;
}

/** One sentence that was just made. */
export interface Piece extends Track {
  text: string;
  /** 24 kHz mono, or null when only its times are known. */
  y: Float32Array | null;
  ms: number;
}

/** Sentences played one after the other while more are still being made. */
export interface Flow {
  add(piece: Piece): void;
  end(): void;
  readonly on: boolean;
}

/** What her mouth and the line need, once per picture. */
export interface VoiceNow {
  /** Where she is in the piece she says; null while she is silent. */
  t: number | null;
  loud: number;
  /** The piece of sound that is heard right now, 200 numbers. */
  wave: Float32Array;
  talking: boolean;
  track: Track | null;
}

export interface Sound {
  /** Only from a touch or a key: no window plays anything before. */
  start(): void;
  readonly ready: boolean;
  muted: boolean;

  voice: VoiceId;
  /** Loads the recordings of a voice, or the short previews of all five. Rejects when there are none. */
  load(pack: VoiceId | "previews"): Promise<void>;
  /** There is a recording of this line in this voice (the one she has now when omitted). */
  has(id: string, voice?: VoiceId): boolean;
  /** Says a recorded line. `none`: there is no recording of it. */
  say(id: string, how?: SayHow): Promise<SayEnd>;
  /** Plays sentences that are made now. */
  flow(how: SayHow & { part?: (k: number, piece: Piece, firstWord: number) => void; end?: (how: "done" | "cut") => void }): Flow;
  cut(): void;
  /** Somebody speaks over her: quieter at once, and back when it was only a nod. */
  dip(on: boolean): void;
  readonly busy: boolean;
  /** What she says now: all its words, and how many were heard. */
  progress(): { id: string; text: readonly string[]; heard: number } | null;
  /** The last words she said, in small letters: her own voice coming back is not yours. */
  readonly lately: readonly string[];
  /** Everything she plays, as a stream her ears compare the microphone with. */
  tap(): MediaStream | null;
  frame(): VoiceNow;

  /** Small sounds of the page, each quieter than her voice. */
  tick(strength?: number, hz?: number): void;
  pluck(height?: number, strength?: number): void;
  chord(hz: readonly number[], strength?: number, attack?: number, decay?: number, step?: number): void;
  dispose(): void;
}

// ---------- her ears, and whose turn it is ----------------------------------------------------------------

/** What her ears hear, once per picture. */
export interface EarsNow {
  /** The microphone is open and she listens. */
  on: boolean;
  level: number;
  /** The shape of the sound right now; null when there is none. */
  wave: Float32Array | null;
}

export type LiveState = "off" | "loading" | "listening" | "hearing" | "thinking" | "speaking" | "deaf";

export interface Near {
  /** The name, and how far its sound is from what was heard (0 = the same). */
  n: string;
  d: number;
}

export interface HeardTurn {
  /** How long it was quiet before she took it for the end. */
  quiet: number;
  /** How complete the sentence sounded, 0 to 1; null when that was not judged. */
  p: number | null;
  raw: string;
  /** How sure she is of the words, 0 to 1. */
  sure: number;
  near: readonly Near[] | null;
  ms: number;
}

export interface Interrupted {
  /** Which line, how many of its words were heard, and what was left. */
  id: string | null;
  heard: string;
  rest: string;
  /** The share that was heard, 0 to 1. */
  part: number;
  more: boolean;
  ms: number;
}

export interface LiveEvents {
  state(now: LiveState, was: LiveState): void;
  /** How far each of her files has come into the window, 0 to 1. */
  load(part: Readonly<Partial<Record<LiveWorker, number>>>): void;
  ready(which: LiveWorker): void;
  no(which: LiveWorker, why: string): void;
  mic(open: boolean, why?: string): void;
  /** The person began to speak; the words so far; a breath between two thoughts; a "mm-hm"; nothing after all. */
  start(): void;
  words(text: string, done: boolean, sure: number): void;
  pause(text: string): void;
  nod(text: string): void;
  lost(missed: boolean): void;
  /** The person has finished. */
  turn(text: string, how: HeardTurn): void;
  /** The person spoke over her, and she stopped. */
  interrupted(what: Interrupted): void;
  trouble(where: LiveWorker, why: string): void;
}

export type LiveWorker = "ears" | "scribe" | "voice";

/** What makes sense to be said now. */
export interface Expected {
  /** Names and words to lean towards. */
  names: readonly string[];
  /** Short answers, as they would be written ("Yes.", "Later."). */
  short: readonly string[];
  /** The answer is a first name. */
  person?: boolean;
  /** This already is an answer here, so no long quiet is needed after it. */
  counts?: (text: string) => boolean;
}

export interface Live {
  /** This window can run her ears and her quick voice at all. */
  readonly can: boolean;
  readonly mic: boolean;
  /** She can write down what is said; she can say what nobody recorded. */
  readonly hears: boolean;
  readonly speaks: boolean;
  readonly state: LiveState;
  /** Somebody is speaking right now. */
  readonly turn: boolean;
  /** She is saying something that was made now. */
  readonly telling: boolean;
  on<K extends keyof LiveEvents>(what: K, tell: LiveEvents[K]): () => void;

  /** Loads a part of her into the window from the files on this computer. Resolves false when it cannot run. */
  load(what: "ears" | "voice"): Promise<boolean>;
  /** Asks for the microphone. Only from a touch or a key. Rejects as the browser does. */
  open(): Promise<void>;
  close(why?: string): void;
  /** Not listening for a moment, without giving the microphone back. */
  deaf(on: boolean): void;
  expect(what: Expected): void;
  /** First names that sound like this one, the nearest first. `home`: how names are written where the person lives. */
  names(heard: string, home: boolean): Promise<Near[]>;

  /** Says a text now, sentence by sentence. `none`: there is no quick voice. */
  tell(text: string, how?: SayHow): Promise<SayEnd>;
  /** Quiet, now, also for what is still being made. */
  hush(): void;
  /** Something long is being thought about; she goes on listening. */
  think(on: boolean): void;
  /** Gets a voice ready, and a name's pronunciation. */
  warm(voice: VoiceId): void;
  name(word: string, home: boolean): void;
  /** What the ears hear, once per picture. */
  now(): EarsNow;
  dispose(): void;
}
