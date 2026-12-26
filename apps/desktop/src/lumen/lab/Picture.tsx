// An area's picture, when an image tool drew one: a decoration, never the only sign of anything, so a card says
// nothing of it and misses nothing without it; on the area's own page it is `said`, by the scene it was drawn
// from. A picture that cannot be read is not shown.

import { useEffect, useState } from "react";
import type { PictureRef } from "../../lib/contract";
import type { PictureLoader } from "../needs/Decision";

export type { PictureLoader };

/** The address of a picture's bytes once they are here: null while they are read, "" when they cannot be. */
export function usePicture(picture: PictureRef | undefined, load: PictureLoader | undefined): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!picture || !load || typeof URL.createObjectURL !== "function") return;
    const ctl = new AbortController();
    let url: string | null = null;
    load(picture, ctl.signal).then(
      (blob) => {
        if (ctl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
      },
      () => ctl.signal.aborted || setSrc(""),
    );
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
      setSrc(null);
    };
    // the picture is its address: a new object for the same one is not read again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture?.src, load]);
  return src;
}

export function Picture({ picture, load, className, said }: { picture: PictureRef; load: PictureLoader; className: string; said?: boolean }) {
  const src = usePicture(picture, load);
  if (src) return <img className={className} src={src} alt={said ? picture.alt : ""} decoding="async" />;
  // on a page its place is there from the start, so the page is measured with it
  return said ? <i className={className} aria-hidden="true" /> : null;
}
