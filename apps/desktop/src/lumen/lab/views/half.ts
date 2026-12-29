// What a person began to write and did not keep. Closing its field throws nothing away: it stands there again when that
// place is opened again, in any view, while the window is open.

const half = new Map<string, string>();

/** A place in a design, and whether something new or other words are written there. */
export const placeOf = (space: string, id: string, as: string): string => `${space}|${id}|${as}`;
/** `where`: from `placeOf`. */
export const halfOf = (where: string): string | undefined => half.get(where);
/** `was`: what stood in the field before anything was typed. */
export function keepHalf(where: string, words: string, was = ""): void {
  if (words.trim() && words !== was) half.set(where, words);
  else half.delete(where);
}
export const dropHalf = (where: string): void => void half.delete(where);
/** For a test: a window that was just opened. */
export const forgetHalves = (): void => half.clear();
