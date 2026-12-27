// One of her three workers, seen from the window: it gets its files, says that it is ready or why it cannot be,
// and is put away when it fails. Then it can be tried again.

/** What is used of a worker; a test gives its own. */
export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

type Answers = { t: "ready" } | { t: "no"; why: string };

export interface Helper<In> {
  /** There is a worker, and: its models are built, and it works. */
  readonly on: boolean;
  readonly ready: boolean;
  /** Starts the worker, if there is none. */
  start(): void;
  /** Resolves when it is ready; rejects with the reason, and then the worker is gone. */
  load(message: In, transfer: Transferable[]): Promise<void>;
  /** Lost when there is no worker. */
  post(message: In, transfer?: Transferable[]): void;
  end(): void;
}

/**
 * `hear`: what it tells while it works. `broke`: it was ready, and then it died.
 */
export function createHelper<In, Out extends { t: string }>(make: () => WorkerLike, hear: (m: Exclude<Out, Answers>) => void, broke: (why: string) => void): Helper<In> {
  let worker: WorkerLike | null = null;
  let ready = false;
  let waiting: { ok(): void; no(why: Error): void } | null = null;

  function end() {
    worker?.terminate();
    worker = null;
    ready = false;
    const left = waiting;
    waiting = null;
    left?.no(new Error("put away"));
  }

  function failed(why: string) {
    const left = waiting;
    const worked = ready;
    waiting = null;
    end();
    if (left) left.no(new Error(why));
    else if (worked) broke(why);
  }

  function start() {
    if (worker) return;
    const mine = make();
    worker = mine;
    mine.onerror = (e) => worker === mine && failed(e.message || "the worker does not start");
    mine.onmessage = ({ data }: MessageEvent<Out>) => {
      if (worker !== mine) return;
      const m = data as Out | Answers;
      if (m.t === "ready") {
        ready = true;
        const left = waiting;
        waiting = null;
        left?.ok();
      } else if (m.t === "no") failed((m as Extract<Answers, { t: "no" }>).why);
      else hear(m as Exclude<Out, Answers>);
    };
  }

  return {
    get on() {
      return !!worker;
    },
    get ready() {
      return ready;
    },
    start,
    load(message, transfer) {
      start();
      return new Promise((ok, no) => {
        waiting = { ok, no };
        worker!.postMessage(message, transfer);
      });
    },
    post: (message, transfer) => worker?.postMessage(message, transfer),
    end,
  };
}
