// The pictures of a making as the window uses them: each read once, whole, because the same bytes are shown, looked at
// and made alive. They are given back when the page goes.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";

export interface Print {
  blob: Blob;
  url: string;
}
export type Prints = (id: string) => Promise<Print>;

/** The pictures of one project, and the way to let go of them. */
export function printsOf(space: string): { print: Prints; free(): void } {
  const kept = new Map<string, Promise<Print>>();
  let open = true;
  return {
    print(id) {
      const had = kept.get(id);
      if (had) return had;
      const read = api.spacePicture(space, id).then((blob) => {
        if (!open) throw new Error("the page is gone");
        return { blob, url: URL.createObjectURL(blob) };
      });
      kept.set(id, read);
      // one that failed is read again when it is next asked for
      read.catch(() => kept.delete(id));
      return read;
    },
    free() {
      open = false;
      for (const read of kept.values()) void read.then((p) => URL.revokeObjectURL(p.url), () => undefined);
      kept.clear();
    },
  };
}

/** One of them for a component; null until it is there. */
export function usePrint(print: Prints, id: string | undefined): { url: string | null; failed: boolean } {
  const [now, setNow] = useState<{ id?: string; url: string | null; failed: boolean }>({ url: null, failed: false });
  useEffect(() => {
    if (!id) return;
    let here = true;
    print(id).then(
      ({ url }) => here && setNow({ id, url, failed: false }),
      () => here && setNow({ id, url: null, failed: true }),
    );
    return () => {
      here = false;
    };
  }, [print, id]);
  return now.id === id ? now : { url: null, failed: false };
}
