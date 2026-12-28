// One voice at a time (ADR 0096): every sound Athena makes in this window goes through here, so a new one
// stops the one before it: her reply read out, a sample in the setup, a ChatGPT session's line. Holding to
// talk stops whatever plays, so she never talks over the person or into the microphone.

type Stop = () => void;

let current: { stop: Stop } | null = null;

/** Takes the one voice: whatever played stops. Returns the release, which forgets this one if it still holds. */
export function claim(stop: Stop): () => void {
  const before = current;
  const mine = { stop };
  current = mine;
  before?.stop();
  return () => {
    if (current === mine) current = null;
  };
}

/** Stops whatever plays. */
export function stopSound(): void {
  const was = current;
  current = null;
  was?.stop();
}

export type Played = "ended" | "stopped";

let sounding: HTMLAudioElement | null = null;
/** The recording that plays right now, for whoever moves with it (her/heard.ts). */
export const soundingNow = (): HTMLAudioElement | null => sounding;

/**
 * Plays one recording to its end, or until another sound claims the voice or `signal` aborts. `own: false`
 * is for a caller that holds the voice itself (a reading of many lines) and stops this through `signal`.
 */
export function playBlob(blob: Blob, signal?: AbortSignal, own = true): Promise<Played> {
  return new Promise<Played>((resolve, reject) => {
    if (signal?.aborted) return resolve("stopped");
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    let done = false;
    const finish = (how: Played | Error) => {
      if (done) return;
      done = true;
      release();
      if (sounding === audio) sounding = null;
      audio.onended = null;
      audio.onerror = null;
      signal?.removeEventListener("abort", onAbort);
      URL.revokeObjectURL(url);
      if (how instanceof Error) reject(how);
      else resolve(how);
    };
    const release = own
      ? claim(() => {
          audio.pause();
          finish("stopped");
        })
      : () => undefined;
    const onAbort = () => {
      audio.pause();
      finish("stopped");
    };
    signal?.addEventListener("abort", onAbort);
    audio.onended = () => finish("ended");
    audio.onerror = () => finish(new Error("the sound could not be played"));
    sounding = audio;
    const started = audio.play();
    if (started && typeof started.catch === "function") started.catch((e: unknown) => finish(e instanceof Error ? e : new Error(String(e))));
  });
}
