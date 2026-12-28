// The words this look says of its own, in one place: when it is chosen they become messages of the catalog.

export const WORDS = {
  draft: "Draft",
  idea: "Idea",
  again: "Look again",
  clash: "Does not fit",
  fresh: "New",
  asked: "Her question",
  ghost: { new: "She would add", changed: "She would reword", out: "She would take out" },
  on: "It rests on this",
  by: "Rests on it",
  /** Under the name of a decision much stands on. */
  bears: (n: number): string => (n === 1 ? "1 rests on it" : `${n} rest on it`),
};
