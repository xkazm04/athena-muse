// The setup's grammar, the build-up's in small: a phase is a list of questions (steps), each of one
// kind, with a suggestion and its reason, a preview on hover, Decide for me and Not sure yet, and locks
// that show their reason. A confirmed answer lands on a part of the blueprint at once.

import type { ReactNode } from "react";
import type { Line } from "../voice/lines";
import type { BrandId, GlyphId } from "./marks";
import type { Answers, How, Json, PartState, SetupPhase } from "./walk";

/** One option of a choice: shown locked (with its rule) or planned (with its reason) but never picked then. */
export interface Opt {
  v: string | number;
  label: string;
  sub?: string;
  /** How the blueprint names it once chosen. */
  short?: string;
  mark?: BrandId | GlyphId;
  /** A safety rule keeps it closed. */
  lock?: string;
  /** Not built yet: the reason, verbatim from the daemon where it came from there. */
  later?: string;
  /** What stands in the way of an option that can still be picked, shown under it. */
  note?: string;
  tag?: string;
}

export type KindName =
  | "choice"
  | "matrix"
  | "sign"
  | "signin"
  | "apikey"
  | "test"
  | "tone-ab"
  | "tone-style"
  | "tone-voice"
  | "tone-listen"
  | "tone-hear"
  | "tw-account"
  | "tw-examples"
  | "tw-voice"
  | "tw-limits";

export interface StepDef {
  id: string;
  /** Its name in a list ("Account", "Spend"). */
  short: string;
  kind: KindName;
  q: string;
  why?: string;
  when?: (a: Answers) => boolean;
  /** The part of the blueprint its answer lands on. */
  slot?: string;
  /** The suggestion. */
  rec?: Json;
  because?: string;
  /** Decide for me is not offered, and why ("Only you can sign this."). */
  noDecide?: string;
  noUnsure?: boolean;
  decideLabel?: string;
  /** What Decide for me does, when it is more than taking the suggestion. */
  decide?: () => Promise<Json | undefined>;
  /** What Not sure yet assumes, when it is not the suggestion. */
  assume?: () => Json | undefined;
  opts?: Opt[];
  /** Two columns, or four in the center layout. */
  cols?: boolean;
  /** A changed answer clears these, a signature included. */
  resets?: string[];
  /** The answer in words, for the blueprint and the summary. */
  label?: (v: Json) => string;
  /** Her line once it is confirmed, with its voice line (`line()`). */
  said?: (v: Json) => Line | null;
  /** L1: what Details opens. */
  more?: () => ReactNode;
  /** The daemon's part: runs when the answer is confirmed; a refusal keeps the question open with the reason. */
  commit?: (v: Json, how: How) => Promise<void>;
  /** For a matrix: its rows (who), its columns (how) and its cells. */
  matrix?: Matrix;
}

export interface Matrix {
  rows: { id: string; label: string; sub?: string; mark?: BrandId }[];
  cols: { id: string; label: string; sub?: string }[];
  cells: Record<string, Opt>;
  /** One option across the columns, in a row of its own. */
  wide?: { label: string; opt: Opt };
}

export interface PhaseDef {
  id: SetupPhase;
  label: string;
  need: string;
  /** The head: its kicker, and its title with `{em}` where the emphasised word stands. */
  head: { kicker: string[]; title: string; em: string };
  steps: StepDef[];
  /** L1 for the phase as a whole. */
  more?: () => ReactNode;
  /** A way out of the whole phase (Skip tone, Not now), and what taking it means where that needs saying. */
  skip?: { label: string; means?: string; run: () => void | Promise<void> };
  /** Her first line when the phase opens on its first question, with its voice line (`line()`). */
  hi: (first: boolean, cur: StepDef | undefined) => Line;
  /** Every step answered: what happens next. */
  finish: () => Promise<void> | void;
  prompts?: { label: string; run: () => void | Promise<void> }[];
}

/** One part of the blueprint: two rows (what it is, its value); anything longer opens with a click (L1). */
export interface PartDef {
  id: string;
  /** big, sm or lane. */
  size: "big" | "sm" | "lane";
  /** Athena's own part carries her seal. */
  core?: boolean;
  /** The phase whose parts these are; dimmed while another phase has the stage. */
  ph?: SetupPhase;
  also?: SetupPhase[];
  /** Where it stands in each mode, in percent of the blueprint's area; "engine@center" while the question covers the middle. */
  at: Record<string, [number, number]>;
  title: string;
  state: () => PartState;
  draw: (mode: Mode) => { mark: BrandId | GlyphId | "seal"; label: string; value?: string; extra?: ReactNode };
  open?: () => ReactNode;
}

export interface LinkDef {
  id: string;
  from: string;
  to: string;
  modes: Mode[];
  state: () => PartState;
}

/** The blueprint's arrangements: everything (the greeting, the summary) or one phase at a time. */
export type Mode = "all" | SetupPhase;

/** What a question's kind is handed. */
export interface KindProps {
  s: StepDef;
  phase: SetupPhase;
  cur: Json | undefined;
  rec: Json | undefined;
  busy: boolean;
  pick: (v: Json, how?: How) => void;
  preview: (v: Json | undefined) => void;
}
