/** Reads that are asked for together, joined: one asked for in the same breath as another is that one, and
 *  however many are asked for while one is on its way become one read after it, whose answer is newer than
 *  every one of those asks. So a pile of events costs a round or two, never a round each. */

interface Under {
  since: number;
  now: Promise<void>;
  /** Asked for in the same breath as `now`, before it could be answered: nothing changed between the two. */
  fresh: boolean;
  after: Promise<void> | null;
}

/** A read that has not answered for this long no longer holds the next one back. */
export const HELD_MS = 10_000;
const under = new Map<string, Under>();

/** Reads `key` by `read`, or joins the one that answers this ask. */
export function joined(key: string, read: () => Promise<void>): Promise<void> {
  const at = under.get(key);
  if (at && Date.now() - at.since < HELD_MS) {
    if (at.fresh) return at.now;
    return (at.after ??= at.now.then(
      () => begin(key, read),
      () => begin(key, read),
    ));
  }
  return begin(key, read);
}

function begin(key: string, read: () => Promise<void>): Promise<void> {
  const mine: Under = { since: Date.now(), now: Promise.resolve(), fresh: true, after: null };
  under.set(key, mine);
  mine.now = read().finally(() => {
    if (under.get(key) === mine && !mine.after) under.delete(key);
  });
  queueMicrotask(() => (mine.fresh = false));
  return mine.now;
}

/** Tests start with nothing on its way. */
export const resetJoined = (): void => under.clear();
