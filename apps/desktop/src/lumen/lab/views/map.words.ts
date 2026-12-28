// Every word the map says of its own, in one place: when this view is chosen they become messages (`en.lab.ts`).
// What the cards say already comes from there.

import { isolated, t } from "../../locale/t";

const many = (n: number, one: string, more: string): string => (n === 1 ? one : more);
const q = (name: string): string => `“${isolated(name)}”`;

export const COUNT = {
  points: (n: number) => t("lab.points", { n }),
  areas: (n: number) => t("lab.areas", { n }),
  more: (n: number) => t("lab.more", { n }),
  /** Of those folded, how many the sign beside it is about. */
  moreOf: (n: number, k: number) => `${k} of ${n} more`,
  of: (k: number, n: number) => `${k} of ${n}`,
  again: (n: number) => `${n} to look at again`,
  /** The names, as its list has them; this also says what its red sign means. */
  clash: (n: number) => `${n} do not go together`,
  draft: (n: number) => many(n, "1 draft", `${n} drafts`),
  idea: (n: number) => many(n, "1 idea", `${n} ideas`),
  alone: (n: number) => `${n} tied to nothing`,
  /** The same where the ring is small. */
  short: { again: (n: number) => `${n} to look at`, alone: (n: number) => `${n} untied`, clash: (n: number) => `${n} clash` },
  /** Of the list behind "and 4 more". */
  moreIn: (n: number, name: string) => `${n} more in ${isolated(name)}`,
  comes: (n: number) => `+${n}`,
};

export const TIES = {
  on: (n: number) => (n ? `rests on ${n}` : "rests on nothing"),
  /** All that rest on it, and how many of them not only through others. */
  by: (n: number, far: number) => (n ? `${n + far} ${many(n + far, "rests", "rest")} on it${far ? `, ${n} directly` : ""}` : "nothing rests on it"),
  /** Under a name that carries much. */
  all: (n: number) => `${n} ${many(n, "rests", "rest")} on it`,
  /** A single one is said by its name. */
  onOne: (name: string) => `rests on ${q(name)}`,
  byOne: (name: string) => `${q(name)} rests on it`,
  none: "tied to nothing",
  because: { on: "It rests on", by: "Rests on it:", clash: "Does not go with" },
};

export const DO = {
  reword: "Reword",
  move: "Move",
  out: "Take out",
  tie: "Tie",
  untie: "Untie",
  ask: "Ask about it",
  read: "Read it all",
  keep: "Keep it",
  leave: "Leave it out",
  keepAll: (n: number) => many(n, "Keep its draft", `Keep its ${n} drafts`),
  take: "Take it in",
  no: "No",
  holds: "It still holds",
  later: "Next",
  done: "Done",
  goThere: "Go there",
  goIn: "Step in",
  add: "Add a thought",
  /** The same where the ring is small. */
  addShort: "Add",
  under: "Add one on it",
  back: "Back to the whole map",
  close: "Close",
  undo: "Take it back",
  yes: "Take it out",
  stay: "It stays",
  leaveOff: "Not now",
  look: "Look at them",
};

/** What the keys do, beside what the pointer does. */
export const KEYS = { reword: "F2", out: "Del", into: "Enter", add: "F" };

export const SAY = {
  draft: "a draft",
  idea: "an idea",
  area: (n: number) => COUNT.points(n),
  /** "2 of 5": which of the things that wait. */
  nth: (i: number, n: number) => `${i} of ${n}`,
  /** Something was reworded on the way, and what rests on that wants a look now too. */
  nthSince: (i: number, n: number, more: number) => `${i} of ${n}, and ${more} more since`,
  /** What came without being asked for, and what an answer took out: until the person goes on. */
  cameIn: (drafts: number, ideas: number) => `${[...(drafts ? [many(drafts, "1 draft", `${drafts} drafts`)] : []), ...(ideas ? [many(ideas, "1 idea", `${ideas} ideas`)] : [])].join(" and ")} came in`,
  cameShort: (n: number) => `${n} came in`,
  went: (names: readonly string[]) => (names.length === 1 ? `${q(names[0]!)} is out` : `${names.length} are out`),
  wentShort: (n: number) => many(n, "1 is out", `${n} are out`),
  wentList: (n: number) => `${many(n, "1 decision", `${n} decisions`)} went with your last step`,
  /** Of what it rests on: the words that changed, before and now; what it said that is out. */
  before: "Before:",
  nowSays: "Now:",
  said: "It said:",
  others: (n: number) => many(n, "and 1 other", `and ${n} others`),
  causes: (n: number) => `${n} it rests on changed or went`,
  /** While a thought is written that will be tied. */
  willRest: (name: string) => `It will rest on ${q(name)}`,
  began: "What it began with",
  /** Before something is taken out: how many need another look, how many rest on those, and out of how many. */
  drop: "What falls if this goes?",
  falls: (again: number, further: number, all: number) =>
    again
      ? `${many(again, "1 decision needs", `${again} decisions need`)} another look${further ? `, and ${further} more ${many(further, "rests", "rest")} on ${many(again, "that one", "those")}` : ""}. That is ${again + further} of ${all}.`
      : "Nothing rests on it. Everything else stands.",
  dropArea: (n: number) => `Its ${COUNT.points(n)} would go with it.`,
  gone: (n: number) => (n ? `${many(n, "1 decision", `${n} decisions`)} rested on it.` : "Nothing rested on it."),
  looked: "All looked at.",
  tieTo: "What does it rest on? Type a few letters, or press it on the map.",
  moveTo: "Which area does it go to? Choose it here, or press it on the map.",
  isThere: "It is in that area already.",
  tied: "They are tied already.",
  itself: "That is the same one.",
  there: (name: string) => `${q(name)} is there already.`,
  /** At the places her question is about, while nothing is pointed at. */
  lands: "Your answer goes here",
  mayLand: "Your answer may go here",
  opens: "A new area",
  /** The area for thoughts that were thrown in without a place. */
  loose: "Not sorted yet",
  /** While an answer is pointed at: what it would do, each with the sign that stands for it on the map. */
  answer: "With this answer",
  same: "nothing here changes",
  /** It only says what rests on what. */
  ties: (n: number) => many(n, "1 new tie", `${n} new ties`),
  unties: (n: number) => many(n, "1 tie goes", `${n} ties go`),
  comes: (n: number) => `${n} new`,
  opensArea: (n: number) => many(n, "1 new area", `${n} new areas`),
  changes: (n: number) => many(n, "1 changes", `${n} change`),
  moves: (n: number) => many(n, "1 moves", `${n} move`),
  goes: (n: number) => many(n, "1 goes", `${n} go`),
  against: (n: number) => many(n, "1 does not go with it", `${n} do not go with it`),
  shaken: (n: number) => `${n} to look at again`,
  /** What rests on those in turn, lit without a sign; and all of them together. */
  behind: (n: number, all: number) => `${n} more ${many(n, "rests", "rest")} on those, ${all} in all`,
  noClash: "Nothing clashes",
  /** Of an area that is pointed at. */
  leansOn: (n: number) => `rests on ${n} elsewhere`,
  carries: (n: number) => `${n} elsewhere ${many(n, "rests", "rest")} on it`,
  stepIn: "Press to step in",
};

/** While something is carried over the map: what letting go would do. */
export const DROP = {
  tie: (name: string) => `Rests on ${q(name)}`,
  move: (name: string) => `Goes to ${name}`,
  group: (name: string) => `Goes under ${name}`,
  none: "Let go: it stays",
};

/** Where one is chosen by its name. */
export const FIND = {
  tie: "What it rests on",
  move: "The area it goes to",
  holder: "A few letters of its name",
  more: (n: number) => `${n} more: type a few letters`,
  none: "No name has these letters.",
};

export const PEN = {
  label: "Your thought",
  holder: "A thought",
  area: "The name of a new area",
  /** What the keys do, said in the ring while the person writes. */
  keys: ["Enter: the next one", "Tab: one that rests on it", "Esc: done"],
  renames: ["Enter or Esc: done"],
  /** Where its text says more than its name: a field for each. */
  says: "What it says",
  both: ["Tab: what it says", "Enter or Esc: done"],
  full: (n: number) => `That is all it can hold: ${n} letters.`,
};

export const LOOK = {
  fold: (name: string) => `Fold ${name}`,
  unfold: (name: string) => `Open ${name}`,
};

/** A mark in words, for whoever does not see it. */
export const HEARD = {
  map: "Map",
  again: "needs another look",
  out: "would go",
  changed: (name: string) => `would become ${q(name)}`,
  shaken: "would need another look",
  falls: (k: number, n: number) => `${k} of ${n} would need another look`,
  moved: "would move",
  clash: "would clash",
  on: "what it rests on",
  by: "rests on it",
  against: "does not go with it",
  folds: (n: number) => `${n} on it folded`,
  sent: "on its way",
  help: "Arrows go from one to the next, and what you stand on is read in the middle. Enter goes into its card, and never makes or settles anything. F or Insert adds a thought beside it, or just type; Shift and Insert adds an area. F2 rewords, Delete asks what falls if it goes, Space folds, Shift and Enter opens all of it. Escape goes to the middle, and from there Tab goes on.",
};
