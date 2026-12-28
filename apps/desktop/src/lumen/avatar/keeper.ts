// One portrait of her for the whole window (ADR 0123). Making her takes a second and up to eight megabytes of
// files, so she is made once, moves with her canvas to whichever page shows her, and is let go a while after the
// last page that did.

import { create } from "zustand";
import { motionStilled } from "../../ui/look";
import type { AthenaForm, Light } from "../meeting/types";
import type { Bust, Mood } from "./bust";

/** Nobody showed her for so long: her files and the card's memory go back. */
const LET_GO_MS = 4 * 60_000;

interface Keeper {
  /** She stands in her canvas; until then, and wherever she cannot be drawn, the seal does. */
  here: boolean;
}
export const useKeeper = create<Keeper>()(() => ({ here: false }));

let bust: Bust | null = null;
let coming: Promise<Bust | null> | null = null;
let without = false;
let leaving: ReturnType<typeof setTimeout> | undefined;

function drop(): void {
  bust?.dispose();
  bust = coming = null;
  useKeeper.setState({ here: false });
}

async function make(): Promise<Bust | null> {
  if (without || typeof document === "undefined") return null;
  const { createBust } = await import("./bust");
  const canvas = document.createElement("canvas");
  canvas.className = "lm-her__canvas";
  const made = createBust(canvas, {
    calm: motionStilled(),
    here: () => useKeeper.setState({ here: true }),
    gone: () => {
      bust = coming = null;
      useKeeper.setState({ here: false });
    },
  });
  without = !made;
  return (bust = made);
}

/** She is made already, or on her way: she can be shown at once. */
export const isMade = (): boolean => coming !== null;

/** Her canvas stands in `host` from now on. Answers how she is taken out of it again. */
export function stand(host: HTMLElement): () => void {
  clearTimeout(leaving);
  let mine = true;
  coming ??= make().catch(() => null);
  void coming.then((b) => {
    if (!mine || !b) return;
    host.append(b.canvas);
    b.shown(true);
  });
  return () => {
    mine = false;
    if (bust?.canvas.parentElement === host) {
      bust.shown(false);
      bust.canvas.remove();
    }
    clearTimeout(leaving);
    leaving = setTimeout(drop, LET_GO_MS);
  };
}

export function dress(form: AthenaForm, light: Light): void {
  void coming?.then((b) => b?.wear(form, light)).catch(() => undefined);
}

export function feel(mood: Mood): void {
  void coming?.then((b) => b?.mood(mood));
}

/** The person asked for less movement, or for it back: she is made anew the way they want her. */
export function remake(): void {
  drop();
  without = false;
}
