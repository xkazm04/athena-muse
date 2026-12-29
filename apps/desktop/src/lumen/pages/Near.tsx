// What is due today and tomorrow, and what was missed, in the corner over every page of hers: the days that call on Home too
// (`own/calls.py`, `pages/near.py`), so that a page which has another thing at its top hides no bill that is due tomorrow.
// What the page itself shows at once is not said again over it, and it never unfolds over words of the page.

import { useEffect, useRef, useState, type FC } from "react";
import type { PageNear, PageNearRow } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { t } from "../locale/t";
import { Folded, wasUnfolded } from "./Folded";
import type { FrameProps } from "./frame/Frame";

export const nearId = (space: string, near: PageNear) => `near ${space} ${near.day}`;
/** Whether it has the corner first: it was not told yet today. */
export const tellsNear = (space: string, near: PageNear | undefined): boolean => !!near && !wasUnfolded(nearId(space, near));

/** What stands before it. Of one that asks and of one whose time begins now the day alone: neither was missed. */
const when = (row: PageNearRow): string => {
  if (row.how === "today" || row.how === "tomorrow") return t(`pages.near.${row.drafted ? "hers." : ""}${row.how}`);
  const day = dateFormat({ day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${row.day}T00:00:00Z`));
  return row.how === "late" ? t("pages.near.late", { day }) : day;
};

/** The page draws itself first; one that does not come at all hides nothing that is due. */
const LOOKS_MS = 400;
const COMES_MS = 15_000;

export interface NearProps {
  space: string;
  near: PageNear;
  /** Whether the page stands, and what it says of what can be seen on it. */
  stands: boolean;
  there: NonNullable<FrameProps["there"]>;
  onOpen: (of: string) => void;
  onFold: () => void;
}

export const Near: FC<NearProps> = ({ space, near, stands, there, onOpen, onFold }) => {
  const id = nearId(space, near), place = useRef<(() => DOMRect) | null>(null), latest = useRef({ near, onFold });
  latest.current = { near, onFold };
  const rows = near.rows.map((r) => r.of).join(" ");
  /** Of which day it is known what the page shows, and how much it does not where the card has no room. */
  const [known, setKnown] = useState<{ id: string; tells: boolean; more: number; some: boolean } | null>(null), now = known?.id === id ? known : null, tells = !!now?.tells;
  useEffect(() => {
    if (tells || wasUnfolded(id)) return;
    let over = false;
    const look = async () => {
      const { rows: named, rest, more } = latest.current.near, all = [...named.map((r) => r.of), ...(rest ?? [])], at = place.current?.();
      const said = stands && at ? await there.current?.(all, at) : null;
      if (over) return;
      const left = said ? named.length + more - said.seen.filter(Boolean).length : 0, unfolds = !said || (left > 0 && said.clear);
      setKnown({ id, tells: unfolds, more: unfolds ? 0 : left, some: !!said?.seen.some(Boolean) });
      if (!unfolds) latest.current.onFold();
    };
    const later = setTimeout(() => void look(), stands ? LOOKS_MS : COMES_MS);
    return () => ((over = true), clearTimeout(later));
  }, [id, rows, tells, stands, there]);
  const word = t(near.rows.every((r) => r.drafted) ? "pages.near.hers.name" : "pages.near.name");
  return (
    <Folded id={id} word={now?.more ? t(now.some ? "pages.near.left" : "pages.near.count", { word, n: now.more }) : word} waits={!tells} place={place} onFold={onFold}>
      <ul className="lm-nears">
        {near.rows.map((r) => (
          <li key={r.of}>
            <button type="button" onClick={() => onOpen(r.of)}>
              <small data-late={r.how === "late" ? "" : undefined}>{when(r)}</small> <span dir="auto">{r.title}</span>{r.who ? <> <small dir="auto">{r.who}</small></> : null}
            </button>
          </li>
        ))}
        {near.more ? <li><small>{t("pages.near.more", { n: near.more })}</small></li> : null}
      </ul>
    </Folded>
  );
};
