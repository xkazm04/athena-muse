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

/** An answer read again, with every part that says the same as before still the same object, and the whole of it when
 *  all of them do. For what is no list of things with an id: lists are compared place by place. */
export function alike<T>(was: T | null | undefined, now: T): T {
  if (was === now || !was || !now || typeof was !== "object" || typeof now !== "object" || Array.isArray(was) !== Array.isArray(now)) return now;
  const [old, next] = [was as Record<string, unknown>, now as Record<string, unknown>];
  const keys = Object.keys(next);
  let same = keys.length === Object.keys(old).length;
  const parts = keys.map((k) => {
    const part = k in old ? alike(old[k], next[k]) : next[k];
    if (part !== old[k] || !(k in old)) same = false;
    return part;
  });
  if (same) return was as T;
  return (Array.isArray(now) ? parts : Object.fromEntries(keys.map((k, i) => [k, parts[i]]))) as T;
}
