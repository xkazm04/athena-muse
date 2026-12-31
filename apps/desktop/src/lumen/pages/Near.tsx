// What is due today and tomorrow, and what was missed, over every page of hers: the days that call on Home too
// (`own/calls.py`, `pages/near.py`), so that a page which has another thing at its top hides no bill that is due tomorrow.
// One word in the page's corner opens the list. Once a day a notice tells it (ADR 0227), unless the page itself shows all
// of it at once.

import { useEffect, useRef, useState, type FC } from "react";
import type { PageNear, PageNearRow } from "../../lib/contract";
import { dateFormat } from "../locale/format";
import { t } from "../locale/t";
import { useNotice } from "../notices/store";
import { keepTold, wasTold } from "../notices/told";
import { Pop } from "../shell/Pop";
import { closePop, togglePop, usePop } from "../shell/state";
import type { FrameProps } from "./frame/Frame";

const nearId = (space: string, near: PageNear) => `near ${space} ${near.day}`;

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
}

/** The page is asked what can be seen on it, and not where: a notice lies over none of its words for long. */
const NOWHERE = { left: 0, top: 0, right: 0, bottom: 0 };

export const Near: FC<NearProps> = ({ space, near, stands, there, onOpen }) => {
  const id = nearId(space, near), latest = useRef(near), open = usePop((s) => s.open === "due");
  latest.current = near;
  const rows = near.rows.map((r) => r.of).join(" ");
  /** Of which day it is known what the page shows, and how much it does not. */
  const [known, setKnown] = useState<{ id: string; tells: boolean; more: number; some: boolean } | null>(null), now = known?.id === id ? known : null, tells = !!now?.tells;
  useEffect(() => {
    if (tells || wasTold(id)) return;
    let over = false;
    const look = async () => {
      const { rows: named, rest, more } = latest.current;
      const said = stands ? await there.current?.([...named.map((r) => r.of), ...(rest ?? [])], NOWHERE) : null;
      if (over) return;
      const left = said ? named.length + more - said.seen.filter(Boolean).length : 0;
      setKnown({ id, tells: !said || left > 0, more: left, some: !!said?.seen.some(Boolean) });
    };
    const later = setTimeout(() => void look(), stands ? LOOKS_MS : COMES_MS);
    return () => ((over = true), clearTimeout(later));
  }, [id, rows, tells, stands, there]);
  const word = t(near.rows.every((r) => r.drafted) ? "pages.near.hers.name" : "pages.near.name");
  const [first, ...others] = near.rows, more = others.length + near.more;
  useNotice(
    tells && first
      ? {
          id: `near ${space}`,
          about: id,
          kind: "asks",
          urgency: "soon",
          words: () => t("pages.near.one", { when: when(first), title: first.title }),
          ...(more ? { detail: () => t("pages.near.more", { n: more }) } : {}),
          acts: [more || !stands ? { label: () => t("pages.near.show"), run: () => togglePop("due", true) } : { label: () => t("pages.near.open"), run: () => onOpen(first.of) }],
          whenTold: () => keepTold(id),
          whenGone: (why) => why !== "withdrawn" && keepTold(id),
        }
      : null,
  );
  return (
    <span className="lm-popwrap lm-own__due">
      <button type="button" aria-expanded={open} onClick={() => togglePop("due")}>
        {now?.more ? t(now.some ? "pages.near.left" : "pages.near.count", { word, n: now.more }) : word}
      </button>
      {open ? (
        <Pop name="due" label={word}>
          <ul className="lm-nears">
            {near.rows.map((r) => (
              <li key={r.of}>
                <button type="button" onClick={() => (closePop(), onOpen(r.of))}>
                  <small data-late={r.how === "late" ? "" : undefined}>{when(r)}</small> <span dir="auto">{r.title}</span>{r.who ? <> <small dir="auto">{r.who}</small></> : null}
                </button>
              </li>
            ))}
            {near.more ? <li><small>{t("pages.near.more", { n: near.more })}</small></li> : null}
          </ul>
        </Pop>
      ) : null}
    </span>
  );
};
