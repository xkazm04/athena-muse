// Pictures read from this computer, as object URLs. The bytes behind one stay in memory until it is let go, so
// the window keeps those on screen and the newest of the others, and lets the oldest go: a project with hundreds of
// pictures costs what is shown of it.

import { useEffect, useState } from "react";

/** Pictures kept that nothing shows: the way back to a page just left finds its pictures there. */
export const KEPT = 60;

interface Held {
  url: Promise<string | null>;
  /** How many places show it. */
  by: number;
}

/** Oldest use first. */
const pictures = new Map<string, Held>();

function letGo(): void {
  let spare = [...pictures.values()].filter((p) => !p.by).length;
  for (const [key, p] of pictures) {
    if (spare <= KEPT) return;
    if (p.by) continue;
    pictures.delete(key);
    void p.url.then((url) => url && URL.revokeObjectURL(url));
    spare--;
  }
}

export interface Hold {
  /** Null when it was refused; a refusal is asked again the next time. */
  url: Promise<string | null>;
  /** Nothing here shows it any more. */
  done: () => void;
}

/** Holds a picture for one place that shows it: read once for all of them, never let go under any. */
export function holdPicture(key: string, read: () => Promise<Blob>): Hold {
  const known = pictures.get(key);
  const held: Held = known ?? {
    by: 0,
    url: read().then(
      (blob) => URL.createObjectURL(blob),
      () => null,
    ),
  };
  if (!known) void held.url.then((url) => url ?? (pictures.get(key) === held && pictures.delete(key)));
  held.by++;
  pictures.delete(key);
  pictures.set(key, held);
  let holds = true;
  return {
    url: held.url,
    done: () => {
      if (!holds) return;
      holds = false;
      held.by--;
      letGo();
    },
  };
}

/** The picture of that key, or null until it is read, when it is refused, and with no key. */
export function usePictureAt(key: string | null, read: () => Promise<Blob>): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    const held = holdPicture(key, read);
    let live = true;
    void held.url.then((u) => live && setUrl(u));
    return () => {
      live = false;
      held.done();
    };
    // the key names what is read
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return url;
}
