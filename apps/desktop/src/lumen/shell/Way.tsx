// How she changes what the two of them make, at the box where one writes to her (ADR NEXT-W): at once, or shown
// first, part by part. Two buttons, one of them pressed; it is there also while she thinks, and pressing one
// changes nothing of what stands. What a button means is said under the box the first time it is pressed. A design
// in Think lab and a project's page each keep their own.

import { useEffect, useState, type ReactNode } from "react";
import type { ChangeWay } from "../../lib/contract";
import { localKey } from "../../lib/local";
import { t, type MessageKey } from "../locale/t";

const told = (key: string): string[] => {
  try {
    return (localStorage.getItem(localKey(key)) ?? "").split(" ");
  } catch {
    return [];
  }
};
/** Whether this one was never pressed before; from now on it was. */
function firstTime(key: string, way: ChangeWay): boolean {
  const had = told(key);
  if (had.includes(way)) return false;
  try {
    localStorage.setItem(localKey(key), [...had, way].join(" ").trim());
  } catch {
    // storage may be blocked: then it is said each time
  }
  return true;
}

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {d}
  </svg>
);
const WAYS: readonly { way: ChangeWay; name: MessageKey; icon: ReactNode }[] = [
  { way: "do", name: "lab.way.do", icon: icon(<path d="M5 19l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1ZM14.5 6.5l3 3M13 19.5h6.5" />) },
  {
    way: "ask",
    name: "lab.way.ask",
    icon: icon(<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5ZM10 8.200a2 2 0 1 1 2.700 1.900c-.5.2-.7.5-.7 1M12 13.300h.01" />),
  },
];

export interface WayProps {
  way: ChangeWay;
  onWay: (way: ChangeWay) => void;
  /** What the two of them are about, for a screen reader. */
  name: MessageKey;
  says: Record<ChangeWay, MessageKey>;
  /** Where it is remembered that a button's meaning was said. */
  told: string;
  /** Another one: the person did the next thing, and what was said of the buttons goes. */
  step?: string;
}

export function WayButtons({ way, onWay, name, says, told: key, step }: WayProps) {
  const [said, setSaid] = useState<MessageKey | null>(null);
  useEffect(() => setSaid(null), [step]);
  return (
    <>
      <span className="lm-lab-way" role="group" aria-label={t(name)}>
        {WAYS.map((w) => (
          <button
            key={w.way}
            type="button"
            className="lm-lab-way__one"
            aria-pressed={way === w.way}
            aria-label={t(w.name)}
            title={t(w.name)}
            onClick={() => {
              setSaid(firstTime(key, w.way) ? says[w.way] : null);
              onWay(w.way);
            }}
          >
            {w.icon}
          </button>
        ))}
      </span>
      <span className="lm-lab-way__says" role="status">
        {said ? t(said) : null}
      </span>
    </>
  );
}
