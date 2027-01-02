// The shell's public types: what a wave 1 track builds on (README.md beside this file).

import type { ComponentType, ReactNode } from "react";
import type { Block, BlockValue, Card, SpaceSummary } from "../../lib/contract";

/** A project's three phases, in the stepper's order (DESIGN.md "The journey"). */
export type Phase = "build" | "use" | "develop";

/** A place in Lumen that is not a project's phase (ADR 0099): home, every project, all that lie in one folder, a project's own page,
 *  Athena's own, Think lab (a design stands on that stage too, at its project's address),
 *  the page where she is chosen, and the one where an Athena of one's own is made (the same as a design). */
export type PlaceKey = "home" | "projects" | "many" | "project" | "athena" | "lab" | "avatar" | "making" | "devices" | "monitoring";

/** What can own the stage: one of a project's phases, its twin, the first-run setup, Settings, or a place. */
export type StageKey = Phase | "setup" | "settings" | "twin" | PlaceKey;

/**
 * A panel's state. `pending` is the dashed outline reserved before anything is asked; `loading` is
 * asked and not answered; `empty` answered with nothing; `error` refused or unreachable (with a retry);
 * `partial` shows what came and says what did not; `ready` shows it all.
 */
export type PanelState = "pending" | "loading" | "empty" | "error" | "partial" | "ready";

/** How a panel came to be there (Blueprint mode; ADR 0045's `made` for a report's parts). */
export interface PanelBlueprint {
  origin: "composed" | "reused" | "edited";
  /** The component that draws it (a block's kind). */
  component: string;
  /** What it binds (a record kind and its aggregate). */
  binds?: string;
  /** Where its data comes from. */
  source?: string;
}

/** One panel on the stage, at every layer. Every string is already in the reader's language (`t()`). */
export interface PanelDef {
  id: string;
  title: string;
  /** One line beside the title; it steps aside when it would be cut and reads whole at L1. */
  sub?: string;
  /** A small mono tag at the header's end ("Simulation", a source). */
  tag?: string;
  /** Columns of the stage's 12 it spans at L0 (default 4). */
  span?: number;
  /** Rows it spans at L0 (default 1). */
  rows?: number;
  /** At L0, the px its card takes across and down at most, and of its row left after it, when its stage
   *  measured it (a need's page: the cards stand packed, each row's rest the page's ground). */
  fit?: { width: number; height: number; rest: number };
  state: PanelState;
  /** The reserved outline's words while `pending` or `loading` ("Composing…"). */
  wait?: string;
  /** What `empty` says. */
  empty?: string;
  /** What `error` says, verbatim from the daemon where it came from there. */
  problem?: string;
  /** Offered with `error`, and with `partial` when a retry can complete it. */
  retry?: () => void;
  /** What `partial` could not show. */
  partial?: string;
  /** L0: one figure or graphic and a line of words. */
  body?: ReactNode;
  /** L1: the column beside the panel when it takes the stage; it explains the figure and shows its data. */
  more?: () => ReactNode;
  /** False keeps it at L0 (no expand button, no click-in). */
  focusable?: boolean;
  blueprint?: PanelBlueprint;
  /** Point-and-ask: the words a pointed reference to this panel carries (Alt and click). */
  pointAs?: string;
  /** Not on the overview: the stage had no room, and a panel that counts it opens it at L1. */
  spare?: boolean;
  /** The blueprint drawing it stands for (a built-up project's panel), for its styles. */
  glyph?: string;
}

/** A suggestion above the question box. With `run`, it is the track's own; without, its label is asked of her. */
export interface Prompt {
  label: string;
  run?: () => void | Promise<void>;
  /** Offered only while this holds. */
  when?: () => boolean;
}

/** A pointed reference in the question box: its words and the element it names. */
export interface PointedRef {
  label: string;
  /** The element it was pointed at with; none when a button named it. */
  el: Element | null;
  /** What it is, where a button named it. */
  id?: string;
}

/** A track's own reading of a question; true when it answered it, so nothing goes to her turn. "back" when
 *  it was not taken: the words and what they pointed at stand in the box again. */
export type AskHandler = (text: string, refs: PointedRef[]) => boolean | "back" | Promise<boolean | "back">;

/** What was heard, before it stands in the question box; true when the track did it already, so it does not. "goes": it stands
 *  there for a moment and is then sent, unless the person keeps it. Everywhere else heard words wait to be sent (ADR 0096).
 *  `alone`: nothing stood in the box and nothing was pointed at. */
export type HeardHandler = (text: string, alone: boolean) => boolean | "goes";

/** A track's own key; true when it used it, so the shell's keymap does not. */
export type KeyHandler = (e: KeyboardEvent) => boolean;

/** A track's own layer inside a focused panel; true when it stepped back itself. */
export type BackHandler = (panelId: string) => boolean;

/** Something a track holds for the trusted frame (an access signature, a brief); cards come from `/cards`. */
export interface SignItem {
  id: string;
  title: string;
  /** One line on the dock's card. */
  meta: string;
  /** Label and value rows at the sheet's top. */
  fields?: [string, ReactNode][];
  /** Words the person may edit before signing. */
  body?: string;
  /** What was checked; `warn` marks what the person should know before signing. */
  checks?: { text: string; warn?: boolean }[];
  /** The hold button's words (default "Hold to sign"). */
  action?: string;
  /** Said on the sheet's foot: nothing leaves this computer. */
  simulated: boolean;
  /** Runs once the hold completes; answers what happened, in plain words, for the receipt. */
  onSign: (item: SignItem, body?: string) => Promise<string | void> | string | void;
}

/** What was checked about it; `warn` marks what the person should know before signing. */
export interface SheetCheck {
  text: string;
  warn?: boolean;
  /** What belongs under it and is no sentence of the app's: a reader's remarks, a list of names. */
  more?: ReactNode;
}

/** One item on the sheet, whether a card or a track's. */
export interface SheetItem {
  id: string;
  /** What kind of thing is signed (`Card.action`); absent for what a track holds. */
  act?: string;
  /** The project it belongs to; absent: what a track holds, shown wherever the person is. */
  space?: string;
  title: string;
  /** Each field's name and value: words, or a structure shown as its own fields. */
  fields: [string, ReactNode][];
  body?: string;
  /** The longest the person's own words may be. */
  limit?: number;
  /** What a signature does, in a sentence. */
  does?: string;
  /** What the card carries that no field says: ids, and arguments with no words. Folded. */
  exact?: Record<string, unknown>;
  /** The words as they were drafted, to say the text is edited and to put them back. */
  original?: string;
  checks: SheetCheck[];
  /** Said above the hold: the action may already have happened. */
  warning?: string;
  /** The waiting item that is decided before this one, which stands in the hold's place. */
  after?: string;
  note: ReactNode;
  action: string;
  /** What saying no is called here, where it is not Decline. */
  declineWords?: string;
  details?: CardView["details"];
  look?: CardView["look"];
  offers?: CardView["offers"];
  /** Said in the buttons' place while a signature takes its time. */
  working?: string;
  /** Answers what happened, for the receipt; `aside`: the card was set aside and nothing was sent. */
  sign: (body?: string) => Promise<string | { aside: string }>;
  decline?: () => Promise<string>;
  /** The words may be copied out: the button's words, and what it says once copied. */
  copy?: { label: string; done: string };
}

/**
 * A decision the person gave on the sheet. It is kept here rather than on the sheet, so it goes on, and is
 * seen on the dock, when the sheet is closed or the project is left.
 */
export interface SheetRun {
  item: SheetItem;
  how: "sign" | "decline";
  /** `cleared`: it was refused, and what stood in its way is gone. */
  status: "running" | "refused" | "cleared" | "done" | "aside";
  /** It has taken long enough to be said. */
  slow: boolean;
  /** Why it was refused, or set aside, and the refusal's code. */
  why: string;
  code?: string;
  /** A refusal the person has seen on the sheet. */
  seen: boolean;
  /** Refusals so far: the hold starts again after each. */
  tries: number;
}

export type Side = "l" | "r" | "t" | "b";

export interface LookOptions {
  /** Design px from the target's centre. */
  offset?: [number, number];
  /** A panel she presents as a whole: a floating reply keeps clear of all of it. */
  clear?: Element | null;
  /** The glide's length; 0 jumps. Calm motion always jumps. */
  ms?: number;
}

export interface ThreadOptions {
  from?: Side;
  to?: Side;
  /** A dashed line that flows, for a live link. */
  flow?: boolean;
  /** A dot that runs the thread. */
  dot?: boolean;
  /** Kept when the next step clears the threads. */
  keep?: boolean;
}

export type Target = Element | string | [number, number];

export interface StageProps {
  /** The open project; null on the setup, on a place that is about no one project, and while the projects
   *  are being read. */
  project: SpaceSummary | null;
  phase: Phase | null;
  /** The setup's step, from `#setup/<step>`; on a place, its own part of the address: which of
   *  the four parts of Athena's page is open. */
  step: string | null;
}

/** One step of a stage that names its own steps (the setup: engine, tone, ready). */
export interface StageStep {
  id: string;
  label: string;
  sub?: string;
  done?: boolean;
}

/** Who draws a phase's stage. The shell keeps the bar, the dock, the lens, the replies and the sheet. */
export type HerPlace = "seat" | "corner" | "none";

/** The place in a page's address. */
export interface At {
  step: string | null;
}
export type By<T extends string> = T | ((at: At) => T);

export interface StageOwner {
  key: StageKey;
  Component: ComponentType<StageProps>;
  /** Draws the whole stage (the setup, a build-up): the shell draws no head and no panel grid. */
  whole?: boolean;
  /** Has the window for itself as Home has: Home's ground, bar and sizes hold there too, and no head is drawn. */
  open?: boolean;
  /** Where she is: on the page itself, which has a `<Seat>` for her (`seat`), in the dock's corner (`corner`, and where
   *  nothing is said), or nowhere (`none`). It may follow the place in the address and the home that is chosen. */
  her?: By<HerPlace>;
  /** Who brings its parts in when somebody goes there: the shell, one after the other (`parts`, also where nothing is
   *  said; motion/arrive.ts), or the page's own sheet (`own`). Never both. What the shell brings in has no animation of
   *  its own that starts with the page; what lies inside such a part may have one, without a delay. */
  entrance?: By<"parts" | "own">;
  /** Its own steps for the stepper, in place of Build-up, Use and Develop (the setup's). */
  steps?: (props: StageProps) => readonly StageStep[];
  /** What the Blueprint chip does: show how each panel was made (`panels`), hand B to the stage (`key`), or nothing. */
  blueprint?: "panels" | "key" | "none";
}

/** How the trusted frame shows one kind of card, from its args: a track that files the card knows its args. */
export interface OfferContext {
  /** Why the last signature was refused: its code, and its words; absent and "" before one was. */
  code?: string;
  problem: string;
  /** Says no to the card, as its own button does. */
  decline: () => void;
  /** What stood in the way is gone: the refusal goes too, and the card can be signed. */
  cleared: () => void;
  /** The card was answered another way, in these words. */
  settled: (words: string) => void;
}

export interface CardView {
  /** Label and value rows after the project's, in place of the raw args. */
  fields: [string, ReactNode][];
  /** The args the fields carry whole, by name ("url", "args.value"); the rest go to the exact details. */
  shown?: readonly string[];
  /** What the person should know before signing, before the frame's own checks. */
  checks?: SheetCheck[];
  /** Rows folded under Details, for who wants to know how it was made. */
  details?: [string, ReactNode][];
  /** What can be looked at before signing, under the rows. */
  look?: ReactNode;
  /** What the person can press when something stands in the signature's way, in the refusal's place. */
  offers?: (at: OfferContext) => ReactNode;
  /** The hold button's words, and those of saying no. */
  action?: string;
  decline?: string;
  /** Said while a signature takes its time, where the frame's own words are not enough. */
  working?: string;
  /** The words may be copied out (a message the person sends themselves): the button's words. */
  copy?: { label: string; done: string };
}

/** `waiting`: the cards that wait with it, for one that says what its answer means for them. */
export type CardDescriber = (card: Card, waiting?: readonly Card[]) => CardView | null;

/** How the default Use stage draws one kind of report part; the use track registers these. */
export interface BlockRenderer {
  /** L0. */
  body: (block: Block, value: BlockValue | undefined) => ReactNode;
  /** L1's column; the shell's default lists the part's records. */
  more?: (block: Block, value: BlockValue | undefined) => ReactNode;
  /** The header's one line. */
  sub?: (block: Block, value: BlockValue | undefined) => string | undefined;
}
