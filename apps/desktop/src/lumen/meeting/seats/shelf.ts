// What stays of her films when a row goes (ADR 0109). A person who looks at her light and comes back to her forms would
// have all of them read and unpacked anew, so what was unpacked is laid down here, and the next row takes it up.
// There is a bound to it: one light at a time, and of its eleven films the files and the moments she rests at, 7 MB. The
// small films she comes into her seat with are 40 MB more, as much as they take while all of them come; they are given
// back when none of them has run for half a minute. A film as large as it was made (14.6 MB) is never kept.

import type { AthenaForm, Light } from "../types";

/** So long after the last of them ran, the small films are given back. */
export const KEEPS_MS = 30_000;

export interface Kept {
  readonly key: string;
  readonly light: Light;
  /** Which picture of her it is (reel.ts, `versionOf`). */
  readonly version: string;
  /** Null: there is only a still of her. */
  readonly file: Blob | null;
  readonly rest: number;
  /** The moment at which she rests, as large as the film has it. */
  readonly still: ImageBitmap;
  /** Every moment, small. */
  small: ImageBitmap | null;
  /** How many seats have it, and in how many its small film runs. */
  users: number;
  runs: number;
}

export class Shelf {
  private readonly all = new Map<string, Kept>();
  /** The light that was asked for last. */
  private light: Light | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Whoever takes it gives it back. One of another version is not hers any more: it goes when no seat has it. */
  take(form: AthenaForm, light: Light, version = ""): Kept | null {
    if (light !== this.light) {
      this.light = light;
      this.tidy();
    }
    const kept = this.all.get(`${form}-${light}`);
    if (!kept) return null;
    if (kept.version !== version) {
      this.all.delete(kept.key);
      if (!kept.users) free(kept);
      return null;
    }
    kept.users++;
    return kept;
  }

  /** Lays down what was just unpacked, and takes it for whoever did it. */
  put(form: AthenaForm, light: Light, version: string, one: Pick<Kept, "file" | "rest" | "still" | "small">): Kept {
    const kept: Kept = { ...one, key: `${form}-${light}`, light, version, users: 1, runs: 0 };
    // two rows at once unpacked the same: the last one stays, and the other goes when no seat has it
    const other = this.all.get(kept.key);
    this.all.set(kept.key, kept);
    if (other && !other.users) free(other);
    this.wait();
    return kept;
  }

  give(kept: Kept): void {
    kept.users--;
    if (!kept.users && this.all.get(kept.key) !== kept) free(kept);
    this.tidy();
  }

  /** Its small film runs, and is not given back until it stands still. Answers with the one that lies here: one is
   *  enough, also when it was unpacked twice. */
  run(kept: Kept, small: ImageBitmap): ImageBitmap {
    if (kept.small && kept.small !== small) small.close();
    kept.small ??= small;
    kept.runs++;
    return kept.small;
  }

  rest(kept: Kept): void {
    kept.runs--;
    this.wait();
  }

  clear(): void {
    clearTimeout(this.timer);
    for (const kept of this.all.values()) free(kept);
    this.all.clear();
    this.light = null;
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      for (const kept of this.all.values()) if (!kept.runs) freeSmall(kept);
    }, KEEPS_MS);
  }

  /** Of another light than the last one nothing stays that no seat has. */
  private tidy(): void {
    for (const [key, kept] of this.all)
      if (!kept.users && kept.light !== this.light) {
        this.all.delete(key);
        free(kept);
      }
  }
}

function freeSmall(kept: Kept): void {
  kept.small?.close();
  kept.small = null;
}

function free(kept: Kept): void {
  freeSmall(kept);
  kept.still.close();
}

export const shelf = new Shelf();
