// Her films are unpacked in a worker, a few at a time (ADR 0109). The browser decodes a picture on the side, but makes
// it smaller on the page's own thread: a sixtieth of a second for each of eleven, one after the other, just when all
// of them come into their seats. And each keeps a core busy, so ten at once would leave none for what moves.
// Where there is no worker the page does it itself.

/** What is wanted of a film: a piece of it, all of it (as large as it is, or in this size), or both. */
export interface How {
  cut?: readonly [x: number, y: number, width: number, height: number];
  film?: "whole" | readonly [width: number, height: number];
}
/** What was wanted; the rest is null. */
export interface Pictures {
  cut: ImageBitmap | null;
  film: ImageBitmap | null;
}
export interface Job {
  id: number;
  file: Blob;
  how: How;
}
export interface Done {
  id: number;
  /** Null: this file is no picture. */
  got: Pictures | null;
}

/** The file is decoded once, whatever is wanted of it: that is nearly all of the work. */
export async function unpack(file: Blob, { cut, film }: How): Promise<Pictures> {
  if (!film) return { cut: cut ? await createImageBitmap(file, ...cut) : null, film: null };
  const sized: ImageBitmapOptions = film === "whole" ? {} : { resizeWidth: film[0], resizeHeight: film[1], resizeQuality: "medium" };
  if (!cut) return { cut: null, film: await createImageBitmap(file, sized) };
  const whole = await createImageBitmap(file);
  try {
    const piece = await createImageBitmap(whole, ...cut);
    if (film === "whole") return { cut: piece, film: whole };
    const small = await createImageBitmap(whole, sized);
    whole.close();
    return { cut: piece, film: small };
  } catch (e) {
    whole.close();
    throw e;
  }
}

const AT_ONCE = 3;

export class Unpacker {
  private busy = 0;
  private readonly row: (() => void)[] = [];
  /** Asked for with the first film: a row whose films are all there needs none. Null: it cannot be had. */
  private worker: Worker | null | undefined;
  private readonly out = new Map<number, Job & { done: (got: Pictures | null) => void }>();
  private count = 0;

  private ask(): Worker | null {
    if (typeof Worker === "undefined") return null;
    const worker = new Worker(new URL("./unpack.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Done>) => {
      this.out.get(data.id)?.done(data.got);
      this.out.delete(data.id);
    };
    // it cannot be had: what it was asked for is done here
    worker.onerror = () => {
      this.worker = null;
      for (const { file, how, done } of this.out.values()) unpack(file, how).then(done, () => done(null));
      this.out.clear();
    };
    return worker;
  }

  /** In its turn; `first` goes before everybody else, because a hand is on her. Null when nobody wants it any more by
   *  then, or when it cannot be had. */
  async run(file: Blob, how: How, wanted: () => boolean, first = false): Promise<Pictures | null> {
    if (this.busy < AT_ONCE) this.busy++;
    // whoever is done hands the place on, so it is never counted twice
    else await new Promise<void>((go) => (first ? this.row.unshift(go) : this.row.push(go)));
    try {
      return wanted() ? await this.send(file, how) : null;
    } catch {
      return null;
    } finally {
      const next = this.row.shift();
      if (next) next();
      else this.busy--;
    }
  }

  private send(file: Blob, how: How): Promise<Pictures | null> {
    if (this.worker === undefined) this.worker = this.ask();
    const { worker } = this;
    if (!worker) return unpack(file, how);
    const job: Job = { id: ++this.count, file, how };
    return new Promise((done) => {
      this.out.set(job.id, { ...job, done });
      worker.postMessage(job);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const { done } of this.out.values()) done(null);
    this.out.clear();
  }
}
