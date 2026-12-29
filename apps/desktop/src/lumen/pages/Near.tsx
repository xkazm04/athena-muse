// What is due today and tomorrow, and what was missed, in the corner over every page of hers: the days that call on Home too
// (`own/calls.py`, `pages/near.py`), so that a page which has another thing at its top hides no bill that is due tomorrow.

import type { FC } from "react";
import type { PageNear, PageNearRow } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { t } from "../locale/t";
import { Folded, wasUnfolded } from "./Folded";

export const nearId = (space: string, near: PageNear) => `near ${space} ${near.day}`;
/** Whether it has the corner first: it was not told yet today. */
export const tellsNear = (space: string, near: PageNear | undefined): boolean => !!near && !wasUnfolded(nearId(space, near));

/** What stands before it. Of one that asks and of one whose time begins now the day alone: neither was missed. */
const when = (row: PageNearRow): string => {
  if (row.how === "today" || row.how === "tomorrow") return t(`pages.near.${row.drafted ? "hers." : ""}${row.how}`);
  const day = dateFormat({ day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${row.day}T00:00:00Z`));
  return row.how === "late" ? t("pages.near.late", { day }) : day;
};

export interface NearProps {
  space: string;
  near: PageNear;
  onOpen: (of: string) => void;
  onFold: () => void;
}

export const Near: FC<NearProps> = ({ space, near, onOpen, onFold }) => (
  <Folded id={nearId(space, near)} word={t(near.rows.every((r) => r.drafted) ? "pages.near.hers.name" : "pages.near.name")} onFold={onFold}>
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
