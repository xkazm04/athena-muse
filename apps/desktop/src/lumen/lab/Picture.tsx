// An area's picture, when an image tool drew one: a decoration, never the only sign of anything, so it has
// no words of its own and a card without one misses nothing. A picture that cannot be read is not shown.

import { useEffect, useState } from "react";
import type { PictureRef } from "../../lib/contract";

export type PictureLoader = (picture: PictureRef, signal: AbortSignal) => Promise<Blob>;

export function Picture({ picture, load, className }: { picture: PictureRef; load: PictureLoader; className: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const ctl = new AbortController();
    let url: string | null = null;
    load(picture, ctl.signal).then(
      (blob) => {
        if (ctl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      },
      () => setSrc(null),
    );
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
    // the picture is its address: a new object for the same one is not read again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture.src, load]);
  return src ? <img className={className} src={src} alt="" decoding="async" /> : null;
}
