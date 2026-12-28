/** Applies what gathers at most once per frame. The first ask is applied at once and later ones in the same
 *  frame together at its end, so a word that comes alone is never late. A hidden window draws no frames: a
 *  timer stands in for them there. */
export interface PerFrame {
  /** Something gathered. */
  ask(): void;
  /** Applies what still waits, now. */
  flush(): void;
  /** Lets go of what waits, for a caller that applies it itself; whether something did. */
  take(): boolean;
}

/** How long what gathered waits at most when no frame is drawn. */
export const FRAMELESS_MS = 100;

export function perFrame(apply: () => void): PerFrame {
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waits = false;
  const arm = () => {
    if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(due);
    timer = setTimeout(due, FRAMELESS_MS);
  };
  const disarm = () => {
    if (timer === null) return;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    clearTimeout(timer);
    timer = null;
  };
  const due = () => {
    disarm();
    if (!waits) return;
    waits = false;
    apply();
    arm();
  };
  return {
    ask() {
      if (timer !== null) {
        waits = true;
        return;
      }
      apply();
      arm();
    },
    flush() {
      disarm();
      if (!waits) return;
      waits = false;
      apply();
    },
    take() {
      disarm();
      const did = waits;
      waits = false;
      return did;
    },
  };
}
