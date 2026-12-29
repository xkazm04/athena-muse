// The small signs of what can be done with a project of the list.

import type { ReactNode } from "react";

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const folder = svg(<path d="M3.5 18V6.5A1.5 1.5 0 0 1 5 5h4.2l2 2.4H19A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18Z" />);
export const going = svg(<path d="M8 5.5v13l10-6.5-10-6.5Z" />);
export const asleep = svg(<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z" />);
export const done = svg(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const name = svg(<path d="m4 20 1-4.2L16.2 4.6a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.2 19 4 20Z" />);
export const join = svg(<path d="M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.6-5.6L11.6 7.5M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.6 5.6l1.4-1.3" />);
export const out = svg(<path d="M6 12h12" />);
