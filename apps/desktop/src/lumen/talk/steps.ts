// What a talk is made of, as data. A step says what she says, what she asks and how it can be answered; a turn is a
// step with the answer it got. Nothing here runs: play.ts plays it, and whoever put the talk up decides which step
// comes next. Every text is ready to be read, in the reader's language; none of it is a key of the catalog.

/** One thing to choose. */
export interface Option {
  id: string;
  title: string;
  /** Its second line. */
  sub?: string;
  /** Other ways to say it, where its title does not hold them: "oven" for the kiln. */
  words?: readonly string[];
  /** What she says when a hand rests on it. */
  hint?: string;
  /** What she says once it is taken. */
  says?: string;
  /** It cannot be taken now, and this is why. */
  closed?: string;
  /** Among several: it always holds, and cannot be taken out. */
  always?: true;
}

/** How a question can be answered. `suggest`: what she would take; "you decide" takes it. */
export type Kind =
  | { as: "one"; options: readonly Option[]; suggest?: string }
  /** As many as hold, until the person says that that is all. `least`: so many are needed, 1 when omitted. */
  | { as: "several"; options: readonly Option[]; suggest?: readonly string[]; least?: number }
  /** A place between two ends. `stops`: how many places there are, 3 to 9; `names`: what a place is called. */
  | { as: "scale"; ends: readonly [string, string]; stops: number; names?: readonly string[]; suggest?: number }
  /** Two things side by side. `same`: what it is called when there is nothing between them. */
  | { as: "compare"; options: readonly [Option, Option]; same?: string; suggest?: string }
  /** A day, written 2026-12-28. */
  | { as: "day"; from?: string; to?: string; suggest?: string }
  /** A number. `unit`: what stands after it ("places"); `money`: a currency's three letters instead. */
  | { as: "amount"; unit?: string; money?: string; from?: number; to?: number; by?: number; suggest?: number }
  /** Yes or no. `reason`: after which of them she asks why. */
  | { as: "yes"; yes?: string; no?: string; reason?: "yes" | "no" | "either"; suggest?: "yes" | "no" }
  /** Their own words and nothing else. */
  | { as: "words"; invite?: string };

export interface Step {
  id: string;
  /** What she says before she asks. */
  says?: string;
  ask: string;
  /** Why she asks. */
  why?: string;
  /** What the answer changes: one quiet line under what hangs there. */
  changes?: string;
  answer: Kind;
  /** Any words are an answer, also where there is something to choose. */
  own?: boolean;
  /** What the person may do beside answering. Omitted: all of it, as far as it makes sense. */
  can?: { back?: boolean; decide?: boolean; unknown?: boolean; later?: boolean };
}

export type Value =
  | { as: "one"; id: string }
  | { as: "several"; ids: readonly string[] }
  /** Counted from 0, at the first end. */
  | { as: "scale"; at: number }
  /** The id of one of the two, or null: nothing between them. */
  | { as: "compare"; id: string | null }
  | { as: "day"; day: string }
  | { as: "amount"; amount: number }
  | { as: "yes"; yes: boolean; reason?: string }
  | { as: "words"; text: string }
  /** No answer. `decide`: she may choose, and had nothing she would take; `unknown`: they do not know yet; `later`:
   *  they want to be asked another time. */
  | { as: "open"; how: "decide" | "unknown" | "later" };

/** Who chose: a hand or a key, the person's words, or she, because she was asked to. */
export type By = "hand" | "words" | "her";

export interface Given {
  value: Value;
  by: By;
  /** What the person said, where it was their words. */
  text?: string;
}

export interface Turn {
  step: Step;
  given: Given;
}

/** The things to choose, in the order they hang there; also of the kinds that only have places. */
export function idsOf(kind: Kind): readonly string[] {
  switch (kind.as) {
    case "one":
    case "several":
      return kind.options.map((o) => o.id);
    case "compare":
      return [...kind.options.map((o) => o.id), ...(kind.same !== undefined ? [SAME] : [])];
    case "yes":
      return ["yes", "no"];
    default:
      return [];
  }
}

/** The card for "nothing between them". */
export const SAME = "same";

export const optionOf = (kind: Kind, id: string): Option | undefined =>
  kind.as === "one" || kind.as === "several" || kind.as === "compare" ? kind.options.find((o) => o.id === id) : undefined;

const inside = (n: number, from = -Infinity, to = Infinity) => Number.isFinite(n) && n >= from && n <= to;
const isDay = (day: string) => /^\d{4}-\d\d-\d\d$/.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;

/** The value answers this step. What came from outside is held against it before it counts. */
export function answers(step: Step, value: Value): boolean {
  const kind = step.answer;
  if (value.as === "open") return true;
  if (value.as === "words") return value.text.trim() !== "" && (kind.as === "words" || step.own === true);
  if (value.as !== kind.as) return false;
  const open = (id: string) => !!optionOf(kind, id) && optionOf(kind, id)!.closed === undefined;
  switch (value.as) {
    case "one":
      return open(value.id);
    case "several": {
      const { options, least = 1 } = kind as Extract<Kind, { as: "several" }>;
      return value.ids.length >= least && new Set(value.ids).size === value.ids.length && value.ids.every(open) && options.every((o) => !o.always || value.ids.includes(o.id));
    }
    case "scale":
      return Number.isInteger(value.at) && inside(value.at, 0, (kind as Extract<Kind, { as: "scale" }>).stops - 1);
    case "compare":
      return value.id === null ? (kind as Extract<Kind, { as: "compare" }>).same !== undefined : open(value.id);
    case "day": {
      const { from = "0000", to = "9999" } = kind as Extract<Kind, { as: "day" }>;
      return isDay(value.day) && value.day >= from && value.day <= `${to}~`;
    }
    case "amount": {
      const { from, to } = kind as Extract<Kind, { as: "amount" }>;
      return inside(value.amount, from, to);
    }
    case "yes":
      return true;
  }
}

/** What she would take, as an answer; null when she has nothing. */
export function suggestedOf(step: Step): Value | null {
  const kind = step.answer;
  if (kind.as === "words" || kind.suggest === undefined) return null;
  const value: Value =
    kind.as === "one"
      ? { as: "one", id: kind.suggest }
      : kind.as === "several"
        ? { as: "several", ids: kind.options.filter((o) => o.always || kind.suggest!.includes(o.id)).map((o) => o.id) }
        : kind.as === "scale"
          ? { as: "scale", at: kind.suggest }
          : kind.as === "compare"
            ? { as: "compare", id: kind.suggest === SAME ? null : kind.suggest }
            : kind.as === "day"
              ? { as: "day", day: kind.suggest }
              : kind.as === "amount"
                ? { as: "amount", amount: kind.suggest }
                : { as: "yes", yes: kind.suggest === "yes" };
  return answers(step, value) ? value : null;
}
