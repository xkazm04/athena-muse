// Running the conversation, and stopping it cleanly. She does one thing after the other, and at any moment
// the person may go somewhere else: then everything that is still under way has to end by itself, without
// one more word of the old scene. So every wait belongs to a run. A new run makes the waits of the old one
// throw `Halt`, which nobody shows.
//
// One thing makes her wait without ending anything: the person said something while she had not asked
// anything, and that is settled first (`hold`).

export class Halt extends Error {
  constructor() {
    super("the meeting has moved on");
  }
}

interface Gate {
  open: () => void;
  passed: Promise<void>;
}

function gateOf(): Gate {
  let open = () => {};
  const passed = new Promise<void>((r) => {
    open = r;
  });
  return { open, passed };
}

export interface Run {
  /** Ends everything that is under way. */
  halt(): void;
  /** The result, unless the meeting has moved on: then `Halt`. */
  keep<T>(what: T | PromiseLike<T>): Promise<T>;
  /** Quiet for so long. With less movement asked for, the pauses are short. */
  nap(ms: number): Promise<void>;
  /** Really so long, whatever was asked for: something else is being waited for. */
  real(ms: number): Promise<void>;
  /** A nap that also waits for whatever holds her. */
  wait(ms: number): Promise<void>;
  /** Passes once nothing holds her. */
  gate(): Promise<void>;
  /** A promise nobody waits for: `Halt` ends in silence, anything else is a real fault. */
  quiet(what: Promise<unknown>): Promise<void>;
  /** Later, unless the meeting has moved on. */
  later(ms: number, f: () => void): void;

  /** The person said something in between: she waits until it is settled. */
  hold(): void;
  free(): void;
  readonly held: boolean;
}

export function createRun(calm: () => boolean): Run {
  let run = 0;
  let side: Gate | null = null;

  const keep = <T>(what: T | PromiseLike<T>): Promise<T> => {
    const mine = run;
    return Promise.resolve(what).then(
      (v) => {
        if (mine !== run) throw new Halt();
        return v;
      },
      (e: unknown) => {
        if (mine !== run) throw new Halt();
        throw e;
      },
    );
  };
  const real = (ms: number) => keep(new Promise<void>((r) => setTimeout(r, ms)));
  const nap = (ms: number) => real(calm() ? Math.min(ms, 160) : ms);
  const gate = async () => {
    while (side) await keep(side.passed);
  };

  return {
    halt() {
      run += 1;
      side?.open();
      side = null;
    },
    keep,
    nap,
    real,
    async wait(ms) {
      await nap(ms);
      if (side) await gate();
    },
    gate,
    quiet: (what) =>
      what.then(
        () => undefined,
        (e: unknown) => {
          if (!(e instanceof Halt)) throw e;
        },
      ),
    later(ms, f) {
      const mine = run;
      setTimeout(() => {
        if (mine === run) f();
      }, ms);
    },
    hold() {
      side ??= gateOf();
    },
    free() {
      side?.open();
      side = null;
    },
    get held() {
      return side !== null;
    },
  };
}
