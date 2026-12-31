// What a key looks like, by the same shapes the daemon reads (contracts/keys.py, ADR NEXT-uk). testing/shapes.json
// holds both sides to one list of what is a key and what is only words.

import { KEY_ADMIN_STARTS, KEY_SHAPES, type KeyProvider, type KeyRef } from "../../../lib/contract";

/** After the start, or after a character that no key has. */
const FOUND = (Object.entries(KEY_SHAPES) as [KeyProvider, string][]).map(([provider, shape]) => [provider, new RegExp(`(?:^|[^A-Za-z0-9_-])(${shape})`)] as const);

/** The key that stands in `text`, and whose it is; null when none does. */
export function keyIn(text: string): { ref: KeyRef; key: string } | null {
  for (const [provider, shape] of FOUND) {
    const key = shape.exec(text)?.[1];
    if (key) return { ref: { provider, kind: KEY_ADMIN_STARTS.some((s) => key.startsWith(s)) ? "admin" : "model" }, key };
  }
  return null;
}
