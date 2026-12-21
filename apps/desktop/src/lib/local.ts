// What a window keeps in the webview's storage between runs. An empty run (`pnpm app:empty`, ADR 0065)
// keeps its own keys apart from the person's, so it starts as a first-time person would, and the
// person's own flags (a skipped first run, a chosen view) stay as they were.

const MARK = "@empty:";
/** The empty run's id, set by scripts/app.mjs; never present in a build. */
const RUN: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_ATHENA_EMPTY_RUN : undefined;

/** The storage key for `name`: `name` itself, or `name@empty:<run>` in an empty run. */
export function localKey(name: string, run: string | undefined = RUN): string {
  return run ? `${name}${MARK}${run}` : name;
}

/** Drops what earlier empty runs kept, leaving this run's keys and the person's. Storage may be blocked. */
export function pruneEmptyRuns(run: string | undefined = RUN, storage?: Storage): void {
  if (!run) return;
  try {
    const store = storage ?? window.localStorage;
    const own = `${MARK}${run}`;
    const stale: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && key.includes(MARK) && !key.endsWith(own)) stale.push(key);
    }
    for (const key of stale) store.removeItem(key);
  } catch {
    // nothing kept, nothing to drop
  }
}
