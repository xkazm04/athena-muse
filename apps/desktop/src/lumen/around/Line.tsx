// One thin line for one limit: its lit part is what is used of it, and the notch is how much of its time is gone. Lit
// far past the notch, she uses it faster than it comes back. Where she would run out before it starts again there is a
// second notch, in the person's colour.

import type { CSSProperties } from "react";
import type { UsageRoom } from "../../lib/contract";
import type { Share } from "./model";

const at = (of: number): CSSProperties => ({ "--lm-at": of }) as CSSProperties;

/** Without a share nothing is known: the line is dotted. The words beside it say the figure, so it says nothing itself. */
export function Line({ share, room }: { share: Share | null; room: UsageRoom }) {
  return (
    <span className="lm-gone" data-room={share ? room : "unknown"} aria-hidden="true">
      {share ? <i className="lm-gone__used" style={at(share.used)} /> : null}
      {share?.gone != null ? <i className="lm-gone__time" style={at(share.gone)} /> : null}
      {share?.ends != null ? <i className="lm-gone__ends" style={at(share.ends)} /> : null}
    </span>
  );
}
