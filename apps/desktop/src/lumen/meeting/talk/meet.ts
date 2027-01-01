// What the parts of the conversation know of each other (ADR 0113). `Meet` is the one meeting that is
// going on: its parts are made once by `createMeeting` (talk/index.ts) and find each other here, at the
// moment they need each other. What comes from outside (what draws, sounds, listens and stores) stands in
// `Outside`, so a test can put quiet stand-ins there.

import type {
  CandidateProbe,
  EngineId,
  EngineModels,
  KeyOwner,
  KeyTried,
  LivePart,
  TrialView,
  LiveStatus,
  LookBody,
  MeetingAnswer,
  MeetingAskBody,
  MeetingDrawer,
  MeetingDraws,
  MeetingPicture,
  SettingsView,
  ToneBody,
  VoiceBody,
  VoiceDirection,
  VoiceStatus,
} from "../../../lib/contract";
import type { MessageKey } from "../../locale/t";
import type { Kept, StepId } from "../kept";
import type { Asked, Choice, Meaning } from "../understand";
import type { Box, LabelId, Light, Live, Scene, Sound, VoiceId } from "../types";
import type { Deck, Invite, MakerId, Note, ViewStore } from "../view";
import type { Asks } from "./ask";
import type { Cast } from "./cast";
import type { Ears } from "./ears";
import type { First } from "./first";
import type { Hearing } from "./hear";
import type { EnginePick, Her, HearPick, MakerPick } from "./her";
import type { Lights } from "./lights";
import type { Mind } from "./mind";
import type { Places } from "./places";
import type { Run } from "./run";
import type { Seal } from "./signature";
import type { Mouth } from "./speak";
import type { Walk } from "./walk";

// ---------- her lines ----------

type Keyed<P extends string> = MessageKey extends infer K ? (K extends `${P}${infer R}` ? R : never) : never;
/** A line she can say: `meet.line.<id>` in the catalog, and the name of its recording. */
export type LineId = Keyed<"meet.line.">;

// ---------- the outside ----------

/** What the meeting asks of the daemon. Every call may be refused; `why` turns a refusal into its words. */
export interface Daemon {
  /** A showcase window (ADR 0098): only the simulated engine may answer in it. */
  practice(): boolean;
  /** The settings as this window knows them. */
  settings(): SettingsView | null;
  /** Reads them again. */
  read(): Promise<SettingsView | null>;
  /** What the first message would be, whole; nothing is sent. It also asks the engine's own program again.
   *  `model`: "" for the engine's own, here and below. */
  preview(engine: EngineId, text?: string, model?: string): Promise<CandidateProbe>;
  /** Sends it. */
  send(engine: EngineId, text: string, model: string, signal: AbortSignal): Promise<CandidateProbe>;
  models(engine: EngineId): Promise<EngineModels | null>;
  /** `insist`: also where a project would like to look at it first. */
  choose(engine: EngineId, how: { model: string; insist: boolean }): Promise<void>;
  /** Opens the program's own sign-in in a window of its own. False when it did not open. */
  signIn(engine: EngineId): Promise<boolean>;
  /** A key is tried at its maker, and kept when it works there. One that nobody could try is held, and kept by `keepKey`. */
  tryKey(provider: KeyOwner, key: string): Promise<KeyTried>;
  keepKey(held: string): Promise<KeyTried>;
  /** An invitation to the free trial. `ask` opens its page in the browser and listens for it, until `unask`; `code` takes
   *  the one the page shows. With `left_usd` it was taken. */
  readonly trial: { read(): Promise<TrialView>; ask(): Promise<TrialView>; unask(): Promise<TrialView>; code(code: string): Promise<TrialView> };
  /** Her pictures. `who`: who would draw now, and what is known of the price. `by`: this one from now on. `leonardo`:
   *  its key is on this computer. `draw`: one of herself, in words that are always the same. */
  readonly drawing: {
    who(): Promise<MeetingDraws>;
    by(who: Exclude<MeetingDrawer, "scripted" | "none">): Promise<void>;
    leonardo(): Promise<boolean>;
    draw(signal: AbortSignal): Promise<{ how: MeetingPicture; image: Blob }>;
  };
  /** What may be spent in a month over everything; null when nothing was set. */
  cap(): Promise<number | null>;
  setCap(usd: number): Promise<void>;
  setLook(body: LookBody): Promise<void>;
  setTone(body: ToneBody): Promise<void>;
  setPerson(name: string): Promise<void>;
  ask(body: MeetingAskBody, signal: AbortSignal): Promise<MeetingAnswer>;
  live(): Promise<LiveStatus>;
  installLive(part: LivePart, size_mb: number): Promise<LiveStatus>;
  onLive(tell: (status: LiveStatus) => void): () => void;
  voice(): Promise<VoiceStatus | null>;
  onVoice(tell: (status: VoiceStatus) => void): () => void;
  setVoice(body: VoiceBody): Promise<void>;
  installVoice(side: VoiceDirection, size_mb: number): Promise<void>;
  /** The reason a call was refused, in the reader's words. */
  why(e: unknown): string;
  /** The refusal is this one (`DaemonError.error`). */
  is(e: unknown, code: string): boolean;
  /** The plan or the budget is used up for now. */
  limit(e: unknown): boolean;
}

/** What the conversation asks of the page. */
export interface Page {
  size(): { w: number; h: number };
  /** Where a card hangs right now, or null. */
  box(card: string): Box | null;
  /** The keyboard goes on to the next card, or back to the one before it. */
  step(by: 1 | -1): void;
  /** The field at the foot. */
  field: { focus(): void; blur(): void; text(): string; set(text: string): void };
  /** The window, and all that is around the meeting in it, stands in this light from now on. */
  dress(light: Light): void;
  /** How names are written where the person lives (Tomas, or Tomáš), and which language the computer speaks. */
  home(): boolean;
  /** Leaves the meeting for the home. */
  leave(): void;
  /** Leaves it for the plain pages of the setup. `met`: she has said who she is, and nobody greets them again. */
  plain(met: boolean): void;
}

export interface Outside {
  scene: Scene;
  sound: Sound;
  live: Live;
  daemon: Daemon;
  page: Page;
  /** What a sentence means here (understand.ts). */
  read(text: string, asked: Asked): Meaning;
  now(): Date;
  /** The person asked for less movement. */
  calm(): boolean;
  /** Her recordings and her ears are in the language of the page. */
  spoken(): boolean;
  /** The words of a recording as they were spoken, in the voice she has now, marks and all; null when there is none. */
  recorded(id: string): string | null;
}

// ---------- a question ----------

/** Who chose: the hand on a card, the person's words, or she, because she was asked to. */
export type By = "hand" | "words" | "her";

export type Answer =
  | { kind: "pick"; id: string; by: By }
  /** Something of their own: a name, an amount. `meant`: how it was understood. */
  | { kind: "text"; text: string; spoken: boolean; meant?: Meaning }
  | { kind: "later" }
  | { kind: "back" }
  /** They said no to what lies on the page. */
  | { kind: "no" }
  | { kind: "signed" };

/** What a hand does inside a deck beside choosing a card. */
export type DeckAct =
  /** The point of the manner field: plain to kind and short to full, 0 to 2 each. `held`: the hand is
   *  still on it. */
  | { do: "move"; at: readonly [number, number]; held: boolean }
  /** This is right as it is. */
  | { do: "keep" }
  /** Look again whether the engine can think now; take another one, or do not send it. */
  | { do: "check" }
  | { do: "other" }
  /** The way beside a maker's button: the field for its key, open or shut. */
  | { do: "beside"; maker: MakerId }
  /** A key was typed, whole. It is handed on and forgotten here. */
  | { do: "save"; key: string }
  /** Nobody could try it, and it is kept all the same. */
  | { do: "anyway" }
  /** No key now. */
  | { do: "shut" }
  /** On, with what is connected. */
  | { do: "on" }
  /** Everything that goes out is opened to be read, or closed again. */
  | { do: "read"; on: boolean }
  /** So much of it stands over the line, in pixels: her words make room for it. */
  | { do: "room"; px: number }
  /** Let her draw herself. */
  | { do: "self" }
  /** An invitation: open its page in the browser, or take the code that was typed. A program: open its sign-in. */
  | { do: "open" }
  | { do: "code"; code: string };

export interface Question {
  step: StepId;
  /** What she asks with, and the short form for quick people. */
  line?: LineId;
  quick?: LineId;
  /** Words nobody recorded, in place of the line. */
  text?: string;
  /** It can be answered from this word of the text on; from its first when omitted. */
  from?: number;
  /** Small, under her words. */
  tag?: string;
  /** The part of her it is about. */
  about?: LabelId;
  deck: Deck | null;
  /** Its deck hangs there already (`Asks.hang`). */
  hung?: boolean;
  choices: readonly Choice[];
  suggested?: string;
  /** What she takes when she is asked to choose, where that is not what she would advise: a download, for
   *  one, is the person's to start. */
  decides?: string;
  /** What the person may do beside answering. Omitted: back, later and deciding are possible, as far as they make sense. */
  can?: { back?: boolean; later?: boolean; decide?: boolean };
  /** One of the short questions: it has a place among them. */
  counted?: boolean;
  invite?: Invite;
  lead?: number;
  /** Any words are an answer. */
  free?: boolean;
  /** It is signed, or it is a name: her ears wait longer, and she does not nudge. */
  kind?: "sign" | "name";

  /** A card was touched, where that is not yet an answer (it is shown or heard first). */
  press?(id: string): void;
  /** What is being tried: seen or heard, not kept. */
  tried?(): string | null;
  /** They want to see or hear this one first. */
  show?(id: string): void;
  /** Every one of them, one after the other. */
  all?(): void;
  /** The hand is over a card, or has left it. */
  over?(id: string | null): void;
  /** What she says when the hand rests on a card. */
  hint?(id: string): LineId | null;
  /** The arrow keys. */
  step_?(by: 1 | -1): void;
  rise?(by: 1 | -1): void;
  /** Enter, where it does something else than taking her pick. */
  enter?(): void;
  /** Words that mean something only here. True when they did. `spoken`: they were heard, not written. */
  words?(text: string, meant: Meaning, spoken: boolean): boolean;
  /** What "yes" means here: the id of a card. */
  yes?: string;
  /** What she says to "no" and to "I have none of these". */
  no?: LineId;
  /** What she says to "later", where the question cannot wait. */
  need?: LineId;
  /** What she says when she is asked to choose, and only the person can. */
  nobody?: LineId;
  /** What she says into a long silence, where that is not what the question allows anyway. */
  idle?: LineId;
  /** What a hand does inside the deck. */
  on?(act: DeckAct): void;
  /** The cards are here. */
  opened?(): void;
  /** At the moment of an answer, still inside the touch or the key that gave it. */
  answered?(a: Answer): void;
}

// ---------- the meeting ----------

/** How a step ended: on to the next one, back, once more, or somewhere else. */
export type StepEnd = "back" | "stay" | { to: StepId } | void;

export interface Meet {
  readonly out: Outside;
  readonly view: ViewStore;
  readonly run: Run;
  readonly mouth: Mouth;
  readonly asks: Asks;
  readonly her: Her;
  readonly mind: Mind;
  readonly ears: Ears;
  readonly hear: Hearing;
  readonly places: Places;
  readonly lights: Lights;
  readonly cast: Cast;
  readonly seal: Seal;
  readonly first: First;
  readonly walk: Walk;
  /** What is remembered of this meeting. Change it through `keep`. */
  readonly kept: Kept;
  keep(patch: Partial<Kept>): void;
  /** The engine she thinks with, as chosen here or found in force; null while there is none. */
  engine: EngineId | null;
  /** What was connected here for each maker. `engine` is the one that comes first among them. */
  readonly minds: Partial<Record<MakerPick, EngineId>>;
  /** The model that was named with it, "" for the engine's own: what the card says is what answers. */
  model: string;
  /** The voice of this meeting. */
  voice: VoiceId;
  /** The monthly limit on a key, once it is set here. */
  cap: number | null;
  /** The first message is out: this ends the call. */
  sending: AbortController | null;
  /** The person names something before she asks for it, or once more, and it takes more than a word: the step takes
   *  it from here. */
  wants: { engine?: EnginePick; hear?: HearPick; /** The rest of the short questions is hers. */ rest?: true };
  /** Sound on or off, by hand or by word. */
  sound(on: boolean): void;
  /** A short line under the line. Omitted: nothing. `ms`: how long it stands. */
  note(note?: Note, ms?: number): void;
}
