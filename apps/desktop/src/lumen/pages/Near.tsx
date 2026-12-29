// What is due today and tomorrow, and what was missed, in the corner over every page of hers: worked out from the records by
// the service (`pages/near.py`), so that a page which has another thing at its top hides no bill that is due tomorrow.

import type { FC } from "react";
import type { PageNear, PageNearRow } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { t } from "../locale/t";
import { Folded, wasUnfolded } from "./Folded";

export const nearId = (space: string, near: PageNear) => `near ${space} ${near.day}`;
/** Whether it has the corner first: it was not told yet today. */
export const tellsNear = (space: string, near: PageNear | undefined): boolean => !!near && !wasUnfolded(nearId(space, near));

const when = (row: PageNearRow, today: string): string =>
  row.day === today ? t("pages.near.today") : row.day > today ? t("pages.near.tomorrow") : t("pages.near.late", { day: dateFormat({ day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${row.day}T00:00:00Z`)) });

export interface NearProps {
  space: string;
  near: PageNear;
  onOpen: (of: string) => void;
  onFold: () => void;
}

export const Near: FC<NearProps> = ({ space, near, onOpen, onFold }) => (
  <Folded id={nearId(space, near)} word={t("pages.near.name")} onFold={onFold}>
    <ul className="lm-nears">
      {near.rows.map((r) => (
        <li key={r.of}>
          <button type="button" onClick={() => onOpen(r.of)}>
            <small data-late={r.day < near.day ? "" : undefined}>{when(r, near.day)}</small> <span dir="auto">{r.title}</span>{r.who ? <> <small dir="auto">{r.who}</small></> : null}
          </button>
        </li>
      ))}
      {near.more ? <li><small>{t("pages.near.more", { n: near.more })}</small></li> : null}
    </ul>
  </Folded>
);
