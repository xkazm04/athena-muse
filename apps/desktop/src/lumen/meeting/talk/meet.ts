// What the parts of the conversation know of each other (ADR 0113). `Meet` is the one meeting that is
// going on: its parts are made once by `createMeeting` (talk/index.ts) and find each other here, at the
// moment they need each other. What comes from outside (what draws, sounds, listens and stores) stands in
// `Outside`, so a test can put quiet stand-ins there.

import type {
  CandidateProbe,
  EngineId,
  EngineModels,
  KeyProvider,
  LivePart,
  TrialView,
  LiveStatus,
  LookBody,
  MeetingAnswer,
  MeetingAskBody,
  Sample,
  SettingsView,
  ToneBody,
  TwinDetail,
  TwinPreview,
  VoiceBody,
  VoiceDirection,
  VoiceStatus,
} from "../../../lib/contract";
import type { MessageKey } from "../../locale/t";
import type { Kept, StepId, MadePage } from "../kept";
import type { Asked, Choice, Meaning } from "../understand";
import type { Box, LabelId, Light, Live, Scene, Sound, VoiceId } from "../types";
import type { Deck, Invite, Note, ViewStore } from "../view";
import type { Asks } from "./ask";
import type { Cast } from "./cast";
import type { Ears } from "./ears";
import type { First } from "./first";
import type { Hearing } from "./hear";
import type { EnginePick, Her, HearPick } from "./her";
import type { Lights } from "./lights";
import type { Mind } from "./mind";
import type { Places } from "./places";
import type { Run } from "./run";
import type { Pen } from "./signature";
import type { Mouth } from "./speak";
import type { Walk } from "./walk";
import type { Work } from "./work";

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
  saveKey(provider: KeyProvider, key: string): Promise<void>;
  /** An invitation to the free trial. `ask` opens its page in the browser and listens for it, until `unask`; `code` takes
   *  the one the page shows. With `left_usd` it was taken. */
  readonly trial: { read(): Promise<TrialView>; ask(): Promise<TrialView>; unask(): Promise<TrialView>; code(code: string): Promise<TrialView> };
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
  readonly twin: TwinDesk;
  /** The reason a call was refused, in the reader's words. */
  why(e: unknown): string;
  /** The refusal is this one (`DaemonError.error`). */
  is(e: unknown, code: string): boolean;
  /** The plan or the budget is used up for now. */
  limit(e: unknown): boolean;
}

/** Where the person's own messages can be read, once they have signed in there. */
export type Mailbox = "gmail" | "outlook" | "slack";

/** The person's twin, learned from what they wrote. It is made the first time it is needed. */
export interface TwinDesk {
  /** The accounts that are signed in on this computer. */
  mailboxes(): Promise<readonly { kind: Mailbox; account: string }[]>;
  /** A twin of theirs works already, or has worked. Nothing of that one is changed here. */
  works(): Promise<boolean>;
  /** The twin that was begun, or null. */
  read(): Promise<TwinDetail | null>;
  /** Who reads for that one, where its project has an engine of its own; null: her mind does. */
  mind(): Promise<EngineId | null>;
  /** The one that was begun, or a new one when there is none. */
  make(): Promise<TwinDetail>;
  paste(id: string, text: string): Promise<TwinDetail>;
  /** Takes out one they pasted, with all that was learned from it alone. */
  unpaste(id: string, sample: string): Promise<TwinDetail>;
  /** What they wrote last from an account. Nothing reads it, and nothing of it is kept. */
  sent(from: Mailbox): Promise<readonly Sample[]>;
  /** The twin takes that account up, and keeps how the last ones begin. */
  list(id: string, from: Mailbox): Promise<TwinDetail>;
  /** Its engine reads these once, and says how they write: that, and nothing about them. */
  learn(id: string, samples: readonly string[]): Promise<TwinDetail>;
  keep(id: string, pieces: readonly string[]): Promise<TwinDetail>;
  drop(id: string, pieces: readonly string[]): Promise<TwinDetail>;
  dial(id: string, dials: Readonly<Record<string, number>>): Promise<TwinDetail>;
  preview(id: string): Promise<TwinPreview>;
}

/** One thing she makes for the wish. */
export interface PartNow {
  id: string;
  title: string;
  /** What it shows, in a few words. */
  holds: string;
  /** How it will be drawn: a table, a list to tick off, a run of dates, or all of it in one picture. */
  as: "list" | "check" | "time" | "whole";
  /** `waits`: for its turn, or for an answer of the person's. */
  at: "waits" | "on" | "done" | "failed";
}

/** How far she is with the wish, as its own page has it. */
export interface WorkNow {
  at: "on" | "done" | "failed";
  parts: readonly PartNow[];
  /** What she has to know before she goes on: then the parts wait for the answers. */
  asks: readonly { id: string; ask: string; options: readonly string[] }[];
  /** How her answer begins, once it is there. */
  answer: string;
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
  /** Makes the wish's own page, and answers its id. `words`: what it begins with; `wish`: what it is called;
   *  `made`: the one this meeting made before it was interrupted, which is taken when it is still there. Rejects
   *  with the reason when it cannot be made. */
  begin(words: string, wish: string, made?: string): Promise<string>;
  /** She works on that page while nobody looks at it. It is asked its words, unless that was done (`begun`), and `tell`
   *  says how far she is, now and with every change. Answers how to stop listening; she goes on. */
  work(page: MadePage, tell: (now: WorkNow) => void): () => void;
  /** Nobody wants that page any more: she stops, and it is thrown away. */
  undo(id: string): void;
  /** Leaves the meeting for that page. */
  open(page: MadePage): void;
  /** Leaves the meeting for the home. `words`: they wait there in the field, for the person to send. */
  leave(words?: string): void;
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
  /** Something of their own: a name, a wish, an amount. `meant`: how it was understood. */
  | { kind: "text"; text: string; spoken: boolean; meant?: Meaning }
  | { kind: "later" }
  | { kind: "back" }
  /** They said no to what lies on the page. */
  | { kind: "no" }
  /** What lies there is not what they mean any more: they have put it in other words. */
  | { kind: "changed" }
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
  /** A key was typed, whole. It is handed on and forgotten here. */
  | { do: "save"; key: string }
  /** An invitation: open its page in the browser, or take the code that was typed. */
  | { do: "open" }
  | { do: "code"; code: string }
  /** Messages they wrote, for the twin: they lie there now, or they may be read. */
  | { do: "lie"; texts: readonly string[] }
  | { do: "texts"; texts: readonly string[] }
  /** One of those they sent: it may be read, or it may not. */
  | { do: "letter"; id: string }
  /** One habit is them, or it is not. */
  | { do: "habit"; id: string }
  /** The draft, once more: shorter, or warmer. */
  | { do: "draft"; how: "short" | "warm" };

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
  why?: LineId;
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
  /** They hand her messages here that they wrote to somebody else: whatever is pasted is one (letters.ts). */
  letters?(texts: readonly string[]): void;
  /** What is written at some length is one, too, and nothing that is written here reaches her mind. */
  theirs?: boolean;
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
  readonly pen: Pen;
  readonly first: First;
  readonly work: Work;
  readonly walk: Walk;
  /** What is remembered of this meeting. Change it through `keep`. */
  readonly kept: Kept;
  keep(patch: Partial<Kept>): void;
  /** The engine she thinks with, as chosen here or found in force; null while there is none. */
  engine: EngineId | null;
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
