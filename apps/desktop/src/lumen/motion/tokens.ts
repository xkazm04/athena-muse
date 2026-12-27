// The motion of the app by role, for what is moved from code: the twin of the block of the same name in
// theme/tokens.css (tokens.test.ts holds the two together). Read off the first meeting, where everything comes
// on one ease and goes on another, and going takes about half as long as coming.

export type Ease = [number, number, number, number];

/** Seconds, at the page's tempo of 1. */
export const TIME = {
  /** A page's parts, a card: what was not there comes. */
  enter: 0.45,
  /** What stood there goes. Always shorter than what comes. */
  leave: 0.2,
  /** What stays takes another place or size: a panel takes the stage. */
  move: 0.46,
  /** What a panel waited for is there, or a line says something else. */
  settle: 0.3,
  /** One part after the other. */
  step: 0.07,
  /** Her light, behind everything, when somebody else stands there. It comes last (theme/palettes.css). */
  light: 1.4,
} as const;

export const EASE: { settle: Ease; leave: Ease } = {
  settle: [0.2, 0.8, 0.2, 1],
  leave: [0.5, 0, 0.75, 0.35],
};

/** However many parts a page has, the last one starts no later than this after the first (seconds). */
export const LAST_STARTS = 0.28;

/** The page's tempo (theme/character.css): every duration of the stage is multiplied by it. */
export function tempoOf(el: Element): number {
  const given = parseFloat(getComputedStyle(el).getPropertyValue("--lm-tempo"));
  return Number.isFinite(given) && given > 0 ? given : 1;
}
