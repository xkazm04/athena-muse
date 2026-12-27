// Where a line is, in milliseconds. It follows the sound card for as long as that moves, because the words on
// the page belong to what is heard. When the sound card stands still (a headset that was pulled out, a computer
// that slept, a window without sound), the page's own clock takes over from the same place: a line always ends,
// and whoever waits for its end is never left waiting.

/** The part of an AudioContext a line needs: its time, in seconds. */
export interface Card {
  readonly currentTime: number;
}

export interface LineClock {
  /** Milliseconds since the line began, below 0 while it still waits. */
  at(): number;
  /** The sound card gave up under it (or was never there): the rest of the line goes in silence. */
  readonly silent: boolean;
}

/** Longer than any hiccup of a sound card that goes on, shorter than anybody wonders why she has stopped. */
const STILL = 500;

/** Starts a line in `wait` milliseconds. */
export function lineClock(card: Card | null, wait: number, page: () => number = () => performance.now()): LineClock {
  const start = card ? card.currentTime + wait / 1000 : 0;
  let began = page() + wait;
  let seen = card ? card.currentTime : 0;
  let moved = page();
  let silent = !card;
  return {
    at() {
      const now = page();
      if (!card || silent) return now - began;
      const time = card.currentTime;
      if (time !== seen) [seen, moved] = [time, now];
      else if (now - moved > STILL) silent = true;
      const ms = (time - start) * 1000;
      began = now - ms;
      return ms;
    },
    get silent() {
      return silent;
    },
  };
}
