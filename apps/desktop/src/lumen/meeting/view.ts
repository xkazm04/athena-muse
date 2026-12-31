// What the meeting's page shows (ADR 0113). The conversation writes it and React draws it: her words and
// which of them were heard, yours while you say them, the cards that hang from the line, the labels on
// their wires, and the quiet strips at the top and the foot. Nothing here decides anything. What moves with
// every picture (the line, her face, where a label stands) is the scene's own and never passes through here.

import { createStore, type StoreApi } from "zustand/vanilla";
import type { Caption, HangingOf, Heard } from "../talk/view";
import type { ShortStep, StepId } from "./kept";
import type { AthenaForm, LabelId, Light, VoiceId } from "./types";

export type { Caption, Heard };
export { sentencesOf } from "../talk/words";

// ---------- small pictures ----------

/** The page's own marks and the brands it names (page/marks.tsx draws them). */
export type MarkId =
  | "claude"
  | "openai"
  | "meta"
  | "key"
  | "local"
  | "theta"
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
  | "night"
  | "dusk"
  | "day"
  | "sun"
  | "talk"
  | "brush";

// ---------- words ----------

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
  | "send"
  | "awaits"
  | "again"
  | "other"
  | "rest";

export interface CardView {
  id: string;
  title: string;
  sub?: string;
  /** One of these two stands over the words: a brand or a plain sign, or the line in small. */
  mark?: MarkId;
  score?: ScoreId;
  /** How many questions a score is about, or how many of its ten steps she may go. */
  count?: number;
  /** It cannot be chosen now; touching it says why. */
  closed?: boolean;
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

/** Whoever makes a model she can think or draw with. */
export type MakerId = "claude" | "chatgpt" | "muse" | "leonardo";

/** A maker's card: what is true about it here, and one button that does all it needs. */
export interface MakerView {
  id: MakerId;
  mark: MarkId;
  title: string;
  sub: string;
  /** It is connected: she can use it. */
  on: boolean;
  /** The one she takes, unless somebody says otherwise. */
  main: boolean;
  /** What she would take, while nothing is connected. */
  suggested: boolean;
  /** What its button does; empty when there is nothing left to do. */
  does: string;
  /** The way beside it: its key. Empty where there is none. */
  beside: string;
  /** The program is being asked right now. */
  busy: boolean;
  /** The field for a key is open for this one. */
  asked: boolean;
  closed: boolean;
}

/** The field for a key, which is tried at once. `maker`: whose; null while nobody said. `unsure`: nobody could say
 *  whether it works, and it may be kept anyway. */
export interface KeyView {
  maker: MakerId | null;
  label: string;
  note: string;
  busy: boolean;
  problem: string;
  unsure: boolean;
}

/** "Let her draw herself", with what is known of the price before it is drawn. `ready`: it can be asked for. */
export interface HerselfView {
  does: string;
  says: string;
  problem: string;
  ready: boolean;
}

/** A picture on the stage, beside her: an empty frame while it is drawn. `off`: it is on its way out. */
export interface PictureView {
  image: Blob | null;
  /** Who drew it, how long that took, and what it cost. */
  says: string;
  off?: true;
}

/** An invitation being taken: the browser is out with it, or a typed code is being asked about. */
export interface InviteView {
  waiting: boolean;
  busy: boolean;
  problem: string;
}

export type Deck =
  /** Cards that hang from the line. `chips` are one line of text each; `keys`: number keys choose them. */
  | { kind: "cards"; cards: readonly CardView[]; chips?: boolean; keys?: boolean }
  /** The makers, each with its own mark. Several can be connected, and one is the first. `more`: the quieter ways.
   *  `go`: on with what is connected; empty until something is. `key`: its field, in the place of those two.
   *  `herself`: where they are asked who draws. */
  | { kind: "makers"; makers: readonly MakerView[]; more: readonly CardView[]; go: string; key: KeyView | null; herself?: HerselfView | null }
  /** The five voices, chosen by ear. `on` is the one that is heard. */
  | { kind: "voices"; voices: readonly VoiceCard[]; on: VoiceId | null }
  /** Every form at once, chosen by eye. `tried` is on her way to the stage. */
  | { kind: "seats"; forms: readonly { id: AthenaForm; name: string }[]; chosen: AthenaForm | null; tried: AthenaForm | null }
  /** How she puts things: a ring between plain and kind (0 to 2), short and full (0 to 2). `on` is the place
   *  it counts for, `held` while a hand moves it, and `sample` is said that way. */
  | { kind: "manner"; at: readonly [number, number]; on: string; held: boolean; title: string; sample: string }
  /** What goes out when you sign, whole. `busy`: it is still being put together. */
  | { kind: "paper"; rows: readonly Row[]; no: string; how: string; busy?: boolean; problem?: string }
  /** What an engine still needs before it can think: said in the daemon's words, with the commands it names.
   *  `signs`: its own sign-in can be opened from here. */
  | { kind: "ready"; mark: MarkId; title: string; reason: string; commands: readonly string[]; signs: boolean; checking: boolean; found: boolean }
  /** An invitation to the free trial, taken in the browser or by the code its page shows. */
  | ({ kind: "invite" } & InviteView);

/** What hangs from the line. */
export interface Hanging extends HangingOf<Deck> {
  step: StepId;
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

export type Invite = "answer" | "sayOrType" | "earsComing" | "name" | "about";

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
  picture: PictureView | null;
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
}

export const LABELS: readonly LabelId[] = ["mind", "form", "hear", "light", "voice", "tone"];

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
  picture: null,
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
  blueprint: false,
  works: false,
  keys: false,
  lay: { line: 0, z: 1, lift: 0, drop: 0 },
};

export type ViewStore = StoreApi<View>;

export function createView(first: Partial<View> = {}): ViewStore {
  return createStore<View>()(() => ({ ...FIRST_VIEW, labels: none(), ...first }));
}
