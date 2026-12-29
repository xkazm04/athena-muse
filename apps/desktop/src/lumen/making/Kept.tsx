// The picture that was kept, lying where whoever is in it will stand (ADR 0192), and over it, for the moment of
// waking, the eyes of both pictures alone. All three lie on each other to the point; waking.ts says when each is seen.

import { usePrint, type Prints } from "./prints";
import type { Layers } from "./useWaking";

export function Kept({ id, lids, print, layers, found }: { id: string; lids: string | undefined; print: Prints; layers: Layers; found: boolean }) {
  const { url } = usePrint(print, id);
  const second = usePrint(print, lids).url;
  return (
    <div className="lm-mk-over" aria-hidden="true">
      <div ref={layers.over}>{url ? <img ref={layers.picture} src={url} alt="" draggable={false} data-found={found ? "" : undefined} /> : null}</div>
      <div>{url ? <img ref={layers.open} src={url} alt="" draggable={false} /> : null}</div>
      <div>{second ? <img ref={layers.shut} src={second} alt="" draggable={false} /> : null}</div>
    </div>
  );
}
