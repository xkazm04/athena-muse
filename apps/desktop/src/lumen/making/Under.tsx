// What can be done, right under the line (ADR 0192): one row of it, the same height at every place. The strong one is
// the way on; nothing here is the only way.

import type { ReactNode } from "react";

export interface Do {
  id: string;
  label: string;
  /** The way on. */
  strong?: boolean;
  /** A few quiet words more than a thing to press. */
  quiet?: boolean;
  pressed?: boolean;
  off?: boolean;
  onPress(): void;
}

interface Props {
  dos: readonly Do[];
  /** A sentence over the row. */
  says?: string;
  /** Beside the last thing to press, or in a line of its own: what it costs. */
  beside?: string;
  more?: string;
  /** Before what can be pressed, in the same row. */
  children?: ReactNode;
}

export function Under({ dos, says, beside, more, children }: Props) {
  return (
    <div className="lm-mk-under">
      {says ? <p className="lm-mk-under__says">{says}</p> : null}
      <div className="lm-mk-under__row">
        {children}
        {dos.map(({ id, label, strong, quiet, pressed, off, onPress }) => (
          <button key={id} type="button" className={quiet ? "lm-mk-do" : "lm-mt-go"} data-plain={strong || quiet ? undefined : ""} aria-pressed={pressed} disabled={off} onClick={onPress}>
            {label}
          </button>
        ))}
        {beside ? <small>{beside}</small> : null}
      </div>
      {more ? <small className="lm-mk-under__more">{more}</small> : null}
    </div>
  );
}
