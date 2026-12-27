// The languages the window has read. English comes with it, since every key falls back to it (t.ts); another
// comes when it is first chosen, or before the first word where it was chosen before (main.tsx).

import { en } from "./en";
import type { Catalog, Locale } from "./t";

export const CATALOGS: Partial<Record<Locale, Catalog>> = { en };

const LATER: Partial<Record<Locale, () => Promise<Catalog>>> = {
  ar: () => import("./ar").then((m) => m.ar),
};

/** Being read now. */
const brought = new Map<Locale, Promise<void>>();

/** Reads a language, once. One that cannot be read leaves the window in the language it has. */
export function bringCatalog(locale: Locale): Promise<void> {
  if (CATALOGS[locale]) return Promise.resolve();
  let one = brought.get(locale);
  if (!one) {
    one = LATER[locale]!().then((words) => void (CATALOGS[locale] = words));
    brought.set(locale, one);
    const read = () => void brought.delete(locale);
    one.then(read, read);
  }
  return one;
}
