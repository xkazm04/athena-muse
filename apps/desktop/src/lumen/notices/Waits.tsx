// The place in the bar where everything told waits: how many, and under it all of them, each with its ways and its cross,
// and one press that puts them all away. What waits for an answer stays until it is answered.

import { useLayoutEffect } from "react";
import { t } from "../locale/t";
import { Icon } from "../shell/parts";
import { Pop } from "../shell/Pop";
import { closePop, togglePop, usePop } from "../shell/state";
import { NoticeCard } from "./Card";
import { dismissAll, inOrder, restAll, useNotices, type Row } from "./store";

export function Waits() {
  const rows = useNotices((s) => s.rows);
  const open = usePop((s) => s.open === "notices");
  const n = rows.length;
  const asks = rows.some((r) => r.notice.kind === "asks" || r.notice.kind === "trouble");
  return (
    <span className="lm-popwrap">
      <button
        type="button"
        className="lm-chip lm-nt-chip"
        aria-expanded={open}
        aria-label={n ? t("notices.waits", { n }) : t("notices.none")}
        title={n ? t("notices.waits", { n }) : t("notices.none")}
        data-asks={asks ? "" : undefined}
        onClick={() => togglePop("notices")}
      >
        {Icon.bell}
        {n ? <b key={n}>{n}</b> : null}
      </button>
      {open ? <All rows={rows} /> : null}
    </span>
  );
}

function All({ rows }: { rows: readonly Row[] }) {
  // whatever comes while the list is open stands in it at once, and not over the page after it
  useLayoutEffect(restAll, [rows]);
  // the one with the focus went: the keyboard stays in the list
  useLayoutEffect(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-lm-pop="notices"]')?.focus({ preventScroll: true });
  }, [rows.length]);
  const some = rows.some((r) => !r.notice.keeps);
  return (
    <Pop
      name="notices"
      label={t("notices.name")}
      aside={
        some ? (
          <button type="button" className="lm-link lm-nt-all" onClick={dismissAll}>
            {t("notices.away.all")}
          </button>
        ) : null
      }
    >
      {rows.length ? (
        <ul className="lm-nt-list">
          {inOrder(rows).map((r, i) => (
            <NoticeCard key={`${r.notice.id} ${r.seq}`} row={r} at={`${i}`} listed onActed={closePop} />
          ))}
        </ul>
      ) : (
        <p className="lm-pop__sub">{t("notices.none")}</p>
      )}
    </Pop>
  );
}
