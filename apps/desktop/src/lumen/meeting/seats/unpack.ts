// Her films are unpacked in a worker, a few at a time (ADR 0109). The browser decodes a picture on the side, but makes
// it smaller on the page's own thread: a sixtieth of a second for each of eleven, one after the other, just when all
// of them come into their seats. And each keeps a core busy, so eleven at once would leave none for what moves.
// Where there is no worker the page does it itself.

/** A piece of the picture, or all of it in another size. */
export interface How {
  cut?: readonly [x: number, y: number, width: number, height: number];
  size?: readonly [width: number, height: number];
}
export interface Job {
  id: number;
  file: Blob;
  how: How;
}
export interface Done {
  id: number;
  /** Null: this file is no picture. */
  film: ImageBitmap | null;
}

export function unpack(file: Blob, { cut, size }: How): Promise<ImageBitmap> {
  if (cut) return createImageBitmap(file, ...cut);
  return createImageBitmap(file, size ? { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: "medium" } : {});
}

const AT_ONCE = 3;

export class Unpacker {
  private busy = 0;
  private readonly row: (() => void)[] = [];
  private worker: Worker | null = null;
  private readonly out = new Map<number, Job & { done: (film: ImageBitmap | null) => void }>();
  private count = 0;

  constructor() {
    if (typeof Worker === "undefined") return;
    this.worker = new Worker(new URL("./unpack.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data }: MessageEvent<Done>) => {
      this.out.get(data.id)?.done(data.film);
      this.out.delete(data.id);
    };
    // it cannot be had: what it was asked for is done here
    this.worker.onerror = () => {
      this.worker = null;
      for (const { file, how, done } of this.out.values()) unpack(file, how).then(done, () => done(null));
      this.out.clear();
    };
  }

  /** In its turn; `first` goes before everybody else, because a hand is on her. Null when nobody wants it any more by
   *  then, or when it cannot be had. */
  async run(file: Blob, how: How, wanted: () => boolean, first = false): Promise<ImageBitmap | null> {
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

  private send(file: Blob, how: How): Promise<ImageBitmap | null> {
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
