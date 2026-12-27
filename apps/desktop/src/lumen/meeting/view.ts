// What the meeting's page shows (ADR 0113). The conversation writes it and React draws it: her words and
// which of them were heard, yours while you say them, the cards that hang from the line, the labels on
// their wires, and the quiet strips at the top and the foot. Nothing here decides anything. What moves with
// every picture (the line, her face, where a label stands) is the scene's own and never passes through here.

import { createStore, type StoreApi } from "zustand/vanilla";
import type { ShortStep, StepId } from "./kept";
import type { AthenaForm, LabelId, Light, PictureOf, VoiceId } from "./types";

// ---------- small pictures ----------

/** The page's own marks and the brands it names (page/marks.tsx draws them). */
export type MarkId =
  | "claude"
  | "openai"
  | "gmail"
  | "outlook"
  | "slack"
  | "key"
  | "local"
  | "words"
  | "tell"
  | "ask"
  | "note"
  | "type"
  | "later"
  | "done"
  | "all"
  | "ear"
  | "six"
  | "wedding"
  | "flat"
  | "japan"
  | "night"
  | "dusk"
  | "day"
  | "sun"
  | "talk"
  | "paste"
  | "list"
  | "check"
  | "time";

// ---------- words ----------

export interface Caption {
  /** Goes up with every new set of words, so that what belongs to older ones is left alone. */
  n: number;
  words: readonly string[];
  /** How many of them are heard, or written, by now. */
  lit: number;
  /** The words lie on the page but step out of sight. */
  off: boolean;
  /** Who wrote them and how long it took, or what a question refers to. */
  tag?: string;
}

/** What you say, on the line, while you say it, and for a moment after it. What you type stands there, too. */
export interface Heard {
  text: string;
  done: boolean;
}

/** What is on their mind, small in the free corner beside the labels, while she works on it: its picture is the
 *  stage's (talk/work.ts), and these are the words under it. */
export interface WorkView {
  /** What it is, in a few words of theirs. */
  title: string;
  at: "on" | "done" | "asks" | "failed";
  /** How far she is, in hers. */
  says: string;
  /** Nothing larger goes on right now. */
  shown: boolean;
}

/** A quiet line under the line: what is under way, or what follows. `strong` stands out in it. */
export interface Note {
  text: string;
  strong?: string;
}

// ---------- cards ----------

/** What a card shows in the language of the line: what she does above it, what you do below it (page/Score.tsx). */
export type ScoreId =
  | "speak"
  | "write"
  | "talk"
  | "half"
  | "text"
  | "asks"
  | "takes"
  | "stops"
  | "push"
  | "once"
  | "along"
  | "copy"
  | "own"
  | "send"
  | "awaits"
  | "again"
  | "other"
  | "rest"
  | "asked";

export interface CardView {
  id: string;
  title: string;
  sub?: string;
  /** One of these three stands over the words: a brand or a plain sign, the line in small, or the picture that rises
   *  beside her when it is taken. */
  mark?: MarkId;
  score?: ScoreId;
  picture?: Exclude<PictureOf, "own">;
  /** How many questions a score is about, or how many of its ten steps she may go. */
  count?: number;
  /** It cannot be chosen now; touching it says why. */
  closed?: boolean;
  /** Her mind wrote it: it may be long, and in any language. */
  hers?: true;
  /** What she would take. */
  suggested?: boolean;
}

export interface VoiceCard {
  id: VoiceId;
  name: string;
  accent: string;
}

/** One line of what is signed. `long` takes the whole width; `fine` is set smaller. `short`: what it says, in one
 *  sentence, and a touch shows all of it. */
export interface Row {
  term: string;
  text: string;
  long?: boolean;
  fine?: boolean;
  short?: string;
  /** What holds from then on: it lies under everything else, across the whole paper. */
  then?: boolean;
}

export type Deck =
  /** Cards that hang from the line. `chips` are one line of text each; `keys`: number keys choose them. */
  | { kind: "cards"; cards: readonly CardView[]; chips?: boolean; keys?: boolean }
  /** The five voices, chosen by ear. `on` is the one that is heard. */
  | { kind: "voices"; voices: readonly VoiceCard[]; on: VoiceId | null }
  /** Every form at once, chosen by eye. `tried` is on her way to the stage. */
  | { kind: "seats"; forms: readonly { id: AthenaForm; name: string }[]; chosen: AthenaForm | null; tried: AthenaForm | null }
  /** How she puts things: a ring between plain and kind (0 to 2), short and full (0 to 2). `on` is the place
   *  it counts for, `held` while a hand moves it, and `sample` is said that way. */
  | { kind: "manner"; at: readonly [number, number]; on: string; held: boolean; title: string; sample: string }
  /** What goes out when you sign, whole. `busy`: it is still being put together. */
  | { kind: "paper"; rows: readonly Row[]; no: string; how: string; busy?: boolean; problem?: string }
  /** What an engine still needs before it can think: said in the daemon's words, with the commands it names. */
  | { kind: "ready"; mark: MarkId; title: string; reason: string; commands: readonly string[]; checking: boolean; found: boolean }
  /** The key of a provider, typed by hand; it goes to the vault and is never read back. */
  | { kind: "key"; provider: "anthropic" | "openai"; kept: boolean; busy: boolean; problem: string }
  /** The pages of the twin (steps/twin.ts). */
  | { kind: "twin"; page: TwinPage };

/** What the twin's step shows. Its texts are the person's own, or say that they are made up. */
export type TwinPage =
  /** A field for messages the person wrote. `note`: who reads them, and where they stay. `read`: what the button
   *  says, with that name in it. `texts`: what lay there before, when it is asked for once more. `most`: more of
   *  them are not read. */
  | { at: "paste"; note: string; read: string; texts: readonly string[]; most: number; problem: string }
  /** What they wrote last from an account, before anything has read it: she asks whether she may. `note`: who would
   *  read it, and what of it stays here. */
  | { at: "sent"; note: string; read: string; items: readonly LetterView[] }
  /** The messages, and the habits that were found in them, each standing in the person's own words. */
  | { at: "read"; items: readonly TwinItem[]; habits: readonly HabitView[]; busy: boolean; problem: string }
  /** What somebody could write to them, and what the twin would answer. */
  | { at: "draft"; asks: string; draft: string; busy: boolean; problem: string };

export interface LetterView {
  id: string;
  /** How it begins. */
  text: string;
  /** What it is about, "" where it has no such line; to whom it went; the day, in the person's words. */
  about: string;
  to: string;
  day: string;
  /** It may be read. */
  on: boolean;
}

export interface TwinItem {
  id: string;
  /** `habit`: the one this piece of it shows, "" for none. */
  parts: readonly { text: string; habit: string }[];
  read: boolean;
}

export interface HabitView {
  id: string;
  title: string;
  /** "In 3 of 4". */
  seen: string;
  /** Their own words, when they stand in a part of the message that is not shown; "" otherwise. */
  words: string;
  on: boolean;
  /** Its place in the text has been shown. */
  lit: boolean;
}

export interface Hanging {
  /** Goes up with every deck that is hung up, so a new one never inherits the way of an old one. */
  n: number;
  step: StepId;
  deck: Deck;
  /** `up`: not here yet; `down`: hanging; `gone`: on its way back into the line. */
  at: "up" | "down" | "gone";
  /** The card that was chosen. */
  took: string | null;
  /** The card you mean, while you are still saying it. */
  near: string | null;
  /** The hand has moved since it hangs there: a card that came to lie under a resting hand is not meant by it. */
  stirred: boolean;
}

// ---------- the strips ----------

export interface Foot {
  back: boolean;
  later: boolean;
  decide: boolean;
  why: boolean;
  skip: boolean;
  /** "2 of 6" among the short questions; null elsewhere. */
  place: { step: ShortStep; n: number; of: number } | null;
  /** What the field at the foot invites to. */
  invite: Invite;
}

export type Invite = "answer" | "sayOrType" | "earsComing" | "name" | "wish" | "about" | "own";

export type EarsAt =
  /** This window cannot hear. */
  | "never"
  | "off"
  /** The microphone is open and her ears are still on their way. */
  | "coming"
  | "open";

export interface EarsView {
  at: EarsAt;
  /** Whole percent of the files, while they come. */
  percent: number | null;
}

export type LabelAt =
  /** Not on the page yet. */
  | ""
  /** Its name stands there; what fills it is open. */
  | "open"
  | "set"
  /** Put off. */
  | "later";

export interface LabelView {
  at: LabelAt;
  value: string;
  mark?: MarkId;
  /** It just changed, or she speaks of it. */
  lit: boolean;
  /** Under it, small: what she is doing with it right now. */
  busy: string;
}

/** What the page is about as a whole; the stylesheet takes sizes and what steps back from it. */
export type Mode =
  /** Asleep on the line, before the first touch. */
  | "sleep"
  /** She introduces herself: only the line and her words. */
  | "intro"
  | "talk"
  /** She opens her eyes: the labels step back. */
  | "hush"
  /** What she has made in the meantime is large beside her. */
  | "show"
  /** Your twin stands beside her. */
  | "pair"
  /** She says what she is. */
  | "sum"
  /** She is a mark on the line again. */
  | "end";

export interface View {
  mode: Mode;
  light: Light;
  /** A light is coming and she is not ready for it yet: the line glows in it, at this place. */
  fore: { light: Light; x: number; y: number } | null;
  /** The words are larger while nothing else is on the page. */
  big: boolean;
  caption: Caption | null;
  heard: Heard | null;
  hanging: Hanging | null;
  /** The pen lies on the line: it can be written on. `here`: no name of theirs waits there in dashes, so words say
   *  that this is the place. */
  pen: "on" | "here" | null;
  /** Your name is being written on the line, not in the field. */
  naming: boolean;
  /** She has said who she is: the mark stands at the top, and a touch on it opens the blueprint. */
  met: boolean;
  foot: Foot | null;
  ears: EarsView;
  soundOn: boolean;
  note: Note | null;
  /** The invitation before the first touch. */
  hint: "" | "first" | "back";
  labels: Readonly<Record<LabelId, LabelView>>;
  /** The part of her the question is about. */
  about: LabelId | null;
  /** She works on what they want off their mind. */
  work: WorkView | null;
  /** The whole blueprint is open. */
  blueprint: boolean;
  /** There is a mind that works: the app can be used without the rest of the meeting. */
  works: boolean;
  /** You go by keys: the numbers are on the cards. */
  keys: boolean;
  /** Where the line is, how large everything is, and what makes room for what: pixels of the page. */
  lay: Lay;
}

export interface Lay {
  /** The height of the line. */
  line: number;
  /** One pixel of the design, for this window. */
  z: number;
  /** Her words stand this much higher: something else stands on the line. */
  lift: number;
  /** The cards hang this much lower. */
  drop: number;
  /** The free corner beside the labels: its middle, where a small picture in it begins and ends, and how wide words
   *  may be under that. `high` is 0 in a window that has no room for a picture there. */
  corner: { x: number; top: number; high: number; wide: number };
}

export const LABELS: readonly LabelId[] = ["mind", "form", "hear", "twin", "light", "voice", "tone", "habit"];

export const NO_LABEL: LabelView = { at: "", value: "", lit: false, busy: "" };

const none = () => Object.fromEntries(LABELS.map((id) => [id, NO_LABEL])) as Record<LabelId, LabelView>;

export const FIRST_VIEW: View = {
  mode: "sleep",
  light: "night",
  fore: null,
  big: false,
  caption: null,
  heard: null,
  hanging: null,
  pen: null,
  naming: false,
  met: false,
  foot: null,
  ears: { at: "never", percent: null },
  soundOn: true,
  note: null,
  hint: "",
  labels: none(),
  about: null,
  work: null,
  blueprint: false,
  works: false,
  keys: false,
  lay: { line: 0, z: 1, lift: 0, drop: 0, corner: { x: 0, top: 0, high: 0, wide: 0 } },
};

export type ViewStore = StoreApi<View>;

export function createView(first: Partial<View> = {}): ViewStore {
  return createStore<View>()(() => ({ ...FIRST_VIEW, labels: none(), ...first }));
}

/** The words of a sentence, and which of them begin a new one. */
export function sentencesOf(words: readonly string[]): number[] {
  let s = 0;
  return words.map((w) => {
    const mine = s;
    if (/[.?!؟]$/.test(w)) s += 1;
    return mine;
  });
}
