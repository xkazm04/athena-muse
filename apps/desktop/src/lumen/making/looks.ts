// Every picture is looked at the moment it is there (ADR 0192): can somebody live in it? The window finds that out,
// one after the other so that the page goes on moving, and tells the daemon, which draws the next round with it in mind.

import * as api from "../../lib/athenas";
import type { Making } from "../../lib/contract";
import { findIn, type Found, lookedBody } from "../athenas/alive";
import type { Prints } from "./prints";
import { idOf, picturesOf } from "./places";
import { take } from "./store";
import type { Not } from "./whys";

/** Longest look at one picture, in ms: a tenth of a second is usual, half a second on a slow computer. What takes this
 *  long would hold the page up for good. */
export const LOOK_MS = 20_000;

export interface Looked {
  found?: Found;
  not?: Not;
}

export interface Looker {
  /** Looks at whatever nobody has looked at yet. */
  at(making: Making): void;
  again(id: string): void;
  /** Where she is in one of them. */
  found(id: string): Promise<Found | null>;
  stop(): void;
}

export function createLooker(space: string, print: Prints, tell: (id: string, looked: Looked) => void): Looker {
  const gone = new AbortController();
  const seen = new Map<string, Promise<Looked>>();
  let queue: Promise<unknown> = Promise.resolve();

  async function one(id: string): Promise<Looked> {
    const { blob } = await print(id);
    const late = AbortSignal.timeout(LOOK_MS);
    try {
      const there = await findIn(blob, AbortSignal.any([gone.signal, late]));
      return "why" in there ? { not: there.why } : { found: there };
    } catch (e) {
      if (late.aborted) return { not: "slow" };
      throw e;
    }
  }

  function look(id: string): Promise<Looked> {
    const there = seen.get(id);
    if (there) return there;
    const mine = queue.then(() => one(id));
    queue = mine.catch(() => undefined);
    seen.set(id, mine);
    mine.then(
      (looked) => gone.signal.aborted || tell(id, looked),
      () => seen.delete(id),
    );
    return mine;
  }

  async function told(id: string): Promise<void> {
    const { not } = await look(id);
    // it took too long here: that says nothing about the picture
    if (not === "slow" || gone.signal.aborted) return;
    take(await api.lookedAt(space, lookedBody(id, not ? { why: not, of: "first" } : null)));
  }

  return {
    at(making) {
      for (const p of picturesOf(making)) {
        const id = idOf(p);
        if (p.fits === undefined && !seen.has(id)) void told(id).catch(() => undefined);
      }
    },
    again(id) {
      seen.delete(id);
      void told(id).catch(() => undefined);
    },
    found: (id) => look(id).then((l) => l.found ?? null, () => null),
    stop: () => gone.abort(),
  };
}
