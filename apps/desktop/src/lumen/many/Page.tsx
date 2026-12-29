// One page that scrolls, in place of the grid of panels (ADR 0189).

import type { ReactNode } from "react";

export const Page = ({ children }: { children: ReactNode }) => (
  <div className="lm-canvas">
    <div className="lm-mn-page">{children}</div>
  </div>
);
