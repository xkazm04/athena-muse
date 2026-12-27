/** A list read again, with every item that says the same as before still the same object, and the list itself
 *  when all of them do: what is drawn from an item is then drawn again only when it changed. */

const words = new WeakMap<object, string>();

function wordsOf(item: object): string {
  const known = words.get(item);
  if (known !== undefined) return known;
  const now = JSON.stringify(item);
  words.set(item, now);
  return now;
}

export function kept<T extends object>(before: readonly T[], now: readonly T[], idOf: (item: T) => string): T[] {
  const had = new Map(before.map((item) => [idOf(item), item]));
  const next = now.map((item) => {
    const old = had.get(idOf(item));
    return old && wordsOf(old) === wordsOf(item) ? old : item;
  });
  return next.length === before.length && next.every((item, i) => item === before[i]) ? (before as T[]) : next;
}
